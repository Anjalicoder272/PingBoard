import { getRedis } from "../services/redis.js";

const memory = new Map();

async function hit(key, windowSec) {
  const redis = getRedis();
  if (redis) {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSec);
    return count;
  }
  const now = Date.now();
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

/** Fixed-window rate limiter: Redis when available (shared across instances), in-memory otherwise. */
export function rateLimit({ name, limit, windowSec, by = (req) => req.userId || req.ip }) {
  return async (req, res, next) => {
    try {
      const count = await hit(`rl:${name}:${by(req)}`, windowSec);
      if (count > limit) {
        res.set("Retry-After", String(windowSec));
        return res.status(429).json({ error: "Too many attempts. Please wait a moment and try again." });
      }
    } catch (err) {
      console.error("[rateLimit]", err.message); // fail open: a Redis hiccup shouldn't lock everyone out
    }
    return next();
  };
}

export function resetRateLimits() {
  memory.clear();
}
