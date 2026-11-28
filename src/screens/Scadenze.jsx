import { useEffect, useMemo, useRef } from 'react';
import { formatDate, formatEUR } from '../lib/quote.js';
import { buildTimeline, groupTimelineByDay, nodiLineaTempo } from '../lib/scadenze.js';

const gg = (n) => (n === 1 ? '1 giorno' : `${n} giorni`);

export default function Scadenze({ bonds, onOpenBond, onGoAdd }) {
  const items = useMemo(() => buildTimeline(bonds), [bonds]);
  const days = useMemo(() => groupTimelineByDay(items), [items]);
  const nodes = useMemo(() => nodiLineaTempo(days), [days]);
  const next = days.find((g) => g.days >= 0);
  const oggiRef = useRef(null);
  const who = (b) => (b.intestatari?.length ? b.intestatari.join(' e ') : 'Nessun intestatario');

  useEffect(() => {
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
            <ol className="timeline-list tl-track">
              {nodes.map((n) => {
                if (n.type === 'year') {
                  return (
                    <li key={`y-${n.year}`} className="tl-year" data-testid={`tli-anno-${n.year}`}>
                      <span aria-hidden="true" />
                      <span>{n.year}</span>
                    </li>
                  );
                }
                if (n.type === 'month') {
                  return (
                    <li key={n.key} className="tl-month" data-testid="tli-mese">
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
                return (
                  <li
                    key={g.day}
                    className={`tli${g.past ? ' past' : ''}${g.soon && !g.past ? ' soon' : ''}${isNext ? ' next' : ''}${g.count > 1 ? ' is-group' : ''}`}
                    data-testid={`scadenza-giorno-${g.day}`}
                    data-count={g.count}
                  >
                    <span className="tli-dot" aria-hidden="true" />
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
                        ))}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
