import { z } from "zod";
import { INTERVALS } from "../models/Monitor.js";

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Keep your name under 80 characters."),
  email,
  password: z.string().min(8, "Use at least 8 characters.").max(128, "Use at most 128 characters."),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
});

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80).optional(),
  statusPageTitle: z.string().trim().max(80).optional(),
  alertEmails: z.boolean().optional(),
});

const monitorFields = {
  name: z.string().trim().min(1, "Give this monitor a name.").max(80, "Keep the name under 80 characters."),
  url: z.string().trim().min(1, "Enter the URL to monitor.").max(2048),
  method: z.enum(["GET", "HEAD"]),
  intervalSec: z.coerce.number().refine((v) => INTERVALS.includes(v), "Pick one of the listed intervals."),
  timeoutMs: z.coerce.number().int().min(1000, "Timeout must be at least 1 second.").max(30000, "Timeout can be at most 30 seconds."),
  expectedStatus: z.union([z.coerce.number().int().min(100).max(599), z.null()]),
  keyword: z.string().trim().max(200),
  isPublic: z.boolean(),
};

export const createMonitorSchema = z.object({
  ...monitorFields,
  method: monitorFields.method.default("GET"),
  intervalSec: monitorFields.intervalSec.default(300),
  timeoutMs: monitorFields.timeoutMs.default(10000),
  expectedStatus: monitorFields.expectedStatus.default(null),
  keyword: monitorFields.keyword.default(""),
  isPublic: monitorFields.isPublic.default(true),
});

export const updateMonitorSchema = z.object(monitorFields).partial();
