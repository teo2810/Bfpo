import { useLayoutEffect, useMemo, useRef } from 'react';
import { formatDate, formatEUR } from '../lib/quote.js';
import { buildTimeline, groupTimelineByDay, nodiLineaTempo } from '../lib/scadenze.js';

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
  if (Math.abs(spacer.offsetHeight - extra) > 1) spacer.style.height = `${extra}px`;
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
        <div className="body-pad screen-col">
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
                    >
                      <span aria-hidden="true" />
                      <span>{n.label}</span>
                    </li>
                  );
                }
                if (n.type === 'oggi') {
                  return (
                    <li key="oggi" className="tl-oggi" data-testid="tli-oggi" ref={oggiRef}>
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
        </div>
      )}
    </div>
  );
}
