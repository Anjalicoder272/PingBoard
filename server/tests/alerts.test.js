import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setup, teardown, resetDb, signedInAgent, H } from "./helpers.js";
import { Monitor } from "../src/models/Monitor.js";
import { recordResult } from "../src/services/scheduler.js";
import { renderAlert, sentInTest } from "../src/services/alerts.js";

let app;
before(async () => { app = await setup(); });
after(teardown);
beforeEach(async () => { await resetDb(); sentInTest.length = 0; });

const fail = { ok: false, statusCode: 503, responseMs: 12, error: "Unexpected status 503" };
const ok = { ok: true, statusCode: 200, responseMs: 40, error: "" };
const flush = () => new Promise((r) => setTimeout(r, 50)); // alerts are sent without blocking the checker

async function monitorFor(agent) {
  // Create directly so the first real check (against a fake URL) doesn't run.
  const me = (await agent.get("/api/auth/me")).body.user;
  return Monitor.create({ user: me.id, name: "Shop", url: "https://shop.example.com/", intervalSec: 60, status: "up" });
}

test("emails once when a monitor goes down and once when it recovers", async () => {
  const agent = await signedInAgent(app);
  let m = await monitorFor(agent);

  m = await recordResult(m, fail);
  await flush();
  assert.equal(sentInTest.length, 0, "a single failure doesn't email");

  m = await recordResult(m, fail);
  await flush();
  assert.equal(sentInTest.length, 1);
  assert.equal(sentInTest[0].to, "anjali@example.com");
  assert.match(sentInTest[0].subject, /Shop is down/);
  assert.match(sentInTest[0].text, /Unexpected status 503/);

  m = await recordResult(m, fail);
  await flush();
  assert.equal(sentInTest.length, 1, "no repeat emails while it stays down");

  await recordResult(m, ok);
  await flush();
  assert.equal(sentInTest.length, 2);
  assert.match(sentInTest[1].subject, /Shop is back up/);
});

test("alerts can't be switched off: they always go to the registered email", async () => {
  const agent = await signedInAgent(app);
  await agent.patch("/api/auth/me").set(H).send({ alertEmails: false }); // old setting is ignored
  assert.equal((await agent.get("/api/auth/me")).body.user.alertEmails, undefined);
  let m = await monitorFor(agent);
  m = await recordResult(m, fail);
  await recordResult(m, fail);
  await flush();
  assert.equal(sentInTest.length, 1);
  assert.equal(sentInTest[0].to, "anjali@example.com");
});

test("test alert endpoint sends a sample email to the account", async () => {
  const agent = await signedInAgent(app);
  const res = await agent.post("/api/auth/me/test-alert").set(H);
  assert.equal(res.status, 200);
  assert.equal(res.body.to, "anjali@example.com");
  assert.equal(sentInTest.length, 1);
  assert.match(sentInTest[0].subject, /^\[Test\]/);
});

test("alert HTML escapes monitor names", () => {
  const { html } = renderAlert({ monitor: { id: "1", name: "<script>x</script>", url: "https://a.test/" }, kind: "down", cause: "boom" });
  assert.ok(!html.includes("<script>x"));
  assert.ok(html.includes("&lt;script&gt;"));
});
