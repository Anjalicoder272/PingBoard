import dotenv from "dotenv";

// Tests must not pick up a developer's local .env (e.g. ALLOW_PRIVATE_TARGETS=1).
if (process.env.NODE_ENV !== "test") dotenv.config({ quiet: true });

const isProd = process.env.NODE_ENV === "production";

function required(name, devDefault) {
  const value = process.env[name];
  if (value) return value;
  if (!isProd && devDefault !== undefined) return devDefault;
  throw new Error(`Missing required environment variable ${name}`);
}

export const config = {
  isProd,
  isTest: process.env.NODE_ENV === "test",
  port: Number(process.env.PORT) || 4000,
  // Empty in development: db.js then starts an in-memory MongoDB so the app runs with zero setup.
  mongoUri: process.env.MONGODB_URI || "",
  redisUrl: process.env.REDIS_URL || "",
  jwtSecret: required("JWT_SECRET", "dev-only-secret-change-me"),
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  // Checker: how often the scheduler looks for monitors that are due, and how many run at once.
  schedulerTickMs: Number(process.env.SCHEDULER_TICK_MS) || 10_000,
  checkConcurrency: Number(process.env.CHECK_CONCURRENCY) || 10,
  // A monitor is marked DOWN only after this many failed checks in a row (avoids false alarms).
  failuresBeforeDown: Number(process.env.FAILURES_BEFORE_DOWN) || 2,
  // Allow localhost/private targets only when explicitly enabled (local testing). Never in production.
  allowPrivateTargets: !isProd && process.env.ALLOW_PRIVATE_TARGETS === "1",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    // Gmail and most providers only accept mail "from" the account you log in with.
    from: process.env.ALERT_FROM || (process.env.SMTP_USER ? `Pingboard <${process.env.SMTP_USER}>` : "Pingboard <alerts@pingboard.local>"),
  },
  // Public origin the browser uses (OAuth redirect URIs are built from it). In development that's the
  // Vite dev server, which proxies /api to Express so the session cookie lands on the right origin.
  publicUrl: (process.env.PUBLIC_URL || (isProd ? "" : process.env.CLIENT_ORIGIN || "http://localhost:5173")).replace(/\/$/, ""),
  oauth: {
    google: { clientId: process.env.GOOGLE_CLIENT_ID || "", clientSecret: process.env.GOOGLE_CLIENT_SECRET || "" },
    github: { clientId: process.env.GITHUB_CLIENT_ID || "", clientSecret: process.env.GITHUB_CLIENT_SECRET || "" },
  },
  // Render's free plan sleeps after 15 min without inbound traffic; pinging our own public URL keeps the checker awake.
  keepAliveUrl: process.env.KEEPALIVE_URL || "",
};
