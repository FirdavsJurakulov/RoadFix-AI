// Execute the deployed tracker against exported detector boxes.
import {readFileSync} from "node:fs";
import {LineCounter} from "./tracker.mjs";
const clips = JSON.parse(readFileSync(0,"utf8"));
const result = {};
for (const [key, frames] of Object.entries(clips)) {
  const counter = new LineCounter();
  for (const detections of frames) counter.step(detections);
  result[key] = counter.counts;
}
process.stdout.write(JSON.stringify(result));

