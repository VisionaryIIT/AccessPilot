import { MongoMemoryServer } from "mongodb-memory-server-core";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { once } from "node:events";
const dockerMode = process.argv.includes("--docker");
const runId = "ap-qa-" + randomUUID();
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
const mongo = dockerMode
  ? null
  : await MongoMemoryServer.create({ binary: { version: "8.0.12" } });
const base = "http://127.0.0.1:4411",
  origin = "https://app.example.org";
const env = {
  ...process.env,
  API_GATEWAY: "false",
  TRUST_PROXY: "true",
  CROSS_SITE_COOKIE: "true",
  NODE_ENV: "production",
  JWT_SECRET: randomBytes(48).toString("hex"),
  ORIGIN: origin,
  PORT: "4411",
  MONGODB_URI: dockerMode ? "mongodb://db:27017/qa" : mongo.getUri("qa"),
  GEMINI_API_KEY: "",
  SCAN_HOSTS: "example.com,www.w3.org",
};
let server,
  logs = "";
async function boot() {
  if (dockerMode) {
    const keys = [
      "TRUST_PROXY",
      "CROSS_SITE_COOKIE",
      "JWT_SECRET",
      "ORIGIN",
      "MONGODB_URI",
      "GEMINI_API_KEY",
      "SCAN_HOSTS",
    ];
    execFileSync(
      "docker",
      [
        "run",
        "--rm",
        "-d",
        "--network",
        runId,
        "--name",
        runId + "-api",
        "-p",
        "127.0.0.1:4411:4000",
        "--memory=1250m",
        "--shm-size=256m",
        "--cpus=1",
        ...keys.flatMap((k) => ["-e", k]),
        "accesspilot:qa",
      ],
      { env },
    );
  } else {
    server = spawn(process.execPath, ["server/server.js"], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    for (const stream of [server.stdout, server.stderr])
      stream.on("data", (b) => (logs += b));
  }
  for (let n = 0; n < 160; n++) {
    if (
      await fetch(base + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await wait(250);
  }
  throw Error("Health timeout");
}
async function stop() {
  if (dockerMode) {
    try {
      logs += docker("logs", runId + "-api");
    } finally {
      docker("stop", runId + "-api");
    }
    return;
  }
  if (server?.exitCode === null && !server.killed) {
    const exit = once(server, "exit");
    server.kill();
    await exit;
  }
}
let headers = {
  "X-Forwarded-For": "192.0.2.1",
  Origin: origin,
  Authorization: "Bearer " + randomUUID(),
  "Content-Type": "application/json",
};
async function call(path, expected, body, override) {
  const r = await fetch(base + "/api/" + path, {
    headers: { ...headers, ...override },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(r.status, expected, path + " returned " + r.status);
  return r;
}
try {
  if (dockerMode) {
    docker("network", "create", runId);
    docker(
      "run",
      "-d",
      "--rm",
      "--name",
      runId + "-mongo",
      "--network",
      runId,
      "--network-alias",
      "db",
      "mongo:8.0",
    );
    await wait(5000);
  }
  await boot();
  const usage = () =>
    docker("exec", runId + "-api", "cat", "/sys/fs/cgroup/cpu.stat").match(
      /usage_usec (\d+)/,
    )?.[1];
  const before = dockerMode ? Number(usage()) : 0;
  const started = Date.now();
  const form = { email: "qa@example.invalid", password: randomUUID() };
  await call("scans", 403, null, { Origin: "https://elsewhere.example.org" });
  await call("scans", 400, { url: "https://example.org" });
  await call("account", 401);
  const registration = await call("auth/register", 200, form);
  assert.equal(
    registration.headers.get("access-control-allow-credentials"),
    "true",
  );
  const cookie = registration.headers.get("set-cookie");
  for (const flag of [
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Partitioned",
    "__Host-ap=",
  ])
    assert(cookie.includes(flag));
  assert.equal((await registration.json()).token, undefined);
  headers.Cookie = cookie.split(";")[0];
  await call("account", 200);
  assert.equal((await (await call("auth/me", 200)).json()).authenticated, true);
  console.log("PASS origin, allowlist, cookie, auth");
  const scan = await (
    await call("scans", 202, { url: "https://example.com" })
  ).json();
  const path = "scans/" + scan._id;
  let result;
  for (let n = 0; n < 95; n++) {
    await wait(1000);
    result = await (await call(path, 200)).json();
    if (result.status !== "running") break;
  }
  assert.equal(result.status, "complete");
  assert(result.issues.length > 0);
  assert.equal(result.source, "Rule-based");
  if (dockerMode) {
    const elapsed = Date.now() - started;
    const cpuSeconds = (Number(usage()) - before) / 1e6;
    const peak = Number(
      docker("exec", runId + "-api", "cat", "/sys/fs/cgroup/memory.peak"),
    );
    console.log(
      "Docker peak MiB",
      Math.ceil(peak / 1048576),
      "CPU seconds",
      cpuSeconds,
      "elapsed ms",
      elapsed,
    );
    docker("exec", runId + "-api", "node", "server/health.js");
  }
  console.log(
    "PASS production mode scan",
    result.accessibilityScore,
    result.rules,
  );
  await stop();
  await boot();
  assert.equal(
    (await (await call(path, 200)).json()).issues.length,
    result.issues.length,
  );
  await call(path, 404, null, { Cookie: "" });
  const pdf = Buffer.from(
    await (await call(path + "/report", 200)).arrayBuffer(),
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert(pdf.toString("latin1").trimEnd().endsWith("%%EOF"));
  assert.match(
    (await call("auth/logout", 204, {})).headers.get("set-cookie"),
    /Expires=/,
  );
  const signedIn = await call("auth/login", 200, form);
  headers.Cookie = signedIn.headers.get("set-cookie").split(";")[0];
  await call(path, 200);
  assert(!logs.includes(env.JWT_SECRET) && !logs.includes(env.MONGODB_URI));
  console.log(
    "PASS API restart persistence, workspace isolation, PDF, logout/login and log checks",
  );
} finally {
  if (dockerMode) {
    for (const args of [
      ["stop", runId + "-api"],
      ["stop", runId + "-mongo"],
      ["network", "rm", runId],
    ]) {
      try {
        docker(...args);
      } catch {}
    }
  } else {
    await stop();
    await mongo.stop();
  }
}
