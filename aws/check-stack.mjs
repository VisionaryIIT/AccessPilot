import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const spec = JSON.parse(
  readFileSync(process.argv[2] || ".data/cfn-spec.json", "utf8"),
);
const { Resources } = JSON.parse(readFileSync("aws/stack.json", "utf8"));
function check(type, value, path) {
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).some((k) => k === "Ref" || k.startsWith("Fn::"))
  )
    return;
  const def = spec.ResourceTypes[type] || spec.PropertyTypes[type];
  assert(def, type);
  const properties = def.Properties;
  if (!properties) return;
  for (const [k, p] of Object.entries(properties))
    if (p.Required) assert(k in value, path + "." + k + " required");
  for (const [key, v] of Object.entries(value)) {
    const p = properties[key];
    assert(p, path + "." + key);
    const name = p.ItemType || p.Type;
    if (!name || ["List", "Map", "Tag"].includes(name)) continue;
    for (const x of p.Type === "List" ? v : [v])
      check(type.split(".")[0] + "." + name, x, path + "." + key);
  }
}
for (const [id, r] of Object.entries(Resources))
  check(r.Type, r.Properties, id);
console.log(
  "Property names and required fields match specification",
  spec.ResourceSpecificationVersion,
);
