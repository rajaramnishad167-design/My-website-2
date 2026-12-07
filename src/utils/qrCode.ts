import QRCode from 'qrcode';
import type { WeddingProject } from '../types/wedding.ts';
import type { CustomerSupportConfig } from '../types/admin.ts';
import { buildSafeSupportLinks } from './supportLinks.ts';

export function buildWeddingShareUrl(slug: string): string {
  const origin = window.location.origin;
  return `${origin}/?wedding=${encodeURIComponent(slug)}`;
}

export async function generateQrDataUrl(
  url: string,
  options?: { dark?: string; light?: string; width?: number }
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: options?.width ?? 420,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: options?.dark ?? '#0B152B',
      light: options?.light ?? '#FFFFFF',
    },
  });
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
 * Generates and downloads a print-ready Royal Dark Blue & Gold QR Share Card PNG
 * for any customer wedding website.
 */
export async function downloadQrShareCard(
  project: Pick<
    WeddingProject,
    | 'slug'
    | 'studioName'
    | 'groomName'
    | 'brideName'
    | 'coupleConnector'
    | 'weddingDateDisplay'
    | 'venueName'
    | 'venueCity'
  >,
  support?: Partial<CustomerSupportConfig>
): Promise<void> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const shareUrl = buildWeddingShareUrl(project.slug);
  const qrUrl = await generateQrDataUrl(shareUrl, {
    dark: '#0B152B',
    light: '#FFFFFF',
    width: 520,
  });

  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('QR image failed'));
    img.src = qrUrl;
  });

  const safeSupport = buildSafeSupportLinks(support);
  const connector = project.coupleConnector || 'संग';
  const studio = project.studioName || 'RK Studio';

  const W = 900;
  const H = 1220;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Royal Dark Blue background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0E1C38');
  grad.addColorStop(0.5, '#091326');
  grad.addColorStop(1, '#050B17');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle gold double hairline border
  drawRoundedRect(ctx, 34, 34, W - 68, H - 68, 28);
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 22);
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('SCAN FOR DIGITAL WEDDING ALBUM', W / 2, 126);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 66px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`${project.groomName} ${connector} ${project.brideName}`, W / 2, 214);

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${project.weddingDateDisplay}${project.venueCity ? ` · ${project.venueCity}` : ''}`,
    W / 2,
    264
  );

  // Crisp white QR frame with gold border
  const qrBoxSize = 500;
  const qrX = (W - qrBoxSize) / 2;
  const qrY = 334;
  drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#D6B26C';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.drawImage(qrImg, qrX + 26, qrY + 26, qrBoxSize - 52, qrBoxSize - 52);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('फ़ोन कैमरे से स्कैन करें · Photos, Videos & PDF', W / 2, 906);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '400 17px "Plus Jakarta Sans", sans-serif';
  const displayUrl =
    shareUrl.length > 64 ? `${shareUrl.slice(0, 61)}...` : shareUrl;
  ctx.fillText(displayUrl, W / 2, 948);

  // Studio footer band
  ctx.fillStyle = 'rgba(214, 178, 108, 0.35)';
  ctx.fillRect(W / 2 - 140, 998, 280, 1.5);

  ctx.fillStyle = '#D6B26C';
  ctx.font = '700 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(studio, W / 2, 1062);

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `WhatsApp: +${safeSupport.whatsappDisplay}  ·  ${project.venueName || ''}`.trim().replace(/·\s*$/, ''),
    W / 2,
    1104
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = `${project.slug}-qr-code-card.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}
