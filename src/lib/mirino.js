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

export function measureYearFourDigits(annoEl) {
  if (!annoEl || typeof document === 'undefined') return 0;
  const probe = document.createElement('span');
  const cs = getComputedStyle(annoEl);
  probe.className = annoEl.className;
  probe.textContent = '0000';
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
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  return w;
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
