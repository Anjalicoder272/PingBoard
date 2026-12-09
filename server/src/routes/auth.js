import { Router } from "express";
import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import { Monitor } from "../models/Monitor.js";
import { Check } from "../models/Check.js";
import { Incident } from "../models/Incident.js";
import { asyncHandler, HttpError } from "../middleware/error.js";
import { requireAuth, setSessionCookie, clearSessionCookie } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { deliver, renderAlert } from "../services/alerts.js";
import { loginSchema, profileSchema, signupSchema } from "../utils/schemas.js";

const router = Router();
const byIp = (req) => req.ip;

// Constant-time-ish login: compare against a dummy hash when the email doesn't exist, so response time
// doesn't reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

router.post(
  "/signup",
  rateLimit({ name: "signup", limit: 10, windowSec: 3600, by: byIp }),
  asyncHandler(async (req, res) => {
    const data = signupSchema.parse(req.body);
    if (await User.exists({ email: data.email })) {
      throw new HttpError(409, "An account with this email already exists.", { email: "An account with this email already exists." });
    }
    const passwordHash = await bcrypt.hash(data.password, 12);
    let user;
    try {
      user = await User.create({ name: data.name, email: data.email, passwordHash });
    } catch (err) {
      if (err?.code === 11000) throw new HttpError(409, "An account with this email already exists.", { email: "An account with this email already exists." });
      throw err;
    }
    setSessionCookie(res, user._id.toString());
    res.status(201).json({ user });
  }),
);

router.post(
  "/login",
  rateLimit({ name: "login", limit: 20, windowSec: 900, by: byIp }),
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ email });
    const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, "Incorrect email or password.");
    setSessionCookie(res, user._id.toString());
    res.json({ user });
  }),
);

router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId);
    if (!user) {
      clearSessionCookie(res);
      throw new HttpError(401, "Please log in to continue.");
    }
    res.json({ user });
  }),
);

router.patch(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = profileSchema.parse(req.body);
    const user = await User.findByIdAndUpdate(req.userId, { $set: data }, { returnDocument: "after" });
    if (!user) throw new HttpError(401, "Please log in to continue.");
    res.json({ user });
  }),
);

// Sends a sample "down" alert to the account email, so users can check alerts reach their inbox.
router.post(
  "/me/test-alert",
  requireAuth,
  rateLimit({ name: "test-alert", limit: 5, windowSec: 3600, by: (req) => req.userId }),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId);
    if (!user) throw new HttpError(401, "Please log in to continue.");
    const sample = { id: "", name: "Example website", url: "https://example.com/" };
    const result = await deliver(user.email, renderAlert({ monitor: sample, kind: "down", cause: "Unexpected status 503", test: true }));
    if (result.delivered === "failed") throw new HttpError(502, `Couldn't send the email: ${result.error}`);
    res.json({ ...result, to: user.email });
  }),
);

router.delete(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const monitors = await Monitor.find({ user: req.userId }).select("_id");
    const monitorIds = monitors.map((m) => m._id);
    await Promise.all([
      Check.deleteMany({ monitor: { $in: monitorIds } }),
      Incident.deleteMany({ user: req.userId }),
      Monitor.deleteMany({ user: req.userId }),
    ]);
    await User.deleteOne({ _id: req.userId });
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

export default router;
