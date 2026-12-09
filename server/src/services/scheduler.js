import { config } from "../config.js";
import { Monitor } from "../models/Monitor.js";
import { Check } from "../models/Check.js";
import { Incident } from "../models/Incident.js";
import { User } from "../models/User.js";
import { performCheck } from "./checker.js";
import { sendStatusAlert } from "./alerts.js";
import { emitToUser } from "./realtime.js";

const LOCK_MS = 60_000;
// After a failure that hasn't yet crossed the threshold, re-check quickly to confirm instead of waiting a full interval.
const CONFIRM_RETRY_MS = 30_000;

/** Atomically claims one due monitor so parallel workers (or instances) never check the same one twice. */
async function claimDueMonitor(now) {
  return Monitor.findOneAndUpdate(
    {
      status: { $ne: "paused" },
      nextCheckAt: { $lte: now },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }],
    },
    { $set: { lockedUntil: new Date(now.getTime() + LOCK_MS) } },
    { sort: { nextCheckAt: 1 }, returnDocument: "after" },
  );
}

/** Applies a check result: saves it, updates status, opens/closes incidents, sends alerts and live updates. */
export async function recordResult(monitor, result, now = new Date()) {
  await Check.create({ monitor: monitor._id, ...result, createdAt: now });

  const previous = monitor.status;
  let failures = result.ok ? 0 : monitor.consecutiveFailures + 1;
  let next = previous;
  if (result.ok) next = "up";
  else if (failures >= config.failuresBeforeDown) next = "down";

  const intervalMs = monitor.intervalSec * 1000;
  const retrySoon = !result.ok && next !== "down";
  const update = {
    status: next,
    consecutiveFailures: failures,
    lastCheckedAt: now,
    lastResponseMs: result.responseMs,
    lastError: result.error || "",
    nextCheckAt: new Date(now.getTime() + (retrySoon ? Math.min(CONFIRM_RETRY_MS, intervalMs) : intervalMs)),
    lockedUntil: null,
  };
  if (next !== previous) update.statusChangedAt = now;

  // Guard on status !== paused: if the user paused it mid-check, keep it paused.
  const saved = await Monitor.findOneAndUpdate(
    { _id: monitor._id, status: { $ne: "paused" } },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!saved) return null;

  const userId = monitor.user.toString();
  if (next === "down" && previous !== "down") {
    await Incident.create({ monitor: monitor._id, user: monitor.user, cause: result.error, startedAt: now });
    const user = await User.findById(monitor.user);
    sendStatusAlert({ user, monitor: saved, kind: "down", cause: result.error });
  } else if (next === "up" && previous === "down") {
    const open = await Incident.findOneAndUpdate(
      { monitor: monitor._id, resolvedAt: null },
      { $set: { resolvedAt: now } },
      { sort: { startedAt: -1 }, returnDocument: "after" },
    );
    const user = await User.findById(monitor.user);
    sendStatusAlert({ user, monitor: saved, kind: "up", downtimeMs: open ? now - open.startedAt : 0 });
  }

  emitToUser(userId, "monitor:update", {
    monitor: saved.toJSON(),
    check: { ok: result.ok, statusCode: result.statusCode, responseMs: result.responseMs, error: result.error, createdAt: now },
  });
  return saved;
}

export async function runCheckFor(monitor) {
  const result = await performCheck(monitor);
  return recordResult(monitor, result);
}

let timer = null;
let running = false;

export async function tick() {
  if (running) return;
  running = true;
  try {
    const now = new Date();
    const workers = Array.from({ length: config.checkConcurrency }, async () => {
      for (;;) {
        const monitor = await claimDueMonitor(now);
        if (!monitor) return;
        try {
          await runCheckFor(monitor);
        } catch (err) {
          console.error(`[scheduler] check failed for ${monitor._id}:`, err.message);
          await Monitor.updateOne({ _id: monitor._id }, { $set: { lockedUntil: null, nextCheckAt: new Date(Date.now() + 60_000) } });
        }
      }
    });
    await Promise.all(workers);
  } finally {
    running = false;
  }
}

export function startScheduler() {
  if (timer) return;
  timer = setInterval(() => tick().catch((err) => console.error("[scheduler]", err.message)), config.schedulerTickMs);
  tick().catch((err) => console.error("[scheduler]", err.message));
}

export function stopScheduler() {
  clearInterval(timer);
  timer = null;
}
