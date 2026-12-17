import {createStreetMap} from './map.mjs';
import {createClipStore,exampleVideo,format,html,labels,renderBreakdown,renderClip} from './street.mjs';
import {createReconstruction} from './reconstruction.mjs';

const $=id=>document.getElementById(id);
const storageKey='roadfix-surveys-v1';
let workspace, geo, city='london', segments=[], results=[], selected, dialogMode, updateSequence=0, weights;
let showExample=false;
let showPublisher=false, footageRequested=false;
const clips=createClipStore();
const reconstruction=createReconstruction($('reconstruction'),{
  onStreet:id=>selectSegment(id),
  onArea:area=>loadCity(area).catch(err=>message(err.message)),
  openFootage:()=>{footageRequested=true;location.hash='network'}
});
const streetMap=createStreetMap($('map'),{
  onSelect:id=>selectSegment(id,{inspect:true}),
  onImageryStatus:text=>{
    $('imageryStatus').textContent=text;
    $('imageryStatus').hidden=!text;
  }
});
for (const layer of ['streets','satellite']) {
  $(layer+'Layer').onclick=()=>{
    $('streetsLayer').setAttribute('aria-pressed',layer==='streets');
    $('satelliteLayer').setAttribute('aria-pressed',layer==='satellite');
    $('satelliteCredit').hidden=layer!=='satellite';
    streetMap.setLayer(layer);
  };
}
$('zoomIn').onclick=()=>streetMap.zoomIn();
$('zoomOut').onclick=()=>streetMap.zoomOut();
$('fit').onclick=()=>streetMap.fit();
let saved={};
try{saved=JSON.parse(localStorage.getItem(storageKey))??{}}catch{}
function message(text){$('status').textContent=text;$('status').hidden=!text}
function persist(){
  saved[city]={segments,weights};
  try{localStorage.setItem(storageKey,JSON.stringify(saved))}catch{message('Browser storage is full. Export the inspection queue before closing this tab.')}
}
async function api(url,init){
  const res=await fetch(url,init);if(!res.ok)throw new Error((await res.json().catch(()=>({}))).error||'The server could not complete the operation.');
  return res.json();
}
function active(){return segments.find(s=>s.id===selected)}
function source(s){return [s.source,s.flowSource].filter(Boolean).join(' · ')}
function evidenceAtStudyPoint(segment){
  const original=workspace.profiles?.[segment.id];
  if(!original) return false;
  return Math.hypot(segment.lat-original.lat,(segment.lon-original.lon)*Math.cos(segment.lat*Math.PI/180))*111195<=30;
}
function changeView(){
  const tab=['network','reconstruction','evidence','study'].includes(location.hash.slice(1))?location.hash.slice(1):'network';
  for(const el of document.querySelectorAll('.view'))el.hidden=el.id!==tab;
  for(const a of document.querySelectorAll('nav a')){a.classList.toggle('active',a.hash==='#'+tab);if(a.hash==='#'+tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
  if(tab!=='network')$('streetVideo').querySelector('video')?.pause();
  if(tab==='reconstruction'&&results.length)drawReconstruction();
  if(tab==='network'&&footageRequested){
    footageRequested=false;
    $('streetVideo').scrollIntoView({block:'start'});
  }
}
window.addEventListener('hashchange',changeView);
changeView();
async function loadCity(next){
  const seq=++updateSequence;
  const data=await api('/api/city/'+next);if(seq!==updateSequence)return;
  city=next;geo=data.geo;workspace=data;weights=saved[city]?.weights??data.weights;
  segments=saved[city]?.segments??data.segments;selected=null;showExample=false;showPublisher=false;
  try{await refresh()}catch(err){
    if(!saved[city])throw err;
    weights=data.weights;segments=data.segments;await refresh();message('The saved survey could not be read. The study-area examples are displayed.');
  }
}
async function refresh(){
  const seq=++updateSequence;
  const rows=await api('/api/rank',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city,weights,segments})});
  if(seq!==updateSequence)return;
  results=rows;if(!active())selected=rows[0].id;
  render();
}
function selectSegment(id,{inspect=false,reveal=false}={}){
  if (!results.some(row=>row.id===id)) return;
  if (selected!==id) {showExample=false;showPublisher=false}
  selected=id;
  render();
  if (reveal) streetMap.showSegment(active());
  const heading=$('streetTitle');
  if (inspect && heading.getBoundingClientRect().bottom>window.innerHeight-80) {
    heading.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
}
let lastClipState;
function drawReconstruction(){
  const hasOriginal=evidenceAtStudyPoint(active());
  reconstruction.render({area:city,segments,selected,results,profiles:hasOriginal?workspace.profiles??{}:{},
    footage:hasOriginal?workspace.footage??{}:{}});
}
function drawClip(){
  const segment=active();
  const clip=clips.get(city,selected);
  const publicClip=evidenceAtStudyPoint(segment)?workspace.footage?.[selected]:null;
  if(lastClipState?.segment===segment&&lastClipState.clip===clip&&lastClipState.showExample===showExample&&
    lastClipState.showPublisher===showPublisher) return;
  lastClipState={segment,clip,showExample,showPublisher};
  renderClip($('streetVideo'),{segment,clip,publicClip,previewExample:showExample,previewPublisher:showPublisher,
    attach:file=>{clips.attach(city,selected,file);showExample=false;showPublisher=false;$('analyseAttached').hidden=false;drawClip()},
    remove:()=>{clips.remove(city,selected);showExample=false;$('analyseAttached').hidden=true;drawClip()},
    toggleExample:()=>{showExample=!showExample;showPublisher=false;drawClip()},
    togglePublisher:()=>{showPublisher=!showPublisher;showExample=false;drawClip()}
  });
}
function sorted(){
  const arr=[...results];
  if($('order').value==='cost')arr.sort((a,b)=>a.cost-b.cost);
  if($('order').value==='efficiency')arr.sort((a,b)=>((b.cost && b.score!=null)?b.score/b.cost:-1)-((a.cost && a.score!=null)?a.score/a.cost:-1));
  return arr;
}
function render(){
  const s=active(),r=results.find(r=>r.id===selected);
  const rows=sorted();
  $('city').value=city;$('mapcount').textContent=segments.length+' segments · Select a highlighted street';
  $('listcount').textContent=city==='london'?'London survey':'Illustrative Tashkent survey';
  $('ranking').innerHTML=rows.map((row,i)=>{
    const seg=segments.find(s=>s.id===row.id);
    return '<button class="rankrow '+(seg.id===selected?'selected':'')+'" data-id="'+html(seg.id)+'" aria-pressed="'+(seg.id===selected)+'"><span class="num">'+String(i+1).padStart(2,'0')+'</span><span><span class="rname">'+html(seg.name)+'</span><span class="meta">'+html(labels[row.driver]??'No evidence')+' · '+format(seg.lengthKm,2)+' km</span></span><span class="score">'+format(row.score)+'</span></button>';
  }).join('');
  streetMap.setData(geo,segments,results,selected);
  $('evidenceSegment').innerHTML=segments.map(a=>'<option value="'+html(a.id)+'">'+html(a.name)+'</option>').join('');$('evidenceSegment').value=selected;
  $('analyseAttached').hidden=!clips.get(city,selected);
  $('streetInspection').hidden=false;
  $('streetTitle').textContent=s.name;
  $('streetMeta').textContent=source(s);
  renderBreakdown($('priorityBreakdown'),r,weights,results.indexOf(r)+1,results.length);
  drawClip();
  if(!$('reconstruction').hidden)drawReconstruction();
  const carShare=Math.max(0,1-s.goodsShare-s.busShare-s.motorcycleShare-s.cycleShare);
  const parts=[['Cars/taxis',carShare,'#376e60'],['Goods',s.goodsShare,'#d47b52'],['Buses',s.busShare,'#7485a0'],['Motorcycles',s.motorcycleShare,'#c6a25e'],['Cycles',s.cycleShare,'#9dbdac']];
  const metric=(title,value,unit,body='')=>'<article class="metric"><h3>'+title+'</h3><strong>'+value+'</strong><small>'+unit+'</small>'+body+'</article>';
  const riskBand='<span class="risk-'+html(r.risk.band)+'">'+html(r.risk.band)+'</span>',uncertainty=Number.isFinite(r.risk.rateP10)?' · Bootstrap P10–P90 '+format(r.risk.rateP10,1)+'–'+format(r.risk.rateP90,1):'';
  $('dossier').innerHTML='<div class="metricgrid">'+
    metric('Matched KSI risk',format(r.risk.rate,1),'collisions / 100m motor vehicle-km','<p class="hint">'+riskBand+' reference band'+uncertainty+'</p>')+
    metric('Daily motor flow',format(s.aadf),'motor vehicles / day','<div class="mix">'+parts.map(([name,v,color])=>'<i title="'+name+' '+format(v*100,1)+'%" style="width:'+v*100+'%;background:'+color+'"></i>').join('')+'</div><details class="hint"><summary>Vehicle mix</summary>'+parts.map(([n,v])=>n+' '+format(v*100,1)+'%').join(' · ')+'</details>')+
    metric('Congestion proxy','LOS '+r.los,format(r.ratio,2)+' peak flow / capacity')+
    metric('Pavement distress',s.distress==null?'Unsurveyed':format(s.distress,1)+'/100',s.distress==null?'Add a road photo to assess damage.':html(s.pavementSource??'Operator-entered distress'),'<p><a href="#evidence">Survey evidence</a></p>')+'</div>'+
    '<div class="info">'+format(r.facilities)+' mapped schools/hospitals within 500 m · Estimated works '+html(workspace.currency)+' '+format(r.cost)+'<br>'+
    'Expected annual matched KSI count '+format(r.risk.annualCount,3)+' · '+html(s.assumptions??'Engineering inputs supplied by operator.')+
    (r.risk.clippedFeatures?.length?' Model inputs clipped to training limits: '+html(r.risk.clippedFeatures.join(', '))+'.':'')+'</div>';
  $('edit').onclick=()=>openEditor(false);
}
$('ranking').onclick=e=>{const button=e.target.closest('[data-id]');if(button)selectSegment(button.dataset.id,{reveal:true})};
$('order').onchange=render;$('evidenceSegment').onchange=e=>selectSegment(e.target.value);
$('city').onchange=e=>loadCity(e.target.value).catch(err=>message(err.message));
function field(key,label,value,min,max,step='any',optional=false){
  return '<label>'+label+'<input type="number" name="'+key+'" value="'+html(value)+'" min="'+min+'" max="'+max+'" step="'+step+'" '+(optional?'':'required')+'></label>';
}
function openEditor(add){
  dialogMode=add?'add':'edit';
  const s=add?{...active(),name:'',distress:null,complaints:null}:active();
  $('dialogTitle').textContent=add?'Add a road segment':'Edit segment inputs';
  const categories={PA:'Principal A road',TA:'Trunk A road',PM:'Principal motorway',TM:'Trunk motorway'};
  $('dialogBody').innerHTML='<label>Segment name<input name="name" maxlength="120" value="'+html(s.name)+'" required></label><div class="fields">'+
    field('lat','Latitude',s.lat,-85,85)+field('lon','Longitude',s.lon,-180,180)+
    '<label>DfT road equivalent<select name="category">'+Object.entries(categories).map(([k,v])=>'<option value="'+k+'" '+(s.category===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
    field('lengthKm','Length (km)',s.lengthKm,.01,150)+field('aadf','Motor vehicles/day',s.aadf,1,500000)+field('speed','Speed limit (km/h)',s.speed,5,160)+
    ['goodsShare','busShare','motorcycleShare','cycleShare'].map((k,i)=>field(k,['Goods','Buses','Motorcycles','Cycles'][i]+' (% of all vehicles)',+(s[k]*100).toFixed(5),0,100)).join('')+
    field('capacity','Two-way capacity (veh/h)',s.capacity,1,50000)+field('peakFraction','Peak hour (% of daily flow)',s.peakFraction*100,.1,100)+
    field('costPerKm','Works cost/km ('+workspace.currency+')',s.costPerKm,0,1e12)+field('complaints','Complaints in survey period',s.complaints,0,1e6,'1',true)+
    field('distress','Pavement index (0–100)',s.distress,0,100,'any',true)+'</div><p class="hint">Enter local survey values. A new segment starts with the selected segment’s working assumptions. Leave unknown complaints and pavement values blank.</p>';
  openDialog();
}
function openDialog(){$('dialogError').textContent='';$('dialog').showModal()}
$('add').onclick=()=>openEditor(true);$('weights').onclick=()=>{
  dialogMode='weights';$('dialogTitle').textContent='Priority weights';
  $('dialogBody').innerHTML='<p class="hint">The server normalises positive weights over the evidence available on each segment.</p>'+Object.keys(labels).map(k=>'<label class="weightline">'+labels[k]+'<input type="range" name="'+k+'" value="'+weights[k]+'" min="0" max="100"><output>'+weights[k]+'</output></label>').join('');
  $('dialogBody').querySelectorAll('input').forEach(el=>el.oninput=()=>el.nextElementSibling.value=el.value);openDialog();
};
$('closeDialog').onclick=()=>$('dialog').close();
$('dialogForm').onsubmit=async e=>{
  e.preventDefault();const form=new FormData(e.target);const prev=segments,oldWeights=weights,oldSelected=selected;
  try{
    if(dialogMode==='weights')weights=Object.fromEntries([...form].map(([k,v])=>[k,Number(v)]));
    else{
      const add=dialogMode==='add';
      const s=add?{id:crypto.randomUUID(),source:'Operator survey'}:{...active()};
      for(const [k,v] of form){s[k]=['name','category'].includes(k)?v.trim():v===''?null:Number(v)/(k.endsWith('Share')||k==='peakFraction'?100:1)}
      if(add||s.distress!==active().distress)s.pavementSource=s.distress==null?null:'Operator-entered distress';
      if(add||s.aadf!==active().aadf||['goodsShare','cycleShare','motorcycleShare','busShare'].some(k=>Math.abs(s[k]-active()[k])>1e-6))s.flowSource='Operator estimate';
      s.assumptions='Engineering inputs edited by operator.';
      segments=add?[...segments,s]:segments.map(a=>a.id===s.id?s:a);selected=s.id;
    }
    await refresh();persist();$('dialog').close();
  }catch(err){segments=prev;weights=oldWeights;selected=oldSelected;$('dialogError').textContent=err.message}
};
$('csv').onclick=()=>{
  const header=['rank','segment','area','source','flow_source','priority','lower_if_missing','upper_if_missing','available_weight_fraction','main_reason','matched_ksi_per_100m_vkm','bootstrap_P10','bootstrap_P90','expected_annual_count','vehicles_day','length_km','los_proxy','pavement_index','pavement_source','facilities_500m','complaints','estimated_cost','currency',...Object.keys(weights).map(k=>'weight_'+k)];
  const lines=sorted().map((r,i)=>{const s=segments.find(a=>a.id===r.id);return [i+1,s.name,city,s.source,s.flowSource,r.score,r.low,r.high,r.coverage,r.driver,r.risk.rate,r.risk.rateP10,r.risk.rateP90,r.risk.annualCount,s.aadf,s.lengthKm,r.los,s.distress,s.pavementSource,r.facilities,s.complaints,r.cost,workspace.currency,...Object.values(weights)]});
  const cell=v=>'"'+String(typeof v==='string'&&/^[=+@\-\t\r]/.test(v)?"'"+v:v??'').replaceAll('"','""')+'"';
  const url=URL.createObjectURL(new Blob(['\uFEFF'+[header,...lines].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='roadfix-'+city+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
let runtimePromise;
async function runtime(){
  runtimePromise??=import('/vendor/ort/ort.wasm.min.mjs').then(ort=>{
    ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=location.origin+'/vendor/ort/';return ort;
  }).catch(e=>{runtimePromise=null;throw e});
  return runtimePromise;
}
async function analyse(kind,form,file,example=false){
  const traffic=kind==='traffic',target=$(traffic?'trafficResult':'photoResult'),id=selected,area=city;
  const previousClip=clips.get(area,id);
  const actions=[...form.querySelectorAll('button')];
  if(actions[0].disabled) return;
  actions.forEach(button=>{button.disabled=true});
  target.textContent='Loading model and processing on this device…';
  try{
    const ort=await runtime();
    let changes,summary,image;
    if(traffic){
      const {countTraffic}=await import('/traffic/browser.mjs');
      const data=new FormData(form);
      const result=await countTraffic(file,{modelUrl:'/traffic/models/traffic.onnx',ort,line:+data.get('line')/100,axis:data.get('axis'),onProgress:p=>{target.textContent='Processing '+Math.round(p*100)+'%…'}});
      const c=result.counts,total=Object.values(c).reduce((a,b)=>a+b,0);image=result.summaryFrame;
      summary=Object.entries(c).map(([k,v])=>k+' '+v).join(' · ')+' across '+format(result.durationSeconds,1)+' s. '+format(result.vehiclesPerHour)+' motor vehicles/h.';
      if(total && result.vehiclesPerHour>0)changes={aadf:Math.round(result.vehiclesPerHour*Number(data.get('hours'))),busShare:c.bus/total,goodsShare:c.truck/total,cycleShare:c.bicycle/total,motorcycleShare:c.motorcycle/total,flowSource:'Camera crossings × '+data.get('hours')+' equivalent hours'};
      if(!example&&clips.get(area,id)===previousClip){
        clips.attach(area,id,file,{summary,image});
        if(area===city&&id===selected){$('analyseAttached').hidden=false;drawClip()}
      }
    }else{
      const {analyzePavement}=await import('/pavement/browser.mjs');
      const result=await analyzePavement(file,{modelUrl:'/pavement/damage.onnx',ort});image=result.summaryFrame;
      summary=result.boxes.length+(result.boxes.length===1?' candidate':' candidates')+' · '+Object.entries(result.counts).map(([k,n])=>k+' '+n).join(' · ')+' · Box coverage '+format(result.distress,1)+'%.';
      if(result.boxes.length)changes={distress:result.distress,pavementSource:example?'RDD2022 example photo':'Operator photo candidates'}; else summary+=' No confirmed damage estimate. Inspect the surface manually.';
    }
    const p=document.createElement('p');p.textContent=summary;target.replaceChildren(p);
    if(image){const img=new Image();img.src=image;img.alt='Detection diagram. Original camera pixels have been omitted.';target.append(img)}
    if(example) p.append(' Demonstration result.');
    else if(changes){const apply=document.createElement('button');apply.className='secondary';apply.textContent='Apply to '+(savedName(area,id)??id);target.append(apply);
      apply.onclick=async()=>{
        if(area!==city){message('Return to the original study area to apply this observation.');return}
        const before=segments;segments=segments.map(s=>s.id===id?{...s,...changes}:s);
        try{await refresh();persist();apply.textContent='Applied to segment';apply.disabled=true}catch(err){segments=before;message(err.message)}
      };
    }else if(traffic) p.append(' No motor flow estimate is available for this sample.');
  }catch(err){target.textContent='Analysis could not finish. '+err.message}finally{actions.forEach(button=>{button.disabled=false})}
}
function savedName(area,id){return (area===city?segments:saved[area]?.segments)?.find(s=>s.id===id)?.name}
for(const [formId,type,key] of [['trafficForm','traffic','clip'],['photoForm','photo','photo']]){
  $(formId).onsubmit=e=>{e.preventDefault();analyse(type,e.target,new FormData(e.target).get(key))};
}
$('analyseAttached').onclick=()=>{
  const clip=clips.get(city,selected);
  if(clip)analyse('traffic',$('trafficForm'),clip.file);
};
async function start(){
  await loadCity('london');
  for(const [id,type,url,title] of [['photoForm','photo','/pavement/field-sample.jpg','Try example photo'],['trafficForm','traffic',exampleVideo,'Try example video']]){
    const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=title;$(id).append(button);
    button.onclick=async()=>{try{const res=await fetch(url);if(!res.ok)throw new Error('Example unavailable');if(type==='traffic'){$(id).elements.axis.value='vertical';$(id).elements.line.value='50'}await analyse(type,$(id),await res.blob(),true)}catch(e){message(e.message)}};
  }
}
start().catch(e=>message(e.message));
