// Two-stage tracking-by-detection for a fixed camera. All boxes use normalized xyxy.
export const CLASSES = ["car", "bus", "truck", "motorcycle", "bicycle"];
export const COCO = {1:"bicycle", 2:"car", 3:"motorcycle", 5:"bus", 7:"truck"};
export const emptyCounts = () => Object.fromEntries(CLASSES.map(name => [name, 0]));

function xywh([left, top, right, bottom]) {
  return [(left + right) / 2, (top + bottom) / 2, right - left, bottom - top];
}

function overlap(a, b) {
  const width = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const height = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const intersection = width * height;
  const union = (a[2]-a[0]) * (a[3]-a[1]) + (b[2]-b[0]) * (b[3]-b[1]) - intersection;
  return union > 0 ? intersection / union : 0;
}

// Minimum-cost rectangular assignment with one dummy (unmatched) column per row.
function assign(costs) {
  const rows = costs.length;
  if (!rows) return [];
  const columns = costs[0].length;
  const u = new Float64Array(rows + 1), v = new Float64Array(columns + 1);
  const owner = new Int32Array(columns + 1), previous = new Int32Array(columns + 1);
  for (let row = 1; row <= rows; row++) {
    owner[0] = row;
    const slack = new Float64Array(columns + 1).fill(Infinity), used = new Uint8Array(columns + 1);
    let j = 0;
    do {
      used[j] = 1;
      let next = 0, step = Infinity;
      for (let k = 1; k <= columns; k++) if (!used[k]) {
        const delta = costs[owner[j]-1][k-1] - u[owner[j]] - v[k];
        if (delta < slack[k]) { slack[k] = delta; previous[k] = j; }
        if (slack[k] < step) { step = slack[k]; next = k; }
      }
      for (let k = 0; k <= columns; k++) {
        if (used[k]) { u[owner[k]] += step; v[k] -= step; }
        else slack[k] -= step;
      }
      j = next;
    } while (owner[j]);
    do {
      const k = previous[j];
      owner[j] = owner[k];
      j = k;
    } while (j);
  }
  return Array.from(owner).slice(1).map((row, col) => [row-1, col]).filter(([row]) => row >= 0);
}

function associate(tracks, detections, minimum) {
  if (!tracks.length || !detections.length) return [];
  const scores = tracks.map(track => detections.map(d => overlap(track.prediction(), d.box)));
  const costs = scores.map(row => [...row.map(value => 1 - value), ...tracks.map(() => 1 - minimum)]);
  return assign(costs).filter(([i,j]) => j < detections.length && scores[i][j] >= minimum)
    .map(([i,j]) => [tracks[i], detections[j]]);
}

// Independent constant-velocity Kalman filters for center, width and height.
class Motion {
  constructor(value, scale) {
    this.value = value; this.speed = 0;
    this.variance = (scale * 0.1) ** 2;
    this.covariance = 0; this.speedVariance = (scale * 0.15) ** 2;
  }
  predict(scale) {
    this.value += this.speed;
    this.variance += 2*this.covariance + this.speedVariance + (scale * 0.05) ** 2;
    this.covariance += this.speedVariance;
    this.speedVariance += (scale * 0.02) ** 2;
  }
  update(measured, scale) {
    const sum = this.variance + (scale * 0.05) ** 2;
    const positionGain = this.variance / sum, speedGain = this.covariance / sum;
    const residual = measured - this.value;
    this.value += positionGain * residual;
    this.speed += speedGain * residual;
    this.speedVariance -= speedGain * this.covariance;
    this.covariance *= 1 - positionGain;
    this.variance *= 1 - positionGain;
  }
}

class Track {
  constructor(id, detection) {
    this.id = id;
    const measured = xywh(detection.box);
    this.filter = measured.map((v, k) => new Motion(v, measured[2 + k % 2]));
    this.votes = emptyCounts();
    this.votes[detection.label] = detection.score;
    this.missed = 0; this.hits = 1; this.side = 0; this.counted = false;
  }
  predict() {
    const size = this.filter.slice(2).map(k => Math.max(0.005, k.value));
    this.filter.forEach((k, i) => k.predict(size[i % 2]));
    this.missed++;
  }
  prediction() {
    const [x,y,w,h] = this.filter.map(k => k.value);
    return [x-w/2,y-h/2,x+w/2,y+h/2];
  }
  update(detection) {
    const measured = xywh(detection.box);
    this.filter.forEach((k, i) => k.update(measured[i], Math.max(0.005, measured[2 + i % 2])));
    this.votes[detection.label] += detection.score;
    this.missed = 0; this.hits++;
  }
  label() { return CLASSES.reduce((a,b) => this.votes[a] >= this.votes[b] ? a : b); }
}

export class LineCounter {
  constructor({axis="horizontal", line=0.5, buffer=5} = {}) {
    if (!["horizontal","vertical"].includes(axis) || !(line > 0 && line < 1)) throw new Error("Invalid counting line.");
    this.dimension = axis === "vertical" ? 0 : 1;
    this.line = line; this.buffer = buffer; this.tracks = [];
    this.counts = emptyCounts(); this.nextId = 1;
  }
  step(detections) {
    this.tracks.forEach(t => t.predict());
    const high = detections.filter(d => d.score >= 0.35);
    const low = detections.filter(d => d.score >= 0.1 && d.score < 0.35);
    const matched = new Set(), consumed = new Set();
    const apply = (pairs) => {
      for (const [track, detection] of pairs) {
        track.update(detection); matched.add(track); consumed.add(detection);
      }
    };
    apply(associate(this.tracks, high, 0.10));
    apply(associate(this.tracks.filter(t => !matched.has(t) && t.missed === 1), low, 0.20));
    for (const detection of high) if (!consumed.has(detection) && detection.score >= 0.45) {
      this.tracks.push(new Track(this.nextId++, detection));
    }
    this.tracks = this.tracks.filter(t => t.missed <= (t.hits > 1 ? this.buffer : 1));
    const visible = this.tracks.filter(t => !t.missed);
    for (const track of visible) {
      const distance = track.filter[this.dimension].value - this.line;
      if (Math.abs(distance) <= 0.005) continue;
      const side = Math.sign(distance);
      if (track.side && side !== track.side && !track.counted && track.hits >= 2) {
        this.counts[track.label()]++;
        track.counted = true;
      }
      track.side = side;
    }
    return visible.map(t => ({box:t.prediction(), label:t.label(), counted:t.counted}));
  }
}

export function rates(counts, durationSeconds) {
  if (!(durationSeconds > 0 && Number.isFinite(durationSeconds))) throw new Error("A finite observation duration is required.");
  const byClass = Object.fromEntries(CLASSES.map(k => [k, counts[k] * 3600 / durationSeconds]));
  const motor = CLASSES.filter(k => k !== "bicycle").reduce((sum, k) => sum + counts[k], 0);
  return {byClass, motorPerHour: motor * 3600 / durationSeconds};
}

