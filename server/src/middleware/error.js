import { ZodError } from "zod";
import { TargetError } from "../services/targetGuard.js";

export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    const fields = {};
    for (const issue of err.issues) {
      const key = issue.path[0] ?? "form";
      if (!fields[key]) fields[key] = issue.message;
    }
    return res.status(400).json({ error: Object.values(fields)[0], fields });
  }
  if (err instanceof TargetError) return res.status(400).json({ error: err.message, fields: { url: err.message } });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, fields: err.fields });
  if (err?.name === "CastError") return res.status(404).json({ error: "Not found." });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "That request is too large." });
  // Errors from Express middleware such as serve-static (missing asset: 404) carry their own client status.
  const status = err?.status || err?.statusCode;
  if (status >= 400 && status < 500) return res.status(status).json({ error: status === 404 ? "Not found." : "Bad request." });
  console.error(err);
  return res.status(500).json({ error: "Something went wrong on our side. Please try again." });
}
