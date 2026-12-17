export const studies={
  refuge:{
    title:'Two-stage pedestrian crossing',target:'Pedestrian crashes at comparable marked crossings',effect:[.46,.46],
    citation:'FHWA · Medians and Pedestrian Refuge Islands',url:'https://highways.dot.gov/safety/proven-safety-countermeasures/medians-and-pedestrian-refuge-islands-urban-and-suburban-areas',
    effectSource:'https://cmfclearinghouse.fhwa.dot.gov/detail.php?facid=175',
    design:'Add an accessible central island with a marked crossing, clear sight lines and lighting.',
    checks:'Confirm desire lines, current control, island width, drainage, accessibility and bus or truck swept paths. Assess stronger crossing control where warranted.'
  },
  headstart:{
    title:'Pedestrian signal head start',target:'Pedestrian–vehicle crashes at comparable signalised intersections',effect:[.13,.13],
    citation:'FHWA · Leading Pedestrian Interval',url:'https://highways.dot.gov/safety/proven-safety-countermeasures/leading-pedestrian-interval',
    effectSource:'https://cmfclearinghouse.fhwa.dot.gov/detail.php?facid=9918',
    design:'Give the walk signal an earlier start than conflicting turning traffic.',
    checks:'Confirm existing signal phasing, turn-on-red or filtering behaviour, pedestrian clearances, accessibility and impacts on buses and queues.'
  },
  speed:{
    title:'Self-enforcing lower-speed street',
    citation:'WHO · Speed Management Manual, 2nd edition',url:'https://www.who.int/publications/m/item/speed-management--a-road-safety-manual-for-decision-makers-and-practitioners.-2nd-edition/',
    design:'Use gateway treatments and geometry that supports the target operating speed. Protect walking and cycling at conflict points.',
    checks:'Measure speeds by direction and time. Verify the local limit, emergency access, bus operations, crossing visibility and diversion to parallel streets.'
  },
  diet:{
    title:'Four-to-three lane conversion',target:'All crashes on comparable converted road segments',effect:[.19,.47],
    citation:'FHWA · Road Diet Informational Guide',url:'https://highways.dot.gov/safety/other/road-diets/road-diet-informational-guide/6-conclusion',
    design:'Convert four undivided motor lanes to one through lane each way, with a centre turn lane.',
    checks:'Confirm four undivided through lanes and turning demand. Test queue spillback, peak directional flow, emergency access and diversion.'
  },
  cycling:{
    title:'Protected cycling corridor',
    citation:'UK Department for Transport · LTN 1/20 Cycle Infrastructure Design',url:'https://www.gov.uk/government/publications/cycle-infrastructure-design-ltn-120',
    design:'Create a protected track with separation from moving traffic and continuous treatment through junctions.',
    checks:'Survey existing cycle provision, usable width, parking and loading, bus stop boarding, side roads and junction protection.'
  }
};
export const criticalIssues='https://www.gov.uk/government/publications/critical-safety-issues-for-walking-wheeling-and-cycling/critical-safety-issues-for-walking-wheeling-and-cycling';
const numeric=value=>value==null||value===''?null:Number(value);
const entered=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
export function observedGeometry(profile) {
  const tags=profile?.way?.tags??{};
  const posted=tags.maxspeed?.match(/^(\d+)( mph)?$/);
  const lanes=Number(tags.lanes);
  return {
    posted:posted?Number(posted[1])*(posted[2]?1.609344:1):null,
    lanes:Number.isInteger(lanes)&&lanes>0&&lanes<=10?lanes:null,
    signal:profile?.signals?.[0]??null,
    oneway:tags.oneway==='yes'||tags.oneway==='-1'
  };
}
export function defaultInputs(segment, profile) {
  const tags=observedGeometry(profile);
  return {control:'unknown', lanes:tags.lanes??'', crossWidth:'', refugeWidth:2, headstart:4, headstartBefore:'',
    speedBefore:tags.posted==null?segment.speed:Math.round(tags.posted*10)/10,
    speedAfter:Math.min(30,tags.posted??segment.speed), coverage:100, targetCrashes:'',
    capacityAfter:'', routeProtected:100, protectedBefore:'', undivided:false};
}
export function proposals(segment,profile,row,inputs) {
  const tags=observedGeometry(profile);
  const nearSignal=Boolean(tags.signal&&tags.signal.metres<=75);
  const qualified=inputs.control==='signal';
  const mixed=segment.aadf>=8000;
  const pedestrianDestinations=(row?.facilities??0)>=2;
  const hasCycleTag=Object.entries(profile?.way?.tags??{}).some(([key,value])=>
    key.startsWith('cycleway')&&['track','opposite_track','separate'].includes(value));
  const pedestrianised=profile?.way?.highway==='pedestrian';
  const list=[
    {id:'speed',order:2+Number(segment.speed>=40),reason:'Review actual speeds and the types of conflicts at the survey point.'},
    {id:'headstart',order:qualified?10:inputs.control==='unknown'&&nearSignal?8:1,
      reason:qualified?'The entered crossing has vehicle and pedestrian signals.':nearSignal?'OpenStreetMap shows a nearby traffic signal. Verify the crossing and phasing.':'Requires a suitable signalised pedestrian crossing.'},
    {id:'refuge',order:inputs.control==='marked'?9:inputs.control==='unknown'&&mixed&&!nearSignal?7+Number(pedestrianDestinations):1,
      reason:inputs.control==='marked'?'Compare a two-stage crossing with the entered marked crossing.':mixed?'Daily flow is above the 8,000 vehicle screening threshold used in DfT guidance for some uncontrolled crossings. Survey the crossing and lanes.':'Check pedestrian demand and the existing crossing before designing a refuge.'},
    {id:'cycling',order:hasCycleTag?2:segment.cycleShare>=.025?7:5,
      reason:hasCycleTag?'Cycle separation is already mapped on this way. Audit continuity and junction protection first.':segment.cycleShare>=.025?'The observed or assumed cycle share points to an opportunity for a protected connection.':'Check the local cycling network, bus stops and latent demand.'},
    {id:'diet',order:inputs.undivided&&Number(inputs.lanes)===4&&segment.aadf<=20000&&!tags.oneway?11:0,
      reason:segment.aadf>20000?'Daily flow exceeds FHWA’s 20,000 vehicle rule of thumb. A detailed operations study is needed.':'Confirm a four-lane undivided road before using the study range.'}
  ];
  if (pedestrianised) for (const item of list) {
    item.order=-1;
    item.reason='OSM maps this way as pedestrianised. Check present access and exemptions before screening designs.';
  }
  return list.sort((a,b)=>b.order-a.order);
}
export function evaluate(id,segment,profile,inputs) {
  const tags=observedGeometry(profile);
  const width=numeric(inputs.crossWidth), island=numeric(inputs.refugeWidth);
  const beforeSpeed=numeric(inputs.speedBefore), afterSpeed=numeric(inputs.speedAfter);
  const share=numeric(inputs.coverage), target=numeric(inputs.targetCrashes);
  const capacity=numeric(inputs.capacityAfter), protectedBefore=numeric(inputs.protectedBefore);
  const peak=segment.aadf*segment.peakFraction;
  const metrics=[];
  const blockers=[];
  const add=(title,unit,before,after,detail)=>metrics.push({title,unit,before,after,detail});
  if (profile?.way?.highway==='pedestrian') blockers.push('The mapped way is pedestrianised. Confirm that this design applies to the site you are screening.');
  if (id==='refuge') {
    if(inputs.control!=='marked') blockers.push('Confirm an existing marked, unsignalised crossing comparable to the study.');
    if(!entered(width,5,60) || !entered(island,2,10) || island>=width-2) blockers.push('Enter usable crossing width and confirm space for an accessible refuge.');
    if(entered(width,5,60)&&entered(island,2,10)&&island<width-2)
      add('Longest uninterrupted motor-traffic crossing','m',width,(width-island)/2,'Symmetric traffic stages around a central refuge. The total kerb-to-kerb distance stays the same.');
  }
  if (id==='headstart') {
    if(inputs.control!=='signal') blockers.push('Confirm an existing signalised pedestrian crossing with suitable conflicting turn phases.');
    const seconds=numeric(inputs.headstart), before=numeric(inputs.headstartBefore);
    if(entered(seconds,3,7)&&entered(before,0,10)) add('Walk signal head start','s',before,seconds,'FHWA typically uses 3–7 seconds when a suitable site has no head start.');
    else blockers.push('Enter a head start between 3 and 7 seconds for this study comparison.');
    if(before!==0) blockers.push('The study compares new head starts with sites lacking them.');
  }
  if (id==='speed') {
    if(entered(beforeSpeed,5,130)&&entered(afterSpeed,5,beforeSpeed)){
      add('Operating speed used for screening','km/h',beforeSpeed,afterSpeed,'Scenario inputs. Survey speeds to verify that the design achieves this target.');
      add('Kinetic energy at the same vehicle mass','index',100,100*(afterSpeed/beforeSpeed)**2,'Physics proxy at the entered speed. Crash frequency, severity and real impact speeds require separate evidence.');
      add('Free-flow travel time over study length','s',3600*segment.lengthKm/beforeSpeed,3600*segment.lengthKm/afterSpeed,'Distance divided by speed. Signals, queues and diversion are outside this calculation.');
    } else blockers.push('Enter a valid baseline speed and a target at or below that speed.');
  }
  if(id==='diet') {
    if(!inputs.undivided||Number(inputs.lanes)!==4||tags.oneway) blockers.push('Confirm four undivided through lanes and a two-way street.');
    if(segment.aadf>20000) blockers.push('Daily motor volume exceeds the study screening threshold. Examine network and junction operations first.');
    if(inputs.undivided&&Number(inputs.lanes)===4&&!tags.oneway)
      add('Through lanes at the design location','lanes',4,2,'The proposal adds a shared centre turning lane. The chart counts motor through lanes.');
  }
  if(id==='cycling') {
    const length=segment.lengthKm*1000, pct=numeric(inputs.routeProtected);
    if (entered(pct,0,100)) add('Length with physical cycle separation','m',
      entered(protectedBefore,0,length)?protectedBefore:null,length*pct/100,'Proposed coverage of one corridor direction. Survey existing protection and interruptions.');
  }
  add('Peak flow ÷ assumed capacity','v/c',peak/segment.capacity,entered(capacity,1,50000)?peak/capacity:null,
    'Same peak demand in both cases. Enter a tested scenario capacity. This ratio cannot estimate delay or queue length.');
  const study=studies[id];
  let crash=null;
  if(study.effect) {
    const fractions=study.effect.map(r=>1-r*share/100);
    crash={reference:study.effect.map(r=>100*(1-r)).reverse(),applicable:!blockers.length&&entered(share,0,100),
      range:fractions.slice().reverse().map(v=>100*v)};
    if(crash.applicable&&entered(target,0,1000)) {
      crash.local={before:target,range:fractions.slice().reverse().map(v=>v*target)};
    }
  }
  return {metrics,blockers,crash};
}
