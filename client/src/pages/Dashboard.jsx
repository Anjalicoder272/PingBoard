import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useLive } from "../lib/live.jsx";
import { useToast } from "../lib/toast.jsx";
import { hostOf, ms, pct, timeAgo, intervalLabel } from "../lib/format.js";
import { StatusDot } from "../components/Status.jsx";
import Sparkline from "../components/Sparkline.jsx";
import MonitorForm from "../components/MonitorForm.jsx";
import Menu from "../components/Menu.jsx";
import { ConfirmDialog } from "../components/Modal.jsx";
import { EditIcon, PauseIcon, PlayIcon, PlusIcon, RefreshIcon, TrashIcon } from "../components/Icons.jsx";

const ORDER = { down: 0, pending: 1, up: 2, paused: 3 };

function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export default function Dashboard() {
  const [monitors, setMonitors] = useState(null);
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // null | "new" | monitor
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const now = useNow();

  const load = useCallback(() => {
    api("/api/monitors")
      .then((d) => { setMonitors(d.monitors); setLimit(d.limit); setError(""); })
      .catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  const connected = useLive(({ monitor, check }) => {
    setMonitors((list) => {
      if (!list) return list;
      const prev = list.find((m) => m.id === monitor.id);
      if (!prev) return list;
      if (prev.status !== monitor.status && (monitor.status === "down" || (prev.status === "down" && monitor.status === "up"))) {
        toast({
          status: monitor.status,
          title: monitor.status === "down" ? `${monitor.name} is down` : `${monitor.name} is back up`,
          description: monitor.status === "down" ? monitor.lastError : undefined,
        });
      }
      const recent = [...(prev.recent || []), { ok: check.ok, ms: check.responseMs, at: check.createdAt }].slice(-40);
      return list.map((m) => (m.id === monitor.id ? { ...m, ...monitor, recent } : m));
    });
  });

  const sorted = useMemo(
    () => (monitors ? [...monitors].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name)) : []),
    [monitors],
  );

  const summary = useMemo(() => {
    const list = monitors || [];
    const active = list.filter((m) => m.status !== "paused");
    const withUptime = active.filter((m) => m.uptime24h != null);
    const withMs = active.filter((m) => m.avgMs24h != null);
    return {
      up: list.filter((m) => m.status === "up").length,
      down: list.filter((m) => m.status === "down").length,
      total: list.length,
      uptime: withUptime.length ? withUptime.reduce((s, m) => s + m.uptime24h, 0) / withUptime.length : null,
      avgMs: withMs.length ? withMs.reduce((s, m) => s + m.avgMs24h, 0) / withMs.length : null,
    };
  }, [monitors]);

  async function action(m, kind) {
    try {
      if (kind === "check") {
        const d = await api(`/api/monitors/${m.id}/check`, { method: "POST" });
        toast({ status: d.check?.ok ? "up" : "down", title: d.check?.ok ? `${m.name} responded in ${ms(d.check.responseMs)}` : `${m.name} failed`, description: d.check?.error || undefined });
        return;
      }
      const d = await api(`/api/monitors/${m.id}/${kind}`, { method: "POST" });
      setMonitors((list) => list.map((x) => (x.id === m.id ? { ...x, ...d.monitor } : x)));
      toast({ status: kind === "pause" ? "paused" : "pending", title: kind === "pause" ? `Paused ${m.name}` : `Resumed ${m.name}` });
    } catch (err) {
      toast({ status: "down", title: err.message });
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/monitors/${confirm.id}`, { method: "DELETE" });
      setMonitors((list) => list.filter((m) => m.id !== confirm.id));
      toast({ status: "paused", title: `Deleted ${confirm.name}` });
      setConfirm(null);
    } catch (err) {
      toast({ status: "down", title: err.message });
    } finally {
      setBusy(false);
    }
  }

  function saved(monitor) {
    const isNew = form === "new";
    setForm(null);
    if (isNew) {
      setMonitors((list) => [...(list || []), { ...monitor, uptime24h: null, avgMs24h: null, recent: [] }]);
      toast({ status: "pending", title: `Watching ${monitor.name}`, description: "First check is running now." });
    } else {
      setMonitors((list) => list.map((m) => (m.id === monitor.id ? { ...m, ...monitor } : m)));
      toast({ status: "up", title: "Changes saved" });
    }
  }

  const atLimit = monitors && monitors.length >= limit;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="dot" data-status={connected ? "up" : "paused"} style={{ width: 7, height: 7 }} />
            {connected ? "Live" : "Connecting…"}
          </div>
          <h1 className="page-title" style={{ marginTop: 6 }}>Monitors</h1>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setForm("new")} disabled={atLimit} title={atLimit ? `Free plan allows ${limit} monitors` : undefined}>
          <PlusIcon /> New monitor
        </button>
      </div>

      {error && <div className="form-error">{error} <button type="button" className="btn btn-sm" onClick={load} style={{ marginLeft: 8 }}>Retry</button></div>}

      {monitors && monitors.length > 0 && (
        <div className="summary">
          <div>
            <div className="summary-label"><StatusDot status="up" /> Up</div>
            <div className="summary-value">{summary.up}<small>/ {summary.total}</small></div>
          </div>
          <div>
            <div className="summary-label"><StatusDot status={summary.down ? "down" : "paused"} /> Down</div>
            <div className="summary-value" style={summary.down ? { color: "var(--down)" } : undefined}>{summary.down}</div>
          </div>
          <div>
            <div className="summary-label">Uptime · 24h</div>
            <div className="summary-value">{pct(summary.uptime)}</div>
          </div>
          <div>
            <div className="summary-label">Avg response · 24h</div>
            <div className="summary-value">{ms(summary.avgMs)}</div>
          </div>
        </div>
      )}

      <div className="card">
        {monitors === null && !error && (
          <div style={{ padding: 20, display: "grid", gap: 14 }}>
            {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 36 }} />)}
          </div>
        )}

        {monitors && monitors.length === 0 && (
          <div className="empty">
            <svg className="empty-art" width="120" height="44" viewBox="0 0 120 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 26h30l6-14 10 26 8-18 5 6h57" strokeDasharray="4 5" />
            </svg>
            <h3>Nothing to watch yet</h3>
            <p>Add your website, portfolio or API. We'll check it every few minutes and tell you the moment it stops responding.</p>
            <button type="button" className="btn btn-primary" onClick={() => setForm("new")}><PlusIcon /> Add your first monitor</button>
          </div>
        )}

        {sorted.length > 0 && (
          <>
            <div className="mlist-head" aria-hidden="true">
              <span>Monitor</span>
              <span className="spark-cell">Last {Math.min(40, Math.max(...sorted.map((m) => m.recent?.length || 0)))} checks</span>
              <span className="resp-cell">Response</span>
              <span>Uptime 24h</span>
              <span />
            </div>
            <ul className="mlist">
              {sorted.map((m) => (
                <li key={m.id}>
                  <div className="mrow">
                    <div className="mrow-main">
                      <StatusDot status={m.status} />
                      <div className="truncate">
                        <Link to={`/app/monitors/${m.id}`} className="mrow-name mrow-link">{m.name}</Link>
                        <div className="mrow-url mono truncate">
                          {hostOf(m.url)} · {m.status === "paused" ? "paused" : `every ${intervalLabel(m.intervalSec)} · ${timeAgo(m.lastCheckedAt, now)}`}
                        </div>
                      </div>
                    </div>
                    <div className="spark-cell"><Sparkline checks={m.recent} /></div>
                    <div className="mrow-stat resp-cell">{m.status === "down" ? <span style={{ color: "var(--down)" }}>—</span> : ms(m.lastResponseMs)}</div>
                    <div className="mrow-stat">
                      {pct(m.uptime24h)}
                      {m.status === "down" && <span className="muted" style={{ color: "var(--down)" }}>down {timeAgo(m.statusChangedAt, now).replace(" ago", "")}</span>}
                    </div>
                    <div style={{ position: "relative", zIndex: 2 }}>
                      <Menu label={`Actions for ${m.name}`}>
                        {m.status !== "paused" && <button type="button" onClick={() => action(m, "check")}><RefreshIcon /> Check now</button>}
                        <button type="button" onClick={() => setForm(m)}><EditIcon /> Edit</button>
                        {m.status === "paused"
                          ? <button type="button" onClick={() => action(m, "resume")}><PlayIcon /> Resume</button>
                          : <button type="button" onClick={() => action(m, "pause")}><PauseIcon /> Pause</button>}
                        <hr />
                        <button type="button" className="danger" onClick={() => setConfirm(m)}><TrashIcon /> Delete</button>
                      </Menu>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {monitors && monitors.length > 0 && (
        <p className="faint" style={{ fontSize: 13, marginTop: 14 }}>
          {monitors.length} of {limit} monitors used. A monitor is marked down after two failed checks in a row, so one slow response won't wake you up.
        </p>
      )}

      {form && <MonitorForm monitor={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={saved} />}
      {confirm && (
        <ConfirmDialog
          title={`Delete ${confirm.name}?`}
          description="Its check history and incidents will be deleted too. This can't be undone."
          busy={busy}
          onConfirm={remove}
          onClose={() => setConfirm(null)}
        />
      )}
    </>
  );
}
