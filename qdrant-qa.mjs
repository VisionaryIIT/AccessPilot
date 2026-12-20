// Isolated storage contract test. These numerical fixtures are not model embeddings.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { model, search, verifyCollection } from "./server/ai/qdrant.js";
import { knowledge } from "./server/ai/knowledge.js";
import { crawl } from "./server/scanners/crawl.js";
const run = "ap-vector-" + randomUUID();
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
docker(
  "run",
  "--rm",
  "-d",
  "--name",
  run,
  "-p",
  "127.0.0.1::6333",
  "qdrant/qdrant:v1.15.5",
);
try {
  const url = "http://" + docker("port", run, "6333/tcp");
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  process.env.QDRANT_URL = url;
  process.env.QDRANT_COLLECTION = "integration_test";
  delete process.env.QDRANT_API_KEY;
  for (let i = 0; i < 50; i++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(url + "/readyz", {
        signal: controller.signal,
      });
      await response.text();
      if (response.ok) break;
    } catch {
      // The published port can be reachable before Qdrant is ready.
    } finally {
      clearTimeout(timeout);
    }
    if (i === 49) throw Error("Qdrant did not become ready");
    await wait(200);
  }
  const put = async (path, body) => {
    const r = await fetch(url + "/collections/integration_test" + path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert(r.ok, "Qdrant HTTP " + r.status);
  };
  await put("", { vectors: { size: 1536, distance: "Cosine" } });
  await verifyCollection();
  const points = knowledge.slice(0, 2).map((d, i) => ({
    id: i + 1,
    vector: Array.from({ length: 1536 }, (_, k) => Math.sin((k + 1) * (i + 1))),
    payload: { ...d, model },
  }));
  await put("/points?wait=true", { points });
  assert.equal((await search(points[1].vector))[0].url, knowledge[1].url);
  assert.equal(
    (await search(points[1].vector, { issueType: "image-alt" }))[0].url,
    knowledge[0].url,
  );
  console.log(
    "PASS local Qdrant insertion, cosine ranking and filtered query using numeric test vectors",
  );
} finally {
  docker("stop", run);
}
const pages = await crawl("https://www.w3.org/", async () => {}, 2);
assert.equal(pages.urls.length, 2);
console.log("PASS real two-page scan", pages.urls);
