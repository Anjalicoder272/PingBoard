import mongoose from "mongoose";
import { config } from "./config.js";

let memoryServer = null;

export async function connectDb(uri = config.mongoUri) {
  let target = uri;
  if (!target) {
    if (config.isProd) throw new Error("MONGODB_URI is required in production");
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    memoryServer = await MongoMemoryServer.create();
    target = memoryServer.getUri("pingboard");
    if (!config.isTest) console.log("[db] MONGODB_URI not set: using an in-memory MongoDB (data resets on restart)");
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(target, { serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
