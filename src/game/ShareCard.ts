import { SPECIES_LIST, type HudSnapshot } from './types';

function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  let objectUrl: string | null = null;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (dataUrl.startsWith('data:') && commaIdx > 0) {
      const mimeMatch = dataUrl.slice(5, commaIdx).match(/^([^;]+)/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      const bin = atob(dataUrl.slice(commaIdx + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
      link.href = objectUrl;
    } else {
      link.href = dataUrl;
    }
  } catch {
    link.href = dataUrl;
  }
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (objectUrl) {
    const urlToRevoke = objectUrl;
    window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 15000);
  }
}

/**
 * Renders the live WebGL canvas frame into a 1997 analog camera print PNG
 * complete with warm film vignette and orange retro date stamp `'97 08 17`.
 */
export function downloadAnalogPhoto(sourceCanvas: HTMLCanvasElement): string {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;

  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  // Subtle warm golden-hour film wash
  ctx.fillStyle = 'rgba(255, 178, 92, 0.06)';
  ctx.fillRect(0, 0, w, h);

  // Soft analog lens vignette
  const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.68);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(18, 10, 6, 0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Retro orange digital date stamp
  const pad = Math.max(20, Math.round(w * 0.032));
  const stampSize = Math.max(22, Math.round(h * 0.048));
  ctx.font = `700 ${stampSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(255, 110, 20, 0.85)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ff9233';
  ctx.fillText("'97 08 17", w - pad, h - pad);

  // Subtle Kampung watermark bottom-left
  ctx.shadowBlur = 6;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.max(14, Math.round(h * 0.025))}px sans-serif`;
  ctx.fillStyle = 'rgba(255, 244, 214, 0.85)';
  ctx.fillText('Tangkap Capung • Kampung RT 04', pad, h - pad);

  const dataUrl = out.toDataURL('image/png');
  triggerDownload(dataUrl, 'tangkap-capung-1997.png');
  return dataUrl;
}

/**
 * Generates a shareable 1200x630 sunset summary card PNG for WhatsApp/social media.
 */
export function downloadEndCard(snap: HudSnapshot): string {
  const W = 1200;
  const H = 630;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Sunset gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2c1738');
  bg.addColorStop(0.55, '#92400e');
  bg.addColorStop(1, '#1a120d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer nostalgic border
  ctx.strokeStyle = 'rgba(252, 211, 77, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // Header badge
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KAMPUNG RT 04 • SORE 1997 • HASIL BURUAN MAGRIB', W / 2, 86);

  ctx.fillStyle = '#fff9eb';
  ctx.font = '900 58px sans-serif';
  ctx.fillText('Tangkap Capung', W / 2, 152);

  if (snap.isNewRecord) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(W / 2 - 125, 174, 250, 38);
    ctx.fillStyle = '#1f1208';
    ctx.font = '900 20px sans-serif';
    ctx.fillText('🏆 REKOR BARU!', W / 2, 200);
  }

  // Stats row
  const stats = [
    { label: 'TOTAL SKOR', value: snap.score.toLocaleString('id-ID') },
    { label: 'TERTANGKAP', value: String(snap.totalCaught) },
    { label: 'KOMBO TERBAIK', value: `x${snap.bestCombo}` },
    {
      label: 'SPESIES',
      value: `${Object.values(snap.speciesCaught).filter((n) => n > 0).length}/${SPECIES_LIST.length}`,
    },
  ];
  const cardW = 240;
  const gap = 28;
  const startX = (W - (cardW * 4 + gap * 3)) / 2;

  stats.forEach((st, i) => {
    const x = startX + i * (cardW + gap);
    const y = 242;
    ctx.fillStyle = 'rgba(26, 18, 13, 0.72)';
    ctx.strokeStyle = 'rgba(252, 211, 77, 0.35)';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, cardW, 132);
    ctx.strokeRect(x, y, cardW, 132);

    ctx.fillStyle = '#fcd34d';
    ctx.font = '800 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(st.value, x + cardW / 2, y + 72);

    ctx.fillStyle = '#e7d5be';
    ctx.font = '700 16px sans-serif';
    ctx.fillText(st.label, x + cardW / 2, y + 108);
  });

  // 12 Species chips (2 rows x 6 columns)
  const cols = 6;
  const chipW = 172;
  const chipH = 62;
  const gapX = 10;
  const gapY = 10;
  const chipStartX = (W - (chipW * cols + gapX * (cols - 1))) / 2;
  SPECIES_LIST.forEach((sp, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const caughtCount = snap.speciesCaught[sp.id] ?? 0;
    const x = chipStartX + col * (chipW + gapX);
    const y = 392 + row * (chipH + gapY);
    ctx.fillStyle = caughtCount > 0 ? 'rgba(255, 248, 224, 0.16)' : 'rgba(0, 0, 0, 0.28)';
    ctx.strokeStyle = caughtCount > 0 ? 'rgba(252, 211, 77, 0.6)' : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, chipW, chipH);
    ctx.strokeRect(x, y, chipW, chipH);

    const shortLabel = sp.name.replace(/^Capung\s+/, '');
    ctx.fillStyle = caughtCount > 0 ? '#fff9eb' : 'rgba(255,255,255,0.4)';
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(caughtCount > 0 ? shortLabel : 'Belum', x + chipW / 2, y + 25);

    ctx.fillStyle = caughtCount > 0 ? '#fcd34d' : 'rgba(255,255,255,0.3)';
    ctx.font = '800 18px sans-serif';
    ctx.fillText(caughtCount > 0 ? `×${caughtCount}` : '—', x + chipW / 2, y + 48);
  });

  // Footer
  ctx.fillStyle = 'rgba(255, 244, 214, 0.72)';
  ctx.font = '600 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Getah Pohon Nangka • novantama.github.io/Tangkap-Capung/', W / 2, 576);

  const dataUrl = c.toDataURL('image/png');
  triggerDownload(dataUrl, 'kartu-sore-tangkap-capung.png');
  return dataUrl;
}
