import jwt from "jsonwebtoken";
import { config } from "../config.js";

export const COOKIE = "pb_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function setSessionCookie(res, userId) {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: "7d" });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: "lax",
    maxAge: MAX_AGE_MS,
    path: "/",
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { httpOnly: true, secure: config.isProd, sameSite: "lax", path: "/" });
}

function verify(token) {
  try {
    return jwt.verify(token, config.jwtSecret).sub;
  } catch {
    return null;
  }
}

export function userIdFromCookieHeader(header = "") {
  const match = header.split(";").map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`));
  return match ? verify(decodeURIComponent(match.slice(COOKIE.length + 1))) : null;
}

export function requireAuth(req, res, next) {
  const userId = verify(req.cookies?.[COOKIE]);
  if (!userId) return res.status(401).json({ error: "Please log in to continue." });
  req.userId = userId;
  return next();
}

/**
 * CSRF defence for cookie auth: state-changing requests must carry a custom header. Browsers can't add
 * custom headers cross-site without a CORS preflight, which this API doesn't grant to other origins.
 */
export function requireAppHeader(req, res, next) {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && req.get("X-Requested-With") !== "Pingboard") {
    return res.status(403).json({ error: "Missing request header. Please reload the page." });
  }
  return next();
}
