import "dotenv/config";
import { setServers } from "node:dns";

// Optional Node-only override for networks that refuse Atlas SRV/TXT queries.
if (
  process.env.MONGODB_URI?.startsWith("mongodb+srv://") &&
  process.env.NODE_DNS_SERVERS
) {
  setServers(
    process.env.NODE_DNS_SERVERS.split(",").map((value) => value.trim()),
  );
}
