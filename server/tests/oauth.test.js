// OAuth flow tests. Provider HTTP calls are replaced with a fake fetch, so no network or real keys are used.
process.env.GOOGLE_CLIENT_ID = "g-id";
process.env.GOOGLE_CLIENT_SECRET = "g-secret";
process.env.GITHUB_CLIENT_ID = "gh-id";
process.env.GITHUB_CLIENT_SECRET = "gh-secret";
process.env.PUBLIC_URL = "http://app.test";

import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
const { setup, teardown, resetDb, request, H } = await import("./helpers.js"); // after env is set

let app;
const realFetch = globalThis.fetch;
before(async () => { app = await setup(); });
after(async () => { globalThis.fetch = realFetch; await teardown(); });
beforeEach(resetDb);

function fakeGoogle(profile) {
  globalThis.fetch = async (url) => {
    const body = String(url).includes("/token") ? { access_token: "tok" } : profile;
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

async function startFlow(agent, provider = "google") {
  const res = await agent.get(`/api/auth/oauth/${provider}`);
  assert.equal(res.status, 302);
  return new URL(res.headers.location).searchParams.get("state");
}

test("lists providers with their configured state", async () => {
  const res = await request(app).get("/api/auth/providers");
  assert.deepEqual(res.body.providers, [
    { id: "google", label: "Google", enabled: true },
    { id: "github", label: "GitHub", enabled: true },
  ]);
});

test("start redirects to Google with state and our callback URL", async () => {
  const res = await request(app).get("/api/auth/oauth/google");
  assert.equal(res.status, 302);
  const url = new URL(res.headers.location);
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("redirect_uri"), "http://app.test/api/auth/oauth/google/callback");
  assert.ok(url.searchParams.get("state").length > 20);
  assert.match(res.headers["set-cookie"].join(";"), /pb_oauth=google\./);
});

test("unknown provider is 404", async () => {
  assert.equal((await request(app).get("/api/auth/oauth/facebook")).status, 404);
});

test("callback with a wrong state is rejected", async () => {
  const agent = request.agent(app);
  await startFlow(agent);
  const res = await agent.get("/api/auth/oauth/google/callback?code=abc&state=forged");
  assert.equal(res.status, 302);
  assert.match(res.headers.location, /\/login\?oauth_error=/);
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

test("Google sign-in creates an account and logs in", async () => {
  fakeGoogle({ sub: "g-123", email: "Anjali@Example.com", email_verified: true, name: "Anjali Sharma", picture: "https://lh3.googleusercontent.com/a" });
  const agent = request.agent(app);
  const state = await startFlow(agent);
  const res = await agent.get(`/api/auth/oauth/google/callback?code=abc&state=${state}`);
  assert.equal(res.headers.location, "http://app.test/app");
  const me = await agent.get("/api/auth/me");
  assert.equal(me.body.user.email, "anjali@example.com");
  assert.equal(me.body.user.hasPassword, false);
  assert.equal(me.body.user.connected.google, true);
});

test("links Google to an existing password account with the same email", async () => {
  await request(app).post("/api/auth/signup").set(H).send({ name: "Anjali", email: "anjali@example.com", password: "correct-horse-9" });
  fakeGoogle({ sub: "g-9", email: "anjali@example.com", email_verified: true, name: "Anjali" });
  const agent = request.agent(app);
  const state = await startFlow(agent);
  await agent.get(`/api/auth/oauth/google/callback?code=abc&state=${state}`);
  const me = await agent.get("/api/auth/me");
  assert.equal(me.body.user.hasPassword, true);
  assert.equal(me.body.user.connected.google, true);
});

test("unverified Google email is refused", async () => {
  fakeGoogle({ sub: "g-5", email: "x@example.com", email_verified: false, name: "X" });
  const agent = request.agent(app);
  const state = await startFlow(agent);
  const res = await agent.get(`/api/auth/oauth/google/callback?code=abc&state=${state}`);
  assert.match(decodeURIComponent(res.headers.location), /no verified email/);
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

test("password login fails cleanly for a Google-only account", async () => {
  fakeGoogle({ sub: "g-7", email: "only@example.com", email_verified: true, name: "Only" });
  const agent = request.agent(app);
  const state = await startFlow(agent);
  await agent.get(`/api/auth/oauth/google/callback?code=abc&state=${state}`);
  const res = await request(app).post("/api/auth/login").set(H).send({ email: "only@example.com", password: "anything-123" });
  assert.equal(res.status, 401);
});
