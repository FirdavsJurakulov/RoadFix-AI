const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) {
  const el=document.createElementNS(NS,tag);
  Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
  if(text!=null) el.textContent=text;
  return el;
}
export function drawMap(target,geo,segments,results,selected,zoom,onSelect) {
  target.replaceChildren();
  const H=380;
  const W=target.clientHeight?Math.round(H*target.clientWidth/target.clientHeight):800;
  target.setAttribute('viewBox','0 0 '+W+' '+H);
  const lats=segments.map(s=>s.lat), lons=segments.map(s=>s.lon);
  const midLat=(Math.min(...lats)+Math.max(...lats))/2;
  const midLon=(Math.min(...lons)+Math.max(...lons))/2;
  const focus=segments.find(s=>s.id===selected);
  const centerLat=zoom>1?focus.lat:midLat,centerLon=zoom>1?focus.lon:midLon;
  const cos=Math.cos(centerLat*Math.PI/180);
  const scale=zoom*Math.min(W*.78/Math.max(0.014,(Math.max(...lons)-Math.min(...lons))*cos),255/Math.max(0.008,Math.max(...lats)-Math.min(...lats)));
  const project=(lon,lat)=>[(lon-centerLon)*cos*scale+W/2,(centerLat-lat)*scale+H/2];
  const paths={};
  for(const [kind,pts] of geo.paths){
    const coords=pts.map(([lon,lat])=>project(lon,lat));
    if(coords.every(p=>p[0]<-10)||coords.every(p=>p[0]>W+10)||coords.every(p=>p[1]<-10)||coords.every(p=>p[1]>H+10))continue;
    const d='M'+coords.map(p=>p.map(Math.round).join(' ')).join('L');
    (paths[kind]??=[]).push(d);
  }
  const styles={park:['#345046','#345046',1],water:['#486971','#486971',1],river:['none','#486971',4],residential:['none','#43544d',1.1],tertiary:['none','#5e7164',1.6],secondary:['none','#6a786a',2.1],primary:['none','#85907a',2.5],trunk:['none','#85907a',2.9],motorway:['none','#85907a',3.2]};
  for(const [kind,[fill,stroke,width]] of Object.entries(styles)){
    if(paths[kind])target.append(svg('path',{d:paths[kind].join(''),fill,stroke,'stroke-width':width,'stroke-linejoin':'round'}));
  }
  const positions=segments.map(s=>project(s.lon,s.lat)), labels=[];
  for(const [name,lon,lat] of geo.labels){
    const [x,y]=project(lon,lat);
    if(x<45||x>W-42||y<18||y>360||positions.some(([p,q])=>Math.hypot(x-p,y-q)<35)||labels.some(([p,q])=>Math.abs(x-p)<145&&Math.abs(y-q)<45))continue;
    target.append(svg('text',{x,y,fill:'#b4c4b6','text-anchor':'middle','font-family':'Segoe UI, sans-serif','font-size':12,'paint-order':'stroke',stroke:'#263732','stroke-width':3},name));
    labels.push([x,y]);
  }
  const ordered=[...results].sort((a,b)=>(a.id===selected)-(b.id===selected));
  for(const row of ordered){
    const segment=segments.find(s=>s.id===row.id),[x,y]=project(segment.lon,segment.lat);
    const g=svg('g',{transform:'translate('+x+' '+y+')',role:'button',tabindex:'0','aria-label':segment.name,style:'cursor:pointer'});
    const fill=row.score==null?'#b5beb8':row.score>=67?'#ff8458':row.score>=34?'#e3c06e':'#a7d7c6';
    if(row.id===selected)g.append(svg('circle',{r:20,fill:'none',stroke:'#fff','stroke-width':1.8}));
    g.append(svg('circle',{r:14,fill,stroke:'#273832','stroke-width':2}),svg('text',{'text-anchor':'middle',y:4,fill:'#192725','font-size':12,'font-family':'monospace','font-weight':700},results.indexOf(row)+1),svg('title',{},segment.name));
    g.addEventListener('click',()=>onSelect(row.id));g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(row.id)}});
    target.append(g);
  }
}
