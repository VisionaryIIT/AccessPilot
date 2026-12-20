import "./check-url.mjs";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const assets = "client/dist/assets/";
const js = readdirSync(assets)
  .filter((n) => n.endsWith(".js"))
  .map((n) => readFileSync(assets + n, "utf8"))
  .join("");
assert(js.includes(process.env.VITE_API_URL), "Production endpoint missing");
if (
  /mongodb(\+srv)?:\/\/|GEMINI_API_KEY|JWT_SECRET|MONGODB_URI|localhost:4000|BEGIN PRIVATE KEY/.test(
    js,
  )
)
  throw Error("Unexpected server configuration in frontend");
console.log("API URL present. No checked server markers in JS.");
