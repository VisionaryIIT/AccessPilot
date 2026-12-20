import "dotenv/config";
import { ingest, search, embed } from "./qdrant.js";
import assert from "node:assert/strict";
const required = ["QDRANT_URL", "GEMINI_API_KEY"];
if (process.env.QDRANT_URL) {
  const endpoint = URL.parse(process.env.QDRANT_URL);
  if (!endpoint) {
    console.error("BLOCKED Invalid QDRANT_URL");
    process.exit(1);
  }
  if (!["localhost", "127.0.0.1"].includes(endpoint.hostname))
    required.push("QDRANT_API_KEY");
}
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) {
  console.error(
    "BLOCKED Ingestion requires",
    missing.join(", "),
    "in the root .env",
  );
  process.exit(1);
}
console.log("Knowledge points upserted:", await ingest());
const [vector] = await embed([
  "Faint words on a pale background are difficult to read. Increase foreground contrast.",
]);
console.log("Embedding dimensions:", vector.length);
const results = await search(vector);
assert(results.some((d) => d.wcag === "1.4.3"));
assert.equal(
  (
    await search(vector, {
      category: "Perceivable",
      issueType: "color-contrast",
    })
  )[0].wcag,
  "1.4.3",
);
console.log(
  "Semantic and filtered retrieval passed",
  results.map((x) => x.wcag),
);
