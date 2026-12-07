import type { FamilyMember, WeddingProject } from '../types/wedding.ts';
import { formatParentsLines } from './parentsDisplay.ts';

const PATRIKA_BACKGROUND_URL =
  '/assets/aistudio/6151d21f353c01894943163357bea4af_f55d2b4e.jpg';

function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }

    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }

    const timer = window.setTimeout(() => resolve(null), 9000);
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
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
      if (lines.length >= maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawArchPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bottomRadius: number
): void {
  const archR = w / 2;
  const br = Math.min(bottomRadius, w / 2, (h - archR) / 2);
  ctx.beginPath();
  ctx.moveTo(x, y + archR);
  ctx.arc(x + archR, y + archR, archR, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + br, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - br);
  ctx.closePath();
}

function deriveSamastParivar(members: FamilyMember[]): string {
  return (
    members.find(
      (m) =>
        m.relation.includes('समस्त') ||
        m.name.includes('समस्त') ||
        m.relation.includes('दर्शनाभिलाषी')
    )?.name || ''
  );
}

export async function downloadDigitalInvite(project: WeddingProject): Promise<void> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font-readiness errors and proceed with fallback fonts
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1800;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const [bgImg, heroImg] = await Promise.all([
    loadImageForCanvas(PATRIKA_BACKGROUND_URL),
    loadImageForCanvas(project.heroImageUrl),
  ]);

  // 1. Background Floral & Hands Stationery Canvas
  if (bgImg) {
    ctx.drawImage(bgImg, 0, 0, 1200, 1800);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, 1800);
    grad.addColorStop(0, '#FAF0E6');
    grad.addColorStop(0.5, '#F6E7D8');
    grad.addColorStop(1, '#F1D9C8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 1800);
    ctx.strokeStyle = '#C89232';
    ctx.lineWidth = 4;
    ctx.strokeRect(56, 56, 1088, 1688);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const centerX = 600;
  const safeMaxWidth = 630;

  // 2. Top Invocation right beneath the floral crest inside the gold arch
  ctx.fillStyle = '#6E0F19';
  ctx.font = '700 25px "Cormorant Garamond", "Plus Jakarta Sans", serif';
  ctx.fillText(project.invocationTop || '|| श्री गणेशाय नमः ||', centerX, 206);

  // 3. Top Front-Page Couple Photo in Gold Arched Frame
  const frameW = 264;
  const frameH = 214;
  const frameX = centerX - frameW / 2;
  const frameY = 224;

  ctx.save();
  ctx.shadowColor = 'rgba(78, 16, 24, 0.24)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawArchPath(ctx, frameX, frameY, frameW, frameH, 20);
  ctx.fillStyle = '#2B070D';
  ctx.fill();
  ctx.restore();

  ctx.save();
  const inset = 6;
  drawArchPath(
    ctx,
    frameX + inset,
    frameY + inset,
    frameW - inset * 2,
    frameH - inset * 2,
    16
  );
  ctx.clip();

  if (heroImg && heroImg.naturalWidth > 0 && heroImg.naturalHeight > 0) {
    const innerW = frameW - inset * 2;
    const innerH = frameH - inset * 2;
    const scale = Math.max(
      innerW / heroImg.naturalWidth,
      innerH / heroImg.naturalHeight
    );
    const dw = heroImg.naturalWidth * scale;
    const dh = heroImg.naturalHeight * scale;
    const dx = frameX + inset + (innerW - dw) / 2;
    const dy = frameY + inset + (innerH - dh) * 0.16;
    ctx.drawImage(heroImg, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = '#5E0D17';
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.fillStyle = '#FBE6B2';
    ctx.font = '700 26px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(
      `${project.groomName} ${project.coupleConnector || 'संग'} ${project.brideName}`,
      centerX,
      frameY + frameH / 2 + 8
    );
  }
  ctx.restore();

  // Outer Gold Border around Couple Photo
  ctx.save();
  drawArchPath(ctx, frameX, frameY, frameW, frameH, 20);
  ctx.strokeStyle = '#C89232';
  ctx.lineWidth = 5;
  ctx.stroke();

  drawArchPath(ctx, frameX + 4, frameY + 4, frameW - 8, frameH - 8, 17);
  ctx.strokeStyle = 'rgba(251, 230, 178, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // 4. Shubh Vivah Pill Ribbon
  let cursorY = frameY + frameH + 22;
  const pillW = 248;
  const pillH = 40;
  drawRoundedRectPath(ctx, centerX - pillW / 2, cursorY, pillW, pillH, 20);
  ctx.fillStyle = '#6E0F19';
  ctx.fill();
  ctx.strokeStyle = '#C89232';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.patrikaTitle || 'शुभ विवाह', centerX, cursorY + 28);
  cursorY += pillH + 28;

  // 5. Invitation Lead (max 2 clean lines)
  ctx.fillStyle = '#4E1018';
  ctx.font = '500 19px "Plus Jakarta Sans", sans-serif';
  const leadLines = wrapLines(ctx, project.invitationLead || '', safeMaxWidth, 2);
  for (const line of leadLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += 25;
  }
  cursorY += 12;

  // 6. Groom + Parents + Family
  const varPaksh =
    project.varPaksh && project.varPaksh.length > 0
      ? project.varPaksh
      : [{ relation: 'सुपुत्र', name: project.groomName }];
  const kanyaPaksh =
    project.kanyaPaksh && project.kanyaPaksh.length > 0
      ? project.kanyaPaksh
      : [{ relation: 'सुपुत्री', name: project.brideName }];

  const groomParentsLines = formatParentsLines(
    project.groomParentsText,
    varPaksh,
    'सुपुत्र'
  );
  const brideParentsLines = formatParentsLines(
    project.brideParentsText,
    kanyaPaksh,
    'सुपुत्री'
  );
  const groomFamilyLine =
    project.groomFamilyText?.trim() || deriveSamastParivar(varPaksh);
  const brideFamilyLine =
    project.brideFamilyText?.trim() || deriveSamastParivar(kanyaPaksh);

  ctx.fillStyle = '#8C1D24';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.groomLabel || 'वर (हमारे सुपुत्र)', centerX, cursorY);
  cursorY += 40;

  ctx.fillStyle = '#6E0F19';
  ctx.font = '700 48px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.groomName, centerX, cursorY);
  cursorY += 24;

  if (groomParentsLines.length > 0) {
    ctx.fillStyle = '#3B0A10';
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    for (const rawLine of groomParentsLines.slice(0, 3)) {
      for (const line of wrapLines(ctx, rawLine, safeMaxWidth, 2)) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += 21;
      }
    }
  }
  if (groomFamilyLine) {
    cursorY += 2;
    ctx.fillStyle = '#7B111E';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(groomFamilyLine, centerX, cursorY);
    cursorY += 20;
  }

  // 7. Divider + Couple Connector ("संग")
  cursorY += 10;
  ctx.strokeStyle = 'rgba(200, 146, 50, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX - 240, cursorY);
  ctx.lineTo(centerX - 34, cursorY);
  ctx.moveTo(centerX + 34, cursorY);
  ctx.lineTo(centerX + 240, cursorY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerX, cursorY, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF8E9';
  ctx.fill();
  ctx.strokeStyle = '#C89232';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#6E0F19';
  ctx.font = '700 18px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.coupleConnector || 'संग', centerX, cursorY + 6);
  cursorY += 36;

  // 8. Bride + Parents + Family
  ctx.fillStyle = '#8C1D24';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(project.brideLabel || 'कन्या (सुपुत्री)', centerX, cursorY);
  cursorY += 40;

  ctx.fillStyle = '#6E0F19';
  ctx.font = '700 48px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(project.brideName, centerX, cursorY);
  cursorY += 24;

  if (brideParentsLines.length > 0) {
    ctx.fillStyle = '#3B0A10';
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    for (const rawLine of brideParentsLines.slice(0, 3)) {
      for (const line of wrapLines(ctx, rawLine, safeMaxWidth, 2)) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += 21;
      }
    }
  }
  if (brideFamilyLine) {
    cursorY += 2;
    ctx.fillStyle = '#7B111E';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(brideFamilyLine, centerX, cursorY);
    cursorY += 20;
  }

  // 9. Tagline (if space allows comfortably above Vivah Samaroh box)
  if (project.tagline && cursorY < 960) {
    cursorY += 10;
    ctx.fillStyle = '#7B111E';
    ctx.font = 'italic 600 20px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(project.tagline, centerX, cursorY);
    cursorY += 22;
  } else {
    cursorY += 10;
  }

  // 10. Vivah Samaroh Date, Time & Venue Box (kept safely above joined hands at y~1280)
  const boxW = 600;
  const boxH = 128;
  const boxX = centerX - boxW / 2;
  const boxY = Math.min(cursorY + 6, 1020);

  drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = 'rgba(255, 249, 238, 0.90)';
  ctx.fill();
  ctx.strokeStyle = '#C89232';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header Badge on top edge of Samaroh box
  const badgeW = 166;
  const badgeH = 30;
  drawRoundedRectPath(ctx, centerX - badgeW / 2, boxY - 15, badgeW, badgeH, 15);
  ctx.fillStyle = '#6E0F19';
  ctx.fill();
  ctx.strokeStyle = '#C89232';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FBE6B2';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('विवाह समारोह', centerX, boxY + 5);

  ctx.fillStyle = '#3B0A10';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  const dateDisplay = `दिनांक : ${project.weddingDateDisplay}${
    project.weddingDay ? ` (${project.weddingDay})` : ''
  }`;
  ctx.fillText(dateDisplay, centerX, boxY + 46);

  ctx.fillStyle = '#4E1018';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `समय : ${project.weddingTimeDisplay || 'शाम 07:00 बजे से'}`,
    centerX,
    boxY + 76
  );

  ctx.fillStyle = '#5E0D17';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `स्थान : ${project.venueName}${project.venueCity ? `, ${project.venueCity}` : ''}`,
    centerX,
    boxY + 106
  );

  // 11. Compact Ceremonies Summary right below Samaroh Box (strictly above y = 1255)
  const eventsTopY = boxY + boxH + 26;
  if (project.events.length > 0 && eventsTopY < 1215) {
    ctx.fillStyle = '#8C1D24';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('मांगलिक कार्यक्रम', centerX, eventsTopY);

    ctx.fillStyle = '#3B0A10';
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    const ceremonySummary = project.events
      .slice(0, 5)
      .map((ev) => `${ev.name} (${ev.dateLabel})`)
      .join('  •  ');
    const eventLines = wrapLines(ctx, ceremonySummary, safeMaxWidth - 20, 2);
    let evY = eventsTopY + 24;
    for (const line of eventLines) {
      if (evY <= 1252) {
        ctx.fillText(line, centerX, evY);
        evY += 22;
      }
    }
  }

  // 12. Bottom Closing Sign-Off cleanly beneath the bottom gold scroll flourish
  ctx.fillStyle = '#6E0F19';
  ctx.font = '700 22px "Cormorant Garamond", "Plus Jakarta Sans", serif';
  ctx.fillText(
    project.closingSignText || project.familySignOff || '|| सादर आमंत्रण ||',
    centerX,
    1748
  );

  // Trigger clean PNG download
  const fileName = `${project.slug}-wedding-patrika.png`;
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (!blob) {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = canvas.toDataURL('image/png');
        link.click();
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = fileName;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  } else {
    const link = document.createElement('a');
    link.download = fileName;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }
}
