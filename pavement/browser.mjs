const codes = ['D00', 'D10', 'D20', 'D40'];
const names = ['Longitudinal crack', 'Transverse crack', 'Alligator crack', 'Pothole'];
const colors = ['#f2c66e', '#50dbd4', '#e391ba', '#fa8b67'];
const side = 320;
const sessions = new Map();

const clamp = x => Math.max(0, Math.min(1, x));

export function decodeDamage(output, width, height, scaleX, scaleY, left, top, threshold = 0.05) {
  const boxes = [];
  const [batch, rows, cols] = output.dims;
  if (batch !== 1 || cols !== 6) throw new Error('Unsupported damage model output.');
  for (let r = 0; r < rows; r++) {
    const [x1, y1, x2, y2, score, cls] = output.data.subarray(6*r, 6*r + 6);
    if (score < threshold || !codes[cls]) continue;
    const x = clamp((x1-left)/(scaleX*width));
    const y = clamp((y1-top)/(scaleY*height));
    const w = clamp((x2-left)/(scaleX*width)) - x;
    const h = clamp((y2-top)/(scaleY*height)) - y;
    if (w > 0 && h > 0) boxes.push({x, y, w, h, score, code: codes[cls], label: names[cls]});
  }
  // The low screening threshold can admit multiple one-to-one proposals for one defect.
  const kept = [];
  for (const b of boxes.sort((a, c) => c.score-a.score)) {
    const duplicate = kept.some(a => {
      if (a.code !== b.code) return false;
      const iw = Math.max(0, Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x));
      const ih = Math.max(0, Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
      const intersection = iw*ih;
      return intersection/(a.w*a.h+b.w*b.h-intersection) > 0.5;
    });
    if (!duplicate) kept.push(b);
  }
  return kept;
}

// Union area of axis-aligned detections, measured in the normalized image plane.
export function coverage(boxes) {
  const xs = [...new Set(boxes.flatMap(b => [b.x, b.x+b.w]))].sort((a,b) => a-b);
  let total = 0;
  for (let i = 1; i < xs.length; i++) {
    const hits = boxes.filter(b => b.x < xs[i] && b.x+b.w > xs[i-1]).sort((a,b) => a.y-b.y);
    let bottom = 0, length = 0;
    for (const b of hits) {
      length += Math.max(0, b.y+b.h-Math.max(bottom,b.y));
      bottom = Math.max(bottom,b.y+b.h);
    }
    total += length*(xs[i]-xs[i-1]);
  }
  return Math.round(1000*total)/10;
}

function schematic(boxes, width, height) {
  const c = document.createElement('canvas');
  const ratio = 640/Math.max(width, height);
  c.width = Math.max(1, Math.round(width*ratio));
  c.height = Math.max(1, Math.round(height*ratio));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#172a32';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#2d4149';
  for (let x=0; x<c.width; x+=32) ctx.strokeRect(x, 0, 32, c.height);
  for (let y=0; y<c.height; y+=32) ctx.strokeRect(0, y, c.width, 32);
  ctx.font = 'bold 13px system-ui';
  for (const b of boxes) {
    const color = colors[codes.indexOf(b.code)];
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x*c.width, b.y*c.height, b.w*c.width, b.h*c.height);
    ctx.fillStyle = color;
    ctx.fillText(b.code, Math.min(b.x*c.width+2,c.width-30), Math.max(15,b.y*c.height-4));
  }
  return c.toDataURL('image/png');
}

export async function analyzePavement(file, {modelUrl, ort}) {
  if (!ort?.InferenceSession || !modelUrl) throw new Error('The pavement model runtime is missing.');
  const bitmap = await createImageBitmap(file);
  let input;
  const {width, height} = bitmap;
  const gain = side/Math.max(width, height);
  const w = Math.max(1, Math.round(width*gain)), h = Math.max(1, Math.round(height*gain));
  const left = Math.round((side-w)/2-0.1), top = Math.round((side-h)/2-0.1);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.fillStyle = '#727272';
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(bitmap, left, top, w, h);
    const pixels = ctx.getImageData(0, 0, side, side).data;
    const plane = side*side, floats = new Float32Array(plane*3);
    for (let i=0; i<plane; i++) {
      floats[i] = pixels[4*i]/255;
      floats[plane+i] = pixels[4*i+1]/255;
      floats[2*plane+i] = pixels[4*i+2]/255;
    }
    input = new ort.Tensor('float32', floats, [1,3,side,side]);
  } finally {
    bitmap.close();
  }
  if (!sessions.has(modelUrl)) {
    sessions.set(modelUrl, ort.InferenceSession.create(modelUrl, {executionProviders:['wasm']})
      .catch(error => { sessions.delete(modelUrl); throw error; }));
  }
  const session = await sessions.get(modelUrl);
  const outputs = await session.run({[session.inputNames[0]]: input});
  const boxes = decodeDamage(outputs[session.outputNames[0]], width, height, w/width, h/height, left, top);
  const counts = Object.fromEntries(codes.map(code => [code, boxes.filter(b => b.code === code).length]));
  return {distress: coverage(boxes), counts, boxes, summaryFrame: schematic(boxes,width,height)};
}


