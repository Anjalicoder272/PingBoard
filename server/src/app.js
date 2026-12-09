import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { requireAppHeader } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";
import authRoutes from "./routes/auth.js";
import oauthRoutes from "./routes/oauth.js";
import monitorRoutes from "./routes/monitors.js";
import statusRoutes from "./routes/status.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind Render's proxy: req.ip and secure cookies need this

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https://lh3.googleusercontent.com", "https://avatars.githubusercontent.com"],
          connectSrc: ["'self'", "ws:", "wss:"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  // In production the API and the React app share one origin, so CORS is only needed for the Vite dev server.
  if (!config.isProd) app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: "20kb" }));
  app.use(cookieParser());

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", requireAppHeader);
  app.use("/api/auth", authRoutes);
  app.use("/api/auth", oauthRoutes);
  app.use("/api/monitors", monitorRoutes);
  app.use("/api/status", statusRoutes);
  app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

  // Serve the built React app (single deployable service: API + websockets + UI on one origin).
  if (fs.existsSync(clientDist)) {
    // Hashed build assets never change, so they can be cached for a year.
    app.use("/assets", express.static(path.join(clientDist, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
    app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
    // SPA fallback for page routes only: paths with a file extension (a missing asset) still 404.
    app.get(/^\/(?!api\/|socket\.io\/)[^.]*$/, (req, res) => res.sendFile(path.join(clientDist, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
