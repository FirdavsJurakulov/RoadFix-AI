import assert from 'node:assert/strict';
import {once} from 'node:events';
import {test} from 'node:test';
import {createRoadFixServer} from './serve.mjs';

test('local server serves the dashboard, model inputs, ranking API and seekable video',async t=>{
  const server=createRoadFixServer().listen(0,'127.0.0.1');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const home=await fetch(base);
  assert.match(await home.text(),/priorityBreakdown/);
  const leaflet=await fetch(base+'/vendor/leaflet/leaflet.js',{method:'HEAD'});
  assert.equal(leaflet.status,200);
  const runtime=await fetch(base+'/vendor/ort/ort-wasm-simd-threaded.wasm',{method:'HEAD'});
  assert.equal(runtime.headers.get('content-type'),'application/wasm');

  const {segments,weights,profiles,footage}=await fetch(base+'/api/city/london').then(r=>r.json());
  assert.equal(segments.length,10);
  for(const {id} of segments) {
    assert.ok(profiles[id].matched.events>=0);
    assert.match(footage[id].url,/^https:\/\//);
  }
  const uzbek=await fetch(base+'/api/city/tashkent').then(r=>r.json());
  assert.equal(uzbek.segments.length,6);
  assert.ok(uzbek.segments.every(({id})=>uzbek.footage[id]?.url && !uzbek.profiles[id].matched));
  const response=await fetch(base+'/api/rank',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({city:'london',segments,weights})});
  assert.equal(response.status,200);
  const results=await response.json();
  assert.equal(results.length,segments.length);
  assert.ok(results.every(row=>Number.isFinite(row.score)));

  const clip=base+'/traffic/examples/us101.mp4';
  const part=await fetch(clip,{headers:{Range:'bytes=10-29'}});
  assert.equal(part.status,206);
  assert.match(part.headers.get('content-range'),/^bytes 10-29\/\d+$/);
  assert.equal((await part.arrayBuffer()).byteLength,20);
  const suffix=await fetch(clip,{headers:{Range:'bytes=-12'}});
  assert.equal(suffix.status,206);
  assert.equal((await suffix.arrayBuffer()).byteLength,12);
  const invalid=await fetch(clip,{headers:{Range:'bytes=999999999-'}});
  assert.equal(invalid.status,416);
  await invalid.arrayBuffer();
});
