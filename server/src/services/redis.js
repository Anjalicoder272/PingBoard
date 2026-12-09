import Redis from "ioredis";
import { config } from "../config.js";

let client = null;

/** Shared Redis client, or null when REDIS_URL isn't set (local dev and tests use in-memory fallbacks). */
export function getRedis() {
  if (!config.redisUrl) return null;
  if (!client) {
    client = new Redis(config.redisUrl, { maxRetriesPerRequest: 2, lazyConnect: false });
    client.on("error", (err) => console.error("[redis]", err.message));
  }
  return client;
}

export async function closeRedis() {
  if (client) {
    await client.quit().catch(() => {});
    client = null;
  }
}
