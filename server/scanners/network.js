import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import http from "node:http";
import https from "node:https";

export function target(input) {
  const u = new URL(input);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.port ||
    u.password ||
    u.username ||
    u.href.length > 2048 ||
    u.search ||
    u.hash
  )
    throw Error(
      "Use a public HTTP(S) address without credentials, ports, query or fragment.",
    );
  return u;
}
export function publicIP(address) {
  const a = ip.process(address);
  return (
    a.range() === "unicast" &&
    (a.kind() === "ipv4" ||
      (a.parts[0] >> 13 === 1 &&
        a.parts[0] !== 0x2002 &&
        !(a.parts[0] === 0x2001 && a.parts[1] < 512)))
  );
}
export function permitted(u) {
  if (process.env.NODE_ENV !== "production") return true;
  return (
    u.protocol === "https:" &&
    process.env.SCAN_HOSTS?.split(",")
      .map((x) => x.trim().toLowerCase())
      .includes(u.hostname)
  );
}
export async function resolve(u) {
  if (!permitted(u)) throw Error("Host not approved");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/(^|\.)(localhost|internal|local|home|lan)\.?$/i.test(host))
    throw Error("Public websites only");
  let timer;
  const records = await Promise.race([
    lookup(host, { all: true }),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("DNS timeout")), 4000);
    }),
  ]).finally(() => clearTimeout(timer));
  if (!records.length || records.some((r) => !publicIP(r.address)))
    throw Error("Public websites only");
  return records.find((r) => r.family === 4) || records[0];
}
// Fulfill each browser request independently. Node connects to the validated
// address while retaining the original Host and TLS server name.
export function guard(context, origin) {
  let remaining = 160,
    bytes = 25000000;
  return context.route("**/*", async (route) => {
    try {
      const r = route.request(),
        u = new URL(r.url());
      if (origin && r.isNavigationRequest() && u.origin !== origin)
        throw Error();
      if (
        --remaining < 0 ||
        bytes <= 0 ||
        r.method() !== "GET" ||
        u.port ||
        u.username ||
        u.password ||
        !["http:", "https:"].includes(u.protocol) ||
        ![
          "document",
          "stylesheet",
          "image",
          "font",
          "script",
          "xhr",
          "fetch",
        ].includes(r.resourceType())
      )
        throw Error();
      const pin = await resolve(u);
      const result = await new Promise((ok, fail) => {
        const req = (u.protocol === "https:" ? https : http).get(
          u,
          {
            agent: false,
            family: pin.family,
            lookup: (_, opts, cb) => cb(null, pin.address, pin.family),
            signal: AbortSignal.timeout(12000),
            headers: {
              "user-agent": r.headers()["user-agent"],
              accept: r.headers().accept || "*/*",
            },
          },
          async (res) => {
            try {
              const headers = {};
              for (const key of [
                "content-type",
                "content-encoding",
                "access-control-allow-origin",
                "content-security-policy",
                "location",
              ])
                if (res.headers[key]) headers[key] = res.headers[key];
              if (
                process.env.NODE_ENV === "production" &&
                r.resourceType() === "document"
              ) {
                headers["content-security-policy"] = [
                  headers["content-security-policy"],
                  "script-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'",
                ]
                  .filter(Boolean)
                  .join(", ");
              }
              if (headers.location) {
                const next = new URL(headers.location, u);
                headers.location = next.href;
                if (
                  next.port ||
                  next.username ||
                  next.password ||
                  !["http:", "https:"].includes(next.protocol)
                )
                  throw Error();
                if (origin && r.isNavigationRequest() && next.origin !== origin)
                  throw Error();
                await resolve(next);
              }
              const chunks = [];
              for await (const chunk of res) {
                bytes -= chunk.length;
                if (bytes < 0) throw Error();
                chunks.push(chunk);
              }
              ok({
                status: res.statusCode,
                headers,
                body: Buffer.concat(chunks),
              });
            } catch (e) {
              res.destroy();
              fail(e);
            }
          },
        );
        req.on("error", fail);
      });
      await route.fulfill(result);
    } catch {
      await route.abort().catch(() => {});
    }
  });
}
