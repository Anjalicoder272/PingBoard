// "Continue with Google / GitHub": the OAuth 2.0 authorization-code flow, done server-side.
// The client secret never reaches the browser, and only a verified email is ever trusted.
import { config } from "../config.js";

export class OAuthError extends Error {}

async function json(res, what) {
  if (!res.ok) throw new OAuthError(`${what} failed (${res.status})`);
  return res.json();
}

const providers = {
  google: {
    label: "Google",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    scope: "openid email profile",
    extraParams: { prompt: "select_account" },
    async profile(code, redirectUri) {
      const { clientId, clientSecret } = config.oauth.google;
      const token = await json(
        await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
        }),
        "Google token exchange",
      );
      const info = await json(
        await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` } }),
        "Google profile",
      );
      if (!info.email || !info.email_verified) throw new OAuthError("Your Google account has no verified email address.");
      return { id: String(info.sub), email: info.email.toLowerCase(), name: info.name || info.email.split("@")[0], avatarUrl: info.picture || "" };
    },
  },
  github: {
    label: "GitHub",
    authorizeUrl: "https://github.com/login/oauth/authorize",
    scope: "read:user user:email",
    extraParams: { allow_signup: "true" },
    async profile(code, redirectUri) {
      const { clientId, clientSecret } = config.oauth.github;
      const token = await json(
        await fetch("https://github.com/login/oauth/access_token", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
        }),
        "GitHub token exchange",
      );
      if (!token.access_token) throw new OAuthError("GitHub sign-in was cancelled or expired. Please try again.");
      const headers = { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "Pingboard" };
      const [user, emails] = await Promise.all([
        json(await fetch("https://api.github.com/user", { headers }), "GitHub profile"),
        json(await fetch("https://api.github.com/user/emails", { headers }), "GitHub emails"),
      ]);
      const primary = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
      if (!primary) throw new OAuthError("Your GitHub account has no verified email address.");
      return { id: String(user.id), email: primary.email.toLowerCase(), name: user.name || user.login, avatarUrl: user.avatar_url || "" };
    },
  },
};

export function getProvider(name) {
  const p = Object.hasOwn(providers, name) ? providers[name] : null;
  const creds = p && config.oauth[name];
  return p && creds.clientId && creds.clientSecret ? { name, ...p, clientId: creds.clientId } : null;
}

export function enabledProviders() {
  return Object.keys(providers).filter((n) => getProvider(n)).map((n) => ({ id: n, label: providers[n].label }));
}

/** Every supported provider and whether its keys are set (the client shows unconfigured ones only in development). */
export function allProviders() {
  return Object.keys(providers).map((n) => ({ id: n, label: providers[n].label, enabled: Boolean(getProvider(n)) }));
}

export function authorizeUrl(provider, { redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: provider.scope,
    state,
    ...provider.extraParams,
  });
  return `${provider.authorizeUrl}?${params}`;
}
