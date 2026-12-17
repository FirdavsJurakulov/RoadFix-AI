import {criticalIssues,defaultInputs,evaluate,observedGeometry,proposals,studies} from '/reconstruction/model.mjs';
import {drawCoverageCurve,drawDesign} from './design-diagram.mjs';
import {format,html} from './street.mjs';

const chartColors={before:'#5a726a',after:'#bd603a'};
const numberInput=(key,label,value,min,max,step=1)=>
  `<label>${label}<input type="number" name="${key}" value="${html(value)}" min="${min}" max="${max}" step="${step}" placeholder="Unknown"></label>`;
const rangeInput=(key,label,value,min,max)=>
  `<label class="design-slider"><span>${label} <output>${html(value)}%</output></span><input type="range" name="${key}" value="${html(value)}" min="${min}" max="${max}"></label>`;
const showNumber=(n,d=1)=>n==null?'Unmeasured':format(n,d);
const link=(url,name)=>`<a href="${html(url)}" target="_blank" rel="noopener noreferrer">${html(name)}</a>`;

function metric({title,unit,before,after,detail}) {
  const extent=Math.max(before??0,after??0,0.01);
  const delta=before==null||after==null?null:after-before;
  const pair=(name,value,color)=>`<div class="metric-bar-row"><span>${name}</span><div class="metric-bar-track">${value==null?'':`<i style="width:${100*value/extent}%;background:${color}"></i>`}</div><strong>${showNumber(value)}${value==null?'':' '+unit}</strong></div>`;
  return `<article class="design-metric"><h4>${title}${delta==null?'':`<small class="metric-delta">${delta>0?'+':''}${format(delta,2)} ${unit}</small>`}</h4>${pair('Before',before,chartColors.before)}${pair('Scenario',after,chartColors.after)}<p class="hint">${detail}</p></article>`;
}

function rangeText(bounds) {
  return bounds[0]===bounds[1]?format(bounds[0],2):format(bounds[0],2)+'–'+format(bounds[1],2);
}
function evidenceCard(study,output,inputs) {
  const {crash,blockers}=output;
  const source=`<p class="hint">Study source · ${link(study.url,study.citation)}${study.effectSource?' · '+link(study.effectSource,'Effect estimate'):''}</p>`;
  if(!crash) return `<article class="design-metric"><h4>How the evidence applies</h4><p>${study.checks}</p>${source}</article>`;
  const values=crash.applicable?crash.range:crash.reference;
  const label=crash.applicable?'Scenario with '+format(Number(inputs.coverage))+'% of target crashes at treated locations':'Published study benchmark';
  return `<article class="design-metric outcome-card"><h4>${study.target}</h4>
    <div class="metric-bar-row"><span>Baseline</span><div class="metric-bar-track"><i style="width:100%;background:${chartColors.before}"></i></div><strong>100</strong></div>
    <div class="metric-bar-row"><span>${crash.applicable?'Scenario':'Study'}</span><div class="metric-bar-track"><i style="width:${values[0]}%;background:${chartColors.after}"></i><i class="metric-range" style="width:${values[1]-values[0]}%"></i></div><strong>${rangeText(values)}</strong></div>
    <p><strong>${label}</strong> · crashes per 100 baseline crashes of this type.</p>
    ${blockers.length?`<p class="shape-note">${blockers.map(html).join(' ')}</p>`:''}
    ${crash.local?`<p class="local-outcome"><strong>${format(crash.local.before,2)} → ${rangeText(crash.local.range)}</strong> estimated annual crashes of the entered type, if the study transfers.</p>`:crash.applicable?'<p class="hint">Enter the local annual count for this crash type to see an absolute estimate.</p>':''}
    ${crash.applicable?`<figure class="coverage-curve"><figcaption>Effect sensitivity · target crashes per 100 baseline</figcaption><canvas id="coverageCurve" aria-label="At ${format(Number(inputs.coverage))}% treatment coverage, the selected scenario gives ${rangeText(values)} target crashes per 100 baseline"></canvas><p class="hint">Horizontal axis · share of target crashes at treated locations</p></figure>`:''}
    <p class="hint">Study effects are shown separately from the RoadFix matched KSI prediction. Study bounds describe the cited effects and do not quantify local uncertainty.</p>${source}</article>`;
}

export function createReconstruction(target,{onStreet,onArea,openFootage}) {
  const states=new Map();
  let segment,profile,streetRow,city,form,output,options;
  function attachState(s, p) {
    const current=states.get(s.id);
    if(current) return current;
    const inputs=defaultInputs(s,p);
    const state={inputs,id:proposals(s,p,streetRow,inputs)[0].id};
    states.set(s.id,state);
    return state;
  }
  function render({area,segments,selected,results,profiles,footage}) {
    segment=segments.find(s=>s.id===selected);
    if(!segment) return;
    streetRow=results.find(row=>row.id===selected);
    profile=profiles[segment.id];
    city=area;
    const state=attachState(segment,profile);
    const mapped=observedGeometry(profile);
    const mapWay=profile?.way?link('https://www.openstreetmap.org/way/'+profile.way.id,profile.way.name??'OSM road way'):'Awaiting mapped attributes';
    const observed=profile?.matched;
    const footageLabel=footage[segment.id]?.coverage;
    target.innerHTML=`
      <div class="heading"><div><span class="eyebrow">Design screening</span><h1>Street reconstruction<span class="period">.</span></h1><p>Test one safety intervention at a time against the available street evidence.</p></div></div>
      <article class="design-context paper">
        <div class="design-context-head"><label>Study area<select id="designArea"><option value="london" ${area==='london'?'selected':''}>Central London</option><option value="tashkent" ${area==='tashkent'?'selected':''}>Tashkent scenario</option></select></label>
        <label>Study street<select id="designStreet">${segments.map(s=>`<option value="${html(s.id)}" ${s.id===segment.id?'selected':''}>${html(s.name)}</option>`).join('')}</select></label>
        <button class="secondary" id="designFootage">${footageLabel?'View street footage':'Open street evidence'}</button></div>
        <div class="design-facts">
          <div><span>Daily motor flow</span><strong>${format(segment.aadf)}</strong><small>${html(segment.flowSource??segment.source)}</small></div>
          <div><span>Mapped carriageway</span><strong>${mapped.lanes==null?'Lane count unknown':mapped.lanes+' lanes'+(mapped.oneway?' · one way':'')}</strong><small>${mapWay}${mapped.posted==null?'':' · posted '+format(mapped.posted,1)+' km/h'}</small></div>
          <div><span>Nearby mapped signal</span><strong>${mapped.signal?format(mapped.signal.metres)+' m':'Unverified'}</strong><small>OSM reference within 120 m. Verify crossing phasing.</small></div>
          <div><span>Police-recorded matched KSI</span><strong>${observed?format(observed.events):'Unavailable'}</strong><small>${observed?'DfT/STATS19 2022–24 · '+format(observed.exposure,2)+' × 100m motor vehicle-km':'No matched local collision baseline'}</small></div>
        </div>
      </article>
      <div class="design-grid">
        <aside class="paper design-controls"><h2>Treatments</h2><div id="treatmentList"></div><form id="designInputs"></form></aside>
        <div id="designOutput"></div>
      </div>`;
    target.querySelector('#designStreet').onchange=e=>onStreet(e.target.value);
    target.querySelector('#designArea').onchange=e=>onArea(e.target.value);
    target.querySelector('#designFootage').onclick=openFootage;
    form=target.querySelector('#designInputs');
    output=target.querySelector('#designOutput');
    options=target.querySelector('#treatmentList');
    drawOptions(state);
    drawInputs(state);
    drawOutput(state);
  }

  function drawOptions(state) {
    const list=proposals(segment,profile,streetRow,state.inputs);
    options.innerHTML=list.map(({id,reason},index)=>`<button type="button" class="treatment-choice" data-treatment="${id}" aria-pressed="${id===state.id}"><strong>${studies[id].title}</strong><small>${index===0?'Screen first · ':''}${reason}</small></button>`).join('');
    options.onclick=event=>{
      const button=event.target.closest('[data-treatment]');
      if(!button) return;
      state.id=button.dataset.treatment;
      drawOptions(state);
      drawInputs(state);
      drawOutput(state);
      options.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    };
  }

  function drawInputs(state) {
    const i=state.inputs;
    const id=state.id;
    const num=(key,label,min,max,step)=>numberInput(key,label,i[key],min,max,step);
    const crossingOptions={unknown:'Unknown crossing control',signal:'Signalised pedestrian crossing',marked:'Uncontrolled marked crossing without refuge',other:'Other crossing configuration'};
    const crossing=`<label>Crossing configuration<select name="control">${Object.entries(crossingOptions).map(([key,name])=>`<option value="${key}" ${i.control===key?'selected':''}>${name}</option>`).join('')}</select></label>`;
    const fields={
      refuge:crossing+num('crossWidth','Usable kerb-to-kerb width (m)',5,60,.1)+num('refugeWidth','Concept refuge width (m)',2,10,.1),
      headstart:crossing+num('headstartBefore','Existing pedestrian head start (s)',0,10)+num('headstart','Proposed pedestrian head start (s)',3,7),
      speed:num('speedBefore','Baseline speed proxy (km/h)',5,130,.1)+num('speedAfter','Target operating speed (km/h)',5,130,.1),
      diet:num('lanes','Existing motor through lanes',1,10)+`<label class="design-check"><input type="checkbox" name="undivided" ${i.undivided?'checked':''}>I confirmed four undivided lanes at this location</label>`,
      cycling:num('protectedBefore','Existing protected length (m)',0,segment.lengthKm*1000,1)+rangeInput('routeProtected','Proposed coverage of this link',i.routeProtected,0,100)
    };
    const crashControls=studies[id].effect?
      rangeInput('coverage','Share of target crashes at treated locations',i.coverage,0,100)+
      num('targetCrashes','Local annual crashes of this type (optional)',0,1000,.1):'';
    form.innerHTML=`<h3>Scenario inputs</h3><p class="hint">Enter site measurements where available. Speed defaults use a mapped posted value or the preset assumption.</p>
      ${fields[id]}${crashControls}<details><summary>Capacity and illustration</summary>
      ${id==='diet'?'':num('lanes','Lanes to draw (optional)',1,10)}
      ${num('capacityAfter','Scenario peak capacity (veh/h, optional)',1,50000)}</details>`;
    form.onsubmit=event=>event.preventDefault();
    form.oninput=event=>{
      const {name,type,value,checked}=event.target;
      if(!name) return;
      i[name]=type==='checkbox'?checked:value;
      const output=event.target.closest('.design-slider')?.querySelector('output');
      if(output) output.value=value+'%';
      drawOutput(state);
    };
    form.onchange=event=>{
      if(['control','undivided'].includes(event.target.name)) drawOptions(state);
    };
  }

  function drawOutput(state) {
    const {id,inputs}=state, study=studies[id], mapped=observedGeometry(profile);
    const result=evaluate(id,segment,profile,inputs);
    const diagramLanes=Number(inputs.lanes)||2;
    const captions={
      refuge:'A central island gives pedestrians a place to wait between traffic stages.',
      headstart:'The walk signal begins while the conflicting turn is still held.',
      speed:'Gateways and changes to the street geometry support a lower operating speed.',
      diet:'One through lane each way, plus a shared centre turn lane.',
      cycling:'Physical separation runs alongside motor lanes in this schematic.'
    };
    output.innerHTML=`<article class="paper design-preview">
      <div class="charthead"><div><span class="eyebrow">Concept plan</span><h2>${study.title}</h2></div><span class="rank-tag">Scenario</span></div>
      <p>${study.design}</p>
      <div class="design-sketches">
        <figure><figcaption>Before · schematic baseline</figcaption><canvas id="designBefore" aria-label="Illustrative existing street layout"></canvas></figure>
        <figure><figcaption>After · concept</figcaption><canvas id="designAfter" aria-label="${html(captions[id])}"></canvas></figure>
      </div>
      <p class="hint">${captions[id]} The drawings are schematic. ${inputs.lanes?format(diagramLanes)+' lanes entered for the baseline drawing.':'The baseline drawing assumes two lanes.'} No surveyed width is inferred from the picture.</p>
      <details class="shape-note"><summary>Site checks before design</summary><p>${study.checks} ${link(criticalIssues,'DfT screening guidance for walking and cycling')}</p></details>
    </article>
    <section class="paper design-results"><div class="charthead"><div><span class="eyebrow">Before and after</span><h2>Compare outcomes</h2></div></div>
    ${result.metrics.map(metric).join('')}
    ${evidenceCard(study,result,inputs)}
    ${!result.crash&&result.blockers.length?`<p class="shape-note">${result.blockers.map(html).join(' ')}</p>`:''}
    <p class="hint">Observed baselines are shown above. Scenario metrics compare one intervention at a time. Compare field data with the same exposure and time period after implementation.</p>
    </section>`;
    const drawing={...inputs,id,lanes:diagramLanes,oneway:mapped.oneway,leftTraffic:city==='london',lengthMetres:segment.lengthKm*1000};
    drawDesign(output.querySelector('#designBefore'),{...drawing,after:false});
    drawDesign(output.querySelector('#designAfter'),{...drawing,after:true});
    const curve=output.querySelector('#coverageCurve');
    if(curve) drawCoverageCurve(curve,study.effect,Number(inputs.coverage));
  }
  return {render};
}
