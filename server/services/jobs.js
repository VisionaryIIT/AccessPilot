import { Scan, Issue, Repair } from "../models/index.js";
import { compare } from "../scanners/audit.js";
import { crawl } from "../scanners/crawl.js";
import { target, resolve } from "../scanners/network.js";
import { advise } from "../ai/advice.js";

let active = 0;
export const pending = () => active;
export async function start(req, res, previous) {
  const pageLimit = previous?.pageLimit ?? req.body?.pageLimit ?? 1;
  if (![1, 2, 3].includes(pageLimit))
    return res.status(400).json({ error: "Choose 1 to 3 pages." });
  let url;
  try {
    url = target(previous?.targetUrl || req.body.url);
    await resolve(url);
  } catch {
    return res.status(400).json({
      error:
        "Use a reachable, approved public URL without a query, port or fragment. Production requires HTTPS.",
    });
  }
  if (active >= (process.env.NODE_ENV === "production" ? 1 : 2))
    return res
      .status(429)
      .json({ error: "Scanner capacity reached. Retry shortly." });
  active++;
  try {
    const scan = await Scan.create({
      owner: req.owner,
      staticOnly: process.env.NODE_ENV === "production",
      userId: req.userId,
      targetUrl: url.href,
      pageLimit,
      scanType: pageLimit === 1 ? "single" : "crawl",
      status: "running",
      stage: "Starting Chromium",
      previous: previous?._id,
    });
    run(scan, previous)
      .catch((e) => console.error(e.name))
      .finally(() => active--);
    res.status(202).json(scan);
  } catch (e) {
    active--;
    throw e;
  }
}
async function run(scan, previous) {
  const stage = (stage) => Scan.updateOne({ _id: scan.id }, { stage });
  try {
    const { issues, ...results } = await crawl(
      scan.targetUrl,
      stage,
      scan.pageLimit,
      previous?.urls,
    );
    await stage("Preparing repair suggestions");
    const order = ["critical", "serious", "moderate", "minor"];
    issues.sort(
      (a, b) =>
        order.indexOf(a.impact) - order.indexOf(b.impact) || b.count - a.count,
    );
    const { repairs, summary, source } = await advise(issues);
    const saved = await Issue.insertMany(
      issues.map((i) => ({ ...i, scanId: scan.id })),
    );
    await Repair.insertMany(
      repairs.map((r, j) => ({ ...r, issueId: saved[j]._id })),
    );
    if (previous)
      scan.comparison = compare(
        await Issue.find({ scanId: previous.id }),
        issues,
        previous.accessibilityScore,
        results.accessibilityScore,
      );
    Object.assign(scan, results, {
      summary,
      source,
      rules: issues.map((i) => i.ruleId),
      pagesScanned: results.urls.length,
      status: "complete",
      stage: "Complete",
      scanDuration: Date.now() - scan.createdAt,
    });
    await scan.save();
  } catch (e) {
    console.error(e.name, e.code || "audit failed");
    await Scan.updateOne(
      { _id: scan.id },
      {
        status: "failed",
        error:
          "Audit failed. The page may be blocked, unavailable or too slow. Try another public HTML page.",
      },
    );
  }
}
export async function details(scan) {
  const issues = await Issue.find({ scanId: scan.id }).sort({ _id: 1 }).lean();
  const repairs = await Repair.find({
    issueId: { $in: issues.map((i) => i._id) },
  }).lean();
  return issues.map((i) => ({
    ...i,
    repair: repairs.find((r) => r.issueId.equals(i._id)),
  }));
}
