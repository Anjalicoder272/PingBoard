import { useEffect, useMemo, useRef, useState } from "react";
import { ms } from "../lib/format.js";
import { useTooltip } from "./Tooltip.jsx";

const PAD = { top: 12, right: 8, bottom: 24, left: 52 };

function niceMax(v) {
  if (v <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function timeLabel(date, range) {
  const d = new Date(date);
  return range === "24h"
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function ResponseChart({ points = [], range = "24h" }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null);
  const { showAt, hide, node } = useTooltip();
  const height = 220;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const innerW = width - PAD.left - PAD.right;
    const innerH = height - PAD.top - PAD.bottom;
    const t0 = points.length ? new Date(points[0].at).getTime() : 0;
    const t1 = points.length ? new Date(points[points.length - 1].at).getTime() : 1;
    const span = Math.max(t1 - t0, 1);
    const max = niceMax(Math.max(...points.map((p) => p.avgMs ?? 0), 1) * 1.1);
    const x = (p) => PAD.left + (points.length === 1 ? innerW / 2 : ((new Date(p.at).getTime() - t0) / span) * innerW);
    const y = (v) => PAD.top + innerH - (v / max) * innerH;
    const withData = points.filter((p) => p.avgMs != null);
    const line = withData.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(1)},${y(p.avgMs).toFixed(1)}`).join("");
    const area = withData.length > 1 ? `${line}L${x(withData.at(-1)).toFixed(1)},${PAD.top + innerH}L${x(withData[0]).toFixed(1)},${PAD.top + innerH}Z` : "";
    const yTicks = [0, max / 2, max];
    const xTicks = points.length > 1 ? [0, 0.33, 0.66, 1].map((f) => points[Math.round(f * (points.length - 1))]) : points;
    return { innerW, innerH, x, y, line, area, yTicks, xTicks };
  }, [points, width]);

  if (!points.length) {
    return (
      <div className="chart" ref={wrap} style={{ display: "grid", placeItems: "center" }}>
        <span className="muted">No checks in this range yet.</span>
      </div>
    );
  }

  function onMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best = null;
    let bestDist = Infinity;
    for (const p of points) {
      const d = Math.abs(geo.x(p) - px);
      if (d < bestDist) { best = p; bestDist = d; }
    }
    if (!best) return;
    setHover(best);
    const cy = best.avgMs != null ? geo.y(best.avgMs) : PAD.top + geo.innerH;
    showAt(
      rect.left + geo.x(best),
      rect.top + cy,
      <>
        <strong>{best.avgMs != null ? ms(best.avgMs) : "No response"}</strong> avg
        <br />
        {new Date(best.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
        {best.down ? <><br />{best.down} of {best.total} checks failed</> : null}
      </>,
    );
  }

  return (
    <div className="chart" ref={wrap}>
      <svg viewBox={`0 0 ${width} ${height}`} onMouseMove={onMove} onMouseLeave={() => { setHover(null); hide(); }} role="img" aria-label="Response time chart">
        <g className="grid">
          {geo.yTicks.map((v) => <line key={v} x1={PAD.left} x2={width - PAD.right} y1={geo.y(v)} y2={geo.y(v)} />)}
        </g>
        <g className="axis">
          {geo.yTicks.map((v) => <text key={v} x={PAD.left - 10} y={geo.y(v) + 4} textAnchor="end">{ms(v)}</text>)}
          {geo.xTicks.map((p, i) => (
            <text key={`${p.at}-${i}`} x={geo.x(p)} y={height - 4} textAnchor={i === 0 ? "start" : i === geo.xTicks.length - 1 ? "end" : "middle"}>
              {timeLabel(p.at, range)}
            </text>
          ))}
        </g>
        {geo.area && <path className="area" d={geo.area} />}
        <path className="line" d={geo.line} />
        {points.map((p) => (p.down ? <rect key={p.at} className="down-mark" x={geo.x(p) - 1.5} y={PAD.top + geo.innerH - 10} width="3" height="10" rx="1" /> : null))}
        {hover && (
          <g>
            <line className="cursor" x1={geo.x(hover)} x2={geo.x(hover)} y1={PAD.top} y2={PAD.top + geo.innerH} />
            {hover.avgMs != null && <circle className="cursor-dot" cx={geo.x(hover)} cy={geo.y(hover.avgMs)} r="4" />}
          </g>
        )}
        <rect x={PAD.left} y={PAD.top} width={geo.innerW} height={geo.innerH} fill="transparent" />
      </svg>
      {node}
    </div>
  );
}
