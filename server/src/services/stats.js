import mongoose from "mongoose";
import { Check } from "../models/Check.js";

const DAY = 24 * 60 * 60 * 1000;
const ids = (list) => list.map((id) => new mongoose.Types.ObjectId(String(id)));

/** Uptime % and average response time per monitor since a date. */
export async function uptimeSince(monitorIds, since) {
  if (!monitorIds.length) return {};
  const rows = await Check.aggregate([
    { $match: { monitor: { $in: ids(monitorIds) }, createdAt: { $gte: since } } },
    { $group: { _id: "$monitor", total: { $sum: 1 }, up: { $sum: { $cond: ["$ok", 1, 0] } }, avgMs: { $avg: "$responseMs" } } },
  ]);
  return Object.fromEntries(
    rows.map((r) => [r._id.toString(), { uptime: r.total ? (r.up / r.total) * 100 : null, checks: r.total, avgMs: r.avgMs == null ? null : Math.round(r.avgMs) }]),
  );
}

/** The last N checks per monitor, oldest first, for sparklines on the dashboard. */
export async function recentChecks(monitorIds, n = 30) {
  if (!monitorIds.length) return {};
  const rows = await Check.aggregate([
    { $match: { monitor: { $in: ids(monitorIds) }, createdAt: { $gte: new Date(Date.now() - DAY) } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$monitor", checks: { $push: { ok: "$ok", ms: "$responseMs", at: "$createdAt" } } } },
    { $project: { checks: { $slice: ["$checks", n] } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id.toString(), r.checks.reverse()]));
}

/** One bar per day (oldest first) with the share of successful checks; days with no data are null. */
export async function dailyBars(monitorIds, days = 30, timezone = "UTC") {
  const since = new Date(Date.now() - days * DAY);
  const rows = monitorIds.length
    ? await Check.aggregate([
        { $match: { monitor: { $in: ids(monitorIds) }, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { m: "$monitor", d: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone } } },
            total: { $sum: 1 },
            up: { $sum: { $cond: ["$ok", 1, 0] } },
          },
        },
      ])
    : [];
  const byMonitor = {};
  for (const r of rows) {
    const key = r._id.m.toString();
    (byMonitor[key] ||= {})[r._id.d] = { total: r.total, up: r.up };
  }
  const dates = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    dates.push(new Date(Date.now() - i * DAY).toLocaleDateString("en-CA", { timeZone: timezone }));
  }
  const out = {};
  for (const id of monitorIds.map(String)) {
    out[id] = dates.map((date) => {
      const d = byMonitor[id]?.[date];
      return { date, uptime: d ? (d.up / d.total) * 100 : null, checks: d?.total ?? 0, down: d ? d.total - d.up : 0 };
    });
  }
  return out;
}

const RANGES = {
  "24h": { ms: DAY, unit: "minute", binSize: 10 },
  "7d": { ms: 7 * DAY, unit: "hour", binSize: 1 },
  "30d": { ms: 30 * DAY, unit: "hour", binSize: 6 },
};

/** Response-time series for the chart, bucketed so every range returns roughly 120–170 points. */
export async function responseSeries(monitorId, range = "24h") {
  const r = RANGES[range] || RANGES["24h"];
  const rows = await Check.aggregate([
    { $match: { monitor: new mongoose.Types.ObjectId(String(monitorId)), createdAt: { $gte: new Date(Date.now() - r.ms) } } },
    {
      $group: {
        _id: { $dateTrunc: { date: "$createdAt", unit: r.unit, binSize: r.binSize } },
        avgMs: { $avg: "$responseMs" },
        total: { $sum: 1 },
        up: { $sum: { $cond: ["$ok", 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((p) => ({ at: p._id, avgMs: p.avgMs == null ? null : Math.round(p.avgMs), total: p.total, down: p.total - p.up }));
}
