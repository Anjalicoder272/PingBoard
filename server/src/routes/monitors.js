import { Router } from "express";
import { Monitor } from "../models/Monitor.js";
import { Check } from "../models/Check.js";
import { Incident } from "../models/Incident.js";
import { asyncHandler, HttpError } from "../middleware/error.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { createMonitorSchema, updateMonitorSchema } from "../utils/schemas.js";
import { validateTarget } from "../services/targetGuard.js";
import { runCheckFor } from "../services/scheduler.js";
import { dailyBars, recentChecks, responseSeries, uptimeSince } from "../services/stats.js";

export const MAX_MONITORS = 20;
const DAY = 24 * 60 * 60 * 1000;

const router = Router();
router.use(requireAuth);

async function findOwned(req) {
  const monitor = await Monitor.findOne({ _id: req.params.id, user: req.userId });
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  return monitor;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const monitors = await Monitor.find({ user: req.userId }).sort({ createdAt: 1 });
    const ids = monitors.map((m) => m._id);
    const [day, recent] = await Promise.all([uptimeSince(ids, new Date(Date.now() - DAY)), recentChecks(ids, 40)]);
    res.json({
      monitors: monitors.map((m) => {
        const id = m._id.toString();
        return { ...m.toJSON(), uptime24h: day[id]?.uptime ?? null, avgMs24h: day[id]?.avgMs ?? null, recent: recent[id] || [] };
      }),
      limit: MAX_MONITORS,
    });
  }),
);

router.post(
  "/",
  rateLimit({ name: "create-monitor", limit: 30, windowSec: 3600 }),
  asyncHandler(async (req, res) => {
    const data = createMonitorSchema.parse(req.body);
    if ((await Monitor.countDocuments({ user: req.userId })) >= MAX_MONITORS) {
      throw new HttpError(400, `You can have up to ${MAX_MONITORS} monitors on the free plan.`);
    }
    data.url = await validateTarget(data.url);
    const monitor = await Monitor.create({ ...data, user: req.userId, nextCheckAt: new Date() });
    // Check right away so the user sees a real status within seconds, not after the first interval.
    runCheckFor(monitor).catch((err) => console.error("[monitors] first check failed:", err.message));
    res.status(201).json({ monitor });
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    const id = monitor._id;
    const now = Date.now();
    const [d1, d7, d30, bars] = await Promise.all([
      uptimeSince([id], new Date(now - DAY)),
      uptimeSince([id], new Date(now - 7 * DAY)),
      uptimeSince([id], new Date(now - 30 * DAY)),
      dailyBars([id], 30, String(req.query.tz || "UTC")).catch(() => dailyBars([id], 30)),
    ]);
    const key = id.toString();
    res.json({
      monitor,
      stats: { day: d1[key] || null, week: d7[key] || null, month: d30[key] || null },
      bars: bars[key],
    });
  }),
);

router.get(
  "/:id/series",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    const range = ["24h", "7d", "30d"].includes(req.query.range) ? req.query.range : "24h";
    res.json({ range, points: await responseSeries(monitor._id, range) });
  }),
);

router.get(
  "/:id/checks",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    const limit = Math.min(Number(req.query.limit) || 25, 100);
    const checks = await Check.find({ monitor: monitor._id }).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ checks: checks.map(({ _id, monitor: _m, __v, ...c }) => ({ id: _id.toString(), ...c })) });
  }),
);

router.get(
  "/:id/incidents",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    const incidents = await Incident.find({ monitor: monitor._id }).sort({ startedAt: -1 }).limit(20).lean();
    res.json({
      incidents: incidents.map((i) => ({ id: i._id.toString(), cause: i.cause, startedAt: i.startedAt, resolvedAt: i.resolvedAt })),
    });
  }),
);

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    const data = updateMonitorSchema.parse(req.body);
    const targetChanged = data.url !== undefined && data.url !== monitor.url;
    if (data.url !== undefined) data.url = await validateTarget(data.url);
    Object.assign(monitor, data);
    if (targetChanged && monitor.status !== "paused") {
      Object.assign(monitor, { status: "pending", consecutiveFailures: 0, nextCheckAt: new Date() });
    }
    await monitor.save();
    res.json({ monitor });
  }),
);

router.post(
  "/:id/pause",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    if (monitor.status === "down") {
      await Incident.updateMany({ monitor: monitor._id, resolvedAt: null }, { $set: { resolvedAt: new Date() } });
    }
    Object.assign(monitor, { status: "paused", consecutiveFailures: 0, statusChangedAt: new Date(), lockedUntil: null });
    await monitor.save();
    res.json({ monitor });
  }),
);

router.post(
  "/:id/resume",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    if (monitor.status === "paused") {
      Object.assign(monitor, { status: "pending", consecutiveFailures: 0, statusChangedAt: new Date(), nextCheckAt: new Date() });
      await monitor.save();
    }
    res.json({ monitor });
  }),
);

router.post(
  "/:id/check",
  rateLimit({ name: "check-now", limit: 10, windowSec: 60 }),
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    if (monitor.status === "paused") throw new HttpError(400, "Resume this monitor before checking it.");
    const updated = await runCheckFor(monitor);
    const last = await Check.findOne({ monitor: monitor._id }).sort({ createdAt: -1 }).lean();
    res.json({
      monitor: updated || monitor,
      check: last && { ok: last.ok, statusCode: last.statusCode, responseMs: last.responseMs, error: last.error, createdAt: last.createdAt },
    });
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const monitor = await findOwned(req);
    await Promise.all([Check.deleteMany({ monitor: monitor._id }), Incident.deleteMany({ monitor: monitor._id })]);
    await monitor.deleteOne();
    res.status(204).end();
  }),
);

export default router;
