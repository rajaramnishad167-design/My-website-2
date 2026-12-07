import type { PaymentRecord } from '../types/studio.ts';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Generates and downloads an official Royal Dark Blue & Gold Payment Receipt PNG.
 */
export async function downloadPaymentReceiptPng(payment: PaymentRecord): Promise<void> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const W = 1000;
  const H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Royal midnight blue background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0D1B35');
  bg.addColorStop(0.55, '#081224');
  bg.addColorStop(1, '#050B16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Double gold frame
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 24);
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.7)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawRoundedRect(ctx, 50, 50, W - 100, H - 100, 18);
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header band
  drawRoundedRect(ctx, 84, 88, W - 168, 178, 18);
  ctx.fillStyle = '#101E3A';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('OFFICIAL SUBSCRIPTION RECEIPT', 124, 138);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('RK STUDIO', 124, 198);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '400 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Wedding Album Platform · WhatsApp: +91 62657 30692', 124, 232);

  // Status badge on right of header
  const isVerified = payment.status === 'verified';
  const badgeText = isVerified
    ? 'VERIFIED PAID'
    : payment.status === 'pending_verification'
      ? 'PENDING CHECK'
      : payment.status.toUpperCase();
  drawRoundedRect(ctx, W - 306, 136, 186, 46, 10);
  ctx.fillStyle = isVerified ? 'rgba(16, 185, 129, 0.18)' : 'rgba(214, 178, 108, 0.18)';
  ctx.fill();
  ctx.strokeStyle = isVerified ? 'rgba(52, 211, 153, 0.7)' : 'rgba(214, 178, 108, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = isVerified ? '#6EE7B7' : '#FBE6B2';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(badgeText, W - 213, 165);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#DCE2EE';
  ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(payment.receiptNumber || payment.orderId, W - 120, 218);

  // Amount highlight panel
  drawRoundedRect(ctx, 84, 298, W - 168, 146, 18);
  const amtGrad = ctx.createLinearGradient(84, 298, W - 84, 444);
  amtGrad.addColorStop(0, '#16274B');
  amtGrad.addColorStop(1, '#101E3A');
  ctx.fillStyle = amtGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9EB0CE';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('कुल भुगतान राशि (Amount Paid)', 124, 344);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 58px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`₹${payment.amountInr.toLocaleString('en-IN')}`, 124, 410);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(payment.planName, W - 124, 366);
  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`वैधता: ${payment.durationDays} दिन (INR)`, W - 124, 404);

  // Details table
  const methodLabel =
    payment.method === 'qr'
      ? 'UPI QR Code'
      : payment.method === 'upi'
        ? 'UPI Payment'
        : payment.method === 'razorpay'
          ? 'Online Gateway (Razorpay)'
          : 'Admin Manual Activation';

  const rows: Array<[string, string]> = [
    ['Receipt Number', payment.receiptNumber || 'Pending Verification'],
    ['Order ID', payment.orderId],
    ['Studio Name', payment.studioName],
    ['Owner Name', payment.ownerName],
    ['Registered Email', payment.userEmail],
    ['Mobile Number', payment.userMobile],
    ['Payment Method', methodLabel],
    ['UTR / Gateway Ref', payment.utrNumber || payment.gatewayPaymentId || '—'],
    ['Verified Date', formatDate(payment.verifiedAt || payment.submittedAt || payment.createdAt)],
    ['Subscription Start', formatDate(payment.subscriptionStartDate)],
    ['Subscription Expiry', formatDate(payment.subscriptionExpiryDate)],
  ];

  drawRoundedRect(ctx, 84, 476, W - 168, rows.length * 56 + 34, 18);
  ctx.fillStyle = '#0D1930';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  rows.forEach(([label, value], i) => {
    const y = 524 + i * 56;
    if (i > 0) {
      ctx.fillStyle = 'rgba(214, 178, 108, 0.12)';
      ctx.fillRect(116, y - 34, W - 232, 1);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9EB0CE';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 124, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F4F1EA';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    const safeVal = value.length > 42 ? `${value.slice(0, 39)}...` : value;
    ctx.fillText(safeVal, W - 124, y);
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Thank you for choosing RK STUDIO Premium Wedding Platform', W / 2, 1170);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'Support: +91 62657 30692  ·  rajaramnishad167@gmail.com  ·  System Generated Receipt',
    W / 2,
    1202
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payment.receiptNumber || payment.orderId}-receipt.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
