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

export default function Scadenze({ bonds, onOpenBond, onGoAdd }) {
  const now = useMemo(() => new Date(), [bonds]);
  const items = useMemo(() => buildTimeline(bonds, now), [bonds, now]);
  const days = useMemo(() => groupTimelineByDay(items), [items]);
  const nodes = useMemo(() => nodiLineaTempo(days, now), [days, now]);
  const next = days.find((g) => g.days >= 0 && !g.allRitirati);
  const trackRef = useRef(null);
  const oggiRef = useRef(null);
  const yearNowRef = useRef(null);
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
      const yearEl = yearNowRef.current;
      const start = yearEl ? Math.max(0, yearEl.getBoundingClientRect().top - tr.top) : 0;
      track.style.setProperty('--tl-hi-start', `${start}px`);
      track.style.setProperty('--tl-hi', `${Math.max(start, y)}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(track);
    ro.observe(oggi);
    if (yearNowRef.current) ro.observe(yearNowRef.current);
    return () => ro.disconnect();
  }, [nodes]);

  useLayoutEffect(() => {
    const el = oggiRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(id);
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
                      ref={n.era === 'current' ? yearNowRef : undefined}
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
          </div>
        </div>
      )}
    </div>
  );
}
