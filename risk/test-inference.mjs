import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { predictRisk } from "./inference.mjs";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const model = read("model.json");
const cases = read("parity.json");
for (const {input, rate} of cases) {
  const result = predictRisk(model, input);
  assert.ok(Math.abs(result.rate - rate) / rate < 1e-5);
  assert.equal(result.annualCount, result.rate * result.exposure);
  assert.ok(result.rateP10 > 0 && result.rateP10 <= result.rateP90);
}
assert.throws(() => predictRisk(model, { ...cases[0].input, aadf: 0 }));
assert.throws(() => predictRisk(model, { ...cases[0].input, goodsShare: .9, busShare: .2 }));
assert.throws(() => predictRisk(model, { ...cases[0].input, category: "B" }));
console.log("Risk model parity and input checks passed.");
