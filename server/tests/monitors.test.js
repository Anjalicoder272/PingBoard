import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { setup, teardown, resetDb, signedInAgent, request, H } from "./helpers.js";
import { config } from "../src/config.js";
import { Monitor } from "../src/models/Monitor.js";
import { Incident } from "../src/models/Incident.js";
import { Check } from "../src/models/Check.js";
import { recordResult, tick } from "../src/services/scheduler.js";
import { performCheck } from "../src/services/checker.js";

let app;
let server;
let base;
let mode = "ok"; // what the fake target site returns

before(async () => {
  app = await setup();
  config.allowPrivateTargets = true; // the fake site below runs on localhost
  server = http.createServer((req, res) => {
    if (mode === "ok") return res.end("<h1>All good</h1>");
    if (mode === "slow") return setTimeout(() => res.end("late"), 3000);
    res.statusCode = 503;
    return res.end("Service Unavailable");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  config.allowPrivateTargets = false;
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await teardown();
});
beforeEach(async () => {
  mode = "ok";
  await resetDb();
});

const settle = () => new Promise((r) => setTimeout(r, 150)); // lets the background first check finish

test("checker reports status, response time, keyword and timeouts", async () => {
  const ok = await performCheck({ url: base, timeoutMs: 2000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.statusCode, 200);
  assert.ok(ok.responseMs >= 0);

  assert.equal((await performCheck({ url: base, keyword: "All good" })).ok, true);
  const missing = await performCheck({ url: base, keyword: "Welcome" });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /Keyword/);

  mode = "fail";
  const down = await performCheck({ url: base });
  assert.equal(down.ok, false);
  assert.equal(down.statusCode, 503);
  assert.equal((await performCheck({ url: base, expectedStatus: 503 })).ok, true);

  mode = "slow";
  const slow = await performCheck({ url: base, timeoutMs: 1000 });
  assert.equal(slow.ok, false);
  assert.match(slow.error, /Timed out/);
});

test("the checker refuses private targets when they're not allowed, even via the connect-time lookup", async () => {
  config.allowPrivateTargets = false;
  try {
    const res = await performCheck({ url: base });
    assert.equal(res.ok, false);
    assert.match(res.error, /private network/);
  } finally {
    config.allowPrivateTargets = true;
  }
});

test("create, list, update, pause, resume and delete a monitor", async () => {
  const agent = await signedInAgent(app);
  const created = await agent.post("/api/monitors").set(H).send({ name: "Homepage", url: base, intervalSec: 60 });
  assert.equal(created.status, 201);
  const id = created.body.monitor.id;
  await settle();

  const list = await agent.get("/api/monitors");
  assert.equal(list.body.monitors.length, 1);
  assert.equal(list.body.monitors[0].status, "up"); // first check ran right away
  assert.equal(list.body.monitors[0].uptime24h, 100);
  assert.equal(list.body.monitors[0].recent.length, 1);

  const detail = await agent.get(`/api/monitors/${id}`);
  assert.equal(detail.body.bars.length, 30);
  assert.equal(detail.body.stats.day.uptime, 100);

  const series = await agent.get(`/api/monitors/${id}/series?range=24h`);
  assert.equal(series.body.points.length, 1);

  const renamed = await agent.patch(`/api/monitors/${id}`).set(H).send({ name: "Main site" });
  assert.equal(renamed.body.monitor.name, "Main site");

  assert.equal((await agent.post(`/api/monitors/${id}/pause`).set(H)).body.monitor.status, "paused");
  assert.equal((await agent.post(`/api/monitors/${id}/check`).set(H)).status, 400);
  assert.equal((await agent.post(`/api/monitors/${id}/resume`).set(H)).body.monitor.status, "pending");

  assert.equal((await agent.delete(`/api/monitors/${id}`).set(H)).status, 204);
  assert.equal(await Check.countDocuments(), 0);
  assert.equal((await agent.get(`/api/monitors/${id}`)).status, 404);
});

test("monitor input is validated", async () => {
  const agent = await signedInAgent(app);
  const res = await agent.post("/api/monitors").set(H).send({ name: "", url: "ftp://x.com", intervalSec: 7 });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.name);
  assert.ok(res.body.fields.intervalSec);
  const badUrl = await agent.post("/api/monitors").set(H).send({ name: "x", url: "ftp://x.com" });
  assert.equal(badUrl.status, 400);
  assert.ok(badUrl.body.fields.url);
});

test("users can't see or change each other's monitors", async () => {
  const owner = await signedInAgent(app, "owner@example.com");
  const id = (await owner.post("/api/monitors").set(H).send({ name: "Mine", url: base })).body.monitor.id;
  await settle();
  const other = await signedInAgent(app, "other@example.com");
  assert.equal((await other.get("/api/monitors")).body.monitors.length, 0);
  assert.equal((await other.get(`/api/monitors/${id}`)).status, 404);
  assert.equal((await other.patch(`/api/monitors/${id}`).set(H).send({ name: "x" })).status, 404);
  assert.equal((await other.delete(`/api/monitors/${id}`).set(H)).status, 404);
  assert.equal(await Monitor.countDocuments(), 1);
});

test("one failure doesn't alert; two in a row mark it down and open an incident; recovery closes it", async () => {
  const agent = await signedInAgent(app);
  const id = (await agent.post("/api/monitors").set(H).send({ name: "API", url: base, intervalSec: 60 })).body.monitor.id;
  await settle();
  let m = await Monitor.findById(id);
  assert.equal(m.status, "up");

  const fail = { ok: false, statusCode: 503, responseMs: 12, error: "Unexpected status 503" };
  m = await recordResult(m, fail);
  assert.equal(m.status, "up", "a single failure is only a suspicion");
  assert.ok(m.nextCheckAt - Date.now() <= 31_000, "re-checks quickly to confirm");
  assert.equal(await Incident.countDocuments(), 0);

  m = await recordResult(m, fail);
  assert.equal(m.status, "down");
  const open = await Incident.findOne({ monitor: id });
  assert.equal(open.resolvedAt, null);
  assert.match(open.cause, /503/);

  m = await recordResult(m, { ok: true, statusCode: 200, responseMs: 40, error: "" });
  assert.equal(m.status, "up");
  assert.ok((await Incident.findOne({ monitor: id })).resolvedAt);

  const incidents = await agent.get(`/api/monitors/${id}/incidents`);
  assert.equal(incidents.body.incidents.length, 1);
});

test("the scheduler checks due monitors and skips paused ones", async () => {
  const agent = await signedInAgent(app);
  const a = (await agent.post("/api/monitors").set(H).send({ name: "A", url: base })).body.monitor.id;
  const b = (await agent.post("/api/monitors").set(H).send({ name: "B", url: base })).body.monitor.id;
  await settle();
  await agent.post(`/api/monitors/${b}/pause`).set(H);
  await Monitor.updateMany({}, { $set: { nextCheckAt: new Date(Date.now() - 1000) } });
  const before = await Check.countDocuments({ monitor: b });
  await tick();
  assert.equal(await Check.countDocuments({ monitor: a }), 2);
  assert.equal(await Check.countDocuments({ monitor: b }), before);
});

test("public status page shows public monitors without their URLs", async () => {
  const agent = await signedInAgent(app);
  await agent.post("/api/monitors").set(H).send({ name: "Website", url: base });
  await agent.post("/api/monitors").set(H).send({ name: "Secret admin", url: `${base}/admin`, isPublic: false });
  await settle();
  const slug = (await agent.get("/api/auth/me")).body.user.statusSlug;
  const page = await request(app).get(`/api/status/${slug}`);
  assert.equal(page.status, 200);
  assert.deepEqual(page.body.monitors.map((m) => m.name), ["Website"]);
  assert.equal(JSON.stringify(page.body).includes("127.0.0.1"), false);
  assert.equal((await request(app).get("/api/status/does-not-exist")).status, 404);
});
