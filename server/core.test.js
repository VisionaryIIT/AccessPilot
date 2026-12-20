import test from "node:test";
import assert from "node:assert/strict";
import { publicIP, target } from "./scanners/network.js";
import { metrics, compare } from "./scanners/audit.js";
import { crawl, discover } from "./scanners/crawl.js";
import { advise } from "./ai/advice.js";
test("public address policy", () => {
  for (const ip of [
    "127.0.0.1",
    "169.254.169.254",
    "10.0.0.1",
    "::1",
    "::ffff:192.168.1.1",
    "fc00::1",
    "100.64.0.1",
  ])
    assert.equal(publicIP(ip), false);
  for (const u of [
    "file:///a",
    "https://a:b@example.com",
    "https://example.com:444",
  ])
    assert.throws(() => target(u));
  assert(publicIP("93.184.216.34"));
});
test("severity and repeated failures", () => {
  const score = (impact, count) =>
    metrics([{ impact, count }]).accessibilityScore;
  assert.equal(metrics([]).accessibilityScore, 100);
  assert(score("critical", 2) < score("critical", 1));
  assert(score("critical", 1) < score("minor", 1));
});
test("rule comparison", () => {
  const ids = (s) => s.split("").map((ruleId) => ({ ruleId }));
  assert.deepEqual(compare(ids("ab"), ids("bc"), 50, 60), {
    remaining: ["b"],
    resolved: ["a"],
    introduced: ["c"],
    delta: 10,
    percent: 20,
    before: 50,
  });
});
test("bounded crawl and aggregation", async () => {
  const root = "https://example.com/",
    links = ["login", "delete", "about", "about", "pricing"]
      .map((x) => root + x)
      .concat("https://example.net/about");
  assert.deepEqual(discover(root, links, 2), [root, root + "about"]);
  const result = await crawl(
    root,
    () => {},
    3,
    null,
    async () => ({
      links,
      incomplete: 0,
      issues: [
        {
          ruleId: "label",
          impact: "critical",
          count: 1,
          affectedElements: [{ html: "<input>" }],
        },
      ],
    }),
  );
  assert.equal(result.totalViolations, 3);
  assert.equal(result.issues.length, 1);
  const { repairs } = await advise(result.issues, async () => {
    throw Error();
  });
  assert.match(repairs[0].suggestedCode, /<label/);
});
