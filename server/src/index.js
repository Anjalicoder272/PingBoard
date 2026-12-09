import http from "node:http";
import { config } from "./config.js";
import { connectDb, disconnectDb } from "./db.js";
import { createApp } from "./app.js";
import { attachRealtime, closeRealtime } from "./services/realtime.js";
import { startScheduler, stopScheduler } from "./services/scheduler.js";
import { closeRedis } from "./services/redis.js";

await connectDb();
const app = createApp();
const server = http.createServer(app);
attachRealtime(server);
startScheduler();

server.listen(config.port, () => console.log(`[pingboard] listening on http://localhost:${config.port}`));

let keepAlive = null;
if (config.keepAliveUrl) {
  keepAlive = setInterval(() => fetch(config.keepAliveUrl).catch(() => {}), 10 * 60 * 1000);
}

async function shutdown(signal) {
  console.log(`[pingboard] ${signal} received, shutting down`);
  clearInterval(keepAlive);
  stopScheduler();
  closeRealtime();
  server.close();
  await Promise.allSettled([disconnectDb(), closeRedis()]);
  process.exit(0);
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
