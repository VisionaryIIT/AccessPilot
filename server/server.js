import "./dns.js";
import { pending } from "./services/jobs.js";
import { setTimeout as sleep } from "node:timers/promises";
import mongoose from "mongoose";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { app } from "./app.js";
import { Scan } from "./models/index.js";
let uri = process.env.MONGODB_URI;
if (!uri) {
  if (process.env.NODE_ENV === "production") throw Error("Set MONGODB_URI");
  const { MongoMemoryServer } = await import("mongodb-memory-server-core");
  mkdirSync(".data", { recursive: true });
  const db = await MongoMemoryServer.create({
    binary: { version: "8.0.12" },
    instance: { dbPath: resolve(".data"), dbName: "accesspilot" },
  });
  uri = db.getUri("accesspilot");
}
if (
  process.env.NODE_ENV === "production" &&
  (!process.env.SCAN_HOSTS?.trim() ||
    !process.env.ORIGIN?.startsWith("https://") ||
    new URL(process.env.ORIGIN).origin !== process.env.ORIGIN ||
    !(process.env.JWT_SECRET?.length >= 32))
)
  throw Error("Configure HTTPS ORIGIN, SCAN_HOSTS and JWT_SECRET");
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
} catch {
  console.error("MongoDB connection failed");
  process.exit(1);
}
async function expire() {
  await Scan.updateMany(
    { status: "running", updatedAt: { $lt: new Date(Date.now() - 600000) } },
    { status: "failed", error: "Server restarted. Please retry." },
  );
}
await expire();
const sweep = setInterval(
  () => expire().catch(() => console.error("Job cleanup failed")),
  60000,
);
const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid PORT");
const server = app.listen(port, "0.0.0.0", () =>
  console.log("AccessPilot ready on port", port),
);
let draining = false;
async function shutdown() {
  if (draining) return;
  draining = true;
  console.log("Draining AccessPilot");
  clearInterval(sweep);
  const closed = new Promise((resolve) => server.close(resolve));
  const end = Date.now() + 105000;
  await Promise.race([closed, sleep(10000)]);
  while (pending() && Date.now() < end) await sleep(500);
  await mongoose.disconnect();
  process.exit(0);
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
