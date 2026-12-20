import test from "node:test";
import assert from "node:assert/strict";
import { advise } from "./ai/advice.js";
import { checkCollection, search } from "./ai/qdrant.js";
import { validateVector } from "./ai/embeddings.js";
test("only simple 1536 Cosine collections are accepted", () => {
  const check = (vectors) =>
    checkCollection({ config: { params: { vectors } } });
  assert.equal(check({ size: 1536, distance: "Cosine" }), undefined);
  assert.equal(check({ "": { size: 1536, distance: "Cosine" } }), "");
  for (const value of [
    undefined,
    { size: 384, distance: "Cosine" },
    { size: 1536, distance: "Dot" },
    {
      size: 1536,
      distance: "Cosine",
      multivector_config: { comparator: "max_sim" },
    },
    { named: { size: 1536, distance: "Cosine" } },
  ])
    assert.throws(() => check(value));
});
test("vector validation rejects malformed inputs before lookup and leaves valid data intact", async () => {
  const v = Array.from({ length: 1536 }, (_, i) => Math.sin(i));
  assert.equal(validateVector(v), v);
  for (const bad of [
    v.slice(1),
    v.concat(0),
    v.with(1, NaN),
    v.with(2, Infinity),
    v.map(() => 0),
  ]) {
    assert.throws(() => validateVector(bad));
    await assert.rejects(search(bad), /1536/);
  }
});
test("invalid Qdrant configuration falls back without sending any Gemini request", async () => {
  const original = { ...process.env };
  try {
    process.env.GEMINI_API_KEY = "offline-test-only";
    process.env.QDRANT_URL = "invalid";
    let called = false;
    const result = await advise(
      [
        {
          ruleId: "image-alt",
          impact: "critical",
          affectedElements: [{ html: "<img>" }],
        },
      ],
      () => {
        called = true;
        throw Error();
      },
    );
    assert.equal(called, false);
    assert.equal(result.source, "Rule-based");
    assert.match(result.repairs[0].suggestedCode, /alt=/);
  } finally {
    for (const k of ["GEMINI_API_KEY", "QDRANT_URL"])
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
  }
});
