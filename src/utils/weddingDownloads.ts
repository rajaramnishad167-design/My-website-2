import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import type { WeddingProject } from '../types/wedding.ts';
import type { CustomerSupportConfig } from '../types/admin.ts';
import { formatParentsLines } from './parentsDisplay.ts';
import { buildSafeSupportLinks } from './supportLinks.ts';

export interface DownloadablePhoto {
  id: string;
  title: string;
  caption: string;
  category: string;
  imageUrl: string;
  fileStem: string;
}

export interface SocialFormatOptions {
  square: boolean; // 1080x1080 Instagram Post
  story: boolean; // 1080x1920 IG / WhatsApp Story
  landscape: boolean; // 1200x630 WhatsApp / Facebook Share
  includeWatermark: boolean;
}

export type ProgressCallback = (percent: number, label: string) => void;

function slugifyFilePart(text: string, fallback: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

/**
 * Collects all unique high-resolution wedding photos across Hero, Gallery, and Events.
 */
export function collectWeddingPhotos(project: WeddingProject): DownloadablePhoto[] {
  const seen = new Set<string>();
  const items: DownloadablePhoto[] = [];

  const pushUnique = (item: Omit<DownloadablePhoto, 'fileStem'>) => {
    const url = item.imageUrl?.trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    const index = String(items.length + 1).padStart(2, '0');
    items.push({
      ...item,
      imageUrl: url,
      fileStem: `${index}-${slugifyFilePart(item.title, `photo-${index}`)}`,
    });
  };

  if (project.heroImageUrl) {
    pushUnique({
      id: 'hero-couple',
      title: `${project.groomName} & ${project.brideName} Portrait`,
      caption: project.tagline || 'शुभ विवाह मुख्य युगल फ़ोटो',
      category: 'मुख्य फ़ोटो',
      imageUrl: project.heroImageUrl,
    });
  }

  for (const g of project.gallery || []) {
    pushUnique({
      id: `gallery-${g.id}`,
      title: g.title || 'Wedding Moment',
      caption: g.caption || '',
      category: g.category || (g.type === 'reel' ? 'प्री-वेडिंग' : 'गैलरी'),
      imageUrl: g.imageUrl,
    });
  }

  for (const ev of project.events || []) {
    pushUnique({
      id: `event-${ev.id}`,
      title: ev.name || 'Ceremony',
      caption: [ev.dateLabel, ev.timeLabel, ev.venue].filter(Boolean).join(' · '),
      category: 'कार्यक्रम',
      imageUrl: ev.imageUrl,
    });
  }

  if (project.storyImageUrl) {
    pushUnique({
      id: 'story-photo',
      title: project.storyHeadline || 'Our Story',
      caption: project.storyExcerpt || '',
      category: 'हमारी कहानी',
      imageUrl: project.storyImageUrl,
    });
  }

  if (project.bridePhotoUrl) {
    pushUnique({
      id: 'bride-photo',
      title: `${project.brideName} Portrait`,
      caption: project.brideLabel || 'कन्या',
      category: 'पोर्ट्रेट',
      imageUrl: project.bridePhotoUrl,
    });
  }

  return items;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 10000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function ensureFontsReady(): Promise<void> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const targetRatio = dw / dh;
  const imgRatio = iw / ih;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  bx: number,
  by: number,
  bw: number,
  bh: number
): { x: number; y: number; w: number; h: number } {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return { x: bx, y: by, w: bw, h: bh };

  const scale = Math.min(bw / iw, bh / ih);
  const w = iw * scale;
  const h = ih * scale;
  const x = bx + (bw - w) / 2;
  const y = by + (bh - h) / 2;
  ctx.drawImage(img, x, y, w, h);
  return { x, y, w, h };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Image export failed'));
      },
      mime,
      quality
    );
  });
}

function resolveStudioWhatsAppDisplay(
  project: WeddingProject,
  support?: CustomerSupportConfig
): { whatsappDisplay: string; whatsappDigits: string; callDisplay: string; email: string } {
  const safe = buildSafeSupportLinks(support);
  const fallbackDigits = (project.whatsappNumber || '').replace(/\D/g, '');
  const digits = safe.whatsappDisplay || fallbackDigits || '916265730692';
  return {
    whatsappDisplay: `+${digits}`,
    whatsappDigits: digits,
    callDisplay: safe.mobileDisplay || '6265730692',
    email: safe.emailDisplay || 'rajaramnishad167@gmail.com',
  };
}

/**
 * 1. Full Wedding Album as High-Resolution Landscape PDF
 * Renders every page on high-res HTML5 Canvas first so Hindi Devanagari
 * typography renders crisply without missing-glyph issues.
 */
export async function downloadFullAlbumPdf(
  project: WeddingProject,
  support?: CustomerSupportConfig,
  onProgress?: ProgressCallback
): Promise<void> {
  await ensureFontsReady();
  const photos = collectWeddingPhotos(project);
  const contact = resolveStudioWhatsAppDisplay(project, support);
  const connector = project.coupleConnector || 'संग';
  const studioName = project.studioName || 'RK Studio';

  // A4 Landscape 297 x 210 mm at high visual resolution (1600 x 1131 px)
  const W = 1600;
  const H = 1131;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const drawRoyalFrame = () => {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#101E3A');
    grad.addColorStop(0.5, '#091326');
    grad.addColorStop(1, '#070E1D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial ambient glow
    const glow = ctx.createRadialGradient(W / 2, H * 0.42, 80, W / 2, H * 0.42, 760);
    glow.addColorStop(0, 'rgba(214, 178, 108, 0.11)');
    glow.addColorStop(1, 'rgba(214, 178, 108, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Double gold hairline border
    ctx.strokeStyle = 'rgba(214, 178, 108, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    ctx.strokeStyle = 'rgba(214, 178, 108, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(48, 48, W - 96, H - 96);

    // Corner diamonds
    const corners = [
      [36, 36],
      [W - 36, 36],
      [36, H - 36],
      [W - 36, H - 36],
    ];
    ctx.fillStyle = '#D6B26C';
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx + 6, cy);
      ctx.lineTo(cx, cy + 6);
      ctx.lineTo(cx - 6, cy);
      ctx.closePath();
      ctx.fill();
    }
  };

  const totalPages = photos.length + 2; // Cover + photos + Closing contact page
  onProgress?.(5, 'एल्बम कवर पेज तैयार हो रहा है...');

  // --- PAGE 1: COVER PAGE ---
  drawRoyalFrame();

  const heroImg = await loadImage(project.heroImageUrl);
  // Left portrait arch/card
  const cardX = 110;
  const cardY = 140;
  const cardW = 590;
  const cardH = 850;
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.clip();
  if (heroImg) {
    drawCoverImage(ctx, heroImg, cardX, cardY, cardW, cardH);
  } else {
    ctx.fillStyle = '#16274B';
    ctx.fillRect(cardX, cardY, cardW, cardH);
  }
  ctx.restore();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.strokeStyle = '#D6B26C';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Right typography column
  const rx = 775;
  const rCenter = rx + (W - 105 - rx) / 2;
  ctx.textAlign = 'center';

  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.invocationTop || '|| श्री गणेशाय नमः ||', rCenter, 220);

  ctx.fillStyle = 'rgba(214, 178, 108, 0.45)';
  ctx.fillRect(rCenter - 110, 244, 220, 1.5);

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('WEDDING PHOTO ALBUM · शुभ विवाह एल्बम', rCenter, 294);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 84px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.groomName, rCenter, 412);

  ctx.fillStyle = '#D6B26C';
  ctx.font = 'italic 600 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(connector, rCenter, 466);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 84px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.brideName, rCenter, 550);

  // Stacked parents (father first, mother below)
  const groomParents = formatParentsLines(
    project.groomParentsText,
    project.varPaksh || [],
    'सुपुत्र'
  );
  const brideParents = formatParentsLines(
    project.brideParentsText,
    project.kanyaPaksh || [],
    'सुपुत्री'
  );

  let py = 608;
  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  if (groomParents.length > 0) {
    ctx.fillText(groomParents.join(' · '), rCenter, py);
    py += 28;
  }
  if (brideParents.length > 0) {
    ctx.fillText(brideParents.join(' · '), rCenter, py);
    py += 28;
  }

  // Date & venue box
  const infoBoxY = 695;
  drawRoundedRect(ctx, rCenter - 285, infoBoxY, 570, 165, 18);
  ctx.fillStyle = 'rgba(214, 178, 108, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${project.weddingDateDisplay}${project.weddingDay ? ` · ${project.weddingDay}` : ''}`,
    rCenter,
    infoBoxY + 58
  );

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.venueName || '', rCenter, infoBoxY + 102);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.venueCity || '', rCenter, infoBoxY + 134);

  if (project.tagline) {
    ctx.fillStyle = '#D6B26C';
    ctx.font = 'italic 600 26px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`“${project.tagline}”`, rCenter, 922);
  }

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${studioName}  ·  WhatsApp: ${contact.whatsappDisplay}`,
    rCenter,
    982
  );

  doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);

  // --- PHOTO SPREAD PAGES ---
  for (let i = 0; i < photos.length; i++) {
    const item = photos[i];
    const pct = Math.round(12 + ((i + 1) / photos.length) * 76);
    onProgress?.(pct, `फ़ोटो ${i + 1} / ${photos.length} जोड़ी जा रही है...`);

    doc.addPage('a4', 'landscape');
    drawRoyalFrame();

    // Header bar
    ctx.textAlign = 'left';
    ctx.fillStyle = '#D6B26C';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${item.category.toUpperCase()}`, 86, 102);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#9EB0CE';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${project.groomName} ${connector} ${project.brideName}  ·  ${project.weddingDateDisplay}`,
      W - 86,
      102
    );

    ctx.fillStyle = 'rgba(214, 178, 108, 0.25)';
    ctx.fillRect(86, 118, W - 172, 1);

    // High-res photo area
    const img = await loadImage(item.imageUrl);
    const frameX = 86;
    const frameY = 146;
    const frameW = W - 172;
    const frameH = 790;

    if (img) {
      // Soft dark mat backdrop
      drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 16);
      ctx.fillStyle = '#050B17';
      ctx.fill();

      ctx.save();
      drawRoundedRect(ctx, frameX + 12, frameY + 12, frameW - 24, frameH - 24, 12);
      ctx.clip();
      const drawn = drawContainImage(
        ctx,
        img,
        frameX + 12,
        frameY + 12,
        frameW - 24,
        frameH - 24
      );
      ctx.restore();

      ctx.strokeStyle = 'rgba(214, 178, 108, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(drawn.x, drawn.y, drawn.w, drawn.h);
    } else {
      drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 16);
      ctx.fillStyle = '#101E3A';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9EB0CE';
      ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Photo unavailable offline', W / 2, frameY + frameH / 2);
    }

    // Caption bar
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FBE6B2';
    ctx.font = '600 28px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(item.title, 86, 988);

    if (item.caption) {
      ctx.fillStyle = '#DCE2EE';
      ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
      const capLines = wrapCanvasText(ctx, item.caption, W - 360, 2);
      capLines.forEach((line, idx) => {
        ctx.fillText(line, 86, 1020 + idx * 24);
      });
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#D6B26C';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Page ${String(i + 2).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`,
      W - 86,
      1006
    );
    ctx.fillStyle = '#9EB0CE';
    ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(studioName, W - 86, 1034);

    doc.addImage(canvas.toDataURL('image/jpeg', 0.91), 'JPEG', 0, 0, 297, 210);
  }

  // --- FINAL PAGE: CLOSING & STUDIO CONTACT ---
  onProgress?.(92, 'समापन एवं संपर्क पेज तैयार हो रहा है...');
  doc.addPage('a4', 'landscape');
  drawRoyalFrame();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('हार्दिक धन्यवाद · THANK YOU', W / 2, 310);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 84px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`${project.groomName} ${connector} ${project.brideName}`, W / 2, 430);

  ctx.fillStyle = '#DCE2EE';
  ctx.font = 'italic 600 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(
    project.familySignOff || `${project.groomName} एवं ${project.brideName} परिवार`,
    W / 2,
    498
  );

  ctx.fillStyle = 'rgba(214, 178, 108, 0.4)';
  ctx.fillRect(W / 2 - 160, 540, 320, 1.5);

  ctx.fillStyle = '#F4F1EA';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${project.weddingDateDisplay} · ${project.venueName}, ${project.venueCity}`,
    W / 2,
    605
  );

  // Studio Contact Strip
  drawRoundedRect(ctx, W / 2 - 420, 675, 840, 170, 20);
  ctx.fillStyle = 'rgba(214, 178, 108, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 178, 108, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`PHOTOGRAPHY & DIGITAL ALBUM BY ${studioName.toUpperCase()}`, W / 2, 728);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `WhatsApp: ${contact.whatsappDisplay}   |   Call: ${contact.callDisplay}`,
    W / 2,
    774
  );

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '400 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Email: ${contact.email}`, W / 2, 814);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Page ${String(totalPages).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`,
    W / 2,
    1020
  );

  doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);

  onProgress?.(98, 'PDF फ़ाइल सेव हो रही है...');
  doc.save(`${project.slug}-full-wedding-album.pdf`);
  onProgress?.(100, 'पूर्ण हुआ!');
}

async function fetchOriginalImageBlob(url: string): Promise<{ blob: Blob; ext: string } | null> {
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0 && blob.type.startsWith('image/')) {
        const mime = blob.type.toLowerCase();
        const ext = mime.includes('png')
          ? 'png'
          : mime.includes('webp')
            ? 'webp'
            : 'jpg';
        return { blob, ext };
      }
    }
  } catch {
    // Fall back to canvas extraction
  }

  const img = await loadImage(url);
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  const blob = await canvasToBlob(c, 'image/jpeg', 0.96);
  return { blob, ext: 'jpg' };
}

/**
 * 2. All Photos as High-Resolution ZIP Archive
 */
export async function downloadAllPhotosZip(
  project: WeddingProject,
  support?: CustomerSupportConfig,
  onProgress?: ProgressCallback
): Promise<{ count: number }> {
  const photos = collectWeddingPhotos(project);
  const contact = resolveStudioWhatsAppDisplay(project, support);
  const zip = new JSZip();
  const folder = zip.folder(`${project.slug}-high-res-photos`) ?? zip;

  let added = 0;
  for (let i = 0; i < photos.length; i++) {
    const item = photos[i];
    const pct = Math.round(5 + ((i + 1) / Math.max(photos.length, 1)) * 68);
    onProgress?.(pct, `हाई-रेज़ोल्यूशन फ़ोटो ${i + 1} / ${photos.length} पैक हो रही है...`);

    const result = await fetchOriginalImageBlob(item.imageUrl);
    if (result) {
      folder.file(`${item.fileStem}.${result.ext}`, result.blob);
      added += 1;
    }
  }

  const connector = project.coupleConnector || 'संग';
  const readme = [
    `${project.groomName} ${connector} ${project.brideName} — High-Resolution Photo Archive`,
    `================================================================`,
    `Date: ${project.weddingDateDisplay}${project.weddingDay ? ` (${project.weddingDay})` : ''}`,
    `Time: ${project.weddingTimeDisplay || ''}`,
    `Venue: ${project.venueName}${project.venueCity ? `, ${project.venueCity}` : ''}`,
    `Address: ${project.venueAddress || ''}`,
    ``,
    `Total High-Res Photos Included: ${added}`,
    ``,
    `Studio: ${project.studioName || 'RK Studio'}`,
    `WhatsApp: ${contact.whatsappDisplay} (https://wa.me/${contact.whatsappDigits})`,
    `Phone: ${contact.callDisplay}`,
    `Email: ${contact.email}`,
  ].join('\n');

  folder.file('Wedding-Details.txt', readme);

  onProgress?.(78, 'ZIP फ़ाइल बनाई जा रही है...');
  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } },
    (meta) => {
      onProgress?.(Math.round(78 + meta.percent * 0.2), 'ZIP संपीड़न चल रहा है...');
    }
  );

  triggerBlobDownload(zipBlob, `${project.slug}-all-photos-hd.zip`);
  onProgress?.(100, 'पूर्ण हुआ!');
  return { count: added };
}

async function renderSocialVariant(
  img: HTMLImageElement,
  width: number,
  height: number,
  variant: 'square' | 'story' | 'landscape',
  project: WeddingProject,
  includeWatermark: boolean
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const connector = project.coupleConnector || 'संग';
  const coupleLine = `${project.groomName} ${connector} ${project.brideName}`;

  if (variant === 'story') {
    // Rich dark blurred aesthetic background + crisp framed centerpiece for 9:16 stories
    ctx.save();
    ctx.filter = 'blur(26px) brightness(0.45)';
    drawCoverImage(ctx, img, -40, -40, width + 80, height + 80);
    ctx.restore();

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, 'rgba(20, 3, 6, 0.72)');
    grad.addColorStop(0.25, 'rgba(20, 3, 6, 0.15)');
    grad.addColorStop(0.75, 'rgba(20, 3, 6, 0.18)');
    grad.addColorStop(1, 'rgba(20, 3, 6, 0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle outer border
    ctx.strokeStyle = 'rgba(214, 178, 108, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, width - 72, height - 72);

    // Center framed photo
    const fx = 72;
    const fy = 280;
    const fw = width - 144;
    const fh = 1280;
    ctx.save();
    drawRoundedRect(ctx, fx, fy, fw, fh, 26);
    ctx.clip();
    drawCoverImage(ctx, img, fx, fy, fw, fh);
    ctx.restore();

    drawRoundedRect(ctx, fx, fy, fw, fh, 26);
    ctx.strokeStyle = '#D6B26C';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (includeWatermark) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#D6B26C';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(project.patrikaTitle || 'शुभ विवाह', width / 2, 162);

      ctx.fillStyle = '#FBE6B2';
      ctx.font = '700 58px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(coupleLine, width / 2, 226);

      ctx.fillStyle = '#FBE6B2';
      ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(project.weddingDateDisplay, width / 2, 1664);

      ctx.fillStyle = '#DCE2EE';
      ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `${project.venueName}${project.venueCity ? ` · ${project.venueCity}` : ''}`,
        width / 2,
        1710
      );

      ctx.fillStyle = '#D6B26C';
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(project.studioName || 'RK Studio', width / 2, 1790);
    }
  } else {
    // Full-bleed smart center crop for Instagram Square (1080x1080) & Landscape Share (1200x630)
    drawCoverImage(ctx, img, 0, 0, width, height);

    if (includeWatermark) {
      const overlayH = variant === 'square' ? 190 : 140;
      const grad = ctx.createLinearGradient(0, height - overlayH, 0, height);
      grad.addColorStop(0, 'rgba(20, 3, 6, 0)');
      grad.addColorStop(1, 'rgba(20, 3, 6, 0.86)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, height - overlayH, width, overlayH);

      ctx.strokeStyle = 'rgba(214, 178, 108, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 22, width - 44, height - 44);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FBE6B2';
      ctx.font =
        variant === 'square'
          ? '700 38px "Cormorant Garamond", Georgia, serif'
          : '700 32px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(coupleLine, 48, height - (variant === 'square' ? 68 : 54));

      ctx.fillStyle = '#DCE2EE';
      ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `${project.weddingDateDisplay} · ${project.venueCity || project.venueName}`,
        48,
        height - (variant === 'square' ? 38 : 28)
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#D6B26C';
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        project.studioName || 'RK Studio',
        width - 48,
        height - (variant === 'square' ? 38 : 28)
      );
    }
  }

  return canvasToBlob(canvas, 'image/jpeg', 0.9);
}

/**
 * 3. Social Media Pack ZIP with Resized Selected Images
 */
export async function downloadSocialMediaPack(
  project: WeddingProject,
  selectedPhotos: DownloadablePhoto[],
  options: SocialFormatOptions,
  onProgress?: ProgressCallback
): Promise<{ filesCount: number }> {
  await ensureFontsReady();
  const formats: Array<{
    key: 'square' | 'story' | 'landscape';
    folder: string;
    w: number;
    h: number;
  }> = [];

  if (options.square) {
    formats.push({
      key: 'square',
      folder: 'instagram-post-1080x1080',
      w: 1080,
      h: 1080,
    });
  }
  if (options.story) {
    formats.push({
      key: 'story',
      folder: 'story-whatsapp-1080x1920',
      w: 1080,
      h: 1920,
    });
  }
  if (options.landscape) {
    formats.push({
      key: 'landscape',
      folder: 'share-landscape-1200x630',
      w: 1200,
      h: 630,
    });
  }
  if (formats.length === 0) {
    formats.push({
      key: 'square',
      folder: 'instagram-post-1080x1080',
      w: 1080,
      h: 1080,
    });
  }

  const zip = new JSZip();
  const root = zip.folder(`${project.slug}-social-media-pack`) ?? zip;
  const totalTasks = selectedPhotos.length * formats.length;
  let completed = 0;
  let filesCount = 0;

  for (const photo of selectedPhotos) {
    const img = await loadImage(photo.imageUrl);
    if (!img) {
      completed += formats.length;
      continue;
    }

    for (const fmt of formats) {
      const pct = Math.round(5 + ((completed + 1) / Math.max(totalTasks, 1)) * 73);
      onProgress?.(pct, `रीसाइज़ हो रहा है (${fmt.w}×${fmt.h}) · ${completed + 1}/${totalTasks}`);
      const blob = await renderSocialVariant(
        img,
        fmt.w,
        fmt.h,
        fmt.key,
        project,
        options.includeWatermark
      );
      root.file(`${fmt.folder}/${photo.fileStem}-${fmt.key}.jpg`, blob);
      completed += 1;
      filesCount += 1;
    }
  }

  onProgress?.(82, 'सोशल मीडिया पैक ZIP तैयार हो रहा है...');
  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 5 } },
    (meta) => {
      onProgress?.(Math.round(82 + meta.percent * 0.16), 'फ़ाइल पैक हो रही है...');
    }
  );

  triggerBlobDownload(zipBlob, `${project.slug}-social-media-pack.zip`);
  onProgress?.(100, 'पूर्ण हुआ!');
  return { filesCount };
}

/**
 * 4A. Clean Modern Wedding Contact Card Image (PNG · 1400 x 780)
 * Includes Couple Name, Wedding Date, Venue & Studio WhatsApp Number.
 */
export async function downloadContactCardPng(
  project: WeddingProject,
  support?: CustomerSupportConfig
): Promise<void> {
  await ensureFontsReady();
  const contact = resolveStudioWhatsAppDisplay(project, support);
  const connector = project.coupleConnector || 'संग';
  const studioName = project.studioName || 'RK Studio';

  const W = 1400;
  const H = 780;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Clean modern ivory & deep burgundy split layout
  ctx.fillStyle = '#FBF6EE';
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative border
  drawRoundedRect(ctx, 26, 26, W - 52, H - 52, 28);
  ctx.strokeStyle = 'rgba(200, 146, 50, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left royal burgundy panel
  const panelW = 500;
  ctx.save();
  drawRoundedRect(ctx, 42, 42, panelW, H - 84, 22);
  ctx.clip();
  const leftGrad = ctx.createLinearGradient(42, 42, 42 + panelW, H - 42);
  leftGrad.addColorStop(0, '#16274B');
  leftGrad.addColorStop(1, '#091326');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(42, 42, panelW, H - 84);

  const heroImg = await loadImage(project.heroImageUrl);
  if (heroImg) {
    ctx.globalAlpha = 0.24;
    drawCoverImage(ctx, heroImg, 42, 42, panelW, H - 84);
    ctx.globalAlpha = 1;
  }

  const pGrad = ctx.createLinearGradient(0, 42, 0, H - 42);
  pGrad.addColorStop(0, 'rgba(25, 4, 8, 0.45)');
  pGrad.addColorStop(1, 'rgba(20, 3, 6, 0.88)');
  ctx.fillStyle = pGrad;
  ctx.fillRect(42, 42, panelW, H - 84);
  ctx.restore();

  // Circular portrait inside left panel
  const pCenterX = 42 + panelW / 2;
  const pCenterY = 270;
  const pRadius = 112;
  ctx.save();
  ctx.beginPath();
  ctx.arc(pCenterX, pCenterY, pRadius, 0, Math.PI * 2);
  ctx.clip();
  if (heroImg) {
    drawCoverImage(
      ctx,
      heroImg,
      pCenterX - pRadius,
      pCenterY - pRadius,
      pRadius * 2,
      pRadius * 2
    );
  } else {
    ctx.fillStyle = '#1B3466';
    ctx.fillRect(pCenterX - pRadius, pCenterY - pRadius, pRadius * 2, pRadius * 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(pCenterX, pCenterY, pRadius + 4, 0, Math.PI * 2);
  ctx.strokeStyle = '#D6B26C';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Left panel studio badge & monogram
  ctx.textAlign = 'center';
  ctx.fillStyle = '#D6B26C';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.invocationTop || '|| श्री गणेशाय नमः ||', pCenterX, 114);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 40px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(studioName, pCenterX, 462);

  ctx.fillStyle = '#DCE2EE';
  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('WEDDING CONTACT CARD', pCenterX, 498);

  ctx.fillStyle = 'rgba(214, 178, 108, 0.4)';
  ctx.fillRect(pCenterX - 75, 526, 150, 1.5);

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('save-the-date · संपर्क कार्ड', pCenterX, 566);

  ctx.fillStyle = '#9EB0CE';
  ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`wa.me/${contact.whatsappDigits}`, pCenterX, 668);

  // Right clean modern content column
  const rx = 598;
  const rMaxW = W - rx - 76;
  ctx.textAlign = 'left';

  // Top subtle label
  ctx.fillStyle = '#1B3466';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('SHUBH VIVAH · शुभ विवाह संपर्क कार्ड', rx, 128);

  // Couple Name
  ctx.fillStyle = '#101E3A';
  ctx.font = '700 68px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(`${project.groomName} ${connector} ${project.brideName}`, rx, 210);

  if (project.tagline) {
    ctx.fillStyle = '#1B3466';
    ctx.font = 'italic 600 25px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(project.tagline, rx, 254);
  }

  ctx.fillStyle = 'rgba(200, 146, 50, 0.55)';
  ctx.fillRect(rx, 286, rMaxW, 1.5);

  // Clean info rows
  const drawRow = (label: string, value: string, sub: string, y: number) => {
    drawRoundedRect(ctx, rx, y, rMaxW, 92, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 146, 50, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Accent bar on left edge
    drawRoundedRect(ctx, rx, y, 7, 92, 4);
    ctx.fillStyle = '#C89232';
    ctx.fill();

    ctx.fillStyle = '#1B3466';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, rx + 28, y + 31);

    ctx.fillStyle = '#0B152B';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(value, rx + 28, y + 65);

    if (sub) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#6E5A4C';
      ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(sub, rx + rMaxW - 24, y + 54);
      ctx.textAlign = 'left';
    }
  };

  drawRow(
    'WEDDING DATE · विवाह दिनांक',
    `${project.weddingDateDisplay}${project.weddingDay ? ` (${project.weddingDay})` : ''}`,
    project.weddingTimeDisplay || '',
    324
  );

  drawRow(
    'VENUE · विवाह स्थल',
    project.venueName || '',
    project.venueCity || '',
    438
  );

  drawRow(
    `STUDIO WHATSAPP · ${studioName.toUpperCase()}`,
    contact.whatsappDisplay,
    `Call: ${contact.callDisplay}`,
    552
  );

  // Bottom email / sign-off line
  ctx.fillStyle = '#5E493C';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Email: ${contact.email}`, rx, 694);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#1B3466';
  ctx.font = 'italic 600 20px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.familySignOff || studioName, rx + rMaxW, 694);

  const blob = await canvasToBlob(canvas, 'image/png');
  triggerBlobDownload(blob, `${project.slug}-contact-card.png`);
}

function escapeVCardField(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * 4B. Phone Contact Card (.vcf vCard 3.0)
 */
export function downloadContactVCard(
  project: WeddingProject,
  support?: CustomerSupportConfig
): void {
  const contact = resolveStudioWhatsAppDisplay(project, support);
  const connector = project.coupleConnector || 'संग';
  const studioName = project.studioName || 'RK Studio';
  const coupleTitle = `${project.groomName} ${connector} ${project.brideName} Wedding`;

  const note = [
    `Wedding Date: ${project.weddingDateDisplay}${project.weddingDay ? ` (${project.weddingDay})` : ''}`,
    project.weddingTimeDisplay ? `Time: ${project.weddingTimeDisplay}` : '',
    `Venue: ${project.venueName}${project.venueCity ? `, ${project.venueCity}` : ''}`,
    `Studio: ${studioName}`,
    `Studio WhatsApp: https://wa.me/${contact.whatsappDigits}`,
  ]
    .filter(Boolean)
    .join(' | ');

  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardField(`${coupleTitle} — ${studioName}`)}`,
    `ORG:${escapeVCardField(studioName)}`,
    `TITLE:${escapeVCardField(`Wedding · ${project.weddingDateDisplay}`)}`,
    `TEL;TYPE=CELL,VOICE,WHATSAPP:+${contact.whatsappDigits}`,
    `EMAIL;TYPE=INTERNET:${escapeVCardField(contact.email)}`,
    `URL:https://wa.me/${contact.whatsappDigits}`,
    `ADR;TYPE=WORK:;;${escapeVCardField(project.venueAddress || project.venueName)};${escapeVCardField(project.venueCity || '')};;;India`,
    `NOTE:${escapeVCardField(note)}`,
    'END:VCARD',
  ].join('\r\n');

  const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
  triggerBlobDownload(blob, `${project.slug}-wedding-contact.vcf`);
}
