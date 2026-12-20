export const model = "gemini-embedding-2";
export const size = 1536;
export function validateConfig() {
  if (
    Number(process.env.QDRANT_VECTOR_SIZE ?? size) !== size ||
    (process.env.QDRANT_DISTANCE ?? "Cosine") !== "Cosine"
  )
    throw Error("Expected 1536 dimensions and Cosine distance");
}
export function validateVector(vector) {
  validateConfig();
  if (
    !Array.isArray(vector) ||
    vector.length !== size ||
    !vector.every(Number.isFinite) ||
    !vector.some((x) => x !== 0)
  )
    throw Error("Expected 1536 finite embedding values with nonzero magnitude");
  return vector;
}
export async function embed(texts, kind = "query") {
  validateConfig();
  if (!process.env.GEMINI_API_KEY) throw Error("Missing GEMINI_API_KEY");
  if (
    !Array.isArray(texts) ||
    !texts.length ||
    texts.some((t) => typeof t !== "string" || !t.trim())
  )
    throw Error("Empty embedding input");
  const requests = texts.map((text) => ({
    model: "models/" + model,
    outputDimensionality: size,
    content: {
      parts: [
        {
          text:
            kind === "document"
              ? "title: Accessibility remediation | text: " + text
              : "task: search result | query: " + text,
        },
      ],
    },
  }));
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      model +
      ":batchEmbedContents",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      body: JSON.stringify({ requests }),
    },
  );
  if (!response.ok) throw Error("Embedding service HTTP " + response.status);
  const { embeddings } = await response.json();
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length)
    throw Error("Unexpected embedding count");
  return embeddings.map((e) => validateVector(e?.values));
}
