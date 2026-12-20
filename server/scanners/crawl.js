import { audit, metrics } from "./audit.js";
import { target } from "./network.js";

export function discover(root, links, limit) {
  const pages = new Set([root]);
  for (const link of links) {
    if (pages.size >= limit) break;
    try {
      const u = target(link);
      if (
        u.origin === new URL(root).origin &&
        /^\/(about|about-us|contact|products|services|pricing|blog|help|support|docs|privacy|accessibility|features|news|careers|terms|faq)(\.html?)?\/?$/i.test(
          u.pathname,
        )
      )
        pages.add(u.href);
    } catch {}
  }
  return [...pages];
}
export async function crawl(root, stage, limit, saved, scan = audit) {
  let urls = saved?.length ? [...saved] : [root],
    incomplete = 0;
  const byRule = new Map();
  for (let j = 0; j < urls.length; j++) {
    const discoverLinks = limit > 1 && !saved?.length && !j;
    const result = await scan(
      urls[j],
      (step) => stage("Page " + (j + 1) + " · " + step),
      discoverLinks,
      limit > 1 ? new URL(root).origin : null,
    );
    if (discoverLinks) urls = discover(root, result.links, limit);
    incomplete += result.incomplete;
    for (const issue of result.issues) {
      if (!byRule.has(issue.ruleId))
        byRule.set(issue.ruleId, { ...issue, count: 0, affectedElements: [] });
      const entry = byRule.get(issue.ruleId);
      entry.count += issue.count;
      entry.affectedElements.push(
        ...issue.affectedElements
          .slice(0, 30 - entry.affectedElements.length)
          .map((n) => ({ ...n, page: urls[j] })),
      );
    }
  }
  const issues = [...byRule.values()];
  return { urls, issues, incomplete, ...metrics(issues) };
}
