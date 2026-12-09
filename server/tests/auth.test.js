import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setup, teardown, resetDb, request, H } from "./helpers.js";

let app;
before(async () => { app = await setup(); });
after(teardown);
beforeEach(resetDb);

test("signup sets an httpOnly session cookie and /me returns the user", async () => {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/signup").set(H).send({ name: " Anjali ", email: "A@Example.com", password: "long-enough-1" });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, "a@example.com");
  assert.equal(res.body.user.passwordHash, undefined);
  assert.match(res.headers["set-cookie"][0], /pb_session=.+HttpOnly/i);
  const me = await agent.get("/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, "Anjali");
});

test("signup validates fields and rejects duplicate emails", async () => {
  const bad = await request(app).post("/api/auth/signup").set(H).send({ name: "", email: "nope", password: "short" });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.name && bad.body.fields.email && bad.body.fields.password);

  await request(app).post("/api/auth/signup").set(H).send({ name: "A", email: "dup@example.com", password: "long-enough-1" });
  const dup = await request(app).post("/api/auth/signup").set(H).send({ name: "B", email: "DUP@example.com", password: "long-enough-2" });
  assert.equal(dup.status, 409);
  assert.ok(dup.body.fields.email);
});

test("login works with the right password and gives one message for wrong email or password", async () => {
  await request(app).post("/api/auth/signup").set(H).send({ name: "A", email: "x@example.com", password: "long-enough-1" });
  const ok = await request(app).post("/api/auth/login").set(H).send({ email: "x@example.com", password: "long-enough-1" });
  assert.equal(ok.status, 200);
  const wrongPass = await request(app).post("/api/auth/login").set(H).send({ email: "x@example.com", password: "nope-nope-1" });
  const noUser = await request(app).post("/api/auth/login").set(H).send({ email: "ghost@example.com", password: "nope-nope-1" });
  assert.equal(wrongPass.status, 401);
  assert.equal(noUser.status, 401);
  assert.equal(wrongPass.body.error, noUser.body.error);
});

test("state-changing requests without the app header are refused (CSRF defence)", async () => {
  const res = await request(app).post("/api/auth/signup").send({ name: "A", email: "c@example.com", password: "long-enough-1" });
  assert.equal(res.status, 403);
});

test("protected routes need a session; logout clears it", async () => {
  assert.equal((await request(app).get("/api/monitors")).status, 401);
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").set(H).send({ name: "A", email: "l@example.com", password: "long-enough-1" });
  assert.equal((await agent.post("/api/auth/logout").set(H)).status, 204);
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

test("login is rate limited per IP", async () => {
  let last;
  for (let i = 0; i < 21; i += 1) {
    last = await request(app).post("/api/auth/login").set(H).send({ email: "r@example.com", password: "whatever-1" });
  }
  assert.equal(last.status, 429);
});
