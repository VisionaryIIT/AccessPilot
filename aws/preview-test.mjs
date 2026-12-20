import { MongoMemoryServer } from "mongodb-memory-server-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { preview } from "vite";
const db = await MongoMemoryServer.create({ binary: { version: "8.0.12" } });
const origin = "http://127.0.0.1:14473";
const api = spawn(process.execPath, ["server/server.js"], {
  env: {
    ...process.env,
    NODE_ENV: "development",
    MONGODB_URI: db.getUri("preview"),
    PORT: "4412",
    ORIGIN: origin,
    GEMINI_API_KEY: "",
  },
  stdio: "inherit",
});
let ui;
try {
  for (let n = 0; n < 60; n++) {
    if (
      await fetch("http://127.0.0.1:4412/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(250);
  }
  ui = await preview({
    root: "client",
    preview: { host: "127.0.0.1", port: 14473, strictPort: true },
  });
  const browser = spawn(process.execPath, ["demo.mjs"], {
    env: { ...process.env, DEMO_URL: "", LOCAL_PREVIEW_URL: origin },
    stdio: "inherit",
  });
  const [code] = await once(browser, "exit");
  if (code !== 0) throw Error("Preview test failed");
} finally {
  await ui?.close();
  api.kill();
  await db.stop();
}
