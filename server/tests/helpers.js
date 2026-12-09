process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";

const { connectDb, disconnectDb } = await import("../src/db.js");
const { createApp } = await import("../src/app.js");
const { resetRateLimits } = await import("../src/middleware/rateLimit.js");
const mongoose = (await import("mongoose")).default;
const request = (await import("supertest")).default;

export { request };

export async function setup() {
  await connectDb("");
  return createApp();
}

export async function teardown() {
  await disconnectDb();
}

export async function resetDb() {
  resetRateLimits();
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

/** Signs up a user and returns a supertest agent that keeps the session cookie. */
export async function signedInAgent(app, email = "anjali@example.com") {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/signup")
    .set("X-Requested-With", "Pingboard")
    .send({ name: "Anjali Sharma", email, password: "correct-horse-9" });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export const H = { "X-Requested-With": "Pingboard" };
