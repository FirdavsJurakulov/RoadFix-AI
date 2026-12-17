import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {handleApi} from './server.mjs';

const root = new URL('../',import.meta.url);
const assets = new Map([
  ['/', 'site/index.html'],
  ...['style.css','app.mjs','map.mjs','street.mjs','design-diagram.mjs','reconstruction.mjs'].map(name => ['/'+name,'site/'+name]),
  ['/reconstruction/model.mjs','reconstruction/model.mjs'],
  ...['traffic/browser.mjs','traffic/tracker.mjs','pavement/browser.mjs','traffic/models/traffic.onnx',
    'pavement/damage.onnx','pavement/field-sample.jpg','traffic/examples/us101.mp4'].map(path => ['/'+path,path]),
  ...['leaflet.js','leaflet.css','leaflet.js.map','images/layers.png','images/layers-2x.png'].map(
    name => ['/vendor/leaflet/'+name,'node_modules/leaflet/dist/'+name]),
  ...['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'].map(
    name => ['/vendor/ort/'+name,'node_modules/onnxruntime-web/dist/'+name]),
  ['/report.pdf','report/RoadFix-AI.pdf']
]);
const types = {html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',pdf:'application/pdf',
  jpg:'image/jpeg',png:'image/png',mp4:'video/mp4',wasm:'application/wasm'};

async function sendFile(req,res,relative) {
  const path = new URL(relative,root);
  const {size} = await stat(path);
  const headers = {'Content-Type':types[relative.split('.').pop()]??'application/octet-stream',
    'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'};
  let start = 0, end = size-1, status = 200;
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && (range[1] || Number(range[2]) > 0)) {
      start = range[1] ? Number(range[1]) : Math.max(0,size-Number(range[2]));
      end = range[1] && range[2] ? Math.min(end,Number(range[2])) : end;
    }
    if (!range || (!range[1] && !Number(range[2])) || start >= size || start > end) {
      res.writeHead(416,{'Content-Range':'bytes */'+size});
      return res.end();
    }
    status = 206;
    headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+size;
  }
  headers['Content-Length'] = end-start+1;
  res.writeHead(status,headers);
  if (req.method === 'HEAD' || size === 0) return res.end();
  const stream = createReadStream(path,{start,end});
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

export function createRoadFixServer() {
  return createServer(async (req,res) => {
    try {
      const {pathname} = new URL(req.url,'http://localhost');
      if (pathname.startsWith('/api/')) return await handleApi(req,res,pathname);
      if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end('Method unavailable.');
      const file = assets.get(pathname);
      if (!file) return res.writeHead(404).end('Resource not found.');
      await sendFile(req,res,file);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error.code === 'ENOENT') return res.writeHead(404).end('File unavailable. Run npm ci from the repository root.');
      res.writeHead(500).end('RoadFix could not process this request.');
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT??8080);
  createRoadFixServer().listen(port,'127.0.0.1',function () {
    console.log('RoadFix running at http://127.0.0.1:'+this.address().port);
  });
}
