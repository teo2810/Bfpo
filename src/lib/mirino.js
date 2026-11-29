/** Formatters and fit helpers for the Scadenze glass lens. */

export function formatEURMirino(value, compact = false) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (compact) {
    if (abs >= 1e6) {
      return `${(n / 1e6).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 2, minimumFractionDigits: 0 })} Mln €`;
    }
    return `${(n / 1e3).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 1, minimumFractionDigits: 0 })}k €`;
  }
  return `${Math.round(n).toLocaleString('it-IT', { useGrouping: true })} €`;
}

export function formatMirinoRiga(totale, count, maxTextPx, measurePx) {
  if (count === 0) return 'Nessuno';
  const full = `${formatEURMirino(totale, false)} · ${count}`;
  if (maxTextPx == null || !measurePx) {
    const likelyLong = Math.abs(Number(totale) || 0) >= 10000 || String(count).length >= 3;
    return likelyLong ? `${formatEURMirino(totale, true)} · ${count}` : full;
  }
  if (measurePx(full) <= maxTextPx) return full;
  return `${formatEURMirino(totale, true)} · ${count}`;
}

export function measureSumText(text, font = '700 10px "Plus Jakarta Sans", ui-sans-serif, sans-serif') {
  if (typeof document === 'undefined') return String(text).length * 6;
  const canvas = measureSumText.canvas || (measureSumText.canvas = document.createElement('canvas'));
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  return ctx.measureText(text).width;
}

function yearFontFrom(el) {
  const cs = getComputedStyle(el);
  return {
    font: cs.font,
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    fontFamily: cs.fontFamily,
    letterSpacing: cs.letterSpacing,
  };
}

/** Ink bounds of four tabular digits, relative to the typographic box. */
export function measureYearGlyphs(annoEl, text = '0000') {
  const empty = { boxW: 0, inkW: 0, inkLeft: 0, inkRight: 0, leftBearing: 0, rightBearing: 0 };
  if (!annoEl || typeof document === 'undefined') return empty;
  const cs = yearFontFrom(annoEl);
  const sample = (text && /^\d{4}$/.test(String(text).trim())) ? String(text).trim() : '0000';
  const probe = document.createElement('span');
  probe.className = annoEl.className;
  probe.textContent = sample;
  probe.style.cssText = [
    'position:absolute',
    'visibility:hidden',
    'left:0',
    'top:0',
    'pointer-events:none',
    `font:${cs.font}`,
    `font-size:${cs.fontSize}`,
    `font-weight:${cs.fontWeight}`,
    `font-family:${cs.fontFamily}`,
    `letter-spacing:${cs.letterSpacing}`,
    'font-variant-numeric:tabular-nums',
    'white-space:nowrap',
  ].join(';');
  const parent = annoEl.parentElement || document.body;
  parent.append(probe);
  const boxW = probe.getBoundingClientRect().width;
  const fontSize = parseFloat(cs.fontSize) || 32;
  const pad = 8;
  const dpr = 2;
  const cw = Math.ceil((boxW + pad * 2) * dpr);
  const ch = Math.ceil((fontSize + pad * 2) * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, cw);
  canvas.height = Math.max(1, ch);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.scale(dpr, dpr);
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  ctx.letterSpacing = cs.letterSpacing;
  ctx.fontVariantCaps = 'normal';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#000';
  ctx.fillText(sample, pad, pad);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let minX = canvas.width;
  let maxX = -1;
  for (let y = 0; y < canvas.height; y++) {
    const row = y * canvas.width;
    for (let x = 0; x < canvas.width; x++) {
      if (img[(row + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  probe.remove();
  if (maxX < 0) {
    return { boxW, inkW: boxW, inkLeft: 0, inkRight: boxW, leftBearing: 0, rightBearing: 0 };
  }
  const inkLeft = minX / dpr - pad;
  const inkRight = (maxX + 1) / dpr - pad;
  return {
    boxW,
    inkW: inkRight - inkLeft,
    inkLeft,
    inkRight,
    leftBearing: inkLeft,
    rightBearing: boxW - inkRight,
  };
}

export function measureYearFourDigits(annoEl) {
  return measureYearGlyphs(annoEl).inkW || measureYearGlyphs(annoEl).boxW;
}

/** Shrink the sum line to the lens content box without changing the lens width. */
export function fitLenteSum(sum) {
  if (!sum) return;
  sum.style.transform = 'none';
  sum.style.fontSize = '';
  const avail = sum.clientWidth;
  if (avail <= 0) return;
  if (sum.scrollWidth <= avail + 0.5) return;
  sum.style.fontSize = '9px';
  if (sum.scrollWidth <= avail + 0.5) return;
  const need = sum.scrollWidth;
  const s = Math.max(0.5, avail / need);
  sum.style.transform = `scale(${s})`;
  sum.style.transformOrigin = 'left center';
}
