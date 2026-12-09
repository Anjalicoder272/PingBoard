# Pingboard

Uptime monitoring for websites and APIs, built on the MERN stack. Pingboard checks your URLs on a schedule and shows the results on a live dashboard. It emails you when a service goes down and again when it recovers, and gives you a public status page to share.

**Stack:** MongoDB (Mongoose) · Express · React 19 (Vite) · Node.js · Socket.io · Redis (optional)

## Features

- **Monitors:** HTTP checks every 1, 2, 5, 10 or 30 minutes.
  - GET or HEAD request, with a configurable timeout.
  - Optional expected status code.
  - Optional keyword the response must contain.
- **Sign in with Google or GitHub:** server-side OAuth 2.0 with a `state` check. Only verified emails are accepted, and a provider links to an existing account that has the same email.
- **Confirmed downtime:** a monitor is marked down only after two failed checks in a row, with a quick re-check after the first failure. One slow response doesn't trigger an alert.
- **Live dashboard:** results reach the browser over Socket.io the moment a check finishes.
- **Monitor detail:** uptime for 24 hours, 7 days and 30 days. Also shows a response-time chart (24h/7d/30d), 30-day uptime bars, recent checks and an incident history.
- **Email alerts (always on):** an email to the registered address when a monitor goes down (after the second failed check) and when it recovers, with the downtime. Delivered through any SMTP provider. Settings has a **Send test email** button. In development without SMTP, emails go to an Ethereal test inbox, which gives a link to preview each one.
- **Public status page:** at `/status/<slug>`. It shows only the monitors you mark public and never shows their URLs.
- **Light and dark mode:** follows the system setting, or pick one. The page loads in the right theme, with no flash of the wrong one.
- **Security:**
  - Sessions use a JWT in an httpOnly, SameSite cookie, and state-changing requests need a custom request header (CSRF defence).
  - Passwords are hashed with bcrypt, and input is validated with zod.
  - Helmet sets a Content Security Policy.
  - Rate limiting uses Redis, or memory when Redis isn't set.
  - SSRF protection: private, loopback and link-local addresses are blocked when the check connects (DNS-rebinding safe), and redirects are not followed.
- **Scales horizontally:** each due monitor is claimed atomically (`findOneAndUpdate` with a lease), so several server instances never check the same monitor twice.
- **Data retention:** check history expires after 30 days through a MongoDB TTL index.

## Project structure

```
server/   Express API, scheduler, Socket.io, Mongoose models, tests (node:test)
client/   React app (Vite): landing, auth, dashboard, monitor detail, settings, status page
render.yaml  one-service deploy to Render
```

## Run locally

Requires Node.js 20 or newer. MongoDB is optional: without `MONGODB_URI`, the server starts an in-memory MongoDB for development.

```bash
npm run install:all
cp server/.env.example server/.env     # optional; set ALLOW_PRIVATE_TARGETS=1 to monitor localhost
npm run dev:server                     # API on http://localhost:4000
npm run dev:client                     # app on http://localhost:5173 (proxies /api and /socket.io)
```

Run the tests with `npm test`.

## Deploy (free tier)

1. **MongoDB Atlas:** create a free M0 cluster. Add a database user, allow access from `0.0.0.0/0`, and copy the connection string.
2. **Upstash Redis (optional):** create a database and copy its `rediss://` URL.
3. **Render:** choose New, then Blueprint, and pick this repository. `render.yaml` creates one web service. Express serves the built React app on the same origin, so there are no CORS or cookie issues.
   - Set `MONGODB_URI` and, optionally, `REDIS_URL`.
   - Set `KEEPALIVE_URL` to `https://<your-service>.onrender.com/api/health`, so the free instance stays awake and keeps checking.
   - Optionally set the SMTP variables for email alerts.

## Email alerts with Gmail

1. Turn on 2-Step Verification for your Google account.
2. Create an **App Password** at https://myaccount.google.com/apppasswords.
3. Add these to `server/.env`, or to Render:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=you@gmail.com
   SMTP_PASS=<the 16-character app password>
   ```
4. Restart the server, then click **Send test email** in Settings.

## Google and GitHub sign-in (optional)

The buttons work once the provider's keys are set in `server/.env` (locally) or on Render. In development, buttons without keys still show and explain what's missing.

**Google:**

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), go to Credentials and create an **OAuth client ID** of type **Web application**.
2. Add these authorized redirect URIs:
   - `http://localhost:5173/api/auth/oauth/google/callback`
   - `https://<your-service>.onrender.com/api/auth/oauth/google/callback`
3. Put the ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

**GitHub:**

1. In [GitHub Developer settings](https://github.com/settings/developers), create a **New OAuth App**.
2. Use these values:
   - Homepage URL: `http://localhost:5173`
   - Callback URL: `http://localhost:5173/api/auth/oauth/github/callback`
3. Put the ID and secret in `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

A GitHub OAuth app allows one callback URL, so create a second app for production.

In production, also set `PUBLIC_URL` to `https://<your-service>.onrender.com`.

## API overview

| Method | Path | |
| --- | --- | --- |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | session cookie |
| GET | `/api/auth/providers`, `/api/auth/oauth/:provider` | Google / GitHub sign-in (redirect flow) |
| GET / PATCH / DELETE | `/api/auth/me` | profile, alert settings, delete account |
| GET / POST | `/api/monitors` | list (with 24h stats and sparkline), create |
| GET / PATCH / DELETE | `/api/monitors/:id` | detail with uptime stats and daily bars |
| GET | `/api/monitors/:id/series?range=24h\|7d\|30d` | response-time series |
| GET | `/api/monitors/:id/checks`, `/api/monitors/:id/incidents` | history |
| POST | `/api/monitors/:id/pause`, `/resume`, `/check` | actions |
| GET | `/api/status/:slug` | public status page data |
