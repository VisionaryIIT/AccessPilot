import "../dns.js";
import mongoose from "mongoose";
import { verifyCollection, embed, search } from "./qdrant.js";
import { advise } from "./advice.js";
import { audit } from "../scanners/audit.js";
const env = process.env;
async function check(name, configured, run) {
  if (!configured) {
    console.log("BLOCKED", name, "missing credentials");
    process.exitCode = 1;
    return;
  }
  try {
    await run();
    console.log("PASS", name);
  } catch (e) {
    console.log(
      "FAIL",
      name,
      e.message?.match(/HTTP \d{3}/)?.[0] ||
        "check configuration and connectivity",
    );
    process.exitCode = 1;
  }
}
await check("Atlas connection and ping", env.MONGODB_URI, async () => {
  const conn = mongoose.createConnection(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    autoIndex: false,
    autoCreate: false,
  });
  try {
    await conn.asPromise();
    await conn.db.command({ ping: 1 });
  } finally {
    await conn.close();
  }
});
const q = env.QDRANT_URL && env.QDRANT_API_KEY;
await check("Qdrant single 1536 Cosine collection", q, verifyCollection);
await check("Gemini 1536 embedding", env.GEMINI_API_KEY, async () => {
  const [vector] = await embed([
    "Insufficient contrast makes text hard to read.",
  ]);
  await check("Qdrant semantic retrieval after ingestion", q, async () => {
    if (!(await search(vector)).some((d) => d.wcag === "1.4.3")) throw Error();
  });
});
await check(
  "Live axe finding, Qdrant context and Gemini repair",
  q && env.GEMINI_API_KEY,
  async () => {
    const { issues } = await audit("https://example.com", async () => {});
    const result = await advise(issues.slice(0, 1));
    if (
      result.source !== "Qdrant + Gemini" ||
      !result.repairs.some((r) => r.aiGenerated)
    )
      throw Error();
  },
);
