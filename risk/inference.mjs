function fittedRate(fit, raw, category, features, clippedFeatures) {
  const scaled = raw.map((v,i) => {
    const { low, high, mean, scale } = fit.scale;
    if (clippedFeatures && (v < low[i] || v > high[i])) clippedFeatures.push(features[i]);
    return (Math.max(low[i], Math.min(high[i], v)) - mean[i]) / scale[i];
  });
  let values = scaled.concat(fit.embedding[category]);
  for (const [i, layer] of fit.layers.entries()) {
    values = layer.weight.map((row, j) => {
      const linear = row.reduce((acc, weight, k) => acc + weight * values[k], layer.bias[j]);
      return i === fit.layers.length - 1 ? linear : Math.max(0, linear);
    });
  }
  return Math.exp(Math.min(8, Math.max(-8, values[0])));
}

/** Predict the rate of matched KSI collisions and an expected 365-day count. */
export function predictRisk(model, segment) {
  if (model.schema !== 1) throw new Error("Unsupported RoadFix model version.");
  const category = model.categories.indexOf(segment.category);
  if (category < 0) throw new RangeError("Select a supported DfT road category.");
  const { aadf, lengthKm } = segment;
  if (![aadf, lengthKm].every(value => typeof value === "number" && Number.isFinite(value) && value > 0)) {
    throw new RangeError("Daily motor traffic and segment length must be positive.");
  }
  const shares = ["goodsShare", "busShare", "motorcycleShare", "cycleShare"].map(key => segment[key]);
  if (shares.some(v => !Number.isFinite(v) || v < 0 || v > 1) || shares.reduce((a,b) => a+b, 0) > 1.00001) {
    throw new RangeError("Vehicle shares must be fractions of all vehicles and add to one or less.");
  }
  const raw = [Math.log(aadf), Math.log(lengthKm), ...shares];
  const clippedFeatures = [];
  const rate = fittedRate(model, raw, category, model.features, clippedFeatures);
  const samples = model.bootstraps.map(fit => fittedRate(fit, raw, category)).sort((a,b) => a-b);
  const percentile = q => {
    const pos = q * (samples.length - 1);
    const left = Math.floor(pos);
    return samples[left] + (samples[Math.ceil(pos)] - samples[left]) * (pos - left);
  };
  const exposure = aadf * lengthKm * 365 / 1e8;
  const band = rate < model.bandThresholds[0] ? "low" : rate < model.bandThresholds[1] ? "medium" : "high";
  return { rate, annualCount: rate * exposure, exposure, band, clippedFeatures, rateP10: percentile(.1), rateP90: percentile(.9) };
}
