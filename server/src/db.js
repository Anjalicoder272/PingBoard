import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { config } from "./config.js";

// Local dev data lives here (gitignored) so accounts and monitors survive server restarts.
const DEV_DB_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.data/mongo");

let memoryServer = null;

export async function connectDb(uri = config.mongoUri) {
  let target = uri;
  if (!target) {
    if (config.isProd) throw new Error("MONGODB_URI is required in production");
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    if (config.isTest) {
      memoryServer = await MongoMemoryServer.create(); // throwaway database per test run
    } else {
      fs.mkdirSync(DEV_DB_PATH, { recursive: true });
      memoryServer = await MongoMemoryServer.create({ instance: { dbPath: DEV_DB_PATH, storageEngine: "wiredTiger" } });
      console.log("[db] MONGODB_URI not set: using a local MongoDB with data saved in server/.data (kept across restarts)");
    }
    target = memoryServer.getUri("pingboard");
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(target, { serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop({ doCleanup: config.isTest, force: false });
    memoryServer = null;
  }
}
