import {readFile} from 'node:fs/promises';
import {predictRisk} from '../risk/inference.mjs';
import {defaultWeights, rankSegments} from './scoring.mjs';
import {makePresets} from './presets.mjs';

const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [londonMap, tashkentMap, riskModel, londonSegments, profiles, footage] = await Promise.all([
  load('../geo/london.json'), load('../geo/tashkent.json'), load('../risk/model.json'), load('../risk/examples.json'),
  load('../reconstruction/profiles.json'), load('../reconstruction/footage.json')
]);
const maps = {london: londonMap, tashkent: tashkentMap};
const targets = [[69.265,41.312],[69.238,41.315],[69.278,41.30],[69.287,41.326],[69.249,41.298],[69.29,41.31]];
const used = new Set();
const scenarios = targets.map(([x,y]) => {
  const distance = ([,lon,lat]) => Math.hypot((lon-x)*.75,lat-y);
  const candidates = tashkentMap.labels.filter(([name]) => !used.has(name) && !/(river|canal|канал|kanal)/i.test(name));
  const [name,lon,lat] = candidates.sort((a,b) => distance(a)-distance(b))[0];
  used.add(name);
  return {name,lat,lon};
});
const presets = makePresets(londonSegments, scenarios);

function json(res, data, status = 200) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}

export async function handleApi(req, res, path) {
  if (path.startsWith('/api/city/') && req.method === 'GET') {
    const city = path.slice('/api/city/'.length);
    if (!Object.hasOwn(presets,city)) return json(res,{error:'Unknown study area.'},404);
    const records = data => Object.fromEntries(presets[city].map(({id})=>[id,data[id]]));
    return json(res,{segments:presets[city],geo:maps[city],weights:defaultWeights,currency:city==='london'?'GBP':'UZS',
      profiles:records(profiles),footage:records(footage)});
  }
  if (path !== '/api/rank' || req.method !== 'POST') return json(res,{error:'API route unavailable.'},404);
  if (!req.headers['content-type']?.startsWith('application/json')) return json(res,{error:'Use application/json.'},415);
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({destroyOnReturn:false})) {
      size += chunk.length;
      if (size > 220000) {
        req.resume();
        return json(res,{error:'Survey exceeds the workspace limit.'},413);
      }
      chunks.push(chunk);
    }
    const {city,segments,weights} = JSON.parse(Buffer.concat(chunks).toString());
    if (!Object.hasOwn(presets,city)) return json(res,{error:'Unknown study area.'},400);
    return json(res,rankSegments(segments,weights,maps[city],riskModel,predictRisk));
  } catch (error) {
    return json(res,{error:error.message},400);
  }
}
