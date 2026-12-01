import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const frostRoots = new WeakMap();
import { formatDate, formatEUR } from '../lib/quote.js';
import { fitLenteSum, formatMirinoRiga, measureSumText, measureYearGlyphs } from '../lib/mirino.js';
import { buildTimeline, groupTimelineByDay, nodiLineaTempo, sommaSopraMirino } from '../lib/scadenze.js';

const gg = (n) => (n === 1 ? '1 giorno' : `${n} giorni`);

function dateRitiro(e) {
  const ritiro = e.dataRimborso ? formatDate(e.dataRimborso) : null;
  const scad = e.dataScadenza ? formatDate(e.dataScadenza) : null;
  if (ritiro && scad && ritiro !== scad) return `${ritiro} · scad. ${scad}`;
  return ritiro || scad || 'Ritirato';
}



function dotsBudget(mirino) {
  const n = [mirino.incassato > 0, mirino.daRitirare > 0, mirino.afterOggi && mirino.inArrivo > 0].filter(Boolean).length;
  if (!n) return 0;
  return n * 4 + (n - 1) * 2 + 4;
}

function formatMirinoSumLine(mirino, sumBudget) {
  const maxText = sumBudget > 0 ? Math.max(0, sumBudget - dotsBudget(mirino)) : null;
  return formatMirinoRiga(mirino.totale, mirino.count, maxText, maxText != null ? measureSumText : null);
}

function closestScroller(el) {
  return el.closest('[data-testid="list-scroll"]') || el.closest('.screen-scroll');
}

function lastPastMonth(oggiEl) {
  let node = oggiEl.previousElementSibling;
  while (node) {
    if (node.classList.contains('tl-month') && !node.classList.contains('is-current')) return node;
    node = node.previousElementSibling;
  }
  return null;
}

function ensureEndPad(scroller, targetScroll) {
  const spacer = scroller.querySelector('[data-testid="tl-end-pad"]');
  if (!spacer) return;
  const maxWithout = scroller.scrollHeight - spacer.offsetHeight - scroller.clientHeight;
  const extra = Math.max(0, Math.ceil(targetScroll - maxWithout));
  const next = Math.max(spacer.offsetHeight, extra);
  if (next - spacer.offsetHeight > 1) spacer.style.height = `${next}px`;
}

/** Lascia spazio per far passare l'ultimo pallino sopra il mirino a metà viewport. */
function ensureSightPad(scroller) {
  if (!scroller) return;
  const marks = scroller.querySelectorAll('.tli .tli-dot, .tl-oggi .tli-dot');
  const last = marks[marks.length - 1];
  if (!last) return;
  const mid = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.5;
  const mark = last.getBoundingClientRect();
  const markY = mark.top + mark.height / 2;
  ensureEndPad(scroller, scroller.scrollTop + (markY - mid) + 24);
}

/** Allinea Oggi nella parte alta dello scroller, con l'ultimo mese passato appena visibile in cima. Instant, no smooth. */
function alignOggi(oggiEl) {
  const scroller = closestScroller(oggiEl);
  if (!scroller) return;
  const anchor = lastPastMonth(oggiEl) || oggiEl;
  const pad = 16;
  const sTop = scroller.getBoundingClientRect().top;
  const targetScroll = scroller.scrollTop + (anchor.getBoundingClientRect().top - sTop - pad);
  ensureEndPad(scroller, Math.max(0, targetScroll));
  ensureSightPad(scroller);
  scroller.scrollTop = Math.max(0, targetScroll);
  const s = scroller.getBoundingClientRect();
  const o = oggiEl.getBoundingClientRect();
  const minTop = s.top + 8;
  const lowerBand = s.top + scroller.clientHeight * 0.72;
  const visibleBottom = s.top + scroller.clientHeight;
  if (o.top < minTop) {
    scroller.scrollTop += o.top - minTop;
  } else if (o.bottom > visibleBottom - 8 || o.top > lowerBand) {
    const target = s.top + Math.min(140, scroller.clientHeight * 0.28);
    scroller.scrollTop += o.top - target;
  }
}

export default function Scadenze({ bonds, onOpenBond, onGoAdd }) {
  const now = useMemo(() => new Date(), [bonds]);
  const items = useMemo(() => buildTimeline(bonds, now), [bonds, now]);
  const days = useMemo(() => groupTimelineByDay(items), [items]);
  const nodes = useMemo(() => nodiLineaTempo(days, now), [days, now]);
  const next = days.find((g) => g.days >= 0 && !g.allRitirati);
  const trackRef = useRef(null);
  const oggiRef = useRef(null);
  const frostRef = useRef(() => {});
  const colRef = useRef(null);
  const [mirino, setMirino] = useState({
    incassato: 0, daRitirare: 0, inArrivo: 0, totale: 0, count: 0, afterOggi: false, when: '',
  });
  const [sumBudget, setSumBudget] = useState(0);

  const who = (b) => (b.intestatari?.length ? b.intestatari.join(' e ') : 'Nessun intestatario');

  useLayoutEffect(() => {
    const track = trackRef.current;
    const oggi = oggiRef.current;
    if (!track || !oggi) return;
    const sync = () => {
      const tr = track.getBoundingClientRect();
      const dot = oggi.querySelector('.tli-dot') || oggi;
      const d = dot.getBoundingClientRect();
      const y = d.top + d.height / 2 - tr.top;
      track.style.setProperty('--tl-hi', `${Math.max(0, y)}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(track);
    ro.observe(oggi);
    return () => ro.disconnect();
  }, [nodes]);

  useLayoutEffect(() => {
    const el = oggiRef.current;
    if (!el) return;
    const scroller = closestScroller(el);
    if (!scroller) return;
    let cancelled = false;
    let locked = false;
    const lock = () => { locked = true; };
    const run = () => {
      if (cancelled || locked) return;
      alignOggi(el);
    };
    run();
    const raf1 = requestAnimationFrame(() => {
      if (cancelled || locked) return;
      run();
      requestAnimationFrame(run);
    });
    document.fonts?.ready?.then(() => {
      if (cancelled || locked) return;
      run();
      requestAnimationFrame(run);
    });
    const ro = new ResizeObserver(run);
    ro.observe(scroller);
    if (trackRef.current) ro.observe(trackRef.current);
    const stop = window.setTimeout(() => {
      lock();
      ro.disconnect();
    }, 1600);
    scroller.addEventListener('wheel', lock, { passive: true });
    scroller.addEventListener('touchstart', lock, { passive: true });
    scroller.addEventListener('pointerdown', lock);
    return () => {
      cancelled = true;
      lock();
      cancelAnimationFrame(raf1);
      window.clearTimeout(stop);
      ro.disconnect();
      scroller.removeEventListener('wheel', lock);
      scroller.removeEventListener('touchstart', lock);
      scroller.removeEventListener('pointerdown', lock);
    };
  }, [nodes]);

  useLayoutEffect(() => {
    const col = colRef.current;
    const track = trackRef.current;
    const scroller = track && closestScroller(track);
    if (!col || !track || !scroller) return;
    let raf = 0;
    let lastKey = '';
    const sightRatio = () => {
      const r = parseFloat(getComputedStyle(col).getPropertyValue('--tl-lente-sight'));
      return Number.isFinite(r) && r > 0 ? r : 0.47;
    };
    const sightY = () => {
      const s = scroller.getBoundingClientRect();
      return s.top + scroller.clientHeight * sightRatio();
    };
    const axisX = () => {
      const cs = getComputedStyle(track);
      const gutter = parseFloat(cs.paddingLeft) || 0;
      const colW = parseFloat(cs.getPropertyValue('--tl-col')) || 24;
      return track.getBoundingClientRect().left + gutter + colW / 2 - col.getBoundingClientRect().left;
    };
    const yearSections = () => {
      const years = [...track.querySelectorAll('.tl-year')];
      return years.map((el, i) => {
        const next = years[i + 1];
        let end = el;
        let n = el.nextElementSibling;
        while (n && n !== next) {
          end = n;
          n = n.nextElementSibling;
        }
        const top = el.getBoundingClientRect().top;
        const bottom = end.getBoundingClientRect().bottom;
        return { el, year: Number(el.getAttribute('data-mirino-label')), top, bottom };
      });
    };
    const yearAtSight = () => {
      const y = sightY();
      const sections = yearSections();
      if (!sections.length) return null;
      return sections.find((s) => y >= s.top - 1 && y <= s.bottom + 1)
        || [...sections].reverse().find((s) => s.top <= y)
        || sections[0];
    };
    const place = () => {
      const axis = axisX();
      col.style.setProperty('--tl-mirino-x', `${Math.round(axis)}px`);
      const sBox = scroller.getBoundingClientRect();
      const cBox = col.getBoundingClientRect();
      const mid = sBox.top + scroller.clientHeight * sightRatio();
      const cs = getComputedStyle(col);
      const lenteH = parseFloat(cs.getPropertyValue('--tl-lente-size')) || 64;
      col.style.setProperty('--tl-mirino-y', `${Math.round(mid - lenteH / 2 - cBox.top)}px`);
      const inset = parseFloat(cs.getPropertyValue('--tl-lente-axis-inset')) || 16;
      const pad = parseFloat(cs.getPropertyValue('--tl-lente-pad')) || 26;
      const anno = col.querySelector('[data-testid="tl-mirino-anno"]');
      const glyphs = measureYearGlyphs(anno, (anno?.textContent || '').trim() || '0000');
      const inkW = glyphs.inkW || glyphs.boxW;
      const padLcss = Math.max(0, pad - glyphs.leftBearing);
      const padRcss = Math.max(0, pad - glyphs.rightBearing);
      const lenteW = inkW > 0 ? Math.ceil(inkW + pad * 2) : (parseFloat(cs.getPropertyValue('--tl-lente-width')) || 124);
      const viewRight = Math.min(cBox.right, window.innerWidth) - cBox.left - 6;
      const minClear = 8;
      let left = Math.max(6, axis - inset);
      // Equal glyph padding stays; if the axis would touch the year, shift the lens
      // so the year ink stays at least minClear past the axis.
      if ((left + pad) - axis < minClear) {
        left = Math.max(6, axis - pad + minClear);
      }
      if (left + lenteW > viewRight) left = Math.max(6, viewRight - lenteW);
      col.style.setProperty('--tl-lente-left', `${Math.round(left)}px`);
      col.style.setProperty('--tl-lente-in-axis', `${Math.round(axis - left)}px`);
      col.style.setProperty('--tl-lente-width', `${Math.round(lenteW)}px`);
      col.style.setProperty('--tl-lente-pad-left', `${padLcss}px`);
      col.style.setProperty('--tl-lente-pad-right', `${padRcss}px`);
      col.style.setProperty('--tl-year-ink-w', `${inkW}px`);
      col.style.setProperty('--tl-year-ink-left', `${glyphs.leftBearing}px`);
      col.dataset.lenteYearW = String(inkW);
      col.dataset.lenteInkLeft = String(glyphs.leftBearing);
      col.dataset.lenteInkW = String(inkW);
      col.dataset.lentePad = String(pad);
      const glass = 'blur(5px) saturate(1.4) brightness(1.05)';
      for (const el of col.querySelectorAll('.tl-lente')) {
        el.style.backdropFilter = glass;
        el.style.webkitBackdropFilter = glass;
      }
      syncFrost();
    };
    const frostCss = () => {
      if (frostCss.text) return frostCss.text;
      let css = '';
      for (const sheet of document.styleSheets) {
        try { css += [...sheet.cssRules].map((r) => r.cssText).join('\n'); } catch { /* ignore */ }
      }
      frostCss.text = css;
      return css;
    };
    const fillFrost = (host) => {
      const inner = host?.querySelector('[data-frost-inner]');
      if (!inner) return;
      const n = String(track.querySelectorAll('li').length);
      let root = frostRoots.get(inner);
      if (!root) {
        root = inner.attachShadow({ mode: 'closed' });
        frostRoots.set(inner, root);
      }
      if (inner.dataset.cloned !== n || !root.querySelector('.tl-frost-clone')) {
        root.replaceChildren();
        const style = document.createElement('style');
        style.textContent = frostCss();
        root.appendChild(style);
        const clone = track.cloneNode(true);
        clone.removeAttribute('data-testid');
        for (const el of clone.querySelectorAll('[data-testid], [id]')) {
          el.removeAttribute('data-testid');
          el.removeAttribute('id');
        }
        clone.classList.add('tl-frost-clone');
        root.appendChild(clone);
        inner.dataset.cloned = n;
      }
      const clone = root.querySelector('.tl-frost-clone');
      if (!clone) return;
      const hr = host.getBoundingClientRect();
      const tr = track.getBoundingClientRect();
      const lente = col.querySelector('[data-testid="tl-mirino-lente"]');
      const lr = (lente || host).getBoundingClientRect();
      const cs = getComputedStyle(lente || host);
      const blur = (cs.getPropertyValue('--tl-frost-blur') || '3px').trim() || '3px';
      const scale = parseFloat(cs.getPropertyValue('--tl-frost-scale')) || 1.1;
      const originX = (lr.left + lr.width / 2) - tr.left;
      const originY = (lr.top + lr.height / 2) - tr.top;
      clone.style.position = 'absolute';
      clone.style.left = `${tr.left - hr.left}px`;
      clone.style.top = `${tr.top - hr.top}px`;
      clone.style.width = `${tr.width}px`;
      clone.style.margin = '0';
      clone.style.filter = `blur(${blur}) saturate(1.2)`;
      clone.style.transformOrigin = `${originX}px ${originY}px`;
      clone.style.transform = `scale(${scale})`;
      host.dataset.frostBlur = String(parseFloat(blur));
      host.dataset.frostScale = String(scale);
    };
    const syncFrost = () => {
      fillFrost(col.querySelector('[data-testid="tl-mirino-lente"]'));
      mixYearsUnder();
    };
    frostRef.current = syncFrost;
    // v32: l'anno della timeline NON si nasconde mai. Sotto la lente la copia sfocata dell'etichetta
    // sfuma in modo continuo con la distanza dal centro della lente (nessun on/off): al bordo si vede
    // entrare nel vetro, al centro resta solo l'anno nitido della lente.
    const YEAR_FADE_IN = 8; // px dal centro: copia sfocata trasparente
    const YEAR_FADE_OUT = 44; // px dal centro: copia sfocata piena
    const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
    const mixYearsUnder = () => {
      const lente = col.querySelector('[data-testid="tl-mirino-lente"]');
      const root = lente && frostRoots.get(lente.querySelector('[data-frost-inner]'));
      const clone = root?.querySelector('.tl-frost-clone');
      if (!lente || !clone) return;
      const lr = lente.getBoundingClientRect();
      const cy = lr.top + lr.height / 2;
      const real = track.querySelectorAll('.tl-year');
      const copies = clone.querySelectorAll('.tl-year');
      real.forEach((el, i) => {
        const text = el.querySelector('span:last-child') || el;
        const r = text.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - cy);
        const op = smooth((d - YEAR_FADE_IN) / (YEAR_FADE_OUT - YEAR_FADE_IN));
        if (copies[i]) copies[i].style.opacity = op.toFixed(3);
        el.dataset.lenteMix = (1 - op).toFixed(3);
      });
    };
    const rowY = (el) => {
      const dot = el.querySelector('.tli-dot');
      const box = (dot || el).getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const sync = () => {
      const y = sightY();
      const section = yearAtSight();
      const when = section ? String(section.year) : '';
      const above = [];
      const oggiEl = oggiRef.current;
      const afterOggi = !!(oggiEl && rowY(oggiEl) <= y + 2);
      for (const el of track.querySelectorAll('.tli')) {
        if (rowY(el) > y + 2) continue;
        const day = el.getAttribute('data-day');
        const g = days.find((d) => String(d.day) === String(day) || Number(d.day) === Number(day));
        if (g) above.push(...g.items);
      }
      const somma = sommaSopraMirino(above, afterOggi);
      const key = `${somma.incassato}|${somma.daRitirare}|${somma.inArrivo}|${somma.count}|${afterOggi}|${when}`;
      if (key === lastKey) return;
      lastKey = key;
      setMirino({ ...somma, when });
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        syncFrost();
        sync();
      });
    };
    const onResize = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        ensureSightPad(scroller);
        place();
        sync();
      });
    };
    ensureSightPad(scroller);
    place();
    sync();
    if (document.fonts?.ready) document.fonts.ready.then(() => { place(); syncFrost(); });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(onResize);
    ro.observe(scroller);
    ro.observe(track);
    ro.observe(col);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      scroller.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
  }, [nodes, days]);

  useEffect(() => {
    const tot = colRef.current?.querySelector('[data-testid="tl-mirino-totale"]');
    if (!tot) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    tot.classList.remove('is-tick');
    void tot.offsetWidth;
    tot.classList.add('is-tick');
  }, [mirino.count, mirino.totale]);

  useLayoutEffect(() => {
    const col = colRef.current;
    const sum = col?.querySelector('[data-testid="tl-mirino-sum"]');
    if (!col || !sum) return;
    const inkW = Number(col.dataset.lenteYearW) || Number.parseFloat(getComputedStyle(col).getPropertyValue('--tl-year-ink-w')) || 0;
    if (inkW && Math.abs(inkW - sumBudget) > 0.5) setSumBudget(inkW);
    const run = () => fitLenteSum(sum);
    run();
    sum.addEventListener('tl-fit', run);
    return () => sum.removeEventListener('tl-fit', run);
  }, [mirino.count, mirino.totale, mirino.incassato, mirino.daRitirare, mirino.inArrivo, mirino.afterOggi, sumBudget]);

  useLayoutEffect(() => {
    frostRef.current();
  });

  return (
    <div
      className="screen screen-enter screen-pin"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.classList.remove('screen-enter');
      }}
    >
      <div className="scad-riga" data-testid="scadenze-hero">
        {next ? (
          <>
            <span className="scad-riga-lab">Prossima</span>
            <strong data-testid="prossima-data">{formatDate(next.day)}</strong>
            <span data-testid="prossima-riepilogo">
              {next.count === 1 ? '1 buono' : `${next.count} buoni`} · {formatEUR(next.totale)}
              {next.days > 0 ? ` · tra ${gg(next.days)}` : next.days === 0 ? ' · oggi' : ''}
            </span>
          </>
        ) : (
          <span data-testid="prossima-data">Nessuna scadenza futura</span>
        )}
      </div>

      {items.length === 0 ? (
        <div className="body-pad screen-col">
          <div className="screen-scroll" data-testid="list-scroll">
            <div className="empty">
              <div className="icon">📅</div>
              <p>Nessuna data da mostrare: aggiungi un buono con scadenza.</p>
              <button className="btn primary" style={{ marginTop: 14, width: 'auto', padding: '0 24px' }} onClick={onGoAdd}>
                Aggiungi il primo buono
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="body-pad screen-col has-mirino" ref={colRef}>
          <div className="screen-scroll" data-testid="list-scroll">
            <div className="tl-track" data-testid="tl-track" ref={trackRef}>
              <div className="tl-rail" aria-hidden="true" data-testid="tl-rail">
                <div className="tl-rail-hi" data-testid="tl-rail-hi" />
              </div>
              <ol className="timeline-list">
              {nodes.map((n) => {
                if (n.type === 'year') {
                  return (
                    <li
                      key={`y-${n.year}`}
                      className={`tl-year${n.era === 'past' ? ' is-past-year' : ''}`}
                      data-testid={`tli-anno-${n.year}`}
                      data-era={n.era}
                      data-mirino-label={String(n.year)}
                    >
                      <span aria-hidden="true" />
                      <span>{n.year}</span>
                    </li>
                  );
                }
                if (n.type === 'month') {
                  return (
                    <li
                      key={n.key}
                      className={`tl-month${n.current ? ' is-current' : ''}${n.era === 'past' ? ' is-past-year' : ''}`}
                      data-testid={n.current ? 'tli-mese-corrente' : 'tli-mese'}
                      data-era={n.era}
                      data-mirino-label={n.label}
                    >
                      <span aria-hidden="true" />
                      <span>{n.label}</span>
                    </li>
                  );
                }
                if (n.type === 'oggi') {
                  return (
                    <li key="oggi" className="tl-oggi" data-testid="tli-oggi" ref={oggiRef} data-mirino-label="Oggi">
                      <span className="tli-dot" aria-hidden="true" />
                      <span className="tl-oggi-lab">Oggi</span>
                    </li>
                  );
                }
                const g = n;
                const isNext = next != null && g.day === next.day;
                const onlyRit = g.allRitirati;
                return (
                  <li
                    key={g.day}
                    className={`tli${onlyRit ? ' is-ritirato' : ''}${!onlyRit && g.past ? ' past' : ''}${g.soon && !g.past ? ' soon' : ''}${isNext ? ' next' : ''}${g.count > 1 ? ' is-group' : ''}`}
                    data-testid={`scadenza-giorno-${g.day}`}
                    data-count={g.count}
                    data-day={g.day}
                    data-mirino-label={formatDate(g.day)}
                  >
                    <span className="tli-dot" aria-hidden="true" data-testid={onlyRit ? 'tli-dot-ritirato' : undefined} />
                    {onlyRit ? (
                      <div className="tli-ritirati">
                        {g.items.map((e) => (
                          <button
                            key={e.bond.id}
                            type="button"
                            className="tli-ritirato"
                            data-testid={`tli-ritirato-${e.bond.id}`}
                            onClick={() => onOpenBond(e.bond.id)}
                          >
                            <span className="tli-rit-date">{dateRitiro(e)}</span>
                            <span className="tli-amt">{e.incassato == null ? '—' : formatEUR(e.incassato)}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="tli-card tli-bundle">
                        <div className="tli-head">
                          <span className="tli-date">{formatDate(g.day)}</span>
                          {g.count > 1 && (
                            <span className="pill" data-testid="conteggio-giorno">
                              {g.count} buoni · {formatEUR(g.totale)}
                            </span>
                          )}
                          {g.past ? (
                            <span className="pill scaduto">Scaduto</span>
                          ) : g.soon ? (
                            <span className="pill warn">{g.days === 0 ? 'Oggi' : `Tra ${gg(g.days)}`}</span>
                          ) : isNext ? (
                            <span className="pill next">Prossima</span>
                          ) : null}
                        </div>
                        <ul className="tli-elenco">
                          {g.items.map((e) => (
                            e.ritirato ? (
                              <li key={e.bond.id}>
                                <button
                                  type="button"
                                  className="tli-ritirato"
                                  data-testid={`tli-ritirato-${e.bond.id}`}
                                  onClick={() => onOpenBond(e.bond.id)}
                                >
                                  <span className="tli-rit-date">{dateRitiro(e)}</span>
                                  <span className="tli-amt">{e.incassato == null ? '—' : formatEUR(e.incassato)}</span>
                                </button>
                              </li>
                            ) : (
                              <li key={e.bond.id}>
                                <button
                                  type="button"
                                  className="tli-line"
                                  data-testid={`tli-buono-${e.bond.id}`}
                                  onClick={() => onOpenBond(e.bond.id)}
                                >
                                  <span className="tli-line-main">
                                    <span className="tli-name">
                                      {e.bond.serie || 'Buono'}
                                      {e.bond.numero ? ` · n. ${e.bond.numero}` : ''}
                                    </span>
                                    <span className="tli-meta">{who(e.bond)}</span>
                                  </span>
                                  <span className="tli-amt">{formatEUR(e.netto)}</span>
                                </button>
                              </li>
                            )
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
              </ol>
            </div>
            <div className="tl-end-pad" data-testid="tl-end-pad" aria-hidden="true" />
          </div>
          <div
            className={`tl-mirino${mirino.afterOggi ? ' is-future' : ' is-past'}`}
            data-testid="tl-mirino"
            data-era={mirino.afterOggi ? 'future' : 'past'}
            data-year={mirino.when || ''}
            data-count={String(mirino.count)}
            data-totale={String(mirino.totale)}
          >
            <div className="tl-lente" data-testid="tl-mirino-lente">
              <div className="tl-lente-frost" aria-hidden="true">
                <div className="tl-lente-frost-inner" data-frost-inner="" />
              </div>
              <div className="tl-lente-body">
                <span className="tl-lente-anno" data-testid="tl-mirino-anno" key={mirino.when}>{mirino.when}</span>
                <span className="tl-lente-sum" data-testid="tl-mirino-sum" aria-live="polite">
                  <span className="tl-mirino-tot" data-testid="tl-mirino-totale" data-count={String(mirino.count)} data-value={String(mirino.totale)}>
                    {formatMirinoSumLine(mirino, sumBudget)}
                  </span>
                  {mirino.incassato > 0 || mirino.daRitirare > 0 || (mirino.afterOggi && mirino.inArrivo > 0) ? (
                    <span className="tl-mirino-dots">
                      {mirino.incassato > 0 ? (
                        <span data-testid="tl-mirino-incassato" data-value={String(mirino.incassato)} title={`Incassato ${formatEUR(mirino.incassato)}`} />
                      ) : null}
                      {mirino.daRitirare > 0 ? (
                        <span data-testid="tl-mirino-daritirare" data-value={String(mirino.daRitirare)} title={`Da ritirare ${formatEUR(mirino.daRitirare)}`} />
                      ) : null}
                      {mirino.afterOggi && mirino.inArrivo > 0 ? (
                        <span data-testid="tl-mirino-inarrivo" data-value={String(mirino.inArrivo)} title={`In arrivo ${formatEUR(mirino.inArrivo)}`} />
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </div>
              <span className="tl-lente-glass" aria-hidden="true" />
            </div>
            <span className="tl-mirino-tacca" data-testid="tl-mirino-tacca" aria-hidden="true" />
          </div>
        </div>
      )}
    </div>
  );
}
