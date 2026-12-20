import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
const base = new URL(process.env.DEMO_URL || "http://localhost:5173");
if (process.env.DEMO_URL && base.protocol !== "https:")
  throw Error("An HTTPS deployment URL is required");
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  for (const path of ["/", "/login", "/dashboard"]) {
    const res = await page.goto(new URL(path, base).href);
    if (!res.ok()) throw Error("Page unavailable: " + path);
    await page
      .locator(path === "/login" ? "input[type=email]" : "input[name=url]")
      .waitFor();
    if (path === "/dashboard") await page.getByText("No audits yet").waitFor();
    const { violations, incomplete } = await new AxeBuilder({ page }).analyze();
    console.log(
      path,
      violations.length,
      "failed rules,",
      incomplete.length,
      "manual checks",
    );
    for (const v of violations)
      console.log(
        v.id,
        v.nodes.length,
        v.nodes.slice(0, 3).map((n) => n.target),
      );
    if (violations.length) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
