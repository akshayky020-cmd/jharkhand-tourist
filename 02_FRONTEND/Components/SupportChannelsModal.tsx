import React, { useState } from 'react';
import { X, MessageCircle, PhoneCall, Mail, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../Services/api.ts';
import { useApp } from '../Context/AppContext.tsx';
import type { BookingChannel, TripSearchResult } from '../Services/types.ts';

interface SupportChannelsModalProps {
  open: boolean;
  onClose: () => void;
  initialChannel?: BookingChannel;
  selectedTrip?: TripSearchResult | null;
}

export const SupportChannelsModal: React.FC<SupportChannelsModalProps> = ({
  open,
  onClose,
  initialChannel = 'whatsapp',
  selectedTrip,
}) => {
  const { settings, user } = useApp();
  const [channel, setChannel] = useState<BookingChannel>(initialChannel);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [subject, setSubject] = useState(
    selectedTrip
      ? `Booking Request: ${selectedTrip.originCity} to ${selectedTrip.destinationCity} (${selectedTrip.journeyDate})`
      : 'Bus Booking / Travel Inquiry'
  );
  const [message, setMessage] = useState(
    selectedTrip
      ? `Hello ${settings.companyName}, I would like to book seats on ${selectedTrip.busName} (${selectedTrip.registrationNumber}) departing ${selectedTrip.journeyDate} at ${selectedTrip.departureTime}.`
      : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<number | null>(null);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setChannel(initialChannel);
      setSubmittedId(null);
      setError('');
      if (user) {
        setName((prev) => prev || user.name);
        setPhone((prev) => prev || (user.phone.startsWith('G') ? '' : user.phone));
        setEmail((prev) => prev || user.email);
      }
      setSubject(
        selectedTrip
          ? `Booking Request: ${selectedTrip.originCity} to ${selectedTrip.destinationCity} (${selectedTrip.journeyDate})`
          : 'Bus Booking / Travel Inquiry'
      );
      setMessage(
        selectedTrip
          ? `Hello ${settings.companyName}, I would like to book seats on ${selectedTrip.busName} (${selectedTrip.registrationNumber}) departing ${selectedTrip.journeyDate} at ${selectedTrip.departureTime}.`
          : ''
      );
    }
  }, [open, initialChannel, selectedTrip, settings.companyName, user]);

  if (!open) return null;

  const waHref = `https://wa.me/${settings.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(
    message || `Hello ${settings.companyName}, I need assistance with booking a bus ticket.`
  )}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; ticketId: number }>('/api/support', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email, channel, subject, message }),
      });
      setSubmittedId(res.ticketId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="jt-modal-backdrop" role="dialog" aria-modal="true">
      <div className="jt-auth-modal jt-support-modal">
        <div className="jt-auth-banner">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="jt-brand-mark !h-10 !w-10 !flex-[0_0_40px]">
                <MessageCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <span className="jt-kicker !text-[#FFC400]">We're Here To Help</span>
                <h2 className="mt-1">Direct Booking &amp; Support Desk</h2>
                <p>Reach {settings.companyName} directly via WhatsApp, phone call, or email.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close support dialog"
              className="jt-modal-close shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="jt-auth-body">
          <div className="grid gap-2 sm:grid-cols-3">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="jt-btn jt-btn-outline jt-btn-sm w-full"
            >
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              Open WhatsApp
            </a>
            <a
              href={`tel:${settings.supportPhone.replace(/\s+/g, '')}`}
              className="jt-btn jt-btn-outline jt-btn-sm w-full"
            >
              <PhoneCall className="h-4 w-4 text-[#0756C9]" />
              {settings.supportPhone}
            </a>
            <a
              href={`mailto:${settings.supportEmail}?subject=${encodeURIComponent(subject)}`}
              className="jt-btn jt-btn-outline jt-btn-sm w-full"
            >
              <Mail className="h-4 w-4 text-amber-600" />
              Email Desk
            </a>
          </div>

          {submittedId ? (
            <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
              <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-white text-emerald-600 shadow-sm">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <h3 className="mt-3 font-display text-lg font-extrabold text-[#041D42]">Request Logged (#{submittedId})</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Our operator team has received your {channel} request and will confirm your seats shortly.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="jt-btn jt-btn-yellow mt-4"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 min-[390px]:grid-cols-3">
                {(['whatsapp', 'phone', 'email'] as BookingChannel[]).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannel(ch)}
                    className={`jt-filter-btn justify-center capitalize ${channel === ch ? 'is-active' : ''}`}
                  >
                    {ch} Request
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="jt-form-label">Passenger Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="jt-field"
                  />
                </div>
                <div>
                  <label className="jt-form-label">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="jt-field"
                  />
                </div>
              </div>

              <div>
                <label className="jt-form-label">Email (optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="jt-field"
                />
              </div>

              <div>
                <label className="jt-form-label">Subject</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="jt-field"
                />
              </div>

              <div>
                <label className="jt-form-label">Journey / Seat Details</label>
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Mention origin, destination, travel date, and number of seats..."
                  className="jt-field"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="jt-btn jt-btn-yellow jt-btn-block min-h-[48px]"
              >
                {submitting ? 'Submitting Request...' : 'Log Inquiry with Operator Desk'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
