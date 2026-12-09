import mongoose from "mongoose";

// One row per check. Old rows expire automatically after 30 days (TTL index) so the free tier never fills up.
const checkSchema = new mongoose.Schema({
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: "Monitor", required: true },
  ok: { type: Boolean, required: true },
  statusCode: { type: Number, default: null },
  responseMs: { type: Number, default: null },
  error: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});

checkSchema.index({ monitor: 1, createdAt: -1 });
checkSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export const Check = mongoose.model("Check", checkSchema);
