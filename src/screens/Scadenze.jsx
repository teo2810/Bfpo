import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatDate, formatEUR } from '../lib/quote.js';
import { buildTimeline, groupTimelineByDay, nodiLineaTempo, sommaSopraMirino } from '../lib/scadenze.js';

const gg = (n) => (n === 1 ? '1 giorno' : `${n} giorni`);

function dateRitiro(e) {
  const ritiro = e.dataRimborso ? formatDate(e.dataRimborso) : null;
  const scad = e.dataScadenza ? formatDate(e.dataScadenza) : null;
  if (ritiro && scad && ritiro !== scad) return `${ritiro} · scad. ${scad}`;
  return ritiro || scad || 'Ritirato';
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
  const colRef = useRef(null);
  const magnifyRef = useRef({ fill() {}, sync() {} });
  const [mirino, setMirino] = useState({
    incassato: 0, daRitirare: 0, inArrivo: 0, totale: 0, count: 0, afterOggi: false, when: '',
  });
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
    const sightY = () => {
      const s = scroller.getBoundingClientRect();
      return s.top + scroller.clientHeight * 0.5;
    };
    const axisX = () => {
      const cs = getComputedStyle(track);
      const gutter = parseFloat(cs.paddingLeft) || 0;
      const colW = parseFloat(cs.getPropertyValue('--tl-col')) || 24;
      return track.getBoundingClientRect().left + gutter + colW / 2 - col.getBoundingClientRect().left;
    };
    const markY = (el) => {
      const dot = el.querySelector('.tli-dot');
      const box = (dot || el).getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const place = () => {
      const axis = axisX();
      col.style.setProperty('--tl-mirino-x', `${Math.round(axis)}px`);
      const sBox = scroller.getBoundingClientRect();
      const cBox = col.getBoundingClientRect();
      col.style.setProperty('--tl-mirino-y', `${Math.round(sBox.top + scroller.clientHeight * 0.5 - cBox.top)}px`);
      const cs = getComputedStyle(col);
      const lenteW = parseFloat(cs.getPropertyValue('--tl-lente-width')) || 168;
      const inset = parseFloat(cs.getPropertyValue('--tl-lente-axis-inset')) || 20;
      const pad = 8;
      const minLeft = Math.max(pad, sBox.left - cBox.left + pad, 0);
      const maxLeft = Math.min(cBox.width, sBox.right - cBox.left) - lenteW - pad;
      const left = Math.max(minLeft, Math.min(axis - inset, Math.max(minLeft, maxLeft)));
      col.style.setProperty('--tl-lente-left', `${Math.round(left)}px`);
    };
    const cloneHost = () => col.querySelector('[data-testid="tl-mirino-clone"]');
    const shadowOf = (host) => {
      if (magnifyRef.current.host === host) return magnifyRef.current.root;
      let root;
      try {
        root = host.attachShadow({ mode: 'closed' });
      } catch {
        return null;
      }
      magnifyRef.current.host = host;
      magnifyRef.current.root = root;
      return root;
    };
    const fillClone = () => {
      const host = cloneHost();
      if (!host) return;
      const root = shadowOf(host);
      if (!root) return;
      root.replaceChildren();
      const freeze = document.createElement('style');
      freeze.textContent = '*{animation:none!important;transition:none!important;pointer-events:none!important}';
      root.appendChild(freeze);
      for (const sheet of document.querySelectorAll('link[rel="stylesheet"], style')) {
        root.appendChild(sheet.cloneNode(true));
      }
      const copy = track.cloneNode(true);
      copy.removeAttribute('id');
      copy.removeAttribute('data-testid');
      copy.setAttribute('aria-hidden', 'true');
      copy.querySelectorAll('[id], [data-testid]').forEach((el) => {
        el.removeAttribute('id');
        el.removeAttribute('data-testid');
      });
      copy.querySelectorAll('[aria-live]').forEach((el) => el.removeAttribute('aria-live'));
      root.appendChild(copy);
    };
    const cloneTrack = () => {
      const host = cloneHost();
      const root = host && magnifyRef.current.host === host ? magnifyRef.current.root : null;
      return root ? root.querySelector('.tl-track') : null;
    };
    const syncMagnify = () => {
      const host = cloneHost();
      const lente = col.querySelector('[data-testid="tl-mirino-lente"]');
      if (!host || !lente) return;
      if (!cloneTrack()) fillClone();
      const copy = cloneTrack();
      if (!copy) return;
      const hi = track.style.getPropertyValue('--tl-hi');
      if (hi) copy.style.setProperty('--tl-hi', hi);
      const lBox = lente.getBoundingClientRect();
      const tBox = track.getBoundingClientRect();
      const scale = parseFloat(getComputedStyle(col).getPropertyValue('--tl-lente-scale')) || 1.2;
      const cx = lBox.left + lBox.width / 2;
      const cy = lBox.top + lBox.height / 2;
      const ox = cx - tBox.left;
      const oy = cy - tBox.top;
      host.style.width = `${tBox.width}px`;
      host.style.height = `${tBox.height}px`;
      host.style.transformOrigin = `${ox}px ${oy}px`;
      const tx = lBox.width / 2 - ox;
      const ty = lBox.height / 2 - oy;
      host.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    };
    const sync = () => {
      const y = sightY();
      const above = [];
      let when = '';
      let afterOggi = false;
      const oggiEl = oggiRef.current;
      if (oggiEl) afterOggi = markY(oggiEl) <= y + 2;
      for (const el of track.querySelectorAll('.tli, .tl-oggi, .tl-month, .tl-year')) {
        if (markY(el) > y + 2) continue;
        const label = el.getAttribute('data-mirino-label');
        if (label) when = label;
        if (el.classList.contains('tli')) {
          const day = Number(el.getAttribute('data-day'));
          const g = days.find((d) => Number(d.day) === day);
          if (g) above.push(...g.items);
        }
      }
      const somma = sommaSopraMirino(above, afterOggi);
      const key = `${somma.incassato}|${somma.daRitirare}|${somma.inArrivo}|${somma.count}|${afterOggi}|${when}`;
      if (key === lastKey) return;
      lastKey = key;
      setMirino({ ...somma, when });
    };
    const textSel = '.tli-name, .tli-meta, .tli-amt, .tli-date, .tli-rit-date, .tl-oggi-lab, .tl-year > span:last-child, .tl-month > span:last-child, .tli-head .pill';
    const textRects = (el) => {
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 3) {
          if (!n.textContent.trim()) return;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) {
            if (r.width > 1 && r.height > 1) out.push(r);
          }
        } else if (n.nodeType === 1) {
          for (const c of n.childNodes) walk(c);
        }
      };
      walk(el);
      if (!out.length) {
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) out.push(r);
      }
      return out;
    };
    const area = (a, b) => {
      const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return x * y;
    };
    const pillHitsText = (pr, lr) => {
      for (const el of scroller.querySelectorAll(textSel)) {
        if (el.closest('[data-testid="tl-mirino"]')) continue;
        for (const r of textRects(el)) {
          const hit = area(pr, r);
          if (hit <= 1) continue;
          const ir = {
            left: Math.max(pr.left, r.left),
            top: Math.max(pr.top, r.top),
            right: Math.min(pr.right, r.right),
            bottom: Math.min(pr.bottom, r.bottom),
          };
          const covered = lr ? area(ir, lr) : 0;
          if (hit - covered > 1) return true;
        }
      }
      return false;
    };
    const nudgePill = () => {
      const pill = col.querySelector('[data-testid="tl-mirino-pill"]');
      const lente = col.querySelector('[data-testid="tl-mirino-lente"]');
      if (!pill || !lente) return;
      const s = scroller.getBoundingClientRect();
      const cBox = col.getBoundingClientRect();
      const l = lente.getBoundingClientRect();
      let left = l.right - 8 - cBox.left;
      pill.style.setProperty('--tl-pill-left', `${Math.round(left)}px`);
      pill.style.setProperty('--tl-pill-shift-y', '0px');
      let pr = pill.getBoundingClientRect();
      if (pr.right > s.right - 6) {
        left -= pr.right - (s.right - 6);
        const minLeft = l.left - cBox.left;
        left = Math.max(minLeft, left);
        pill.style.setProperty('--tl-pill-left', `${Math.round(left)}px`);
        pr = pill.getBoundingClientRect();
      }
      const maxShift = Math.max(8, Math.round((l.height + pr.height) / 2 - 2));
      const shifts = [0];
      for (let i = 4; i <= maxShift; i += 4) shifts.push(-i, i);
      for (const y of shifts) {
        pill.style.setProperty('--tl-pill-shift-y', `${y}px`);
        const box = pill.getBoundingClientRect();
        if (box.top < s.top + 4 || box.bottom > s.bottom - 4) continue;
        const overlapY = Math.max(0, Math.min(box.bottom, l.bottom) - Math.max(box.top, l.top));
        const overlapX = Math.max(0, Math.min(box.right, l.right) - Math.max(box.left, l.left));
        const gapX = box.left > l.right ? box.left - l.right : box.right < l.left ? l.left - box.right : 0;
        if (overlapY < 4 && gapX > 8 && overlapX < 4) continue;
        if (!pillHitsText(box, l)) return;
      }
      pill.style.setProperty('--tl-pill-shift-y', '0px');
    };
    magnifyRef.current = { fill: fillClone, sync: syncMagnify };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        syncMagnify();
        sync();
        nudgePill();
      });
    };
    const onResize = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        ensureSightPad(scroller);
        place();
        syncMagnify();
        sync();
        nudgePill();
      });
    };
    ensureSightPad(scroller);
    place();
    fillClone();
    syncMagnify();
    sync();
    nudgePill();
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

  useLayoutEffect(() => {
    const host = colRef.current?.querySelector('[data-testid="tl-mirino-clone"]');
    if (host && magnifyRef.current.host !== host) magnifyRef.current.fill();
    magnifyRef.current.sync();
  });

  return (
    <div className="screen screen-enter screen-pin">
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
            className={`tl-mirino${mirino.afterOggi ? ' is-future' : ''}`}
            data-testid="tl-mirino"
            data-era={mirino.afterOggi ? 'future' : 'past'}
          >
            <div className="tl-lente" data-testid="tl-mirino-lente" aria-hidden="true">
              <div className="tl-lente-clip">
                <div className="tl-lente-clone" data-testid="tl-mirino-clone" aria-hidden="true" />
              </div>
              <span className="tl-lente-glass" />
            </div>
            <span className="tl-mirino-tacca" data-testid="tl-mirino-tacca" aria-hidden="true" />
            <div className="tl-mirino-pill" data-testid="tl-mirino-pill" aria-live="polite">
              {mirino.when ? <span className="tl-mirino-when" data-testid="tl-mirino-when">{mirino.when}</span> : null}
              <span className="tl-mirino-row">
                <span className="tl-mirino-tot" data-testid="tl-mirino-totale">
                  {mirino.count === 0
                    ? 'Nessun buono sopra'
                    : `${formatEUR(mirino.totale)} · ${mirino.count === 1 ? '1 buono' : `${mirino.count} buoni`}`}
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
          </div>
        </div>
      )}
    </div>
  );
}
