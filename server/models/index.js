import mongoose from "mongoose";
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, index: true });
function define(name, fields) {
  const schema = new Schema(fields, { timestamps: true });
  return model(name, schema);
}
export const User = define("User", {
  email: { type: String, unique: true },
  name: String,
  passwordHash: String,
});

export const Scan = define("Scan", {
  owner: { type: String, index: true },
  userId: ref("User"),
  targetUrl: String,
  scanType: String,
  staticOnly: Boolean,
  pageLimit: Number,
  urls: [String],
  status: String,
  stage: String,
  error: String,
  accessibilityScore: Number,
  totalViolations: Number,
  severitySummary: Object,
  pagesScanned: Number,
  scanDuration: Number,
  summary: String,
  source: String,
  incomplete: Number,
  previous: ref("Scan"),
  comparison: Object,
  rules: [String],
});
export const Issue = define("AccessibilityIssue", {
  scanId: ref("Scan"),
  ruleId: String,
  title: String,
  description: String,
  impact: String,
  wcagTags: [String],
  affectedElements: [Object],
  count: Number,
  helpUrl: String,
});
export const Repair = define("RepairSuggestion", {
  issueId: ref("AccessibilityIssue"),
  originalCode: String,
  suggestedCode: String,
  explanation: String,
  priority: String,
  aiGenerated: Boolean,
  why: String,
});
