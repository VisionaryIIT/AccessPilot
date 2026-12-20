import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const deployed = !!process.env.DEMO_URL;
if (deployed) {
  assert.equal(new URL(process.env.DEMO_URL).protocol, "https:");
  await import("./aws/check-url.mjs");
  const response = await fetch(new URL("/health", process.env.VITE_API_URL));
  assert(response.ok && (await response.json()).ok, "Backend unavailable");
}
let observed = false;
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 160));
});
page.on("response", (r) => {
  if (
    deployed &&
    r.url().startsWith(process.env.VITE_API_URL + "/scans") &&
    r.status() === 202
  )
    observed = true;
  if (r.status() >= 400) console.log(r.status(), r.url());
});
try {
  await page.goto(
    process.env.DEMO_URL ||
      process.env.LOCAL_PREVIEW_URL ||
      "http://localhost:5173",
  );
  await page.getByLabel("Website URL").fill("https://example.com");
  await page.getByText("Start Free Audit").click();
  await page.getByText("Repair opportunities").waitFor({ timeout: 110000 });
  if (deployed) {
    assert(observed, "Scan did not use configured API");
    assert.match(
      await page.innerText("main"),
      /Gemini summary/i,
      "Live Gemini summary missing",
    );
  }
  console.log((await page.innerText("main")).slice(0, 500));
  await page.locator("details.panel summary").first().click();
  await page.getByText("Repair playground").first().waitFor();
  assert((await page.locator("pre.hljs").count()) > 1);
  if (deployed)
    assert(
      (await page.getByText("AI suggestion", { exact: true }).count()) > 0,
      "No AI repair",
    );
  const download = page.waitForEvent("download");
  await page.getByText("Download PDF").click();
  const pdf = await readFile(await (await download).path());
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  console.log("PDF", pdf.length);
  await page.getByText("Rescan & verify").click();
  await page.getByText(/Verification ·/).waitFor({ timeout: 110000 });
  console.log(await page.locator("article").innerText());
  await page.getByText("← Dashboard").click();
  await page.getByText("Scan history").waitFor();
  assert.equal(await page.locator("a.panel").count(), 2);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/dashboard", "/"]) {
    await page.goto(new URL(url, page.url()).href);
    await page.getByLabel("Website URL").waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.goto(new URL("/login", page.url()).href);
  const email = crypto.randomUUID() + "@example.invalid",
    password = crypto.randomUUID();
  await page.getByRole("button", { name: "Create account" }).click();
  async function credentials() {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel(/Password/).fill(password);
  }
  await credentials();
  await page.getByRole("button", { name: "Register" }).click();
  await page.getByText("No audits yet").waitFor();
  await page.getByText("Sign out").click();
  await page.getByText("Sign in", { exact: true }).click();
  await credentials();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("No audits yet").waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS");
} catch (e) {
  console.error((await page.innerText("body")).slice(-500));
  throw e;
} finally {
  await browser.close();
}
