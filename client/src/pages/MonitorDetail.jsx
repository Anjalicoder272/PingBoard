import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useLive } from "../lib/live.jsx";
import { useToast } from "../lib/toast.jsx";
import { dateTime, duration, hostOf, intervalLabel, ms, pct, timeAgo, tz } from "../lib/format.js";
import { StatusDot, StatusPill } from "../components/Status.jsx";
import ResponseChart from "../components/ResponseChart.jsx";
import UptimeBars from "../components/UptimeBars.jsx";
import MonitorForm from "../components/MonitorForm.jsx";
import { ConfirmDialog } from "../components/Modal.jsx";
import { ArrowLeftIcon, EditIcon, ExternalIcon, PauseIcon, PlayIcon, RefreshIcon, TrashIcon } from "../components/Icons.jsx";

const RANGES = ["24h", "7d", "30d"];

export default function MonitorDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState("24h");
  const [series, setSeries] = useState(null);
  const [checks, setChecks] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState("");

  const loadAll = useCallback(() => {
    Promise.all([
      api(`/api/monitors/${id}?tz=${encodeURIComponent(tz)}`),
      api(`/api/monitors/${id}/checks?limit=15`),
      api(`/api/monitors/${id}/incidents`),
    ])
      .then(([d, c, i]) => { setData(d); setChecks(c.checks); setIncidents(i.incidents); setError(""); })
      .catch((err) => setError(err.status === 404 ? "This monitor doesn't exist or was deleted." : err.message));
  }, [id]);
  useEffect(loadAll, [loadAll]);

  useEffect(() => {
    const ctrl = new AbortController();
    setSeries(null);
    api(`/api/monitors/${id}/series?range=${range}`, { signal: ctrl.signal })
      .then((d) => setSeries(d.points))
      .catch((err) => { if (err.name !== "AbortError") setSeries([]); });
    return () => ctrl.abort();
  }, [id, range]);

  useLive(({ monitor, check }) => {
    if (monitor.id !== id) return;
    setData((d) => (d ? { ...d, monitor: { ...d.monitor, ...monitor } } : d));
    setChecks((list) => [{ id: `live-${check.createdAt}`, ...check }, ...list].slice(0, 15));
    if (!check.ok || monitor.status !== data?.monitor.status) {
      api(`/api/monitors/${id}/incidents`).then((i) => setIncidents(i.incidents)).catch(() => {});
    }
  });

  if (error) {
    return (
      <div className="empty">
        <h3>{error}</h3>
        <Link to="/app" className="btn">Back to monitors</Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="stack">
        <div className="skeleton" style={{ height: 60, width: "50%" }} />
        <div className="skeleton" style={{ height: 90 }} />
        <div className="skeleton" style={{ height: 260 }} />
      </div>
    );
  }

  const { monitor: m, stats, bars } = data;

  async function run(kind) {
    setBusy(kind);
    try {
      if (kind === "check") {
        const d = await api(`/api/monitors/${id}/check`, { method: "POST" });
        setData((x) => ({ ...x, monitor: { ...x.monitor, ...d.monitor } }));
        toast({ status: d.check?.ok ? "up" : "down", title: d.check?.ok ? `Responded in ${ms(d.check.responseMs)}` : "Check failed", description: d.check?.error || undefined });
        api(`/api/monitors/${id}/checks?limit=15`).then((c) => setChecks(c.checks));
      } else {
        const d = await api(`/api/monitors/${id}/${kind}`, { method: "POST" });
        setData((x) => ({ ...x, monitor: d.monitor }));
      }
    } catch (err) {
      toast({ status: "down", title: err.message });
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await api(`/api/monitors/${id}`, { method: "DELETE" });
      toast({ status: "paused", title: `Deleted ${m.name}` });
      navigate("/app");
    } catch (err) {
      toast({ status: "down", title: err.message });
      setBusy("");
    }
  }

  const open = incidents.find((i) => !i.resolvedAt);

  return (
    <>
      <Link to="/app" className="back"><ArrowLeftIcon /> All monitors</Link>

      <div className="detail-head">
        <div style={{ minWidth: 0 }}>
          <div className="detail-title">
            <h1>{m.name}</h1>
            <StatusPill status={m.status} />
          </div>
          <a className="detail-url mono" href={m.url} target="_blank" rel="noreferrer noopener">
            {hostOf(m.url)} <ExternalIcon width={13} height={13} />
          </a>
          <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>
            {m.status === "paused"
              ? `Paused ${timeAgo(m.statusChangedAt)}`
              : <>{m.status === "down" ? "Down" : m.status === "up" ? "Up" : "Checking"} for {duration(Date.now() - new Date(m.statusChangedAt))} · {m.method} every {intervalLabel(m.intervalSec)} · last check {timeAgo(m.lastCheckedAt)}</>}
          </p>
        </div>
        <div className="actions">
          {m.status !== "paused" && (
            <button type="button" className="btn" onClick={() => run("check")} disabled={busy === "check"}>
              {busy === "check" ? <span className="spinner" /> : <RefreshIcon />} Check now
            </button>
          )}
          {m.status === "paused"
            ? <button type="button" className="btn" onClick={() => run("resume")} disabled={!!busy}><PlayIcon /> Resume</button>
            : <button type="button" className="btn" onClick={() => run("pause")} disabled={!!busy}><PauseIcon /> Pause</button>}
          <button type="button" className="btn" onClick={() => setEditing(true)}><EditIcon /> Edit</button>
          <button type="button" className="btn btn-danger btn-icon" onClick={() => setConfirm(true)} aria-label="Delete monitor"><TrashIcon /></button>
        </div>
      </div>

      {m.status === "down" && (
        <div className="status-hero" data-status="down" style={{ margin: "0 0 20px", fontSize: 15 }}>
          <span className="dot" data-status="down" />
          <span>{m.lastError || "Not responding"}{open ? ` · down for ${duration(Date.now() - new Date(open.startedAt))}` : ""}</span>
        </div>
      )}

      <div className="stack">
        <div className="stats">
          <div className="stat">
            <div className="stat-label">Uptime · 24 hours</div>
            <div className="stat-value">{pct(stats.day?.uptime)}</div>
            <div className="stat-sub">{stats.day?.checks ?? 0} checks</div>
          </div>
          <div className="stat">
            <div className="stat-label">Uptime · 7 days</div>
            <div className="stat-value">{pct(stats.week?.uptime)}</div>
            <div className="stat-sub">{stats.week?.checks ?? 0} checks</div>
          </div>
          <div className="stat">
            <div className="stat-label">Uptime · 30 days</div>
            <div className="stat-value">{pct(stats.month?.uptime)}</div>
            <div className="stat-sub">{incidents.length} incident{incidents.length === 1 ? "" : "s"}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Avg response · 24h</div>
            <div className="stat-value">{ms(stats.day?.avgMs)}</div>
            <div className="stat-sub">last {ms(m.lastResponseMs)}</div>
          </div>
        </div>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Response time</h2>
            <div className="tabs" role="group" aria-label="Time range">
              {RANGES.map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>
              ))}
            </div>
          </div>
          <div className="card-pad">
            {series === null ? <div className="skeleton" style={{ height: 220 }} /> : <ResponseChart points={series} range={range} />}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Last 30 days</h2>
            <span className="muted" style={{ fontSize: 13 }}>{pct(stats.month?.uptime)} uptime</span>
          </div>
          <div className="card-pad"><UptimeBars bars={bars} /></div>
        </section>

        <div className="two-col">
          <section className="card">
            <div className="card-head"><h2 className="card-title">Recent checks</h2></div>
            {checks.length === 0
              ? <p className="muted card-pad">No checks yet.</p>
              : (
                <table className="table">
                  <thead><tr><th>Result</th><th>Time</th><th className="right">Code</th><th className="right">Response</th></tr></thead>
                  <tbody>
                    {checks.map((c) => (
                      <tr key={c.id || c.createdAt}>
                        <td>
                          <span className="result" title={c.error || undefined}>
                            <StatusDot status={c.ok ? "up" : "down"} />
                            <span className="truncate" style={{ maxWidth: 220 }}>{c.ok ? "OK" : c.error || "Failed"}</span>
                          </span>
                        </td>
                        <td className="muted num">{dateTime(c.createdAt)}</td>
                        <td className="right mono">{c.statusCode ?? "—"}</td>
                        <td className="right num">{ms(c.responseMs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
          </section>

          <section className="card">
            <div className="card-head"><h2 className="card-title">Incidents</h2></div>
            {incidents.length === 0
              ? (
                <div className="empty" style={{ padding: "36px 20px" }}>
                  <p>No incidents. {m.status === "up" ? "Everything has been running smoothly." : ""}</p>
                </div>
              )
              : incidents.map((i) => (
                <div className="incident" key={i.id}>
                  <StatusDot status={i.resolvedAt ? "up" : "down"} />
                  <div>
                    <div className="incident-title">{i.resolvedAt ? "Resolved" : "Ongoing"} · {i.cause || "Not responding"}</div>
                    <div className="incident-meta">Started {dateTime(i.startedAt)}{i.resolvedAt ? ` · lasted ${duration(new Date(i.resolvedAt) - new Date(i.startedAt))}` : ""}</div>
                  </div>
                </div>
              ))}
          </section>
        </div>
      </div>

      {editing && (
        <MonitorForm
          monitor={m}
          onClose={() => setEditing(false)}
          onSaved={(monitor) => { setEditing(false); setData((x) => ({ ...x, monitor })); toast({ status: "up", title: "Changes saved" }); }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={`Delete ${m.name}?`}
          description="Its check history and incidents will be deleted too. This can't be undone."
          busy={busy === "delete"}
          onConfirm={remove}
          onClose={() => setConfirm(false)}
        />
      )}
    </>
  );
}
