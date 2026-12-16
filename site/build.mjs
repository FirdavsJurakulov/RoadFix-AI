import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(resolve(root,path),'utf8').replace(/^\uFEFF/,'');
const get=path=>JSON.parse(read(path));
const textFiles={};
for(const name of ['index.html','style.css','app.mjs','map.mjs'])textFiles['/'+name]=read('site/'+name);
for(const name of ['traffic/browser.mjs','traffic/tracker.mjs','pavement/browser.mjs'])textFiles['/'+name]=read(name);
const assets={'/traffic/models/traffic.onnx':'traffic/models/traffic.onnx','/pavement/damage.onnx':'pavement/damage.onnx','/pavement/field-sample.jpg':'pavement/field-sample.jpg','/traffic/examples/us101.mp4':'traffic/examples/us101.mp4','/report.pdf':'report/RoadFix-AI.pdf'};
const urls=Object.fromEntries(Object.entries(assets).map(([path,file])=>{
  const sha=execFileSync('git',['log','-1','--format=%H','--',file],{cwd:root,encoding:'utf8'}).trim()||'main';
  return [path,'https://raw.githubusercontent.com/FirdavsJurakulov/RoadFix-AI/'+sha+'/'+file];
}));
const maps={london:get('geo/london.json'),tashkent:get('geo/tashkent.json')};
const model=get('risk/model.json');
const targetLocations=[[69.265,41.312],[69.238,41.315],[69.278,41.30],[69.287,41.326],[69.249,41.298],[69.29,41.31]];
const used=new Set();
const scenarios=targetLocations.map(([x,y])=>{
  const spots=maps.tashkent.labels.filter(([name])=>!used.has(name)&&!/(river|canal|канал|kanal)/i.test(name));
  const [name,lon,lat]=spots.sort((a,b)=>Math.hypot((a[1]-x)*.75,a[2]-y)-Math.hypot((b[1]-x)*.75,b[2]-y))[0];
  used.add(name);return {name,lat,lon};
});
const parts=['risk/inference.mjs','site/scoring.mjs','site/presets.mjs'].map(path=>read(path).replace(/^export /gm,''));
parts.push('const riskModel='+JSON.stringify(model)+';', 'const maps='+JSON.stringify(maps)+';',
  'const presets=makePresets('+JSON.stringify(get('risk/examples.json'))+','+JSON.stringify(scenarios)+');',
  'const textFiles='+JSON.stringify(textFiles)+';', 'const binaryFiles='+JSON.stringify(urls)+';', read('site/server.mjs'));
for(const [file,data] of [['server/index.js',parts.join('\n')],['.openai/hosting.json',read('site/.openai/hosting.json')],['package.json','{"type":"module"}']]){
  const path=resolve(root,'site/dist',file);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data);
}
console.log('Built RoadFix worker with '+maps.london.paths.length+' London and '+maps.tashkent.paths.length+' Tashkent map features.');

