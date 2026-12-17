const streetStyles = {
  residential: {color:'#617269',weight:1},
  tertiary: {color:'#899789',weight:1.5},
  secondary: {color:'#a1aa91',weight:2},
  primary: {color:'#c5c5a2',weight:2.4},
  trunk: {color:'#c5c5a2',weight:2.8},
  motorway: {color:'#c5c5a2',weight:3}
};

function tone(score) {
  if (score == null) return ['unrated','#b5c2ba'];
  if (score >= 67) return ['high','#ff9471'];
  if (score >= 34) return ['medium','#ebc87c'];
  return ['low','#a8dfcf'];
}

// Select a short nearby map line for the street hit target. The survey point remains the
// reference position for scoring. The local extract does not encode the studied endpoints.
function nearbyStreet(roads, segment) {
  const scale = 111195;
  const lonScale = scale * Math.cos(segment.lat*Math.PI/180);
  const local = ([lat,lon]) => [(lat-segment.lat)*scale,(lon-segment.lon)*lonScale];
  let best = null;
  for (const points of roads) {
    for (let index=1; index<points.length; index++) {
      const a=local(points[index-1]), b=local(points[index]);
      if (a.some((coord, axis) => Math.abs(coord)>55 && Math.sign(coord)===Math.sign(b[axis]) && Math.abs(b[axis])>55)) continue;
      const dx=b[0]-a[0], dy=b[1]-a[1], length2=dx*dx+dy*dy;
      if (!length2) continue;
      const t=Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/length2));
      const distance=Math.hypot(a[0]+t*dx,a[1]+t*dy);
      if (distance < (best?.distance??55)) best={points,index,distance,t};
    }
  }
  if (!best) return null;
  const {points,index,t} = best;
  const a=points[index-1], b=points[index];
  const center=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
  function walk(direction) {
    let remaining=225, pos=center;
    const path=[];
    for(let i=direction<0?index-1:index; i>=0&&i<points.length; i+=direction) {
      const next=points[i], len=Math.hypot((next[0]-pos[0])*scale,(next[1]-pos[1])*lonScale);
      if (len>remaining) {
        path.push(pos.map((coord,axis)=>coord+(next[axis]-coord)*remaining/len));
        break;
      }
      path.push(next);
      remaining-=len;
      pos=next;
    }
    return path;
  }
  return [...walk(-1).reverse(),center,...walk(1)];
}

export function createStreetMap(element, {onSelect, onImageryStatus}) {
  const L = window.L;
  const map = L.map(element,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,
    preferCanvas:true,zoomSnap:.5,minZoom:9,maxZoom:19}).setView([51.505,-.12],13);
  L.control.scale({imperial:false,position:'bottomleft'}).addTo(map);
  const streetLayer = L.layerGroup().addTo(map);
  const surveyPane = map.createPane('surveyLines');
  surveyPane.style.zIndex='450';
  const surveyRenderer=L.svg({pane:'surveyLines'});
  const markers = L.layerGroup().addTo(map);
  const hits = L.layerGroup().addTo(map);
  const imagery = L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
    maxZoom:19,maxNativeZoom:19,noWrap:true,updateWhenIdle:true,referrerPolicy:'no-referrer'
  });
  let source, roads=[], segments=[], locations=new Map(), loaded=0, failed=0, needsFit=false, imageryTimer;
  imagery.on('loading',()=>{
    loaded=0;
    failed=0;
    onImageryStatus('Loading satellite imagery…');
    clearTimeout(imageryTimer);
    imageryTimer=setTimeout(()=>{
      onImageryStatus(loaded?'Some satellite tiles are still loading.':'Satellite imagery is taking longer than expected.');
    },7000);
  });
  imagery.on('tileload',()=>{
    loaded++;
    streetLayer.remove();
  });
  imagery.on('tileerror',()=>{failed++});
  imagery.on('load',()=>{
    clearTimeout(imageryTimer);
    if(failed && !loaded) streetLayer.addTo(map);
    onImageryStatus(failed?(loaded?'Some satellite imagery is unavailable.':'Satellite imagery is unavailable. Showing streets.'):'');
  });
  function setLayer(next) {
    element.classList.toggle('satellite',next==='satellite');
    onImageryStatus('');
    if (next==='satellite') {
      imagery.addTo(map);
    } else {
      clearTimeout(imageryTimer);
      imagery.remove();
      streetLayer.addTo(map);
    }
  }
  function fit() {
    if (!segments.length) return;
    if (!element.clientWidth) {
      needsFit=true;
      return;
    }
    needsFit=false;
    map.invalidateSize({pan:false});
    map.fitBounds(segments.map(s=>[s.lat,s.lon]),{padding:[40,40],maxZoom:15.5,animate:false});
  }
  function setData(geo, nextSegments, ranked, selected) {
    const areaChanged=source!==geo;
    segments=nextSegments;
    if (areaChanged) {
      source=geo;
      streetLayer.clearLayers();
      roads=[];
      locations.clear();
      const groups=new Map();
      for (const [kind,points] of geo.paths) {
        const coords=points.map(([lon,lat])=>[lat,lon]);
        if (streetStyles[kind]) roads.push(coords);
        if (!groups.has(kind)) groups.set(kind,[]);
        groups.get(kind).push(coords);
      }
      for (const [kind,fill] of [['park','#375449'],['water','#496e76']]) {
        if (groups.has(kind)) L.polygon(groups.get(kind).map(path=>[path]),{
          interactive:false,fillColor:fill,fillOpacity:.8,stroke:false
        }).addTo(streetLayer);
      }
      if (groups.has('river')) L.polyline(groups.get('river'),{
        interactive:false,color:'#58808a',weight:3
      }).addTo(streetLayer);
      for (const [kind,style] of Object.entries(streetStyles)) {
        if (groups.has(kind)) L.polyline(groups.get(kind),{interactive:false,...style}).addTo(streetLayer);
      }
      for (const [name,lon,lat] of geo.labels.slice(0,32)) {
        const label=document.createElement('span');
        label.textContent=name;
        L.marker([lat,lon],{interactive:false,keyboard:false,zIndexOffset:-1500,
          icon:L.divIcon({className:'street-map-label',html:label,iconSize:null})
        }).addTo(streetLayer);
      }
    }
    const focused = document.activeElement?.dataset?.segment;
    markers.clearLayers();
    hits.clearLayers();
    const byId=new Map(segments.map(s=>[s.id,s]));
    for (const [i,row] of ranked.entries()) {
      const segment=byId.get(row.id), chosen=row.id===selected, [color,stroke]=tone(row.score);
      const choose=()=>onSelect(segment.id);
      const key=segment.lat+','+segment.lon;
      if(!locations.has(key)) locations.set(key,nearbyStreet(roads,segment));
      const path=locations.get(key);
      if (path) {
        L.polyline(path,{renderer:surveyRenderer,weight:chosen?7:5,color:stroke,opacity:chosen?1:.85,
          interactive:false}).addTo(hits);
        L.polyline(path,{renderer:surveyRenderer,className:'road-hit-target',weight:18,opacity:0,
          bubblingMouseEvents:false}).on('click',choose).on('add',event=>{
            event.target.getElement().dataset.street=segment.id;
          }).addTo(hits);
      }
      const icon=L.divIcon({className:'street-pin '+color+(chosen?' chosen':''),html:String(i+1),iconSize:[30,30]});
      const marker=L.marker([segment.lat,segment.lon],{title:segment.name,icon,zIndexOffset:chosen?1000:0})
        .on('click',choose).addTo(markers);
      const button=marker.getElement();
      button.dataset.segment=segment.id;
      button.setAttribute('aria-label',segment.name);
      button.setAttribute('aria-pressed',chosen);
      button.addEventListener('keydown',event=>{
        if (event.key===' ') { event.preventDefault(); choose(); }
      });
      if (focused===segment.id) button.focus({preventScroll:true});
    }
    if (areaChanged) fit();
  }
  new ResizeObserver(()=>{
    if (!element.clientWidth) return;
    if (needsFit) fit(); else map.invalidateSize({pan:false});
  }).observe(element);
  return {setData,setLayer,fit,zoomIn:()=>map.zoomIn(),zoomOut:()=>map.zoomOut(),
    showSegment(segment){if (!map.getBounds().pad(-.13).contains([segment.lat,segment.lon])) {
      map.panTo([segment.lat,segment.lon]);
    }}};
}
