import nodemailer from "nodemailer";
import { config } from "../config.js";

let transport = null;
function getTransport() {
  if (!config.smtp.host) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transport;
}

function formatDuration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

/** Emails the owner when a monitor goes down or recovers. Logs instead when SMTP isn't configured. */
export async function sendStatusAlert({ user, monitor, kind, cause, downtimeMs }) {
  if (!user?.alertEmails) return;
  const down = kind === "down";
  const subject = down ? `🔴 ${monitor.name} is down` : `🟢 ${monitor.name} is back up`;
  const lines = down
    ? [`${monitor.name} (${monitor.url}) stopped responding.`, `Reason: ${cause || "unknown"}`, `Detected at ${new Date().toUTCString()}.`]
    : [`${monitor.name} (${monitor.url}) is responding again.`, `It was down for ${formatDuration(downtimeMs)}.`];
  const text = `${lines.join("\n")}\n\n— Pingboard`;

  const t = getTransport();
  if (!t) {
    if (!config.isTest) console.log(`[alert] to ${user.email}: ${subject}`);
    return;
  }
  try {
    await t.sendMail({ from: config.smtp.from, to: user.email, subject, text });
  } catch (err) {
    console.error("[alert] email failed:", err.message);
  }
}
