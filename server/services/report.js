import PDFDocument from "pdfkit";
export function report(res, s, issues) {
  const pdf = new PDFDocument({ margin: 52 });
  res.attachment("AccessPilot-" + s.id + ".pdf");
  pdf.pipe(res);
  const line = (text, size = 11, color = "#213052") =>
    pdf.fontSize(size).fillColor(color).text(String(text)).moveDown(0.6);
  const title = (t) => line(t, 17, "#4938cb");
  pdf.rect(0, 0, 620, 120).fill("#111939");
  line("AccessPilot   /   Accessibility audit", 23, "white");
  pdf.y = 150;
  title(s.targetUrl);
  line(s.createdAt.toISOString());
  if (s.staticOnly)
    line("Static HTML audit. Scripts and unapproved hosts were blocked.");
  line(s.accessibilityScore + " / 100   Automated score", 28);
  line(
    Object.entries(s.severitySummary)
      .map(([k, v]) => k.toUpperCase() + "  " + v)
      .join("     |     "),
  );
  title(s.source + " recommendations");
  line(s.summary);
  line(
    "Manual review required for " +
      s.incomplete +
      " inconclusive rules. Automated results cannot establish WCAG compliance. Test keyboard access and assistive technology after changes.",
  );
  for (const i of issues) {
    pdf.addPage();
    const r = i.repair;
    title(i.title);
    line([i.impact.toUpperCase(), i.ruleId, ...i.wcagTags].join("   "), 10);
    line(i.description);
    line(r.why);
    title(
      r.priority + " / " + (r.aiGenerated ? "AI suggestion" : "Rule guidance"),
    );
    line(r.explanation);
    pdf.font("Courier");
    line(r.originalCode, 10);
    if (r.suggestedCode) line(r.suggestedCode, 10, "#09624d");
    pdf.font("Helvetica");
    title("Affected elements (" + i.count + ", first 30 shown)");
    for (const n of i.affectedElements)
      line((n.page || "") + "  " + n.selector, 10);
    line(i.helpUrl, 9);
  }
  pdf.end();
}
