// Email alerts. Delivery, in order of preference:
//   1. SMTP from env (Gmail app password, Brevo, Resend SMTP, ...): real email.
//   2. Development without SMTP: an Ethereal test inbox. Nothing is delivered; each email gets a preview link.
//   3. Otherwise (tests, or production without SMTP): no network, the alert is logged / recorded.
import nodemailer from "nodemailer";
import { config } from "../config.js";

/** Emails sent while NODE_ENV=test, for assertions. */
export const sentInTest = [];

let transportPromise = null;
let mode = "log";

async function createTransport() {
  if (config.isTest) {
    mode = "test";
    return nodemailer.createTransport({ jsonTransport: true });
  }
  if (config.smtp.host) {
    mode = "smtp";
    return nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  if (!config.isProd) {
    try {
      const account = await nodemailer.createTestAccount();
      mode = "preview";
      console.log("[alert] SMTP not set: using an Ethereal test inbox. Emails get a preview link in this console.");
      return nodemailer.createTransport({ host: account.smtp.host, port: account.smtp.port, secure: account.smtp.secure, auth: { user: account.user, pass: account.pass } });
    } catch (err) {
      console.warn("[alert] couldn't create an Ethereal test inbox, alerts will only be logged:", err.message);
    }
  }
  mode = "log";
  return null;
}

function getTransport() {
  if (!transportPromise) transportPromise = createTransport();
  return transportPromise;
}

const escapeHtml = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function formatDuration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

const formatTime = (d) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) + " IST";

/** Builds the subject, plain-text and HTML bodies for an alert. */
export function renderAlert({ monitor, kind, cause, downtimeMs, at = new Date(), test = false }) {
  const down = kind === "down";
  const link = config.publicUrl && monitor.id ? `${config.publicUrl}/app/monitors/${monitor.id}` : "";
  const subject = `${test ? "[Test] " : ""}${down ? `🔴 ${monitor.name} is down` : `🟢 ${monitor.name} is back up`}`;
  const rows = down
    ? [["Reason", cause || "Not responding"], ["Detected", formatTime(at)], ["URL", monitor.url]]
    : [["Downtime", formatDuration(downtimeMs || 0)], ["Recovered", formatTime(at)], ["URL", monitor.url]];
  const headline = down ? `${monitor.name} is down` : `${monitor.name} is back up`;
  const lead = down
    ? "It failed two checks in a row, so this isn't a one-off blip. We'll email you again when it recovers."
    : `It's responding normally again after ${formatDuration(downtimeMs || 0)} of downtime.`;

  const text = [
    test ? "This is a test alert from Pingboard. Your alerts are set up correctly.\n" : "",
    headline,
    lead,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    link ? `\nView monitor: ${link}` : "",
    "\n— Pingboard",
  ].join("\n");

  const accent = down ? "#c2362b" : "#1f8a5c";
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f2ec;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1b1a17">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ec;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fbfaf7;border:1px solid #e3dfd5;border-radius:12px;overflow:hidden">
        <tr><td style="height:4px;background:${accent}"></td></tr>
        <tr><td style="padding:28px 28px 8px">
          <div style="font-size:13px;font-weight:600;color:#77736a;letter-spacing:.04em;text-transform:uppercase">Pingboard${test ? " · test alert" : ""}</div>
          <h1 style="margin:10px 0 8px;font-size:22px;line-height:1.3;color:${accent}">${escapeHtml(headline)}</h1>
          <p style="margin:0;font-size:15px;line-height:1.55;color:#4a4740">${escapeHtml(lead)}</p>
        </td></tr>
        <tr><td style="padding:16px 28px 8px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3dfd5;font-size:14px">
            ${rows.map(([k, v]) => `<tr><td style="padding:10px 0;color:#77736a;width:110px;border-bottom:1px solid #e3dfd5">${escapeHtml(k)}</td><td style="padding:10px 0;border-bottom:1px solid #e3dfd5;word-break:break-all;${k === "URL" ? "font-family:ui-monospace,Menlo,monospace;font-size:13px" : ""}">${escapeHtml(v)}</td></tr>`).join("")}
          </table>
        </td></tr>
        ${link ? `<tr><td style="padding:16px 28px 4px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1b1a17;color:#fbfaf7;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:8px">View monitor</a></td></tr>` : ""}
        <tr><td style="padding:20px 28px 26px;font-size:12px;color:#a29d92">You get these alerts at the email address registered to your Pingboard account.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject, text, html };
}

/**
 * Sends one alert email. Never throws: a failed email must not break the checker.
 * Returns { delivered: "smtp" | "preview" | "log" | "test" | "failed", previewUrl? }.
 */
export async function deliver(to, message) {
  const t = await getTransport();
  if (!t) {
    console.log(`[alert] to ${to}: ${message.subject} (set SMTP_HOST to send real email)`);
    return { delivered: "log" };
  }
  try {
    const info = await t.sendMail({ from: config.smtp.from, to, ...message });
    if (mode === "test") sentInTest.push({ to, ...message });
    if (mode === "preview") {
      const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
      console.log(`[alert] to ${to}: ${message.subject}\n        preview: ${previewUrl}`);
      return { delivered: "preview", previewUrl };
    }
    return { delivered: mode };
  } catch (err) {
    console.error("[alert] email failed:", err.message);
    return { delivered: "failed", error: err.message };
  }
}

/** Emails the owner's registered address whenever a monitor goes down or recovers. Always on. */
export async function sendStatusAlert({ user, monitor, kind, cause, downtimeMs }) {
  if (!user?.email) return { delivered: "off" };
  const m = typeof monitor.toJSON === "function" ? monitor.toJSON() : monitor;
  return deliver(user.email, renderAlert({ monitor: m, kind, cause, downtimeMs }));
}
