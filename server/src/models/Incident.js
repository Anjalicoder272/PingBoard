import mongoose from "mongoose";

const incidentSchema = new mongoose.Schema({
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: "Monitor", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  cause: { type: String, default: "" },
  startedAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
});

incidentSchema.index({ monitor: 1, startedAt: -1 });

export const Incident = mongoose.model("Incident", incidentSchema);
