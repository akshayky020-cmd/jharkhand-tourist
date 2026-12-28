import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Clock,
  MapPin,
  Phone,
  Shield,
  CreditCard,
  Wallet,
  Building2,
  Smartphone,
  CheckCircle2,
  Bus,
  Tag,
  Star,
  ArrowRight,
  ShieldCheck,
  QrCode,
  Copy,
  Upload,
  FileText,
  Download,
  Printer,
  Ticket,
  RefreshCw,
  XCircle,
  Headphones,
  ArrowLeft,
  Armchair,
  Users,
  User,
  Mail,
  Calendar,
  Award,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../Services/api.ts';
import { useApp } from '../Context/AppContext.tsx';
import { SeatMap } from './SeatMap.tsx';
import { TicketCard } from './TicketCard.tsx';
import { generateUpiQrDataUrl, downloadTicketPdf } from '../Services/ticketPdf.ts';
import { interpolatePolicyText, PolicyRichContent } from './LegalPageView.tsx';
import type {
  BookingItem,
  CouponInfo,
  CouponValidationResult,
  LegalDocSlug,
  PaymentMethod,
  TripSearchResult,
} from '../Services/types.ts';

interface BusDetailModalProps {
  trip: TripSearchResult | null;
  initialBoardingPoint?: string;
  initialDroppingPoint?: string;
  onClose: () => void;
  onBookingCompleted: (booking: BookingItem) => void;
  onOpenDirectSupport: (trip: TripSearchResult) => void;
  onNavigateToBookings?: () => void;
  onReturnHome?: () => void;
}

type CheckoutStep = 'details' | 'checkout' | 'razorpay' | 'confirmed';

type PaymentIssue = {
  kind: 'failed' | 'pending';
  reason: string;
  orderId?: string;
  paymentId?: string;
  paymentStatus?: string;
};

const MAX_SEATS_PER_BOOKING = 6;
const FALLBACK_PHOTO = '/src/assets/images/bus_volvo_sleeper_1795159782213.jpg';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bk_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

type RazorpayInstance = {
  open: () => void;
  on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
};
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

function loadRazorpayCheckoutScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[data-jt-razorpay-checkout]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Unable to load Razorpay Checkout.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.jtRazorpayCheckout = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Razorpay Checkout. Check your connection and try again.'));
    document.body.appendChild(script);
  });
}

export const BusDetailModal: React.FC<BusDetailModalProps> = ({
  trip,
  initialBoardingPoint,
  initialDroppingPoint,
  onClose,
  onBookingCompleted,
  onOpenDirectSupport,
  onNavigateToBookings,
  onReturnHome,
}) => {
  const { user, sessionId, settings, integrations, qrPayment, paymentMethodsStatus, legalDocs, openAuthModal, t } = useApp();
  const [liveTrip, setLiveTrip] = useState<TripSearchResult | null>(trip);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [selectedSeats, setSelectedSeats] = useState<string[]>(trip?.myLockedSeats || []);
  const [step, setStep] = useState<CheckoutStep>('details');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [boardingPoint, setBoardingPoint] = useState('');
  const [droppingPoint, setDroppingPoint] = useState('');

  // Passenger form
  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');
  const [passengerEmail, setPassengerEmail] = useState('');
  const [passengerAge, setPassengerAge] = useState('');
  const [passengerGender, setPassengerGender] = useState('Male');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');

  // QR Code Payment state
  const [generatedQrUrl, setGeneratedQrUrl] = useState('');
  const [utrReference, setUtrReference] = useState('');
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Razorpay server order state
  const [orderInfo, setOrderInfo] = useState<{
    orderId: string;
    amount: number;
    keyId: string;
  } | null>(null);
  const [onlineRail, setOnlineRail] = useState<'upi' | 'card' | 'netbanking' | 'wallet'>('upi');
  const [upiApp, setUpiApp] = useState<'Google Pay' | 'PhonePe' | 'Paytm' | 'UPI ID'>('Google Pay');
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [onlinePaymentResult, setOnlinePaymentResult] = useState<{
    orderId: string;
    paymentId: string;
    signature: string;
  } | null>(null);

  // Coupon state
  const [availableCoupons, setAvailableCoupons] = useState<CouponInfo[]>([]);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');

  const [confirmedBooking, setConfirmedBooking] = useState<BookingItem | null>(null);
  const [successVisible, setSuccessVisible] = useState(false);
  const [ticketDownloading, setTicketDownloading] = useState(false);
  const [ticketActionError, setTicketActionError] = useState('');
  const [paymentIssue, setPaymentIssue] = useState<PaymentIssue | null>(null);
  const [statusChecking, setStatusChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [policyConsentAccepted, setPolicyConsentAccepted] = useState(false);
  const [previewPolicySlug, setPreviewPolicySlug] = useState<LegalDocSlug | null>(null);

  useEffect(() => {
    setLiveTrip(trip);
    setSelectedSeats(trip?.myLockedSeats || []);
    setPhotoIdx(0);
    setImgError(false);
    setStep('details');
    setSheetExpanded(false);
    setConfirmedBooking(null);
    setSuccessVisible(false);
    setTicketActionError('');
    setPaymentIssue(null);
    setStatusChecking(false);
    setStatusMessage('');
    setError('');
    setPolicyConsentAccepted(false);
    setPreviewPolicySlug(null);
    setCouponInput('');
    setAppliedCoupon(null);
    setCouponError('');
    setUtrReference('');
    setPaymentScreenshotUrl('');
    setCopiedUpi(false);
    setOrderInfo(null);
    setOnlinePaymentResult(null);
    setIdempotencyKey(createIdempotencyKey());
    if (trip) {
      const labelFor = (stop: TripSearchResult['stops'][number]) => `${stop.city} - ${stop.standName}`;
      const boardStops = trip.stops.filter((s) => s.boardingAllowed);
      const dropStops = trip.stops.filter((s) => s.droppingAllowed);
      const boardCandidates = boardStops.length ? boardStops : trip.stops;
      const dropCandidates = dropStops.length ? dropStops : trip.stops;
      const preferredBoard =
        initialBoardingPoint && boardCandidates.some((s) => labelFor(s) === initialBoardingPoint)
          ? initialBoardingPoint
          : labelFor(boardCandidates[0]);
      const preferredDrop =
        initialDroppingPoint && dropCandidates.some((s) => labelFor(s) === initialDroppingPoint)
          ? initialDroppingPoint
          : labelFor(dropCandidates[dropCandidates.length - 1]);
      setBoardingPoint(boardCandidates.length ? preferredBoard : '');
      setDroppingPoint(dropCandidates.length ? preferredDrop : '');
      apiFetch<{ coupons: CouponInfo[] }>('/api/coupons')
        .then((res) => setAvailableCoupons(res.coupons || []))
        .catch(() => {});
    }
  }, [trip, initialBoardingPoint, initialDroppingPoint]);

  useEffect(() => {
    if (user) {
      if (!passengerName) setPassengerName(user.name);
      if (!passengerPhone && !user.phone.startsWith('G')) setPassengerPhone(user.phone);
      if (!passengerEmail) setPassengerEmail(user.email);
    }
  }, [user, passengerName, passengerPhone, passengerEmail]);

  const seatPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!liveTrip) return map;
    for (const s of liveTrip.seatLayout) {
      map.set(s.number, Math.max(0, liveTrip.baseFare + Number(s.fareDelta || 0)));
    }
    return map;
  }, [liveTrip]);

  const subtotalFarePreview = useMemo(
    () =>
      selectedSeats.reduce(
        (sum, s) => sum + (seatPriceMap.get(s) ?? liveTrip?.baseFare ?? 0),
        0
      ),
    [selectedSeats, seatPriceMap, liveTrip]
  );
  const totalFarePreview = Math.max(
    0,
    subtotalFarePreview - (appliedCoupon ? appliedCoupon.discountAmount : 0)
  );

  useEffect(() => {
    const qrAllowed =
      paymentMethodsStatus.qrEnabled &&
      totalFarePreview >= qrPayment.minAmount &&
      (qrPayment.maxAmount === 0 || totalFarePreview <= qrPayment.maxAmount);
    const isOnlineSelected = paymentMethod !== 'qr_code' && paymentMethod !== 'pay_at_boarding';

    if (isOnlineSelected && !paymentMethodsStatus.razorpayEnabled) {
      if (qrAllowed) setPaymentMethod('qr_code');
      else if (paymentMethodsStatus.payAtBoardingEnabled) setPaymentMethod('pay_at_boarding');
    } else if (paymentMethod === 'qr_code' && !qrAllowed) {
      if (paymentMethodsStatus.razorpayEnabled) setPaymentMethod('upi');
      else if (paymentMethodsStatus.payAtBoardingEnabled) setPaymentMethod('pay_at_boarding');
    } else if (paymentMethod === 'pay_at_boarding' && !paymentMethodsStatus.payAtBoardingEnabled) {
      if (paymentMethodsStatus.razorpayEnabled) setPaymentMethod('upi');
      else if (qrAllowed) setPaymentMethod('qr_code');
    }
  }, [paymentMethod, paymentMethodsStatus, totalFarePreview, qrPayment.minAmount, qrPayment.maxAmount]);

  useEffect(() => {
    if (paymentMethod === 'qr_code' && qrPayment.upiId && !qrPayment.qrImageUrl && liveTrip) {
      generateUpiQrDataUrl(qrPayment.upiId, qrPayment.displayName, totalFarePreview || liveTrip.baseFare)
        .then(setGeneratedQrUrl)
        .catch(() => {});
    }
  }, [paymentMethod, qrPayment.upiId, qrPayment.displayName, qrPayment.qrImageUrl, totalFarePreview, liveTrip]);

  if (!trip || !liveTrip) return null;

  const photos = (liveTrip.photos.length > 0 ? liveTrip.photos : [FALLBACK_PHOTO]).map((photo) =>
    resolveMediaUrl(photo)
  );
  const currentPhoto = photos[photoIdx % photos.length];

  const boardingOptions = liveTrip.stops.filter((s) => s.boardingAllowed);
  const droppingOptions = liveTrip.stops.filter((s) => s.droppingAllowed);

  const handleToggleSeat = async (seatNumber: string) => {
    setError('');
    setAppliedCoupon(null);
    setCouponError('');

    const isAlreadySelected = selectedSeats.includes(seatNumber);
    if (!isAlreadySelected && selectedSeats.length >= MAX_SEATS_PER_BOOKING) {
      setError(`Maximum ${MAX_SEATS_PER_BOOKING} seats can be selected per booking.`);
      return;
    }

    const next = isAlreadySelected
      ? selectedSeats.filter((s) => s !== seatNumber)
      : [...selectedSeats, seatNumber];

    setSelectedSeats(next);
    try {
      await apiFetch('/api/locks', {
        method: 'POST',
        body: JSON.stringify({
          tripId: liveTrip.id,
          seatNumbers: next,
          sessionId,
        }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seat could not be locked');
      try {
        const refreshed = await apiFetch<{ trip: TripSearchResult }>(
          `/api/trips/${liveTrip.id}?sessionId=${encodeURIComponent(sessionId)}`
        );
        setLiveTrip(refreshed.trip);
        setSelectedSeats(refreshed.trip.myLockedSeats);
      } catch {
        // keep UI responsive if refresh fails
      }
    }
  };

  const handleApplyCoupon = async (codeOverride?: string) => {
    const codeToTry = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!codeToTry) {
      setCouponError('Enter a promo code to apply.');
      return;
    }
    setCouponError('');
    setCouponLoading(true);
    try {
      const res = await apiFetch<CouponValidationResult>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: codeToTry,
          tripId: liveTrip.id,
          seatNumbers: selectedSeats,
        }),
      });
      setCouponInput(res.code);
      setAppliedCoupon(res);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid coupon code');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleProceedToBook = () => {
    setError('');
    if (selectedSeats.length === 0) {
      setError('Please select at least one available seat first.');
      return;
    }
    if (!user) {
      openAuthModal(() => {
        setStep('checkout');
      });
      return;
    }
    setStep('checkout');
  };

  const handleConfirmBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = passengerPhone.replace(/\D/g, '');
    if (!passengerName.trim() || digits.length < 10) {
      setError('Passenger full name and a valid 10-digit mobile number are required.');
      return;
    }
    if (!policyConsentAccepted) {
      setError('Please read and tick the checkbox accepting our Terms, Privacy, Cancellation, and Refund policies before continuing.');
      return;
    }

    if (paymentMethod === 'pay_at_boarding' || paymentMethod === 'qr_code') {
      if (paymentMethod === 'qr_code') {
        const cleanUtr = utrReference.trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{5,63}$/.test(cleanUtr)) {
          setError('Please enter a valid 6-64 character UTR / Transaction Reference ID after paying via the QR code.');
          return;
        }
      }
      setSubmitting(true);
      try {
        const res = await apiFetch<{ booking: BookingItem }>('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({
            tripId: liveTrip.id,
            seatNumbers: selectedSeats,
            boardingPoint,
            droppingPoint,
            passengerName,
            passengerPhone,
            passengerEmail,
            passengerAge: passengerAge ? Number(passengerAge) : null,
            passengerGender,
            paymentMethod,
            utrReference: paymentMethod === 'qr_code' ? utrReference.trim() : undefined,
            paymentScreenshotUrl: paymentMethod === 'qr_code' ? paymentScreenshotUrl : undefined,
            couponCode: appliedCoupon?.code || undefined,
            sessionId,
            idempotencyKey,
            policyConsentAccepted: true,
          }),
        });
        setConfirmedBooking(res.booking);
        setSuccessVisible(res.booking.bookingStatus === 'confirmed');
        setPaymentIssue(null);
        setStep('confirmed');
        onBookingCompleted(res.booking);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Booking failed');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const order = await apiFetch<{ orderId: string; amount: number; keyId: string }>(
        '/api/payments/create-order',
        {
          method: 'POST',
          body: JSON.stringify({
            tripId: liveTrip.id,
            seatNumbers: selectedSeats,
            couponCode: appliedCoupon?.code || undefined,
          }),
        }
      );
      setOrderInfo(order);
      setOnlinePaymentResult(null);
      setStep('razorpay');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start online payment');
    } finally {
      setSubmitting(false);
    }
  };

  const finalizeOnlineBooking = async (orderId: string, paymentId: string, signature: string) => {
    setError('');
    setPaymentIssue(null);
    setStatusMessage('');
    setTicketActionError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ booking: BookingItem }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          tripId: liveTrip.id,
          seatNumbers: selectedSeats,
          boardingPoint,
          droppingPoint,
          passengerName,
          passengerPhone,
          passengerEmail,
          passengerAge: passengerAge ? Number(passengerAge) : null,
          passengerGender,
          paymentMethod: onlineRail,
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
          couponCode: appliedCoupon?.code || undefined,
          sessionId,
          idempotencyKey,
          policyConsentAccepted: true,
        }),
      });
      setConfirmedBooking(res.booking);
      setSuccessVisible(res.booking.bookingStatus === 'confirmed');
      setStep('confirmed');
      onBookingCompleted(res.booking);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Payment verification could not be completed.';
      setPaymentIssue({
        kind: 'pending',
        reason,
        orderId,
        paymentId,
        paymentStatus: 'Verification pending — not yet confirmed',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryFailedPayment = async () => {
    if (submitting) return;
    setStatusMessage('');
    if (onlinePaymentResult) {
      await finalizeOnlineBooking(
        onlinePaymentResult.orderId,
        onlinePaymentResult.paymentId,
        onlinePaymentResult.signature
      );
      return;
    }
    setPaymentIssue(null);
    await handleCompleteRazorpayPayment();
  };

  const handleCheckPaymentStatus = async () => {
    const orderId = paymentIssue?.orderId || orderInfo?.orderId || onlinePaymentResult?.orderId;
    if (!orderId || statusChecking) return;
    setStatusChecking(true);
    setStatusMessage('');
    try {
      const result = await apiFetch<{
        orderId: string;
        orderStatus: string;
        paymentId: string | null;
        paymentStatus: string;
        bookingStatus: string | null;
        booking: BookingItem | null;
        checkedAt: string;
      }>(`/api/payments/orders/${encodeURIComponent(orderId)}/status`);
      if (result.booking) {
        setConfirmedBooking(result.booking);
        setSuccessVisible(result.booking.bookingStatus === 'confirmed');
        setPaymentIssue(null);
        setStatusMessage('');
        setStep('confirmed');
        onBookingCompleted(result.booking);
        return;
      }
      if (result.orderStatus === 'failed' || result.paymentStatus === 'failed') {
        setPaymentIssue((prev) => ({
          kind: 'failed',
          reason: 'The server reports this payment order as failed. No booking was created for this order.',
          orderId: result.orderId,
          paymentId: result.paymentId || prev?.paymentId,
          paymentStatus: 'Failed',
        }));
        return;
      }
      setStatusMessage(
        `Latest server status checked at ${new Date(result.checkedAt).toLocaleTimeString()}: payment ${result.paymentStatus}, order ${result.orderStatus}. No confirmed booking exists yet. Do not pay again — check again shortly or contact support.`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Status check failed: ${err.message}`
          : 'Unable to check payment status right now. Please try again or contact support.'
      );
    } finally {
      setStatusChecking(false);
    }
  };

  const handleCompleteRazorpayPayment = async () => {
    if (!orderInfo) return;
    if (onlinePaymentResult) {
      await finalizeOnlineBooking(
        onlinePaymentResult.orderId,
        onlinePaymentResult.paymentId,
        onlinePaymentResult.signature
      );
      return;
    }
    setPaymentIssue(null);
    setStatusMessage('');

    // Sandbox-only local simulation. Never used when live Razorpay credentials are active.
    if (!integrations.razorpayLiveConfigured) {
      setError('');
      setSubmitting(true);
      try {
        const paymentId = `pay_sandbox_${Math.random().toString(36).slice(2, 12)}`;
        const signed = await apiFetch<{ signature: string }>('/api/payments/sign-checkout', {
          method: 'POST',
          body: JSON.stringify({ orderId: orderInfo.orderId, paymentId }),
        });
        const result = { orderId: orderInfo.orderId, paymentId, signature: signed.signature };
        setOnlinePaymentResult(result);
        setSubmitting(false);
        await finalizeOnlineBooking(result.orderId, result.paymentId, result.signature);
      } catch (err) {
        setSubmitting(false);
        setPaymentIssue({
          kind: 'failed',
          reason: err instanceof Error ? err.message : 'Sandbox payment simulation failed',
          orderId: orderInfo.orderId,
          paymentStatus: 'Failed',
        });
      }
      return;
    }

    setError('');
    setStatusMessage('');
    try {
      await loadRazorpayCheckoutScript();
      const RazorpayCtor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
      if (!RazorpayCtor) throw new Error('Razorpay Checkout did not load. Please retry.');
      const rzp = new RazorpayCtor({
        key: orderInfo.keyId,
        amount: Math.round(orderInfo.amount * 100),
        currency: 'INR',
        name: settings.companyName,
        description: `Bus seats: ${selectedSeats.join(', ')}`,
        order_id: orderInfo.orderId,
        prefill: {
          name: passengerName,
          email: passengerEmail,
          contact: passengerPhone,
        },
        notes: {
          trip_id: String(liveTrip.id),
          seats: selectedSeats.join(','),
        },
        theme: { color: settings.primaryColor || '#1E40AF' },
        handler: (response: unknown) => {
          const r = response as {
            razorpay_order_id?: string;
            razorpay_payment_id?: string;
            razorpay_signature?: string;
          };
          if (!r.razorpay_payment_id || !r.razorpay_signature) {
            setPaymentIssue({
              kind: 'pending',
              reason: 'Razorpay returned an incomplete payment response. Please check payment status or contact support before retrying payment.',
              orderId: r.razorpay_order_id || orderInfo.orderId,
              paymentId: r.razorpay_payment_id,
              paymentStatus: 'Verification pending — incomplete response',
            });
            return;
          }
          const result = {
            orderId: r.razorpay_order_id || orderInfo.orderId,
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          };
          setOnlinePaymentResult(result);
          void finalizeOnlineBooking(result.orderId, result.paymentId, result.signature);
        },
      });
      rzp.on('payment.failed', (response) => {
        setPaymentIssue({
          kind: 'failed',
          reason: response?.error?.description || 'Razorpay reported that the payment failed. No booking was created.',
          orderId: orderInfo.orderId,
          paymentStatus: 'Failed — no booking created',
        });
      });
      rzp.open();
    } catch (err) {
      setPaymentIssue({
        kind: 'failed',
        reason: err instanceof Error ? err.message : 'Unable to open Razorpay Checkout',
        orderId: orderInfo.orderId,
        paymentStatus: 'Checkout could not start — no payment collected',
      });
    }
  };

  const handleSuccessDownloadPdf = async () => {
    if (!confirmedBooking || ticketDownloading) return;
    setTicketActionError('');
    setTicketDownloading(true);
    try {
      await downloadTicketPdf(confirmedBooking, settings.companyName);
    } catch (err) {
      setTicketActionError(err instanceof Error ? err.message : 'Unable to download ticket PDF. Please retry.');
    } finally {
      setTicketDownloading(false);
    }
  };

  const handleViewTicket = () => {
    setSuccessVisible(false);
    window.setTimeout(() => {
      document.getElementById('confirmed-ticket-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const subtotalFare = subtotalFarePreview;
  const discountAmount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const totalFare = totalFarePreview;

  const handleDownloadQr = async () => {
    const qrSrc = resolveMediaUrl(qrPayment.qrImageUrl) || generatedQrUrl;
    if (!qrSrc) {
      setError('QR code is still loading. Please try again in a moment.');
      return;
    }
    setError('');
    try {
      const res = await fetch(qrSrc, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('QR download failed');
      const blob = await res.blob();
      const mime = blob.type || '';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
      const safeUpi = (qrPayment.upiId || 'merchant').replace(/[^a-zA-Z0-9]+/g, '_');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `upi-qr-${safeUpi}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.open(qrSrc, '_blank', 'noopener,noreferrer');
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setError('Payment screenshot must be smaller than 6 MB.');
      return;
    }
    setUploadingProof(true);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      const up = await apiFetch<{ url: string }>('/api/uploads/payment-proof', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      setPaymentScreenshotUrl(up.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Screenshot upload failed');
    } finally {
      setUploadingProof(false);
    }
  };

  const selectedSeatsSummary = selectedSeats.map(
    (s) => `${s} (₹${(seatPriceMap.get(s) ?? liveTrip.baseFare).toLocaleString('en-IN')})`
  );

  const renderCoachDetailsContent = () => (
    <div className="jt-bus-details-content space-y-4">
      <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        {!imgError ? (
          <img
            src={currentPhoto}
            alt={`${liveTrip.busName} photo ${photoIdx + 1}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500">
            <Bus className="h-12 w-12" />
            <span className="mt-2 text-sm font-medium">{liveTrip.busName}</span>
          </div>
        )}

        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => {
                setImgError(false);
                setPhotoIdx((p) => (p - 1 + photos.length) % photos.length);
              }}
              aria-label="Previous bus photo"
              className="absolute left-2.5 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setImgError(false);
                setPhotoIdx((p) => (p + 1) % photos.length);
              }}
              aria-label="Next bus photo"
              className="absolute right-2.5 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-3 right-3 rounded-md bg-slate-950/75 px-2.5 py-1 font-mono text-xs text-white">
              {(photoIdx % photos.length) + 1} / {photos.length}
            </div>
          </>
        )}
      </div>

      {photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, idx) => (
            <button
              key={`${photo}-${idx}`}
              type="button"
              onClick={() => {
                setImgError(false);
                setPhotoIdx(idx);
              }}
              className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                photoIdx % photos.length === idx ? 'border-blue-800' : 'border-slate-200 opacity-75'
              }`}
            >
              <img
                src={photo}
                alt={`Coach thumbnail ${idx + 1}`}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* Departure / Duration / Arrival */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-3.5 text-xs sm:text-sm">
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-500">{t('departure', 'Departure')}</div>
          <div className="font-mono font-bold text-slate-900 tabular-nums break-words">{liveTrip.departureTime}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-500">{t('duration', 'Duration')}</div>
          <div className="font-mono font-semibold text-slate-700 tabular-nums break-words">{liveTrip.durationText}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-500">{t('arrival', 'Arrival')}</div>
          <div className="font-mono font-bold text-slate-900 tabular-nums break-words">{liveTrip.arrivalTime}</div>
        </div>
      </div>

      {/* Specs & Amenities (clean text list) */}
      <div>
        <h3 className="text-sm font-bold text-slate-900">Coach Specifications &amp; Amenities</h3>
        <p className="mt-1 text-sm text-slate-600">
          {liveTrip.busType} · {liveTrip.totalSeats} Total Seats
          {liveTrip.onTimeGuarantee ? ' · On-Time Guarantee' : ''}
          {liveTrip.amenities.length > 0 ? ` · ${liveTrip.amenities.join(' · ')}` : ''}
        </p>
      </div>

      {/* Route Stops */}
      <div>
        <h3 className="text-sm font-bold text-slate-900">Route Stops, Boarding &amp; Dropping Points</h3>
        <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {liveTrip.stops.map((stop) => (
            <div
              key={`${stop.sequence}-${stop.locationId}`}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
            >
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                <div>
                  <div className="font-semibold text-slate-900">
                    {stop.city} — {stop.standName}
                  </div>
                  <div className="text-xs text-slate-500">{stop.state}</div>
                </div>
              </div>
              <div className="text-right text-xs text-slate-600 whitespace-nowrap">
                {stop.boardingAllowed && stop.droppingAllowed
                  ? 'Boarding / Dropping'
                  : stop.boardingAllowed
                  ? 'Boarding Point'
                  : 'Dropping Point'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Driver & Operator Privacy Control */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900">
              Driver: {liveTrip.driverName || 'Assigned Captain'}
            </div>
            <div className="mt-0.5 font-mono text-xs text-slate-600">
              {liveTrip.driverPhone
                ? `Driver Contact: ${liveTrip.driverPhone}`
                : `Driver Contact: ${liveTrip.driverPhoneMasked} (Revealed after booking confirmation)`}
            </div>
          </div>
          <Shield className="h-5 w-5 shrink-0 text-slate-500" />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-blue-700" />
            Helpline: <strong className="font-mono">{liveTrip.contactPhone || settings.supportPhone}</strong>
          </span>
          <button
            type="button"
            onClick={() => onOpenDirectSupport(liveTrip)}
            className="min-h-[36px] font-semibold text-blue-800 hover:underline"
          >
            Book via WhatsApp / Phone
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="jt-booking-shell" role="dialog" aria-modal="true">
      <div className="jt-booking-modal">
        {/* Top Booking Hero Header */}
        <div className="jt-booking-hero">
          <img
            src={resolveMediaUrl(liveTrip.photos[0]) || '/src/assets/images/bus_volvo_sleeper_1795159782213.jpg'}
            alt=""
            aria-hidden="true"
            className="jt-booking-hero-bg"
          />
          <div className="jt-booking-hero-inner">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (step === 'checkout') setStep('details');
                  else onClose();
                }}
                className="jt-booking-back"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {step === 'details' ? 'Back to Search' : step === 'checkout' ? 'Back to Seats' : 'Close'}
              </button>
              <h2 className="jt-booking-title">
                {step === 'details' ? (
                  <>Seat <span className="jt-highlight">Selection</span></>
                ) : step === 'checkout' ? (
                  <>Passenger Details &amp; <span className="jt-highlight">Payment</span></>
                ) : step === 'razorpay' ? (
                  <>Secure <span className="jt-highlight">Payment</span></>
                ) : (
                  <>Booking <span className="jt-highlight">Confirmed</span></>
                )}
              </h2>
              <div className="jt-booking-busname">{liveTrip.busName}</div>
              <div className="jt-booking-meta">
                <span className="jt-booking-meta-item">
                  <MapPin className="h-3.5 w-3.5" />
                  {liveTrip.originCity} <ArrowRight className="h-3 w-3" /> {liveTrip.destinationCity}
                </span>
                <span className="jt-booking-meta-item">
                  <Calendar className="h-3.5 w-3.5" />
                  {liveTrip.journeyDate}
                </span>
                <span className="jt-booking-meta-item">
                  <Clock className="h-3.5 w-3.5" />
                  {liveTrip.departureTime}
                </span>
                {liveTrip.rating !== null && (
                  <span className="jt-booking-meta-item">
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {liveTrip.rating.toFixed(1)} ({liveTrip.reviewCount})
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="jt-booking-step-pill">
                {step === 'details'
                  ? 'Step 1 of 2 · Select Seats'
                  : step === 'checkout'
                  ? 'Step 2 of 2 · Passenger & Payment'
                  : step === 'razorpay'
                  ? 'Secure Checkout'
                  : 'Confirmed'}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close seat selection"
                className="jt-modal-close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="jt-booking-body">
          {error && (
            <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800" role="alert">
              {error}
            </div>
          )}

          {step === 'details' && (
            <div className="jt-booking-grid">
              {/* Left Column: Coach Photos, Rating, Specs, Stops, Driver Privacy */}
              <aside className="hidden min-w-0 lg:block">
                <div className="jt-panel">
                  <div className="jt-panel-head">
                    <h3><Bus className="h-4 w-4" /> Bus Details</h3>
                    {liveTrip.rating !== null && (
                      <span className="jt-badge !bg-white/15 !text-white">
                        <Star className="h-3 w-3 fill-current text-[#FFC400]" /> {liveTrip.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="jt-panel-body">
                    <div className="mb-3">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {liveTrip.isPrimo ? 'Primo Coach · ' : ''}
                        {liveTrip.busType} · {liveTrip.registrationNumber}
                      </div>
                      <h3 className="mt-0.5 font-display text-lg font-extrabold text-[#041D42]">{liveTrip.busName}</h3>
                    </div>
                    {renderCoachDetailsContent()}
                  </div>
                </div>
              </aside>

              {/* Center Column: Seat Map + Boarding/Dropping */}
              <div className="min-w-0">
                <div className="jt-panel">
                  <div className="jt-panel-head">
                    <h3><Armchair className="h-4 w-4" /> Select Your Seats</h3>
                    <div className="font-mono text-xs font-bold tabular-nums text-white">
                      From ₹{liveTrip.baseFare.toLocaleString('en-IN')}
                      {liveTrip.originalFare > liveTrip.baseFare && (
                        <span className="ml-1.5 font-normal text-blue-200 line-through">
                          ₹{liveTrip.originalFare.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="jt-panel-body space-y-3">
                    <p className="text-xs font-medium text-slate-500">
                      Up to {MAX_SEATS_PER_BOOKING} seats per booking · Tap any available seat to select or deselect
                    </p>

                    <SeatMap
                      seatLayout={liveTrip.seatLayout}
                      bookedSeats={liveTrip.bookedSeats}
                      lockedSeats={liveTrip.lockedSeats}
                      selectedSeats={selectedSeats}
                      onToggleSeat={handleToggleSeat}
                      baseFare={liveTrip.baseFare}
                      bookedSeatGenders={liveTrip.bookedSeatGenders}
                    />

                    {/* Boarding & Dropping Points */}
                    <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label className="jt-form-label">
                          <MapPin className="h-3.5 w-3.5" /> {t('boardingPoints', 'Boarding Point')}
                        </label>
                        <select
                          value={boardingPoint}
                          onChange={(e) => setBoardingPoint(e.target.value)}
                          className="jt-form-input max-w-full"
                        >
                          {(boardingOptions.length ? boardingOptions : liveTrip.stops).map((s) => {
                            const label = `${s.city} - ${s.standName}`;
                            return (
                              <option key={`b-${s.sequence}-${s.locationId}`} value={label}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label className="jt-form-label">
                          <MapPin className="h-3.5 w-3.5" /> {t('droppingPoints', 'Dropping Point')}
                        </label>
                        <select
                          value={droppingPoint}
                          onChange={(e) => setDroppingPoint(e.target.value)}
                          className="jt-form-input max-w-full"
                        >
                          {(droppingOptions.length ? droppingOptions : liveTrip.stops).map((s) => {
                            const label = `${s.city} - ${s.standName}`;
                            return (
                              <option key={`d-${s.sequence}-${s.locationId}`} value={label}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Selection Summary */}
              <aside className="hidden min-w-0 lg:block">
                <div className="jt-summary">
                  <div className="jt-panel-head">
                    <h3><Ticket className="h-4 w-4" /> Your Selection</h3>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#0756C9]">
                      {selectedSeats.length} {selectedSeats.length === 1 ? 'Seat' : 'Seats'}
                    </span>
                  </div>
                  <div className="jt-panel-body space-y-3">
                    <div>
                      <div className="jt-label">{t('selectedSeats', 'Selected Seats')}</div>
                      {selectedSeats.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedSeatsSummary.map((label) => (
                            <span key={label} className="jt-badge jt-badge-blue font-mono">{label}</span>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-[#cbd9ec] bg-[#f8fbff] px-3 py-4 text-center text-xs text-slate-500">
                          Tap a seat on the map to add it to your booking.
                        </div>
                      )}
                    </div>
                    <div className="jt-summary-list border-t border-slate-100 pt-3">
                      <div className="jt-summary-row">
                        <span>Seat fare</span>
                        <strong>₹{selectedSeats.length > 0 ? subtotalFare.toLocaleString('en-IN') : '0'}</strong>
                      </div>
                      {appliedCoupon && (
                        <div className="jt-summary-row">
                          <span>Promo ({appliedCoupon.code})</span>
                          <strong className="!text-emerald-600">-₹{discountAmount.toLocaleString('en-IN')}</strong>
                        </div>
                      )}
                      <div className="jt-summary-row">
                        <span>Max seats per booking</span>
                        <strong>{MAX_SEATS_PER_BOOKING} seats</strong>
                      </div>
                    </div>
                    <div className="jt-summary-total">
                      <span className="jt-summary-total-label">Total Payable</span>
                      <span className="jt-summary-total-value tabular-nums">₹{totalFare.toLocaleString('en-IN')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleProceedToBook}
                      className="jt-btn jt-btn-yellow jt-btn-block min-h-[50px]"
                    >
                      {user ? 'Continue to Passenger Details' : 'Continue to Booking'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    {!user && (
                      <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0756C9]" />
                        <span>Guest browsing enabled — quick OTP or Google Sign-In is required only when confirming.</span>
                      </div>
                    )}
                    <div className="jt-summary-secure">
                      <strong><ShieldCheck className="mr-1 inline h-3.5 w-3.5" /> Safe &amp; Secure Booking</strong>
                      Your seats are held temporarily while you complete passenger details.
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          )}

          {step === 'checkout' && (
            <div className="space-y-4">
              <div className="jt-step-progress" aria-label="Booking progress">
                <div className="jt-step-node is-done">
                  <span className="jt-step-icon"><CheckCircle2 className="h-4 w-4" /></span>
                  <span>Search</span>
                </div>
                <span className="jt-step-line is-done" aria-hidden="true" />
                <div className="jt-step-node is-done">
                  <span className="jt-step-icon"><CheckCircle2 className="h-4 w-4" /></span>
                  <span>Select Seats</span>
                </div>
                <span className="jt-step-line is-done" aria-hidden="true" />
                <div className="jt-step-node is-active">
                  <span className="jt-step-icon">3</span>
                  <span>Passenger &amp; Payment</span>
                </div>
                <span className="jt-step-line" aria-hidden="true" />
                <div className="jt-step-node">
                  <span className="jt-step-icon">4</span>
                  <span>Confirmation</span>
                </div>
              </div>

              <form onSubmit={handleConfirmBookingSubmit} className="jt-checkout-grid">
                <div className="min-w-0 space-y-4">
                  {/* Passenger & Boarding Details */}
                  <div className="jt-panel">
                    <div className="jt-panel-head">
                      <h3><Users className="h-4 w-4" /> {t('passengerDetails', 'Passenger Details')}</h3>
                      <button
                        type="button"
                        onClick={() => setStep('details')}
                        className="jt-booking-back !min-h-[32px] !px-2.5 !py-1 text-[11px]"
                      >
                        Change Seats
                      </button>
                    </div>
                    <div className="jt-panel-body space-y-4">
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#d5e2f4] bg-[#f7faff] px-3 py-2.5 text-xs font-semibold text-[#062B63]">
                        <span>Seats:</span>
                        {selectedSeats.map((seat) => (
                          <span key={seat} className="jt-badge jt-badge-blue font-mono">{seat}</span>
                        ))}
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <span className="mx-1 text-slate-300">|</span>
                          {liveTrip.originCity} <ArrowRight className="h-3 w-3" /> {liveTrip.destinationCity}
                        </span>
                      </div>

                      {/* Boarding & Dropping Confirmation */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <label className="jt-form-label">
                            <MapPin className="h-3.5 w-3.5" /> {t('boardingPoints', 'Boarding Point')}
                          </label>
                          <select
                            value={boardingPoint}
                            onChange={(e) => setBoardingPoint(e.target.value)}
                            className="jt-form-input max-w-full"
                          >
                            {(boardingOptions.length ? boardingOptions : liveTrip.stops).map((s) => {
                              const label = `${s.city} - ${s.standName}`;
                              return (
                                <option key={`cb-${s.sequence}-${s.locationId}`} value={label}>
                                  {label}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <div className="min-w-0">
                          <label className="jt-form-label">
                            <MapPin className="h-3.5 w-3.5" /> {t('droppingPoints', 'Dropping Point')}
                          </label>
                          <select
                            value={droppingPoint}
                            onChange={(e) => setDroppingPoint(e.target.value)}
                            className="jt-form-input max-w-full"
                          >
                            {(droppingOptions.length ? droppingOptions : liveTrip.stops).map((s) => {
                              const label = `${s.city} - ${s.standName}`;
                              return (
                                <option key={`cd-${s.sequence}-${s.locationId}`} value={label}>
                                  {label}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <label className="jt-form-label">
                            <User className="h-3.5 w-3.5" /> {t('passengerName', 'Full Name')} *
                          </label>
                          <input
                            type="text"
                            required
                            value={passengerName}
                            onChange={(e) => setPassengerName(e.target.value)}
                            className="jt-form-input"
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="jt-form-label">
                            <Phone className="h-3.5 w-3.5" /> {t('passengerPhone', 'Mobile Number')} *
                          </label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            required
                            value={passengerPhone}
                            onChange={(e) => setPassengerPhone(e.target.value)}
                            placeholder="10-digit mobile number"
                            className="jt-form-input"
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="jt-form-label">
                            <Mail className="h-3.5 w-3.5" /> {t('passengerEmail', 'Email Address')}
                          </label>
                          <input
                            type="email"
                            value={passengerEmail}
                            onChange={(e) => setPassengerEmail(e.target.value)}
                            className="jt-form-input"
                          />
                        </div>
                        <div className="grid min-w-0 grid-cols-2 gap-3">
                          <div className="min-w-0">
                            <label className="jt-form-label">Age</label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={110}
                              value={passengerAge}
                              onChange={(e) => setPassengerAge(e.target.value)}
                              className="jt-form-input"
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="jt-form-label">Gender</label>
                            <select
                              value={passengerGender}
                              onChange={(e) => setPassengerGender(e.target.value)}
                              className="jt-form-input max-w-full"
                            >
                              <option value="Male">Male</option>
                              <option value="Female">Female</option>
                              <option value="Other">Other</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Promo Coupon Section */}
                  <div className="jt-panel">
                    <div className="jt-panel-head">
                      <h3><Tag className="h-4 w-4" /> Apply Promo Coupon</h3>
                      {appliedCoupon && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponInput('');
                            setCouponError('');
                          }}
                          className="text-[11px] font-bold text-[#FFC400] hover:underline"
                        >
                          Remove ({appliedCoupon.code})
                        </button>
                      )}
                    </div>
                    <div className="jt-panel-body space-y-2.5">
                      <div className="flex flex-col gap-2 min-[360px]:flex-row">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="Enter coupon code (e.g. YATRA10)"
                          className="jt-form-input min-w-0 flex-1 font-mono uppercase"
                        />
                        <button
                          type="button"
                          disabled={couponLoading}
                          onClick={() => handleApplyCoupon()}
                          className="jt-btn jt-btn-navy jt-btn-sm shrink-0 whitespace-nowrap"
                        >
                          {couponLoading ? 'Checking...' : 'Apply'}
                        </button>
                      </div>
                      {availableCoupons.length > 0 && !appliedCoupon && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {availableCoupons.map((cp) => (
                            <button
                              key={cp.code}
                              type="button"
                              onClick={() => handleApplyCoupon(cp.code)}
                              className="min-h-[36px] rounded-lg border border-blue-200 bg-[#f7faff] px-2.5 py-1 text-left text-xs text-slate-700 transition-colors hover:border-[#0756C9] hover:bg-blue-50"
                            >
                              <strong className="font-mono text-[#0756C9]">{cp.code}</strong> · {cp.description}
                            </button>
                          ))}
                        </div>
                      )}
                      {couponError && <p className="text-xs font-semibold text-red-700">{couponError}</p>}
                      {appliedCoupon && (
                        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                          Saved ₹{appliedCoupon.discountAmount.toLocaleString('en-IN')} with {appliedCoupon.code} ({appliedCoupon.description})
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Payment Method Section */}
                  <div className="jt-panel">
                    <div className="jt-panel-head">
                      <h3><CreditCard className="h-4 w-4" /> Select Payment Mode</h3>
                      <span className="text-[11px] font-semibold text-blue-100">100% Secure Payments</span>
                    </div>
                    <div className="jt-panel-body space-y-3">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {paymentMethodsStatus.razorpayEnabled && (
                          <button
                            type="button"
                            onClick={() => setPaymentMethod('upi')}
                            className={`jt-pay-option ${paymentMethod !== 'pay_at_boarding' && paymentMethod !== 'qr_code' ? 'is-selected' : ''}`}
                          >
                            <span className="jt-pay-radio" aria-hidden="true" />
                            <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#0756C9]" />
                            <span className="min-w-0">
                              <span className="block text-sm font-extrabold text-[#041D42]">
                                {t('payNowOnline', 'Pay Online (Razorpay)')}
                              </span>
                              <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                                UPI, Google Pay, PhonePe, Paytm, Cards, Net Banking
                              </span>
                            </span>
                          </button>
                        )}

                        {paymentMethodsStatus.qrEnabled &&
                          totalFare >= qrPayment.minAmount &&
                          (qrPayment.maxAmount === 0 || totalFare <= qrPayment.maxAmount) && (
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('qr_code')}
                              className={`jt-pay-option ${paymentMethod === 'qr_code' ? 'is-selected' : ''}`}
                            >
                              <span className="jt-pay-radio" aria-hidden="true" />
                              <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                              <span className="min-w-0">
                                <span className="block text-sm font-extrabold text-[#041D42]">Pay via QR Code</span>
                                <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                                  Scan merchant UPI QR, pay the exact fare &amp; submit UTR for admin verification
                                </span>
                              </span>
                            </button>
                          )}

                        {paymentMethodsStatus.payAtBoardingEnabled && (
                          <button
                            type="button"
                            onClick={() => setPaymentMethod('pay_at_boarding')}
                            className={`jt-pay-option ${paymentMethod === 'pay_at_boarding' ? 'is-selected' : ''}`}
                          >
                            <span className="jt-pay-radio" aria-hidden="true" />
                            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                            <span className="min-w-0">
                              <span className="block text-sm font-extrabold text-[#041D42]">
                                {t('payAtBoarding', 'Pay at Boarding / Cash')}
                              </span>
                              <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                                Reserve seat now and pay cash/UPI directly at boarding point
                              </span>
                            </span>
                          </button>
                        )}
                      </div>

                      {paymentMethod === 'qr_code' && (
                        <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                            <div className="mx-auto flex shrink-0 flex-col items-center gap-2 sm:mx-0">
                              <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-2 sm:h-40 sm:w-40">
                                {qrPayment.qrImageUrl || generatedQrUrl ? (
                                  <img
                                    src={resolveMediaUrl(qrPayment.qrImageUrl) || generatedQrUrl}
                                    alt="Merchant UPI QR Code"
                                    className="h-full w-full object-contain"
                                  />
                                ) : (
                                  <span className="text-xs text-slate-400">Loading QR...</span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDownloadQr()}
                                disabled={!qrPayment.qrImageUrl && !generatedQrUrl}
                                className="jt-btn jt-btn-outline jt-btn-sm !min-h-[34px] !px-3 !py-1 text-[11px] disabled:opacity-50"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download QR Code
                              </button>
                            </div>
                            <div className="min-w-0 flex-1 space-y-2 text-xs text-slate-700">
                              <div className="text-sm font-extrabold text-[#041D42]">
                                {qrPayment.displayName || settings.companyName}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="max-w-full break-all rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-900">
                                  {qrPayment.upiId}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(qrPayment.upiId);
                                    setCopiedUpi(true);
                                    setTimeout(() => setCopiedUpi(false), 2000);
                                  }}
                                  className="jt-btn jt-btn-outline jt-btn-sm !min-h-[32px] !px-2.5 !py-1 text-[11px]"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  {copiedUpi ? 'Copied' : 'Copy UPI ID'}
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-white px-3 py-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                  Exact Amount to Pay
                                </span>
                                <span className="font-mono text-lg font-extrabold text-emerald-800 tabular-nums">
                                  ₹{totalFare.toLocaleString('en-IN')}
                                </span>
                              </div>
                              <p className="leading-relaxed text-slate-600">
                                {qrPayment.instructions ||
                                  'Scan the QR code or pay to the UPI ID above, then enter your UTR / Transaction Reference ID.'}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="min-w-0">
                              <label className="jt-form-label">
                                UTR / Transaction Reference ID *
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={64}
                                value={utrReference}
                                onChange={(e) => setUtrReference(e.target.value)}
                                placeholder="e.g. 429812349012"
                                className="jt-form-input font-mono"
                              />
                            </div>
                            <div className="min-w-0">
                              <label className="jt-form-label">
                                Payment Screenshot (optional)
                              </label>
                              <label className="jt-form-input flex cursor-pointer items-center justify-center gap-2 border-dashed text-center text-xs font-semibold text-slate-700 hover:border-[#0756C9]">
                                <Upload className="h-4 w-4 shrink-0 text-[#0756C9]" />
                                <span>
                                  {uploadingProof
                                    ? 'Uploading...'
                                    : paymentScreenshotUrl
                                    ? 'Proof Uploaded ✓'
                                    : 'Upload Payment Proof'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  onChange={handleScreenshotUpload}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>

                          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium leading-relaxed text-amber-950">
                            <strong>Booking confirmation is pending admin verification.</strong> Submitting a UTR or
                            screenshot never auto-confirms your booking. Seats are held for only 10 minutes from
                            submission; an authorized admin must verify your UTR before the booking becomes Confirmed
                            &amp; Paid. Payment screenshot upload is optional.
                          </div>
                        </div>
                      )}

                      {/* Pre-Payment Fare & Policy Disclosure Box */}
                      <div className="jt-policy-box space-y-2">
                        <div className="flex items-center gap-1.5 font-extrabold text-[#041D42]">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0756C9]" />
                          Pre-Payment Fare &amp; Cancellation Summary (INR)
                        </div>
                        <ul className="list-disc space-y-1 pl-4 leading-relaxed text-slate-600">
                          <li>
                            <strong>Exact Total Payable:</strong> ₹{totalFare.toLocaleString('en-IN')} (zero hidden fees added after checkout).
                          </li>
                          <li>
                            <strong>Cancellation Rule:</strong> Cancelling a paid online ticket up to the journey date refunds <strong>90%</strong> of net fare paid (10% deduction). <strong>100% refund</strong> if the bus operator cancels.
                          </li>
                          <li>
                            <strong>Key Limits:</strong> Partial seat cancellation and self-service online rescheduling are not supported. Carry original Govt Photo ID at boarding.
                          </li>
                        </ul>

                        <label className="flex cursor-pointer select-none items-start gap-2.5 border-t border-blue-200/70 pt-2.5">
                          <input
                            type="checkbox"
                            checked={policyConsentAccepted}
                            onChange={(e) => setPolicyConsentAccepted(e.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-400 text-[#0756C9] focus:ring-[#0756C9]"
                          />
                          <span className="text-xs leading-snug text-slate-800 sm:text-[13px]">
                            I confirm I have read and accept the{' '}
                            <button
                              type="button"
                              onClick={(ev) => { ev.preventDefault(); setPreviewPolicySlug('terms'); }}
                              className="font-bold text-[#0756C9] underline hover:text-[#041D42]"
                            >
                              Terms &amp; Conditions
                            </button>
                            ,{' '}
                            <button
                              type="button"
                              onClick={(ev) => { ev.preventDefault(); setPreviewPolicySlug('privacy'); }}
                              className="font-bold text-[#0756C9] underline hover:text-[#041D42]"
                            >
                              Privacy Policy
                            </button>
                            ,{' '}
                            <button
                              type="button"
                              onClick={(ev) => { ev.preventDefault(); setPreviewPolicySlug('cancellation'); }}
                              className="font-bold text-[#0756C9] underline hover:text-[#041D42]"
                            >
                              Cancellation Policy
                            </button>
                            , and{' '}
                            <button
                              type="button"
                              onClick={(ev) => { ev.preventDefault(); setPreviewPolicySlug('refund'); }}
                              className="font-bold text-[#0756C9] underline hover:text-[#041D42]"
                            >
                              Refund Policy
                            </button>
                            .
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Trip & Fare Summary */}
                <aside className="min-w-0">
                  <div className="jt-summary">
                    <div className="jt-panel-head">
                      <h3><Ticket className="h-4 w-4" /> Fare Summary</h3>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#0756C9]">
                        {selectedSeats.length} {selectedSeats.length === 1 ? 'Seat' : 'Seats'}
                      </span>
                    </div>
                    <div className="jt-panel-body space-y-3.5">
                      <div className="rounded-xl border border-[#d5e2f4] bg-[#f7faff] p-3">
                        <div className="font-display text-sm font-extrabold text-[#041D42]">{liveTrip.busName}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#062B63]">
                          {liveTrip.originCity} <ArrowRight className="h-3 w-3 text-[#0756C9]" /> {liveTrip.destinationCity}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" /> {liveTrip.journeyDate}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {liveTrip.departureTime}</span>
                        </div>
                      </div>

                      <div>
                        <div className="jt-label">Selected Seats</div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedSeats.map((seat) => (
                            <span key={seat} className="jt-badge jt-badge-blue font-mono">{seat}</span>
                          ))}
                        </div>
                      </div>

                      <div className="jt-summary-list border-t border-slate-100 pt-3">
                        <div className="jt-summary-row">
                          <span>Base fare ({selectedSeats.length} {selectedSeats.length === 1 ? 'seat' : 'seats'})</span>
                          <strong>₹{subtotalFare.toLocaleString('en-IN')}</strong>
                        </div>
                        {discountAmount > 0 && (
                          <div className="jt-summary-row">
                            <span>Promo discount {appliedCoupon ? `(${appliedCoupon.code})` : ''}</span>
                            <strong className="!text-emerald-600">-₹{discountAmount.toLocaleString('en-IN')}</strong>
                          </div>
                        )}
                        <div className="jt-summary-row">
                          <span>Payment method</span>
                          <strong>
                            {paymentMethod === 'pay_at_boarding'
                              ? 'Pay at Boarding'
                              : paymentMethod === 'qr_code'
                              ? 'Pay via QR Code'
                              : 'Online (Razorpay)'}
                          </strong>
                        </div>
                      </div>

                      <div className="jt-summary-total">
                        <span className="jt-summary-total-label">{t('totalFare', 'Total Payable')}</span>
                        <span className="jt-summary-total-value tabular-nums">₹{totalFare.toLocaleString('en-IN')}</span>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || uploadingProof || !policyConsentAccepted}
                        className="jt-btn jt-btn-yellow jt-btn-block min-h-[50px]"
                      >
                        {submitting
                          ? 'Processing...'
                          : paymentMethod === 'pay_at_boarding'
                          ? t('confirmBooking', 'Confirm & Generate Ticket')
                          : paymentMethod === 'qr_code'
                          ? 'Submit Payment'
                          : 'Proceed to Secure Payment'}
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <div className="jt-summary-secure">
                        <strong><ShieldCheck className="mr-1 inline h-3.5 w-3.5" /> Safe &amp; Secure Booking</strong>
                        Your payment is processed over an encrypted connection. Tickets are issued instantly after verification.
                      </div>
                    </div>
                  </div>
                </aside>
              </form>
            </div>
          )}

          {step === 'razorpay' && orderInfo && (
            <div className="jt-panel mx-auto max-w-lg">
              <div className="jt-panel-head">
                <h3><ShieldCheck className="h-4 w-4" /> Razorpay Secure Checkout</h3>
                <div className="text-right">
                  <div className="font-mono text-lg font-extrabold text-white tabular-nums">
                    ₹{orderInfo.amount.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] font-semibold text-blue-100">INR</div>
                </div>
              </div>
              <div className="jt-panel-body space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d5e2f4] bg-[#f7faff] p-3">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#041D42]">{settings.companyName}</div>
                    <div className="mt-0.5 break-all font-mono text-[11px] text-slate-500">Order: {orderInfo.orderId}</div>
                  </div>
                  <span className="jt-badge jt-badge-blue"><ShieldCheck className="h-3 w-3" /> Encrypted</span>
                </div>

                {!integrations.razorpayLiveConfigured && (
                  <div className="space-y-2">
                    <div className="jt-label">Choose Sandbox Payment Method (simulation)</div>
                    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setOnlineRail('upi')}
                        className={`jt-pay-option !min-h-[48px] !p-3 ${onlineRail === 'upi' ? 'is-selected' : ''}`}
                      >
                        <span className="jt-pay-radio" aria-hidden="true" />
                        <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#0756C9]" />
                        <span className="text-xs font-bold text-[#041D42]">UPI / QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlineRail('card')}
                        className={`jt-pay-option !min-h-[48px] !p-3 ${onlineRail === 'card' ? 'is-selected' : ''}`}
                      >
                        <span className="jt-pay-radio" aria-hidden="true" />
                        <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#0756C9]" />
                        <span className="text-xs font-bold text-[#041D42]">Debit / Credit Card</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlineRail('netbanking')}
                        className={`jt-pay-option !min-h-[48px] !p-3 ${onlineRail === 'netbanking' ? 'is-selected' : ''}`}
                      >
                        <span className="jt-pay-radio" aria-hidden="true" />
                        <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0756C9]" />
                        <span className="text-xs font-bold text-[#041D42]">Net Banking</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlineRail('wallet')}
                        className={`jt-pay-option !min-h-[48px] !p-3 ${onlineRail === 'wallet' ? 'is-selected' : ''}`}
                      >
                        <span className="jt-pay-radio" aria-hidden="true" />
                        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span className="text-xs font-bold text-[#041D42]">Wallets</span>
                      </button>
                    </div>
                  </div>
                )}

                {onlineRail === 'upi' && (
                  <div className="rounded-xl border border-slate-200 bg-[#f7faff] p-3">
                    <div className="jt-label">Select UPI App</div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(['Google Pay', 'PhonePe', 'Paytm', 'UPI ID'] as const).map((app) => (
                        <button
                          key={app}
                          type="button"
                          onClick={() => setUpiApp(app)}
                          className={`jt-filter-btn justify-center !min-h-[42px] ${upiApp === app ? 'is-active' : ''}`}
                        >
                          {app}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="jt-policy-box">
                  {integrations.razorpayLiveConfigured
                    ? "Secure checkout opens Razorpay's payment window. Choose UPI, Cards, NetBanking, or Wallets there. Payment is verified on the server before your booking is confirmed."
                    : 'Local sandbox simulation only — no real money is charged. Live checkout requires Razorpay live credentials, a dedicated webhook secret, and deployment approval.'}
                </div>
                {onlinePaymentResult && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                    A payment response was received for {onlinePaymentResult.paymentId}. Do not pay again; use “Retry Booking Confirmation” to verify and create the booking.
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center">
                  {!onlinePaymentResult && (
                    <button
                      type="button"
                      onClick={() => {
                        setOnlinePaymentResult(null);
                        setPaymentIssue(null);
                        setStatusMessage('');
                        setError('Payment cancelled. Your selected seats remain temporarily held so you can retry or pay at boarding.');
                        setStep('checkout');
                      }}
                      className="jt-btn jt-btn-outline"
                    >
                      Cancel / Back
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCompleteRazorpayPayment()}
                    className="jt-btn jt-btn-yellow min-h-[48px] flex-1"
                  >
                    {submitting
                      ? 'Verifying Payment...'
                      : onlinePaymentResult
                      ? 'Retry Booking Confirmation'
                      : integrations.razorpayLiveConfigured
                      ? `Pay ₹${orderInfo.amount.toLocaleString('en-IN')} securely with Razorpay`
                      : `Simulate Sandbox Payment ₹${orderInfo.amount.toLocaleString('en-IN')}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'confirmed' && confirmedBooking && (
            <div id="confirmed-ticket-section" className="mx-auto max-w-4xl space-y-4 scroll-mt-24">
              {confirmedBooking.bookingStatus === 'payment_pending' ? (
                <div className="jt-policy-box flex items-start gap-3 !border-amber-200 !bg-amber-50 !text-amber-900">
                  <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
                  <div>
                    <div className="font-extrabold">Seats Reserved — Booking Confirmation Pending Admin Verification</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-amber-800">
                      Booking confirmation is pending admin verification. UTR {confirmedBooking.utrReference} has been
                      logged. Seats are held for 10 minutes
                      {confirmedBooking.qrHoldExpiresAt && Number.isFinite(Date.parse(confirmedBooking.qrHoldExpiresAt))
                        ? ` (hold expires at ${new Date(confirmedBooking.qrHoldExpiresAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })})`
                        : ''}
                      . Once an authorized admin verifies the transfer, your ticket status will update to Confirmed &amp;
                      Paid; if it is not approved before the hold expires, the booking is cancelled and seats are
                      released.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 shadow-sm">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-emerald-600 shadow-sm">
                    <CheckCircle2 className="h-6 w-6" />
                  </span>
                  <div>
                    <div className="font-display text-base font-extrabold">{t('bookingConfirmed', 'Booking Confirmed!')}</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-emerald-800">
                      {integrations.smsConfigured
                        ? 'Confirmation notification & e-ticket generated! Present this QR code or downloaded PDF at boarding.'
                        : 'E-ticket generated & saved inside My Bookings! Present this QR code or downloaded PDF at boarding.'}
                    </div>
                  </div>
                </div>
              )}
              <TicketCard booking={confirmedBooking} />
            </div>
          )}

          {/* Inline Policy Quick-Reader Drawer/Modal (preserves locked seats & form inputs) */}
          {previewPolicySlug && (() => {
            const pDoc = legalDocs.find((d) => d.slug === previewPolicySlug);
            return (
              <div className="jt-modal-backdrop">
                <div className="jt-auth-modal jt-policy-modal">
                  <div className="jt-auth-banner flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-[#FFC400]" />
                      <h3 className="truncate font-display text-base font-extrabold text-white">
                        {pDoc?.title || previewPolicySlug}
                      </h3>
                      {pDoc && (
                        <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white">
                          v{pDoc.versionNumber}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewPolicySlug(null)}
                      aria-label="Close policy preview"
                      className="jt-modal-close shrink-0"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="jt-auth-body overflow-y-auto">
                    {pDoc ? (
                      <PolicyRichContent content={interpolatePolicyText(pDoc.content, settings)} />
                    ) : (
                      <p className="text-sm text-slate-600">
                        This policy is currently being updated. Contact {settings.supportPhone} or{' '}
                        {settings.supportEmail} for assistance.
                      </p>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 border-t border-slate-200 bg-[#f7faff] px-5 py-3">
                    <button
                      type="button"
                      onClick={() => setPreviewPolicySlug(null)}
                      className="jt-btn jt-btn-yellow jt-btn-sm"
                    >
                      Return to Checkout
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* MOBILE BOTTOM SHEET (Docked on <lg when step === 'details') */}
        {step === 'details' && (
          <div className="jt-docked-bar lg:hidden">
            {/* Drag Handle + Toggle Coach Details Drawer */}
            <button
              type="button"
              onClick={() => setSheetExpanded((v) => !v)}
              aria-expanded={sheetExpanded}
              className="flex w-full items-center justify-between gap-2.5 px-3.5 pt-2 pb-1.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-slate-300" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-slate-900">{liveTrip.busName}</span>
                      {liveTrip.rating !== null && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
                          <Star className="h-2.5 w-2.5 fill-current" />
                          {liveTrip.rating.toFixed(1)} ({liveTrip.reviewCount})
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-600 tabular-nums">
                      {liveTrip.departureTime} → {liveTrip.arrivalTime} · {liveTrip.durationText}
                      {liveTrip.onTimeGuarantee ? ' · On-Time' : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {photos.slice(0, 2).map((p, i) => (
                      <img
                        key={`thumb-${i}`}
                        src={p}
                        alt=""
                        loading="lazy"
                        className={`h-10 w-11 sm:w-12 rounded-md border border-slate-200 object-cover ${
                          i === 1 ? 'hidden min-[380px]:block' : ''
                        }`}
                      />
                    ))}
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                      {sheetExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                    </span>
                  </div>
                </div>
              </div>
            </button>

            {/* Expandable Coach Details Drawer inside Mobile Bottom Sheet */}
            {sheetExpanded && (
              <div className="max-h-[46dvh] overflow-y-auto border-t border-slate-100 bg-[#f7faff] px-3.5 py-3">
                {renderCoachDetailsContent()}
              </div>
            )}

            {/* Selected Seats + Total Fare + Continue CTA */}
            <div className="flex items-center justify-between gap-2.5 rounded-xl bg-[#062B63] px-3.5 py-3 text-white">
              <div className="min-w-0">
                <div className="truncate text-[11px] font-medium text-slate-300">
                  {selectedSeatsSummary.length > 0
                    ? selectedSeatsSummary.join(' · ')
                    : 'Tap any available berth or seat above'}
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-xl font-extrabold tabular-nums">
                    ₹{totalFare.toLocaleString('en-IN')}
                  </span>
                  {selectedSeats.length > 0 && (
                    <span className="text-[11px] text-slate-300">
                      ({selectedSeats.length} {selectedSeats.length === 1 ? 'seat' : 'seats'})
                    </span>
                  )}
                  {liveTrip.onTimeGuarantee && (
                    <span className="hidden xs:inline-flex items-center gap-0.5 text-[11px] text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleProceedToBook}
                className="jt-btn jt-btn-yellow min-h-[48px] shrink-0 px-5 sm:px-6"
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* Booking Success Popup — shown only after backend confirms the booking */}
        {successVisible && confirmedBooking && confirmedBooking.bookingStatus === 'confirmed' && (
          <div
            className="jt-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-success-title"
          >
            <div className="jt-auth-modal jt-success-modal">
              <div className="jt-auth-banner">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100">
                  <CheckCircle2 className="h-6 w-6 text-emerald-700" />
                </div>
                <div>
                  <h3 id="booking-success-title" className="font-display text-xl font-extrabold text-white">
                    Booking Confirmed Successfully
                  </h3>
                  <p className="mt-1 text-sm text-blue-100">
                    {confirmedBooking.paymentStatus === 'paid'
                      ? 'Your payment was verified by the server and your booking is confirmed.'
                      : 'Your booking is confirmed by the server. Payment status is shown below.'}
                  </p>
                </div>
              </div>
              </div>
              <div className="jt-auth-body">
              <div className="grid grid-cols-1 gap-x-5 gap-y-3 rounded-xl border border-slate-200 bg-[#f7faff] p-3.5 text-sm sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Booking ID / PNR</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-slate-900">{confirmedBooking.bookingCode}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payment amount &amp; status</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-slate-900">
                    ₹{confirmedBooking.totalFare.toLocaleString('en-IN')}{' '}
                    <span className="font-sans text-xs font-semibold text-slate-600">
                      ({confirmedBooking.paymentStatus === 'paid'
                        ? 'Paid'
                        : confirmedBooking.paymentMethod === 'pay_at_boarding'
                        ? 'Pending — Pay at Boarding'
                        : confirmedBooking.paymentStatus.replace(/_/g, ' ')})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Passenger details</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{confirmedBooking.passengerName}</div>
                  <div className="font-mono text-xs text-slate-600">{confirmedBooking.passengerPhone}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Bus name &amp; number</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{confirmedBooking.tripSnapshot.busName}</div>
                  <div className="font-mono text-xs text-slate-600">
                    {confirmedBooking.tripSnapshot.registrationNumber} · {confirmedBooking.tripSnapshot.busType}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Travel date &amp; time</div>
                  <div className="mt-0.5 font-mono font-semibold text-slate-900">
                    {confirmedBooking.tripSnapshot.journeyDate} · {confirmedBooking.tripSnapshot.departureTime}
                  </div>
                  <div className="text-xs text-slate-600">
                    {confirmedBooking.tripSnapshot.originCity} → {confirmedBooking.tripSnapshot.destinationCity}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Seat numbers</div>
                  <div className="mt-0.5 font-mono text-base font-bold text-blue-800">
                    {confirmedBooking.seatNumbers.join(', ')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Boarding point</div>
                  <div className="mt-0.5 font-medium text-slate-900">{confirmedBooking.boardingPoint}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Dropping point</div>
                  <div className="mt-0.5 font-medium text-slate-900">{confirmedBooking.droppingPoint}</div>
                </div>
                {(confirmedBooking.razorpayPaymentId || confirmedBooking.utrReference) && (
                  <div className="sm:col-span-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payment reference</div>
                    <div className="mt-0.5 break-all font-mono text-xs text-slate-700">
                      {confirmedBooking.razorpayPaymentId || confirmedBooking.utrReference}
                    </div>
                  </div>
                )}
              </div>

              {ticketActionError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                  {ticketActionError}
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={handleViewTicket}
                  className="jt-btn jt-btn-yellow min-h-[46px] w-full"
                >
                  <Ticket className="h-4 w-4" />
                  View My Ticket
                </button>
                <button
                  type="button"
                  disabled={ticketDownloading}
                  onClick={() => void handleSuccessDownloadPdf()}
                  className="jt-btn jt-btn-outline min-h-[46px] w-full"
                >
                  <Download className="h-4 w-4" />
                  {ticketDownloading ? 'Preparing PDF...' : 'Download Ticket PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="jt-btn jt-btn-outline min-h-[46px] w-full"
                >
                  <Printer className="h-4 w-4" />
                  Print Ticket
                </button>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setSuccessVisible(false);
                    if (onNavigateToBookings) onNavigateToBookings();
                    else onClose();
                  }}
                  className="jt-btn jt-btn-soft min-h-[44px] w-full"
                >
                  Go to My Bookings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSuccessVisible(false);
                    if (onReturnHome) onReturnHome();
                    else onClose();
                  }}
                  className="jt-btn jt-btn-outline min-h-[44px] w-full"
                >
                  <Bus className="h-4 w-4" />
                  Return to Home
                </button>
              </div>
              </div>
            </div>
          </div>
        )}

        {/* Payment Failed / Payment Verification Pending Popup */}
        {paymentIssue && (
          <div
            className="jt-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-issue-title"
          >
            <div className="jt-auth-modal">
              <div className="jt-auth-banner">
              <div className="flex items-start gap-3">
                {paymentIssue.kind === 'failed' ? (
                  <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-red-600" />
                ) : (
                  <Clock className="mt-0.5 h-7 w-7 shrink-0 text-amber-600" />
                )}
                <div>
                  <h3 id="payment-issue-title" className="font-display text-xl font-extrabold text-white">
                    {paymentIssue.kind === 'failed' ? 'Payment Failed' : 'Payment Verification Pending'}
                  </h3>
                  <p className="mt-1 text-sm text-blue-100">
                    {paymentIssue.kind === 'failed'
                      ? 'The payment was not completed and no booking confirmation was issued.'
                      : 'We have not yet confirmed this payment or created a booking. Do not pay again — verify the status first.'}
                  </p>
                </div>
              </div>
              </div>
              <div className="jt-auth-body">
              <div className="rounded-xl border border-slate-200 bg-[#f7faff] p-3.5 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">Reason:</span>{' '}
                  <span className="text-slate-700">{paymentIssue.reason}</span>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-slate-500">Booking / order reference</span>
                    <div className="mt-0.5 break-all font-mono text-slate-900">
                      {paymentIssue.orderId || orderInfo?.orderId || 'Not available yet'}
                    </div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-slate-500">Payment reference</span>
                    <div className="mt-0.5 break-all font-mono text-slate-900">
                      {paymentIssue.paymentId || onlinePaymentResult?.paymentId || 'Not provided'}
                    </div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-slate-500">Payment status</span>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {paymentIssue.paymentStatus || (paymentIssue.kind === 'failed' ? 'Failed' : 'Verification pending')}
                    </div>
                  </div>
                  <div>
                    <span className="font-semibold uppercase tracking-wide text-slate-500">Seat status</span>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {paymentIssue.kind === 'failed'
                        ? 'Not booked — temporarily held by your seat lock until it expires'
                        : 'Not booked yet — temporarily held by your seat lock while verification is pending'}
                    </div>
                  </div>
                </div>
              </div>

              {statusMessage && (
                <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900" role="status">
                  {statusMessage}
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {paymentIssue.kind === 'failed' ? (
                  <button
                    type="button"
                    disabled={submitting || !orderInfo}
                    onClick={() => void handleRetryFailedPayment()}
                    className="jt-btn jt-btn-yellow min-h-[46px] w-full"
                  >
                    <RefreshCw className="h-4 w-4" />
                    {submitting ? 'Retrying...' : 'Retry Payment'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting || statusChecking}
                    onClick={() => void handleRetryFailedPayment()}
                    className="jt-btn jt-btn-yellow min-h-[46px] w-full"
                  >
                    <RefreshCw className="h-4 w-4" />
                    {submitting
                      ? 'Verifying...'
                      : onlinePaymentResult
                      ? 'Retry Booking Confirmation'
                      : 'Retry Payment'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={statusChecking}
                  onClick={() => void handleCheckPaymentStatus()}
                  className="jt-btn jt-btn-outline min-h-[46px] w-full"
                >
                  <Clock className="h-4 w-4" />
                  {statusChecking ? 'Checking Status...' : 'Check Payment Status'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentIssue(null);
                    setStatusMessage('');
                    if (paymentIssue.kind === 'failed') setStep('checkout');
                  }}
                  className="jt-btn jt-btn-outline min-h-[44px] w-full"
                >
                  Return to Booking
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentIssue(null);
                    if (onNavigateToBookings) onNavigateToBookings();
                    else onClose();
                  }}
                  className="jt-btn jt-btn-outline min-h-[44px] w-full"
                >
                  Go to My Bookings
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPaymentIssue(null);
                  onOpenDirectSupport(liveTrip);
                }}
                className="jt-btn jt-btn-soft mt-2 min-h-[44px] w-full"
              >
                <Headphones className="h-4 w-4" />
                Contact Support
              </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
