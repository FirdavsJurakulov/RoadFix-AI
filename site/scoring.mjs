export const defaultWeights = {safety:45, congestion:20, pavement:20, connectivity:10, demand:5};
const cap = n => Math.min(100, Math.max(0, n));

function number(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new Error(label + ' must be between ' + min + ' and ' + max + '.');
  return value;
}

export function validateSegment(s) {
  if (!s || typeof s.id !== 'string' || !s.id || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 120)
    throw new Error('A segment ID and a name of up to 120 characters are required.');
  number(s.lat,'Latitude',-85,85); number(s.lon,'Longitude',-180,180);
  number(s.lengthKm,'Length (km)',0.01,150);
  number(s.aadf,'Daily motor flow',1,500000);
  let sum = 0;
  for (const key of ['goodsShare','busShare','motorcycleShare','cycleShare']) sum += number(s[key],key,0,1);
  if (sum > 1+1e-8 || s.cycleShare >= 1) throw new Error('Vehicle shares exceed the available traffic.');
  if (!['PA','TA','PM','TM'].includes(s.category)) throw new Error('Select a supported road category.');
  number(s.capacity,'Two-way capacity (veh/h)',1,50000);
  number(s.peakFraction,'Peak hour fraction',0.001,1);
  number(s.costPerKm,'Works cost/km',0,1e12);
  number(s.speed,'Speed limit (km/h)',5,160);
  if (s.distress != null) number(s.distress,'Distress',0,100);
  if (s.complaints != null) number(s.complaints,'Complaints',0,1e6);
}
export function distanceKm(a,b,lat,lon) {
  return 111.195*Math.hypot(a-lat,(b-lon)*Math.cos((a+lat)*Math.PI/360));
}
export function rankSegments(segments,weights,geo,model,predict) {
  if (!Array.isArray(segments) || segments.length<1 || segments.length>100) throw new Error('Supply 1â€“100 segments.');
  const ids=new Set();
  const total=Object.keys(defaultWeights).reduce((n,k)=>n+number(weights?.[k],k,0,100),0);
  if (!total) throw new Error('Give at least one criterion a positive weight.');
  return segments.map(s=>{
    validateSegment(s);
    if(ids.has(s.id)) throw new Error('Segment IDs must be unique.'); ids.add(s.id);
    const risk=predict(model,s);
    const ratio=s.aadf*s.peakFraction/s.capacity;
    const los='ABCDEF'[[0.35,0.55,0.75,0.90,1].filter(c=>ratio>c).length];
    const [south,west,north,east]=geo.bounds;
    const covered=s.lat>=south && s.lat<=north && s.lon>=west && s.lon<=east;
    const facilities=covered?geo.pois.filter(p=>distanceKm(p[0],p[1],s.lat,s.lon)<=0.5).length:null;
    const signals={safety:100*risk.rate/(risk.rate+model.bandThresholds[1]),congestion:cap(100*ratio),pavement:s.distress??null,
      connectivity:facilities==null?null:cap(facilities*20),demand:s.complaints==null?null:cap(s.complaints*5)};
    let used=0, earned=0, largest=-1, driver=null;
    for(const [key,value] of Object.entries(signals)){
      if(value==null || !weights[key]) continue;
      const contribution=value*weights[key];
      used+=weights[key]; earned+=contribution;
      if(contribution>largest){largest=contribution;driver=key;}
    }
    return {id:s.id,risk,ratio,los,facilities,signals,score:used?earned/used:null,driver,
      coverage:used/total,low:earned/total,high:(earned+(total-used)*100)/total,cost:s.costPerKm*s.lengthKm};
  }).sort((a,b)=>(b.score??-1)-(a.score??-1)||a.id.localeCompare(b.id));
}


