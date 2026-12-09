import { Router } from "express";
import crypto from "node:crypto";
import { config } from "../config.js";
import { User } from "../models/User.js";
import { asyncHandler } from "../middleware/error.js";
import { setSessionCookie } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { allProviders, authorizeUrl, getProvider, OAuthError } from "../services/oauth.js";

const router = Router();
const STATE_COOKIE = "pb_oauth";
const stateCookieOpts = { httpOnly: true, secure: config.isProd, sameSite: "lax", path: "/api/auth/oauth", maxAge: 10 * 60 * 1000 };

// Where the browser lives: PUBLIC_URL if set, otherwise this request's own origin (production, same-origin deploy).
const baseUrl = (req) => config.publicUrl || `${req.protocol}://${req.get("host")}`;
const redirectUriFor = (req, name) => `${baseUrl(req)}/api/auth/oauth/${name}/callback`;
const fail = (req, res, message) => res.redirect(`${baseUrl(req)}/login?oauth_error=${encodeURIComponent(message)}`);

router.get("/providers", (req, res) => res.json({ providers: allProviders() }));

router.get(
  "/oauth/:provider",
  rateLimit({ name: "oauth", limit: 30, windowSec: 600, by: (req) => req.ip }),
  (req, res) => {
    const provider = getProvider(req.params.provider);
    if (!provider) return res.status(404).json({ error: "This sign-in method isn't available." });
    // Random state ties the callback to this browser (CSRF / login-fixation defence).
    const state = crypto.randomBytes(24).toString("base64url");
    res.cookie(STATE_COOKIE, `${provider.name}.${state}`, stateCookieOpts);
    return res.redirect(authorizeUrl(provider, { redirectUri: redirectUriFor(req, provider.name), state }));
  },
);

async function findOrCreateUser(providerName, profile) {
  const idField = providerName === "google" ? "googleId" : "githubId";
  const linked = await User.findOne({ [idField]: profile.id });
  if (linked) return linked;
  // Same verified email as an existing account: link this provider to it.
  const existing = await User.findOne({ email: profile.email });
  if (existing) {
    existing[idField] = profile.id;
    if (!existing.avatarUrl) existing.avatarUrl = profile.avatarUrl;
    await existing.save();
    return existing;
  }
  try {
    return await User.create({ name: profile.name.slice(0, 80), email: profile.email, [idField]: profile.id, avatarUrl: profile.avatarUrl });
  } catch (err) {
    // Two callbacks racing for the same new user: the other one won, use it.
    if (err?.code === 11000) return User.findOne({ $or: [{ [idField]: profile.id }, { email: profile.email }] });
    throw err;
  }
}

router.get(
  "/oauth/:provider/callback",
  asyncHandler(async (req, res) => {
    const provider = getProvider(req.params.provider);
    const saved = req.cookies?.[STATE_COOKIE] || "";
    res.clearCookie(STATE_COOKIE, { ...stateCookieOpts, maxAge: undefined });
    if (!provider) return fail(req, res, "This sign-in method isn't available.");
    if (req.query.error) return fail(req, res, "Sign-in was cancelled.");

    const { code, state } = req.query;
    const expected = Buffer.from(`${provider.name}.${state}`);
    const got = Buffer.from(saved);
    if (typeof code !== "string" || typeof state !== "string" || expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) {
      return fail(req, res, "Your sign-in session expired. Please try again.");
    }

    try {
      const profile = await provider.profile(code, redirectUriFor(req, provider.name));
      const user = await findOrCreateUser(provider.name, profile);
      setSessionCookie(res, user._id.toString());
      return res.redirect(`${baseUrl(req)}/app`);
    } catch (err) {
      if (!(err instanceof OAuthError)) console.error("[oauth]", err);
      return fail(req, res, err instanceof OAuthError ? err.message : `Couldn't sign you in with ${provider.label}. Please try again.`);
    }
  }),
);

export default router;
