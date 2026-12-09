// Response-time sparkline for the monitor list. Failed checks are drawn as red ticks on the baseline.
export default function Sparkline({ checks = [], width = 180, height = 32 }) {
  if (checks.length < 2) {
    return (
      <svg className="spark" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line x1="0" x2={width} y1={height - 2} y2={height - 2} stroke="var(--line-strong)" strokeDasharray="2 4" />
      </svg>
    );
  }
  // Scale to the observed range (with headroom) so normal jitter is visible instead of a flat line.
  const values = checks.filter((c) => c.ok && c.ms != null).map((c) => c.ms);
  const hi = values.length ? Math.max(...values) : 1;
  const lo = values.length ? Math.min(...values) : 0;
  const pad = Math.max((hi - lo) * 0.35, hi * 0.08, 5);
  const top = hi + pad;
  const bottom = Math.max(0, lo - pad);
  const step = width / (checks.length - 1);
  const y = (v) => height - 3 - ((v - bottom) / (top - bottom)) * (height - 8);
  const points = checks.map((c, i) => [i * step, c.ok ? y(c.ms ?? 0) : height - 3]);
  const line = points.map(([x, py], i) => `${i ? "L" : "M"}${x.toFixed(1)},${py.toFixed(1)}`).join("");
  const area = `${line}L${width},${height}L0,${height}Z`;
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill="var(--chart-fill)" />
      <path d={line} fill="none" stroke="var(--chart-line)" strokeWidth="1.3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {checks.map((c, i) => (!c.ok ? <rect key={i} x={i * step - 1.5} y={height - 8} width="3" height="8" rx="1" fill="var(--down)" /> : null))}
    </svg>
  );
}
