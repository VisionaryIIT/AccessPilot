const u = new URL(process.env.VITE_API_URL);
if (
  u.protocol !== "https:" ||
  u.pathname !== "/api" ||
  u.href !== u.origin + "/api"
)
  throw Error("Set VITE_API_URL to an HTTPS origin followed by /api");
