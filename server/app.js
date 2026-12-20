import { isIP } from "node:net";
import mongoose from "mongoose";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { Scan } from "./models/index.js";
import { auth, identify, logout } from "./auth.js";
import { start, details } from "./services/jobs.js";
import { report } from "./services/report.js";
export const app = express();
app.disable("x-powered-by");
if (
  process.env.TRUST_PROXY === "true" ||
  process.env.RENDER ||
  process.env.BEHIND_ALB === "true"
)
  app.set("trust proxy", 1);
app.use((req, res, next) => {
  if (process.env.API_GATEWAY === "true" && req.path !== "/health") {
    const address = req.headers["x-ap-client"];
    if (typeof address !== "string" || !isIP(address))
      return res.sendStatus(400);
    // The private ALB only accepts the gateway link. Gateway overwrites this header.
    Object.defineProperty(req, "ip", { value: address });
  }
  res.set("Cache-Control", "no-store");
  const origin = req.headers.origin;
  if (
    (process.env.NODE_ENV === "production" &&
      req.method === "POST" &&
      !origin) ||
    (origin && origin !== (process.env.ORIGIN || "http://localhost:5173"))
  )
    return res.sendStatus(403);
  if (origin)
    res.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      Vary: "Origin",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST",
    });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.get("/health", async (_, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw Error();
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});
app.use(
  express.json({ limit: "6kb" }),
  rateLimit({
    windowMs: 60000,
    limit: 120,
    message: { error: "Slow down and try again." },
  }),
);
const makeLimit = () =>
  rateLimit({
    windowMs: 60000,
    limit: 8,
    message: { error: "Please retry in a minute." },
  });
const limit = makeLimit();
app.post(["/api/auth/login", "/api/auth/register"], makeLimit(), auth);
app.post("/api/auth/logout", logout);
app.use("/api", identify);
app.get("/api/auth/me", (req, res) =>
  res.json({ authenticated: !!req.userId }),
);
app.get("/api/account", (req, res) =>
  req.userId
    ? res.json({ authenticated: true })
    : res.status(401).json({ error: "Sign in first." }),
);
app.post("/api/scans", limit, (req, res) => start(req, res));
app.get("/api/scans", async (req, res) =>
  res.json(
    await Scan.find({ owner: req.owner }).sort({ createdAt: -1 }).limit(100),
  ),
);
app.param("id", async (req, res, next, id) => {
  if (/^[a-f\d]{24}$/.test(id))
    req.scan = await Scan.findOne({ _id: id, owner: req.owner });
  if (!req.scan)
    return res
      .status(404)
      .json({ error: "Audit not found in this workspace." });
  next();
});
app.get("/api/scans/:id", async (req, res) =>
  res.json({
    ...req.scan.toObject(),
    issues: req.scan.status === "complete" ? await details(req.scan) : [],
  }),
);
app.use("/api/scans/:id/", (req, res, next) =>
  req.scan.status === "complete"
    ? next()
    : res.status(409).json({ error: "Audit incomplete." }),
);
app.post("/api/scans/:id/verify", limit, (req, res) =>
  start(req, res, req.scan),
);
app.get("/api/scans/:id/report", async (req, res) =>
  report(res, req.scan, await details(req.scan)),
);
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.code === 11000 ? 409 : err.status || 500).json({
    error:
      err.code === 11000
        ? "Account already exists."
        : "Could not process this request.",
  });
});
