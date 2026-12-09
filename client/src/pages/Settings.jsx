import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useTheme } from "../lib/theme.jsx";
import { useToast } from "../lib/toast.jsx";
import { ConfirmDialog } from "../components/Modal.jsx";
import { CopyIcon, ExternalIcon, GitHubIcon, GoogleIcon } from "../components/Icons.jsx";

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const { pref, choose } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState(user.statusPageTitle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const d = await api("/api/auth/me/test-alert", { method: "POST" });
      setTestResult(d);
      if (d.delivered === "smtp") toast({ status: "up", title: `Test email sent to ${d.to}` });
    } catch (err) {
      toast({ status: "down", title: err.message });
    } finally {
      setTesting(false);
    }
  }
  const statusUrl = `${window.location.origin}/status/${user.statusSlug}`;

  async function save(patch, message = "Saved") {
    setSaving(true);
    setError("");
    try {
      const d = await api("/api/auth/me", { method: "PATCH", body: patch });
      setUser(d.user);
      toast({ status: "up", title: message });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      await api("/api/auth/me", { method: "DELETE" });
      await logout();
    } catch (err) {
      toast({ status: "down", title: err.message });
      setDeleting(false);
    }
  }

  const dirty = name.trim() !== user.name || title.trim() !== user.statusPageTitle;

  return (
    <div className="container-narrow" style={{ margin: "0 auto" }}>
      <div className="page-head"><h1 className="page-title">Settings</h1></div>
      {error && <div className="form-error">{error}</div>}

      <div className="card card-pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
        <form className="settings-row" onSubmit={(e) => { e.preventDefault(); save({ name: name.trim(), statusPageTitle: title.trim() }); }}>
          <div>
            <h3>Profile</h3>
            <p className="muted">Your name, and the heading on your public status page.</p>
          </div>
          <div>
            <div className="field">
              <label className="label" htmlFor="s-name">Name</label>
              <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </div>
            <div className="field">
              <label className="label" htmlFor="s-title">Status page title <span className="hint">optional</span></label>
              <input id="s-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${user.name.split(" ")[0]}'s services`} maxLength={80} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 16 }} disabled={!dirty || saving || !name.trim()}>
              {saving && <span className="spinner" />} Save
            </button>
          </div>
        </form>

        <div className="settings-row">
          <div>
            <h3>Sign-in methods</h3>
            <p className="muted">Google and GitHub link to this account automatically when they use the same email.</p>
          </div>
          <div className="signin-methods">
            <div><span className="dot" data-status={user.hasPassword ? "up" : "paused"} /> Email and password <span className="muted">· {user.hasPassword ? "set" : "not set"}</span></div>
            <div><GoogleIcon width={16} height={16} /> Google <span className="muted">· {user.connected?.google ? "connected" : "not connected"}</span></div>
            <div><GitHubIcon width={16} height={16} /> GitHub <span className="muted">· {user.connected?.github ? "connected" : "not connected"}</span></div>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <h3>Public status page</h3>
            <p className="muted">Share it with users or recruiters. It shows public monitors only, never their URLs.</p>
          </div>
          <div>
            <div className="copy-field">
              <input className="input input-mono" readOnly value={statusUrl} aria-label="Status page link" onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-icon" aria-label="Copy link" onClick={() => navigator.clipboard.writeText(statusUrl).then(() => toast({ status: "up", title: "Link copied" }))}>
                <CopyIcon />
              </button>
              <Link className="btn btn-icon" to={`/status/${user.statusSlug}`} aria-label="Open status page"><ExternalIcon /></Link>
            </div>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <h3>Alerts</h3>
            <p className="muted">Always on. Every time a monitor goes down or comes back up, we email your registered address.</p>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <div className="signin-methods">
              <div><span className="dot" data-status="up" /> Alerts go to <strong>{user.email}</strong></div>
            </div>
            <div>
              <button type="button" className="btn" onClick={sendTest} disabled={testing}>
                {testing && <span className="spinner" />} Send test email
              </button>
            </div>
            {testResult?.delivered === "preview" && (
              <p className="hint-box">
                No email server is set up, so this went to a test inbox instead of {testResult.to}.{" "}
                <a href={testResult.previewUrl} target="_blank" rel="noreferrer">Open the email preview</a>
              </p>
            )}
            {testResult?.delivered === "log" && (
              <p className="hint-box">No email server is set up. Add your SMTP settings to <code>server/.env</code> to send real emails.</p>
            )}
          </div>
        </div>

        <div className="settings-row">
          <div>
            <h3>Appearance</h3>
            <p className="muted">System follows your device setting.</p>
          </div>
          <div>
            <div className="tabs" role="group" aria-label="Theme">
              {["system", "light", "dark"].map((t) => (
                <button key={t} type="button" aria-pressed={pref === t} onClick={() => choose(t)} style={{ textTransform: "capitalize" }}>{t}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <h3>Delete account</h3>
            <p className="muted">Removes your monitors, history and status page.</p>
          </div>
          <div><button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>Delete account</button></div>
        </div>
      </div>

      {confirm && (
        <ConfirmDialog
          title="Delete your account?"
          description="All monitors, check history, incidents and your status page will be removed. This can't be undone."
          confirmLabel="Delete account"
          busy={deleting}
          onConfirm={deleteAccount}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
