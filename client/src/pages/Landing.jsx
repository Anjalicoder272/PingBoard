import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { Logo } from "../components/Icons.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import Sparkline from "../components/Sparkline.jsx";
import { StatusDot } from "../components/Status.jsx";

// Deterministic fake data for the hero preview (no Math.random, so it doesn't jump on re-render).
function series(seed, base, spread, failAt = []) {
  return Array.from({ length: 32 }, (_, i) => {
    const wave = Math.sin((i + seed) * 0.9) * 0.5 + Math.sin((i + seed) * 0.37) * 0.5;
    return { ok: !failAt.includes(i), ms: Math.round(base + wave * spread) };
  });
}

const PREVIEW = [
  { status: "up", name: "Storefront", host: "shopkart.in", ms: "182ms", up: "100%", data: series(1, 180, 40) },
  { status: "down", name: "Payments API", host: "api.shopkart.in/pay", ms: "—", up: "97.9%", data: series(4, 240, 70, [29, 30, 31]) },
  { status: "up", name: "Blog", host: "blog.shopkart.in", ms: "96ms", up: "99.98%", data: series(7, 95, 20) },
  { status: "pending", name: "Admin", host: "admin.shopkart.in", ms: "311ms", up: "99.4%", data: series(2, 300, 60, [31]) },
];

const TICKER = [
  ["up", "GET https://shopkart.in 200 · 182ms"],
  ["up", "GET https://blog.shopkart.in 200 · 96ms"],
  ["down", "GET https://api.shopkart.in/pay 503 · confirming"],
  ["up", "HEAD https://cdn.shopkart.in 200 · 41ms"],
  ["pending", "GET https://admin.shopkart.in 200 · 311ms (slow)"],
  ["up", "GET https://docs.shopkart.in 200 · 120ms"],
];

const FEATURES = [
  ["01", "Checks that confirm", "One timeout isn't an outage. A monitor goes red only after two failures in a row, so you get alerts you can trust."],
  ["02", "Live dashboard", "Status, response times and incidents update over WebSockets the moment a check finishes. No refresh button."],
  ["03", "Public status page", "One link that shows your services' uptime for the last 30 days. Hide any monitor you'd rather keep private."],
  ["04", "Keyword and status checks", "Fail when the page doesn't contain a word, or returns the wrong status code. A 200 with an error page still counts as down."],
  ["05", "Email alerts", "A short email when something goes down and another when it's back, with how long it was out."],
  ["06", "Safe by design", "Private and internal addresses are blocked at connect time, so nobody can use your monitors to probe a network."],
];

export default function Landing() {
  const { user } = useAuth();
  const loop = [...TICKER, ...TICKER];
  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand"><Logo /> Pingboard</Link>
          <div className="topbar-right">
            <ThemeToggle />
            {user ? (
              <Link to="/app" className="btn btn-primary btn-sm">Open dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
                <Link to="/signup" className="btn btn-primary btn-sm">Start free</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <div className="eyebrow">Uptime monitoring</div>
              <h1 style={{ marginTop: 14 }}>Know it's down <em>before</em> your users do.</h1>
              <p className="hero-lead">
                Pingboard checks your websites and APIs every minute, alerts you when something breaks, and keeps a public status page your users can trust.
              </p>
              <div className="hero-cta">
                <Link to={user ? "/app" : "/signup"} className="btn btn-primary btn-lg">{user ? "Open dashboard" : "Start monitoring, free"}</Link>
                <a href="#features" className="btn btn-lg">How it works</a>
              </div>
              <p className="hero-note">Free for up to 20 monitors. No card needed.</p>
            </div>

            <div className="card preview" aria-hidden="true">
              <div className="preview-bar">
                <span className="dot" data-status="down" />
                <strong>1 down</strong>
                <span className="muted">· 3 up · checked 12s ago</span>
              </div>
              {PREVIEW.map((p) => (
                <div className="mrow" key={p.name} style={{ borderBottom: "1px solid var(--line)" }}>
                  <div className="mrow-main">
                    <StatusDot status={p.status} />
                    <div className="truncate">
                      <div className="mrow-name">{p.name}</div>
                      <div className="mrow-url mono truncate">{p.host}</div>
                    </div>
                  </div>
                  <Sparkline checks={p.data} width={120} />
                  <div className="mrow-stat" style={p.status === "down" ? { color: "var(--down)" } : undefined}>{p.up}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {loop.map(([s, text], i) => (
              <span key={i}><span className="dot" data-status={s} style={{ width: 7, height: 7 }} />{text}</span>
            ))}
          </div>
        </div>

        <div className="container" id="features">
          <div className="features" style={{ padding: 0 }}>
            {FEATURES.map(([n, title, body]) => (
              <div className="feature" key={n}>
                <div className="feature-num">{n}</div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>

          <div className="card card-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap", marginBottom: 72, padding: 32 }}>
            <div>
              <h2 style={{ fontSize: 24 }}>Add your first monitor in 30 seconds.</h2>
              <p className="muted" style={{ marginTop: 6 }}>Paste a URL. We'll check it right away.</p>
            </div>
            <Link to={user ? "/app" : "/signup"} className="btn btn-primary btn-lg">{user ? "Open dashboard" : "Create a free account"}</Link>
          </div>
        </div>
      </main>

      <footer className="footer">
        <div className="container">
          <span>© {new Date().getFullYear()} Pingboard</span>
          <span>Built with MongoDB, Express, React and Node.js</span>
        </div>
      </footer>
    </>
  );
}
