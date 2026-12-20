// Explicit live test. Creates two guest audits in the configured Atlas database.
import "./server/dns.js";
import { chromium } from "playwright";
import mongoose from "mongoose";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Scan, Issue, Repair } from "./server/models/index.js";

assert(
  process.env.MONGODB_URI?.startsWith("mongodb+srv://"),
  "Atlas connection required",
);
assert(
  process.env.GEMINI_API_KEY && process.env.QDRANT_API_KEY,
  "Live keys required",
);
const browser = await chromium.launch();
const page = await browser.newPage({
  permissions: ["clipboard-read", "clipboard-write"],
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.name));
page.on("console", (m) => {
  if (m.type() === "error") errors.push("console error");
});
const report = async () => {
  await page
    .getByText("Repair opportunities", { exact: true })
    .waitFor({ timeout: 130000 });
  const id = page.url().split("/").at(-1);
  const scan = await Scan.findById(id).lean();
  assert(scan && scan.status === "complete", "No completed record in Atlas");
  const issues = await Issue.find({ scanId: id }).lean();
  const repairs = await Repair.find({
    issueId: { $in: issues.map((i) => i._id) },
  }).lean();
  assert.equal(repairs.length, issues.length);
  assert.equal(await page.locator("details.panel").count(), issues.length);
  assert.equal(
    scan.totalViolations,
    issues.reduce((n, i) => n + i.count, 0),
  );
  assert.equal(scan.targetUrl, "https://example.com/");
  assert.equal(
    Number(
      await page
        .locator(".ringScore strong")
        .evaluate((e) => e.firstChild.textContent),
    ),
    scan.accessibilityScore,
  );
  const ai = repairs.filter(
    (r) => r.aiGenerated && r.suggestedCode && r.explanation,
  );
  console.log(
    "Atlas",
    id,
    scan.accessibilityScore,
    scan.totalViolations,
    scan.rules,
    scan.source,
    "AI repairs",
    ai.length,
    "/",
    issues.length,
  );
  return { scan, issues, ai };
};
try {
  await mongoose.connect(process.env.MONGODB_URI, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 9000,
  });
  await page.goto("http://localhost:5173");
  await page.getByLabel("Website URL").fill("https://example.com");
  await page.getByText("Start Free Audit").click();
  const first = await report();
  const fix = first.ai[0];
  if (fix) {
    const issue = first.issues.find((i) => i._id.equals(fix.issueId));
    const panel = page
      .locator("details.panel")
      .filter({ hasText: issue.title })
      .first();
    await panel.locator("summary").first().click();
    await panel.getByText("AI suggestion", { exact: true }).waitFor();
    const code = await panel.locator("pre.hljs code").allTextContents();
    assert.deepEqual(code, [fix.originalCode, fix.suggestedCode]);
    assert.notEqual(fix.originalCode, fix.suggestedCode);
    await panel.getByRole("button", { name: "Copy", exact: true }).click();
    await panel.getByText("Copied", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      fix.suggestedCode,
    );
    console.log(
      "PASS original, AI suggestion and copy",
      issue.ruleId,
      fix.suggestedCode.slice(0, 130),
    );
  }
  const download = page.waitForEvent("download");
  await page.getByText("Download PDF").click();
  const pdf = await readFile(await (await download).path());
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert(pdf.toString("latin1").trimEnd().endsWith("%%EOF"));
  const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
  assert(pages >= 1 + first.issues.length);
  console.log("PASS PDF", pdf.length, "bytes", pages, "pages");
  await page.getByText("Rescan & verify").click();
  await page.getByText(/Verification ·/).waitFor({ timeout: 130000 });
  const second = await report();
  assert(second.scan.previous.equals(first.scan._id));
  const a = first.scan.rules,
    b = second.scan.rules,
    c = second.scan.comparison;
  assert.deepEqual(
    c.resolved,
    a.filter((x) => !b.includes(x)),
  );
  assert.deepEqual(
    c.remaining,
    b.filter((x) => a.includes(x)),
  );
  assert.deepEqual(
    c.introduced,
    b.filter((x) => !a.includes(x)),
  );
  assert.equal(
    c.delta,
    second.scan.accessibilityScore - first.scan.accessibilityScore,
  );
  console.log("PASS comparison", c);
  await page.getByText("← Dashboard").click();
  await page.getByText("Scan history").waitFor();
  assert.equal(await page.locator("a.panel").count(), 2);
  await page.locator('a[href="/audit/' + first.scan._id + '"]').click();
  await page.getByText("Repair opportunities", { exact: true }).waitFor();
  console.log("PASS history reopen");
  assert.deepEqual(errors, []);
  assert(
    first.scan.source === "Qdrant + Gemini" && fix,
    "Missing contextual repair",
  );
  assert(
    second.scan.source === "Qdrant + Gemini" && second.ai.length,
    "Missing contextual rescan repair",
  );
  console.log("PASS live workflow");
} catch (e) {
  console.error(
    "FAIL",
    e.name,
    e.name === "AssertionError"
      ? e.message.slice(0, 120)
      : e.code || "live workflow",
    e.stack
      ?.split("\n")
      .find((s) => s.includes("live-qa.mjs"))
      ?.split("live-qa.mjs")
      .pop(),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
  await mongoose.disconnect();
}
