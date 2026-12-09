import { useState } from "react";
import Modal from "./Modal.jsx";
import { ChevronIcon } from "./Icons.jsx";
import { api } from "../lib/api.js";
import { intervalLabel } from "../lib/format.js";

const INTERVALS = [60, 120, 300, 600, 1800];

function guessName(url) {
  try {
    const host = new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^www\./, "");
    const word = host.split(".")[0];
    return word ? word.charAt(0).toUpperCase() + word.slice(1) : "";
  } catch {
    return "";
  }
}

export default function MonitorForm({ monitor, onClose, onSaved }) {
  const editing = Boolean(monitor);
  const [values, setValues] = useState({
    name: monitor?.name ?? "",
    url: monitor?.url ?? "",
    intervalSec: monitor?.intervalSec ?? 300,
    method: monitor?.method ?? "GET",
    timeoutMs: monitor?.timeoutMs ?? 10000,
    expectedStatus: monitor?.expectedStatus ?? "",
    keyword: monitor?.keyword ?? "",
    isPublic: monitor?.isPublic ?? true,
  });
  const [nameTouched, setNameTouched] = useState(editing);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const advancedSet = editing && (monitor.method !== "GET" || monitor.timeoutMs !== 10000 || monitor.expectedStatus || monitor.keyword);

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setValues((v) => {
      const next = { ...v, [key]: value };
      if (key === "url" && !nameTouched) next.name = guessName(value);
      return next;
    });
    if (key === "name") setNameTouched(true);
    if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }));
  };

  async function submit(e) {
    e.preventDefault();
    const local = {};
    let url = values.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (!url) local.url = "Enter the URL to monitor.";
    if (!values.name.trim()) local.name = "Give this monitor a name.";
    if (Object.keys(local).length) return setErrors(local);

    setBusy(true);
    setFormError("");
    const body = {
      name: values.name.trim(),
      url,
      intervalSec: Number(values.intervalSec),
      method: values.method,
      timeoutMs: Number(values.timeoutMs),
      expectedStatus: values.expectedStatus === "" ? null : Number(values.expectedStatus),
      keyword: values.keyword.trim(),
      isPublic: values.isPublic,
    };
    try {
      const d = editing
        ? await api(`/api/monitors/${monitor.id}`, { method: "PATCH", body })
        : await api("/api/monitors", { method: "POST", body });
      onSaved(d.monitor);
    } catch (err) {
      if (Object.keys(err.fields || {}).length) setErrors(err.fields);
      else setFormError(err.message);
      setBusy(false);
    }
  }

  const fieldError = (key) => errors[key] && <span className="field-error" id={`${key}-error`}>{errors[key]}</span>;

  return (
    <Modal
      title={editing ? "Edit monitor" : "New monitor"}
      description={editing ? undefined : "We'll check it right away, then on the interval you pick."}
      onClose={onClose}
    >
      <form onSubmit={submit} noValidate>
        <div className="modal-body">
          {formError && <div className="form-error">{formError}</div>}
          <div className="field">
            <label className="label" htmlFor="m-url">URL</label>
            <input id="m-url" className="input input-mono" placeholder="https://example.com" value={values.url} onChange={set("url")}
              autoComplete="off" spellCheck="false" inputMode="url" aria-invalid={Boolean(errors.url)} aria-describedby={errors.url ? "url-error" : undefined} />
            {fieldError("url")}
          </div>
          <div className="grid-2" style={{ marginTop: 16 }}>
            <div className="field">
              <label className="label" htmlFor="m-name">Name</label>
              <input id="m-name" className="input" placeholder="Website" value={values.name} onChange={set("name")} maxLength={80}
                aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined} />
              {fieldError("name")}
            </div>
            <div className="field">
              <label className="label" htmlFor="m-interval">Check every</label>
              <select id="m-interval" className="select" value={values.intervalSec} onChange={set("intervalSec")}>
                {INTERVALS.map((s) => <option key={s} value={s}>{intervalLabel(s)}</option>)}
              </select>
              {fieldError("intervalSec")}
            </div>
          </div>

          <details className="disclosure" open={advancedSet || undefined}>
            <summary><ChevronIcon width={14} height={14} /> Advanced</summary>
            <div className="disclosure-body">
              <div className="grid-2">
                <div className="field">
                  <label className="label" htmlFor="m-method">Method</label>
                  <select id="m-method" className="select" value={values.method} onChange={set("method")}>
                    <option value="GET">GET</option>
                    <option value="HEAD">HEAD</option>
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="m-timeout">Timeout</label>
                  <select id="m-timeout" className="select" value={values.timeoutMs} onChange={set("timeoutMs")}>
                    {[5000, 10000, 15000, 30000].map((t) => <option key={t} value={t}>{t / 1000} seconds</option>)}
                  </select>
                </div>
              </div>
              <div className="grid-2" style={{ marginTop: 16 }}>
                <div className="field">
                  <label className="label" htmlFor="m-status">Expected status <span className="hint">optional</span></label>
                  <input id="m-status" className="input input-mono" placeholder="Any 2xx / 3xx" inputMode="numeric" value={values.expectedStatus}
                    onChange={set("expectedStatus")} aria-invalid={Boolean(errors.expectedStatus)} />
                  {fieldError("expectedStatus")}
                </div>
                <div className="field">
                  <label className="label" htmlFor="m-keyword">Must contain <span className="hint">optional</span></label>
                  <input id="m-keyword" className="input" placeholder="e.g. Sign in" value={values.keyword} onChange={set("keyword")} maxLength={200} />
                  {fieldError("keyword")}
                </div>
              </div>
              <label className="switch" style={{ marginTop: 18 }}>
                <input type="checkbox" checked={values.isPublic} onChange={set("isPublic")} />
                <span className="switch-track" />
                Show on my public status page
              </label>
            </div>
          </details>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <span className="spinner" />}
            {editing ? "Save changes" : "Start monitoring"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
