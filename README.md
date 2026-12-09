# Pingboard

Uptime monitoring for websites and APIs, built on the MERN stack. Pingboard checks your URLs on a schedule and shows the results on a live dashboard. It emails you when a service goes down and again when it recovers, and gives you a public status page to share.

## 🔗 Live demo

- **Vercel:** https://pingboard-black.vercel.app
- **Render:** https://pingboard-4hv8.onrender.com

> Hosted on Render's free plan, so the first request after a quiet spell can take up to a minute while the server wakes up.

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

