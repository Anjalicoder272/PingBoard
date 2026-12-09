import { pct, shortDate } from "../lib/format.js";
import { useTooltip } from "./Tooltip.jsx";

function level(day) {
  if (day.uptime == null) return "none";
  if (day.uptime >= 99) return "up";
  if (day.uptime >= 95) return "warn";
  return "down";
}

export default function UptimeBars({ bars = [] }) {
  const { show, hide, node } = useTooltip();
  return (
    <div>
      <div className="bars" role="img" aria-label={`Daily uptime for the last ${bars.length} days`}>
        {bars.map((d) => (
          <span
            key={d.date}
            data-level={level(d)}
            onMouseEnter={(e) =>
              show(
                e,
                <>
                  <strong>{shortDate(d.date)}</strong>
                  <br />
                  {d.uptime == null ? "No data" : `${pct(d.uptime)} uptime · ${d.checks} checks${d.down ? ` · ${d.down} failed` : ""}`}
                </>,
              )
            }
            onMouseLeave={hide}
          />
        ))}
      </div>
      <div className="bars-legend">
        <span>{bars.length} days ago</span>
        <span>Today</span>
      </div>
      {node}
    </div>
  );
}
