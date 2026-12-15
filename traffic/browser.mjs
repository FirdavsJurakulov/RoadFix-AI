import {COCO, LineCounter, rates} from "./tracker.mjs";

const SIZE = 480, FPS = 5;
const sessions = new Map();

function waitEvent(target, event, action, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    function cleanup() {
      clearTimeout(timer);
      target.removeEventListener(event, done);
      target.removeEventListener("error", error);
      signal?.removeEventListener("abort", abort);
    }
    function done() { cleanup(); resolve(); }
    function error() { cleanup(); reject(new Error("Video could not be decoded. Try an MP4 supported by your browser.")); }
    function abort() { cleanup(); reject(new DOMException("Analysis cancelled.", "AbortError")); }
    if (signal?.aborted) return abort();
    target.addEventListener(event, done, {once:true});
    target.addEventListener("error", error, {once:true});
    signal?.addEventListener("abort", abort, {once:true});
    timer = setTimeout(error, 30000);
    try { action(); } catch (e) { cleanup(); reject(e); }
  });
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}

function prepareFrame(ctx, video, tensor, width, height, left, top) {
  ctx.fillStyle = "rgb(114,114,114)";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(video, left, top, width, height);
  const pixels = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const area = SIZE*SIZE;
  for (let i = 0; i < area; i++) {
    tensor[i] = pixels[i*4] / 255;
    tensor[i+area] = pixels[i*4+1] / 255;
    tensor[i+2*area] = pixels[i*4+2] / 255;
  }
}

function decode(data, width, height, left, top) {
  const detections = [];
  const clamp = v => Math.max(0, Math.min(1,v));
  for (let i=0; i<data.length; i+=6) {
    const label = COCO[data[i+5]], score = data[i+4];
    if (!label || score < 0.1) continue;
    const box = [clamp((data[i]-left)/width), clamp((data[i+1]-top)/height),
      clamp((data[i+2]-left)/width), clamp((data[i+3]-top)/height)];
    if (box[0] < box[2] && box[1] < box[3]) detections.push({box, score, label});
  }
  return detections;
}

function diagram(visible, aspect, axis, line) {
  const w = aspect >= 1 ? 640 : Math.round(420*aspect);
  const h = aspect >= 1 ? Math.round(640/aspect) : 420;
  const canvas = makeCanvas(Math.max(1,w),Math.max(1,h)), c = canvas.getContext("2d");
  c.fillStyle = "#172e34"; c.fillRect(0,0,w,h);
  c.strokeStyle = "#ffd266"; c.lineWidth = 2; c.setLineDash([8,6]); c.beginPath();
  if (axis === "horizontal") { c.moveTo(0,line*h); c.lineTo(w,line*h); }
  else { c.moveTo(line*w,0); c.lineTo(line*w,h); }
  c.stroke(); c.setLineDash([]);
  c.font = "12px sans-serif"; c.lineWidth = 1.5;
  for (const {box:[x,y,r,b],label,counted} of visible) {
    c.strokeStyle = counted ? "#ffd266" : "#94d7c3"; c.fillStyle = c.strokeStyle;
    c.strokeRect(x*w,y*h,(r-x)*w,(b-y)*h);
    c.fillText(label, Math.max(0,x*w),Math.max(12,y*h-2));
  }
  return canvas.toDataURL("image/png");
}

/** Analyze locally. onProgress receives a fraction in [0, 1]. */
export async function countTraffic(file, {
  ort=globalThis.ort, modelUrl=new URL("./models/traffic.onnx",import.meta.url).href,
  axis="horizontal", line=0.5, signal, onProgress=()=>{}
} = {}) {
  if (!ort?.InferenceSession) throw new Error("ONNX Runtime Web is required for traffic analysis.");
  const counter = new LineCounter({axis,line});
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto";
  const url = URL.createObjectURL(file);
  try {
    await waitEvent(video,"loadeddata",()=>{video.src=url;},signal);
    const durationSeconds = video.duration;
    if (!(durationSeconds > 0 && Number.isFinite(durationSeconds)) || !video.videoWidth || !video.videoHeight)
      throw new Error("The video must have a known duration and frame size.");
    if (!sessions.has(modelUrl)) {
      sessions.set(modelUrl, ort.InferenceSession.create(modelUrl, {executionProviders:["wasm"]})
        .catch(e => { sessions.delete(modelUrl); throw e; }));
    }
    const session = await sessions.get(modelUrl);
    const scale = SIZE/Math.max(video.videoWidth, video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth*scale)), height = Math.max(1, Math.round(video.videoHeight*scale));
    const left = Math.floor((SIZE-width)/2), top = Math.floor((SIZE-height)/2);
    const canvas = makeCanvas(SIZE,SIZE), ctx = canvas.getContext("2d",{willReadFrequently:true});
    const pixels = new Float32Array(3*SIZE*SIZE);
    const frames = Math.ceil(durationSeconds*FPS);
    let sampled = [];
    for (let i=0; i<frames; i++) {
      signal?.throwIfAborted();
      if (i) await waitEvent(video, "seeked", ()=>{video.currentTime=i/FPS;},signal);
      prepareFrame(ctx,video,pixels,width,height,left,top);
      const tensor = new ort.Tensor("float32",pixels,[1,3,SIZE,SIZE]);
      try {
        const result = await session.run({[session.inputNames[0]]:tensor});
        const output = result[session.outputNames[0]];
        try {
          const visible = counter.step(decode(output.data,width,height,left,top));
          if (visible.length >= sampled.length) sampled = visible;
        } finally { output.dispose?.(); }
      } finally { tensor.dispose?.(); }
      onProgress((i+1)/frames);
    }
    const flow = rates(counter.counts,durationSeconds);
    return {counts:counter.counts,durationSeconds,frames,vehiclesPerHour:flow.motorPerHour,byClassPerHour:flow.byClass,
      summaryFrame:diagram(sampled,video.videoWidth/video.videoHeight,axis,line)};
  } finally {
    video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url);
  }
}

