import { knowledge } from "./knowledge.js";
import { createHash } from "node:crypto";
import {
  embed,
  model,
  size,
  validateVector,
  validateConfig,
} from "./embeddings.js";
export { embed, model };
function settings() {
  validateConfig();

  const u = new URL(process.env.QDRANT_URL);
  const local = ["127.0.0.1", "localhost"].includes(u.hostname);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/" ||
    (!local && (u.protocol !== "https:" || !process.env.QDRANT_API_KEY))
  )
    throw Error("Qdrant requires a secure endpoint and key");
  const name = process.env.QDRANT_COLLECTION || "accesspilot_knowledge";
  if (!/^[\w-]+$/.test(name)) throw Error("Invalid collection");
  return u.origin + "/collections/" + name;
}
async function request(path = "", method = "GET", body) {
  const res = await fetch(settings() + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(process.env.QDRANT_API_KEY
        ? { "api-key": process.env.QDRANT_API_KEY }
        : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
    redirect: "error",
  });
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw Error("Qdrant HTTP " + res.status);
  return (await res.json()).result;
}
export function checkCollection(info) {
  validateConfig();
  const vectors = info?.config?.params?.vectors;
  const named =
    vectors && Object.keys(vectors).length === 1 && Object.hasOwn(vectors, "");
  const config = named ? vectors[""] : vectors;
  if (
    config?.size !== size ||
    config.distance !== "Cosine" ||
    config.multivector_config
  )
    throw Error(
      "Existing single-vector 1536-dimensional Cosine collection required",
    );
  return named ? "" : undefined;
}
export async function verifyCollection() {
  const info = await request();
  checkCollection(info);
  return info;
}
export async function ingest() {
  const info = await verifyCollection();
  const vectors = await embed(
    knowledge.map((d) => [d.issueType.join(" "), d.text, d.example].join(" ")),
    "document",
  );
  for (const field_name of ["category", "issueType", "model"])
    if (!info.payload_schema?.[field_name])
      await request("/index?wait=true", "PUT", {
        field_name,
        field_schema: "keyword",
      });
  const using = checkCollection(info);
  const points = knowledge.map((d, i) => ({
    id: parseInt(
      createHash("sha256").update(d.url).digest("hex").slice(0, 12),
      16,
    ),
    vector:
      using === undefined
        ? validateVector(vectors[i])
        : { [using]: validateVector(vectors[i]) },
    payload: { ...d, model },
  }));
  await request("/points?wait=true", "PUT", { points });
  return points.length;
}
export async function search(vector, { category, issueType } = {}) {
  validateVector(vector);
  const using = checkCollection(await verifyCollection());
  return query(vector, { category, issueType }, using);
}
async function query(vector, { category, issueType } = {}, using) {
  validateVector(vector);
  const must = Object.entries({ category, issueType, model })
    .filter(([, v]) => v)
    .map(([key, value]) => ({ key, match: { value } }));
  const result = await request("/points/query", "POST", {
    query: vector,
    using,
    limit: 2,
    with_payload: true,
    filter: { must },
  });
  return result.points
    .map((p) => p.payload)
    .map((p) => knowledge.find((d) => d.url === p.url))
    .filter(Boolean);
}
export async function retrieve(issues) {
  const using = checkCollection(await verifyCollection());
  const vectors = await embed(
    issues.map((i) =>
      [
        i.ruleId,
        i.title,
        i.description,
        i.wcagTags?.join(" "),
        i.node.html.slice(0, 500),
      ].join(" "),
    ),
  );
  return Promise.all(
    issues.map(async (i, j) => {
      const specific = knowledge.some((d) => d.issueType.includes(i.ruleId));
      const [related, direct] = await Promise.all([
        query(vectors[j], {}, using),
        specific ? query(vectors[j], { issueType: i.ruleId }, using) : [],
      ]);
      const context = [...new Set([...direct, ...related])].slice(0, 2);
      if (!context.length) throw Error("Empty knowledge base");
      return { ...i, context };
    }),
  );
}
