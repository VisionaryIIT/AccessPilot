import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { guard } from "./network.js";

export function metrics(issues) {
  const severitySummary = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  let penalty = 0;
  for (const i of issues) {
    severitySummary[i.impact] += i.count;
    penalty +=
      { critical: 10, serious: 6, moderate: 3, minor: 1 }[i.impact] *
      (1 + Math.log2(i.count));
  }
  return {
    severitySummary,
    accessibilityScore: Math.round(10000 / (100 + penalty)),
    totalViolations: Object.values(severitySummary).reduce((a, b) => a + b, 0),
  };
}
export function compare(old, current, before, after) {
  const ids = (items) => items.map((i) => i.ruleId);
  const a = ids(old),
    b = ids(current);
  return {
    resolved: a.filter((x) => !b.includes(x)),
    remaining: b.filter((x) => a.includes(x)),
    introduced: b.filter((x) => !a.includes(x)),
    before,
    delta: after - before,
    percent: before ? Math.round((100 * (after - before)) / before) : null,
  };
}
export async function audit(url, stage, discover = false, origin) {
  const browser = await chromium.launch({
    timeout: 20000,
    env: Object.fromEntries(
      Object.entries(process.env).filter(([k]) =>
        /^(path|systemroot|windir|temp|tmp|home|lang|localappdata|userprofile)$/i.test(
          k,
        ),
      ),
    ),
    proxy: { server: "http://127.0.0.1:1", bypass: "<-loopback>" },
    args: [
      "--disable-background-networking",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });
  const timer = setTimeout(() => browser.close().catch(() => {}), 50000);
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    await guard(context, origin);
    await context.routeWebSocket("**/*", (ws) => ws.close());
    const page = await context.newPage();
    page.on("popup", (other) => other.close().catch(() => {}));
    await stage("Loading public page");
    const res = await page.goto(url, {
      timeout: 25000,
      waitUntil: "domcontentloaded",
    });
    if (!res?.ok() || !res.headers()["content-type"]?.includes("html"))
      throw Error("Unavailable");
    await page.waitForLoadState("load", { timeout: 4500 }).catch(() => {});
    if (
      /just a moment|access denied|checking your browser|verify you are human/i.test(
        await page.title(),
      ) ||
      !(await page.locator("body *").count())
    )
      throw Error("Blocked");
    await stage("Running axe-core checks");
    const { violations, incomplete, passes } = await new AxeBuilder({
      page,
    }).analyze();
    if (!passes.length && !violations.length) throw Error("Empty");
    const issues = violations.map((v) => ({
      ruleId: v.id,
      title: v.help,
      description: v.description,
      helpUrl: v.helpUrl,
      impact: v.impact || "moderate",
      wcagTags: v.tags.filter((t) => t.startsWith("wcag")),
      count: v.nodes.length,
      affectedElements: v.nodes.slice(0, 30).map((n) => ({
        selector: n.target.flat().join(" → ").slice(0, 300),
        html: n.html
          .replace(/\s(value|nonce|srcdoc|data-[\w-]+)="[^"]*"/gi, "")
          .slice(0, 800),
        hint: n.failureSummary?.slice(0, 800),
      })),
    }));
    const links = discover
      ? await page
          .locator("a[href]")
          .evaluateAll((as) => as.slice(0, 500).map((a) => a.href))
      : [];
    return { issues, incomplete: incomplete.length, links };
  } finally {
    clearTimeout(timer);
    await browser.close();
  }
}
