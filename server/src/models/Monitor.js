import mongoose from "mongoose";

export const STATUSES = ["pending", "up", "down", "paused"];
export const INTERVALS = [60, 120, 300, 600, 1800];

const monitorSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    method: { type: String, enum: ["GET", "HEAD"], default: "GET" },
    intervalSec: { type: Number, enum: INTERVALS, default: 300 },
    timeoutMs: { type: Number, min: 1000, max: 30000, default: 10000 },
    // Accept any 2xx/3xx when empty; otherwise this exact code.
    expectedStatus: { type: Number, min: 100, max: 599, default: null },
    // Optional text the response body must contain (catches "200 OK but the page is an error page").
    keyword: { type: String, trim: true, maxlength: 200, default: "" },
    isPublic: { type: Boolean, default: true },

    status: { type: String, enum: STATUSES, default: "pending", index: true },
    consecutiveFailures: { type: Number, default: 0 },
    lastCheckedAt: { type: Date, default: null },
    lastResponseMs: { type: Number, default: null },
    lastError: { type: String, default: "" },
    statusChangedAt: { type: Date, default: Date.now },
    nextCheckAt: { type: Date, default: Date.now, index: true },
    // Claimed by a worker while a check runs, so two schedulers never check the same monitor twice.
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

monitorSchema.index({ status: 1, nextCheckAt: 1 });

monitorSchema.methods.toJSON = function toJSON() {
  const o = this.toObject({ versionKey: false });
  o.id = o._id.toString();
  delete o._id;
  delete o.lockedUntil;
  delete o.user;
  return o;
};

export const Monitor = mongoose.model("Monitor", monitorSchema);
