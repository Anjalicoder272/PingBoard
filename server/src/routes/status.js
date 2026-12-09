import { Router } from "express";
import { User } from "../models/User.js";
import { Monitor } from "../models/Monitor.js";
import { Incident } from "../models/Incident.js";
import { asyncHandler, HttpError } from "../middleware/error.js";
import { dailyBars, uptimeSince } from "../services/stats.js";

const router = Router();
const DAY = 24 * 60 * 60 * 1000;

// Public status page. Shows only monitors marked public, and never their URLs (owners may monitor
// internal-looking endpoints they don't want to advertise).
router.get(
  "/:slug",
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug).slice(0, 40);
    const user = await User.findOne({ statusSlug: slug });
    if (!user) throw new HttpError(404, "This status page doesn't exist.");
    const monitors = await Monitor.find({ user: user._id, isPublic: true }).sort({ createdAt: 1 });
    const ids = monitors.map((m) => m._id);
    const [bars, month, incidents] = await Promise.all([
      dailyBars(ids, 30, String(req.query.tz || "UTC")).catch(() => dailyBars(ids, 30)),
      uptimeSince(ids, new Date(Date.now() - 30 * DAY)),
      Incident.find({ monitor: { $in: ids }, startedAt: { $gte: new Date(Date.now() - 14 * DAY) } }).sort({ startedAt: -1 }).limit(10).lean(),
    ]);
    const names = Object.fromEntries(monitors.map((m) => [m._id.toString(), m.name]));
    res.set("Cache-Control", "public, max-age=30");
    res.json({
      title: user.statusPageTitle || `${user.name.split(" ")[0]}'s services`,
      monitors: monitors.map((m) => {
        const id = m._id.toString();
        return { id, name: m.name, status: m.status, statusChangedAt: m.statusChangedAt, uptime30d: month[id]?.uptime ?? null, bars: bars[id] };
      }),
      incidents: incidents.map((i) => ({ id: i._id.toString(), monitor: names[i.monitor.toString()], cause: i.cause, startedAt: i.startedAt, resolvedAt: i.resolvedAt })),
      updatedAt: new Date(),
    });
  }),
);

export default router;
