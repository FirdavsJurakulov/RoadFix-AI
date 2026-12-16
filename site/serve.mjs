import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import app from './dist/server/index.js';
const root=new URL('../',import.meta.url);
const localAsset=async(path,headers)=>{
  const relative=path==='/report.pdf'?'report/RoadFix-AI.pdf':path.slice(1);
  try{return new Response(await readFile(new URL(relative,root)),{headers})}catch{return new Response('Missing asset',{status:404})}
};
const port=Number(process.env.PORT??8080);
http.createServer(async(req,res)=>{
  try{
    const method=req.method,options={method,headers:req.headers};
    if(method!=='GET'&&method!=='HEAD'){options.body=Readable.toWeb(req);options.duplex='half'}
    const out=await app.fetch(new Request('http://localhost'+req.url,options),{localAsset});
    res.writeHead(out.status,Object.fromEntries(out.headers));
    if(!out.body || method==='HEAD')res.end();else Readable.fromWeb(out.body).pipe(res);
  }catch{res.writeHead(500);res.end('RoadFix could not process this request.')}
}).listen(port,'127.0.0.1',()=>console.log('RoadFix running at http://127.0.0.1:'+port));

