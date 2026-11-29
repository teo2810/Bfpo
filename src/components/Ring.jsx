/** Anello di avanzamento (0–1) con valore e didascalia al centro. */
export default function Ring({ value, label, caption, size, stroke = 'var(--ring)', segments }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const segs = Array.isArray(segments) && segments.length
    ? segments
      .map((s) => ({ frac: Math.max(0, Number(s.frac) || 0), stroke: s.stroke || stroke }))
      .filter((s) => s.frac > 0)
    : [{ frac: value == null ? 0 : Math.min(1, Math.max(0, value)), stroke }];
  let acc = 0;
  const dim = size ? { width: size, height: size } : undefined;
  return (
    <div className="ring" style={dim} role="img" aria-label={`${label} ${caption}`}>
      <svg viewBox="0 0 86 86" width="100%" height="100%" aria-hidden="true">
        <circle cx="43" cy="43" r={r} fill="none" stroke="rgba(246,241,232,0.14)" strokeWidth="7" />
        {segs.map((s, i) => {
          const frac = Math.min(Math.max(0, 1 - acc), s.frac);
          const dash = `${c * frac} ${c}`;
          const offset = -c * acc;
          acc += frac;
          return (
            <circle
              key={i}
              cx="43"
              cy="43"
              r={r}
              fill="none"
              stroke={s.stroke}
              strokeWidth="7"
              strokeLinecap={segs.length > 1 ? 'butt' : 'round'}
              strokeDasharray={dash}
              strokeDashoffset={offset}
              transform="rotate(-90 43 43)"
              style={{ transition: 'stroke-dasharray 600ms var(--ease-out), stroke-dashoffset 600ms var(--ease-out)' }}
            />
          );
        })}
      </svg>
      <div className="ring-text">
        <strong data-testid="ring-label" className={String(label).includes('€') ? 'is-amount' : undefined}>{label}</strong>
        <span data-testid="ring-caption">{caption}</span>
      </div>
    </div>
  );
}
