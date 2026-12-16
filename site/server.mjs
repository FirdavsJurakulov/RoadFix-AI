function json(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
}
const contentTypes={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',pdf:'application/pdf',jpg:'image/jpeg',mp4:'video/mp4',onnx:'application/octet-stream'};
export default {
  async fetch(request,env){
    const url=new URL(request.url),path=url.pathname;
    if(path.startsWith('/api/city/')&&request.method==='GET'){
      const area=path.slice('/api/city/'.length);
      if(!Object.hasOwn(presets,area))return json({error:'Unknown study area.'},404);
      return json({segments:presets[area],geo:maps[area],weights:defaultWeights,currency:area==='london'?'GBP':'UZS'});
    }
    if(path==='/api/rank'&&request.method==='POST'){
      try{
        if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Use application/json.'},415);
        const raw=await request.text();if(raw.length>220000)return json({error:'Survey exceeds the workspace limit.'},413);
        const {city,segments,weights}=JSON.parse(raw);
        if(!Object.hasOwn(presets,city))return json({error:'Unknown study area.'},400);
        return json(rankSegments(segments,weights,maps[city],riskModel,predictRisk));
      }catch(e){return json({error:e.message},400)}
    }
    if(request.method!=='GET'&&request.method!=='HEAD')return json({error:'Method unavailable.'},405);
    const name=path==='/'?'/index.html':path;
    if(Object.hasOwn(textFiles,name)){
      return new Response(request.method==='HEAD'?null:textFiles[name],{headers:{'Content-Type':contentTypes[name.split('.').pop()],'X-Content-Type-Options':'nosniff'}});
    }
    if(Object.hasOwn(binaryFiles,name)){
      const headers={'Content-Type':contentTypes[name.split('.').pop()],'Cache-Control':'public,max-age=3600'};
      if(env?.localAsset)return env.localAsset(name,headers);
      const r=await fetch(binaryFiles[name],{headers:{'User-Agent':'RoadFix-AI'}});
      if(!r.ok)return json({error:'The model or study asset is temporarily unavailable.'},502);
      return new Response(request.method==='HEAD'?null:r.body,{headers});
    }
    return json({error:'Resource not found.'},404);
  }
};
