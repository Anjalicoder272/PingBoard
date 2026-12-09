import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { GitHubIcon, GoogleIcon, Logo } from "../components/Icons.jsx";

const PROVIDER_ICON = { google: GoogleIcon, github: GitHubIcon };
import ThemeToggle from "../components/ThemeToggle.jsx";

const FEED = [
  { s: "up", name: "api.shopkart.in", note: "142ms" },
  { s: "down", name: "payments.shopkart.in", note: "503 · 2 checks" },
  { s: "up", name: "blog.shopkart.in", note: "88ms" },
];

export default function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const { user, loading, login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = location.state?.from || "/app";
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState([]);
  const [redirecting, setRedirecting] = useState("");
  const [params, setParams] = useSearchParams();

  // Unconfigured providers are shown only in development, so you can see the buttons before adding keys.
  useEffect(() => {
    api("/api/auth/providers")
      .then((d) => setProviders(d.providers.filter((p) => p.enabled || import.meta.env.DEV)))
      .catch(() => setProviders([]));
  }, []);

  // Errors from the OAuth callback come back as ?oauth_error=...
  useEffect(() => {
    const message = params.get("oauth_error");
    if (!message) return;
    setFormError(message);
    params.delete("oauth_error");
    setParams(params, { replace: true });
  }, [params, setParams]);

  function continueWith(p) {
    if (!p.enabled) {
      setFormError(`${p.label} sign-in isn't set up yet. Add ${p.id.toUpperCase()}_CLIENT_ID and ${p.id.toUpperCase()}_CLIENT_SECRET to server/.env and restart the server.`);
      return;
    }
    setRedirecting(p.id);
    window.location.assign(`/api/auth/oauth/${p.id}`);
  }

  useEffect(() => {
    if (!loading && user) navigate(next, { replace: true });
  }, [loading, user, next, navigate]);

  useEffect(() => { document.title = `${isSignup ? "Sign up" : "Log in"} · Pingboard`; }, [isSignup]);

  const set = (k) => (e) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    if (formError) setFormError("");
  };

  async function submit(e) {
    e.preventDefault();
    const found = {};
    if (isSignup && !values.name.trim()) found.name = "Enter your name.";
    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) found.email = "Enter a valid email address.";
    if (!values.password) found.password = "Enter your password.";
    else if (isSignup && values.password.length < 8) found.password = "Use at least 8 characters.";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      if (isSignup) await signup(values.name.trim(), values.email.trim(), values.password);
      else await login(values.email.trim(), values.password);
    } catch (err) {
      if (Object.keys(err.fields || {}).length) setErrors(err.fields);
      else setFormError(err.message);
      setBusy(false);
    }
  }

  const err = (k) => errors[k] && <span className="field-error" id={`${k}-err`}>{errors[k]}</span>;

  return (
    <div className="auth">
      <aside className="auth-side">
        <Link to="/" className="brand"><Logo /> Pingboard</Link>
        <div className="auth-quote">
          <h2>Know it's down before your users do.</h2>
          <p>Checks every minute, confirms before it alerts, and keeps a public status page for you.</p>
        </div>
        <div className="feed" aria-hidden="true">
          {FEED.map((f) => (
            <div className="feed-row" key={f.name}>
              <span className="dot" data-status={f.s} />
              <span className="mono truncate">{f.name}</span>
              <span className={f.s === "down" ? "" : "muted"} style={f.s === "down" ? { color: "var(--down)", fontSize: 13 } : { fontSize: 13 }}>{f.note}</span>
            </div>
          ))}
        </div>
      </aside>
      <main className="auth-main">
        <ThemeToggle className="auth-theme" />
        <div className="auth-card">
          <h1>{isSignup ? "Create your account" : "Welcome back"}</h1>
          <p className="sub">{isSignup ? "Free. Your first monitor takes 30 seconds." : "Log in to see how your services are doing."}</p>
          {formError && <div className="form-error" role="alert">{formError}</div>}
          {providers.length > 0 && (
            <>
              <div className="oauth">
                {providers.map((p) => {
                  const Icon = PROVIDER_ICON[p.id];
                  return (
                    <button key={p.id} type="button" className="btn btn-lg btn-block" onClick={() => continueWith(p)} disabled={!!redirecting}>
                      {redirecting === p.id ? <span className="spinner" /> : <Icon />} Continue with {p.label}
                    </button>
                  );
                })}
              </div>
              <div className="divider"><span>or {isSignup ? "sign up" : "log in"} with email</span></div>
            </>
          )}
          <form onSubmit={submit} noValidate>
            {isSignup && (
              <div className="field">
                <label className="label" htmlFor="a-name">Name</label>
                <input id="a-name" className="input" autoComplete="name" value={values.name} onChange={set("name")} aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-err" : undefined} />
                {err("name")}
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor="a-email">Email</label>
              <input id="a-email" className="input" type="email" autoComplete="email" value={values.email} onChange={set("email")} aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-err" : undefined} />
              {err("email")}
            </div>
            <div className="field">
              <label className="label" htmlFor="a-pass">Password {isSignup && <span className="hint">8+ characters</span>}</label>
              <input id="a-pass" className="input" type="password" autoComplete={isSignup ? "new-password" : "current-password"} value={values.password} onChange={set("password")} aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-err" : undefined} />
              {err("password")}
            </div>
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy && <span className="spinner" />} {isSignup ? "Create account" : "Log in"}
            </button>
          </form>
          <p className="auth-alt">
            {isSignup ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New here? <Link to="/signup">Create an account</Link></>}
          </p>
        </div>
      </main>
    </div>
  );
}
