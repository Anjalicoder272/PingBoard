import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { dateTime, duration, pct, timeAgo, tz } from "../lib/format.js";
import { StatusDot, StatusPill } from "../components/Status.jsx";
import UptimeBars from "../components/UptimeBars.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { ArrowLeftIcon, Logo } from "../components/Icons.jsx";

export default function StatusPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const { user } = useAuth();

  useEffect(() => {
    let alive = true;
    const load = () =>
      api(`/api/status/${encodeURIComponent(slug)}?tz=${encodeURIComponent(tz)}`)
        .then((d) => { if (alive) { setData(d); setError(null); } })
        .catch((err) => { if (alive) setError(err); });
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [slug]);

  useEffect(() => { if (data) document.title = `${data.title} · Status`; }, [data]);

  const active = data?.monitors.filter((m) => m.status !== "paused") || [];
  const down = active.filter((m) => m.status === "down");
  const overall = !active.length ? "paused" : down.length ? "down" : active.some((m) => m.status === "pending") ? "pending" : "up";
  const headline = {
    up: "All systems operational",
    down: down.length === active.length ? "Major outage" : `${down.length} service${down.length > 1 ? "s" : ""} down`,
    pending: "Checking services…",
    paused: "No active services",
  }[overall];

  return (
    <>
      <header className="topbar">
        <div className="container container-narrow topbar-inner">
          <span className="brand" style={{ fontSize: 17 }}>{data?.title || "Status"}</span>
          <div className="topbar-right">
            {user && <Link to="/app" className="btn btn-ghost btn-sm"><ArrowLeftIcon /> Dashboard</Link>}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="page" style={{ paddingTop: 8 }}>
        <div className="container container-narrow">
          {error && !data && (
            <div className="empty" style={{ marginTop: 28 }}>
              <div className="mono faint" style={{ fontSize: 13 }}>{error.status === 404 ? "404" : "Error"}</div>
              <h3>{error.status === 404 ? "This status page doesn't exist" : "Couldn't load this status page"}</h3>
              <p>{error.status === 404 ? "The link may be old or mistyped." : error.message}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                {user && user.statusSlug !== slug && <Link className="btn btn-primary" to={`/status/${user.statusSlug}`}>Open your status page</Link>}
                <Link className="btn" to={user ? "/app" : "/"}>{user ? "Back to dashboard" : "Go home"}</Link>
              </div>
            </div>
          )}
          {!data && !error && <div className="skeleton" style={{ height: 70, marginTop: 28 }} />}
          {data && (
            <>
              {data.monitors.length > 0 && (
                <div className="status-hero" data-status={overall}>
                  <span className="dot" data-status={overall} />
                  {headline}
                </div>
              )}

              <section className="card">
                {data.monitors.length === 0 && (
                  <div className="empty" style={{ padding: "36px 20px" }}>
                    <h3>No public services yet</h3>
                    <p>
                      {user?.statusSlug === slug
                        ? "Monitors you add show up here. To hide one, turn off \"Show on my public status page\" when editing it."
                        : "Nothing is being shared on this page yet."}
                    </p>
                    {user?.statusSlug === slug && <Link className="btn btn-primary" to="/app">Add a monitor</Link>}
                  </div>
                )}
                {data.monitors.map((m) => (
                  <div className="status-item" key={m.id}>
                    <div className="status-item-head">
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <StatusDot status={m.status} />
                        <strong className="truncate">{m.name}</strong>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <span className="muted num" style={{ fontSize: 13 }}>{pct(m.uptime30d)}</span>
                        <StatusPill status={m.status} />
                      </div>
                    </div>
                    <UptimeBars bars={m.bars} />
                  </div>
                ))}
              </section>

              <h2 style={{ fontSize: 17, margin: "36px 0 12px" }}>Past incidents</h2>
              <section className="card">
                {data.incidents.length === 0
                  ? <p className="muted card-pad">No incidents in the last 14 days.</p>
                  : data.incidents.map((i) => (
                    <div className="incident" key={i.id}>
                      <StatusDot status={i.resolvedAt ? "up" : "down"} />
                      <div>
                        <div className="incident-title">{i.monitor} {i.resolvedAt ? "was down" : "is down"}</div>
                        <div className="incident-meta">
                          {dateTime(i.startedAt)} · {i.resolvedAt ? `resolved after ${duration(new Date(i.resolvedAt) - new Date(i.startedAt))}` : `ongoing for ${duration(Date.now() - new Date(i.startedAt))}`}
                          {i.cause ? ` · ${i.cause}` : ""}
                        </div>
                      </div>
                    </div>
                  ))}
              </section>

              <p className="faint" style={{ fontSize: 13, marginTop: 24, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <span>Updated {timeAgo(data.updatedAt)} · refreshes every minute</span>
                <Link to="/" style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}><Logo size={16} /> Powered by Pingboard</Link>
              </p>
            </>
          )}
        </div>
      </main>
    </>
  );
}
