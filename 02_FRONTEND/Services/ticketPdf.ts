import type { BookingItem } from './types.ts';

export async function generateQrDataUrl(booking: BookingItem): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const payload = JSON.stringify({
    bookingCode: booking.bookingCode,
    passenger: booking.passengerName,
    phone: booking.passengerPhone,
    bus: booking.tripSnapshot.registrationNumber,
    date: booking.tripSnapshot.journeyDate,
    seats: booking.seatNumbers,
    status: booking.bookingStatus,
    payment: booking.paymentStatus,
  });
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

export async function generateUpiQrDataUrl(
  upiId: string,
  displayName: string,
  amount: number,
  note = 'Jharkhand Tourist Bus Ticket'
): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: displayName.trim() || 'Jharkhand Tourist',
    am: String(Math.max(1, Math.round(amount))),
    cu: 'INR',
    tn: note,
  });
  return QRCode.toDataURL(`upi://pay?${params.toString()}`, {
    width: 260,
    margin: 2,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

export async function downloadTicketPdf(booking: BookingItem, brandName: string): Promise<void> {
  const [{ jsPDF }, qrDataUrl] = await Promise.all([
    import('jspdf'),
    generateQrDataUrl(booking),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const snap = booking.tripSnapshot;

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(brandName || 'Jharkhand Tourist', 40, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('ALL INDIA E-TICKET & BOARDING PASS', 40, 64);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(`BOOKING ID: ${booking.bookingCode}`, 360, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`STATUS: ${booking.bookingStatus.toUpperCase()}`, 360, 64);

  // Journey Route Box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 114, 515, 90, 6, 6, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(9);
  doc.text('FROM', 58, 136);
  doc.text('TO', 280, 136);
  doc.text('JOURNEY DATE', 435, 136);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(snap.originCity || '-', 58, 158);
  doc.text(snap.destinationCity || '-', 280, 158);
  doc.text(snap.journeyDate || '-', 435, 158);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Boarding: ${booking.boardingPoint}`, 58, 184);
  doc.text(`Dropping: ${booking.droppingPoint}`, 280, 184);

  // QR Code
  doc.addImage(qrDataUrl, 'PNG', 430, 226, 120, 120);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan at boarding gate', 447, 358);

  // Passenger & Bus Details
  let y = 236;
  const line = (label: string, value: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 40, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(value, 175, y);
    y += 24;
  };

  line('Passenger Name', booking.passengerName);
  line('Mobile Number', booking.passengerPhone);
  line('Seat Numbers', booking.seatNumbers.join(', '));
  line('Bus Name', snap.busName || '-');
  line('Registration No.', snap.registrationNumber || '-');
  line('Bus Category', snap.busType || '-');
  line('Departure Time', snap.departureTime || '-');
  line('Arrival Time', snap.arrivalTime || '-');
  line('Total Fare', `INR ${booking.totalFare.toLocaleString('en-IN')}`);
  line('Payment Method', booking.paymentMethod.toUpperCase());
  line('Payment Status', booking.paymentStatus.toUpperCase());

  // Footer note
  doc.setDrawColor(226, 232, 240);
  doc.line(40, 540, 555, 540);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Please arrive at your boarding point 20 minutes prior to departure with valid government ID.', 40, 562);
  doc.text(`Operator Helpline: ${snap.contactPhone || '+91 98765 43210'} · Channel: ${booking.channel.toUpperCase()}`, 40, 578);

  doc.save(`Ticket_${booking.bookingCode}.pdf`);
}
