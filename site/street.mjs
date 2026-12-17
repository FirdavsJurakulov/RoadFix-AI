export const labels={safety:'Safety',congestion:'Congestion',pavement:'Pavement',connectivity:'Connectivity',demand:'Demand'};
const colors={safety:'#b64626',congestion:'#356b70',pavement:'#806096',connectivity:'#417750',demand:'#8b641c'};
export const format=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-GB',{maximumFractionDigits:d}):'—';
export const html=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const exampleVideo='/traffic/examples/us101.mp4';

export function renderBreakdown(target, row, weights, rank, count) {
  const availableWeight=Object.keys(labels).reduce((sum,key)=>sum+(row.signals[key]!=null?weights[key]:0),0);
  const parts=Object.entries(labels).map(([key,label])=>{
    const value=row.signals[key], weight=weights[key];
    const contribution=availableWeight && value!=null ? value*weight/availableWeight : 0;
    return {key,label,value,weight,contribution,color:colors[key]};
  });
  const band=row.score==null?'Unscored':row.score>=67?'High priority':row.score>=34?'Moderate priority':'Lower priority';
  const pointLabel = row.score==null ? 'Evidence required' : '/ 100';
  target.innerHTML=`
  <div class="charthead"><div><span class="eyebrow">Priority breakdown</span><h3>What drives this rank?</h3></div><span class="rank-tag">${rank} of ${count}</span></div>
  <div class="chart-score"><strong>${format(row.score,1)}</strong><span>${pointLabel}</span><span class="priority-band">${band}</span></div>
  <div class="score-stack" role="img" aria-label="Weighted priority score ${format(row.score,1)} out of 100">${parts.filter(p=>p.contribution).map(p=>`
    <span style="width:${p.contribution}%;background:${p.color}" title="${p.label} ${format(p.contribution,1)} points"></span>`).join('')}</div>
  <div class="chart-axis" aria-hidden="true"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
  <ul class="chart-parts">${parts.map(p=>`<li><span><i style="background:${p.color}"></i>${p.label}</span><span class="muted">${p.value==null?'Unmeasured':p.weight===0?'Weight 0':format(p.value,1)+'/100 × '+p.weight}</span><strong>${p.value==null&&p.weight?'—':format(p.contribution,1)+' pts'}</strong></li>`).join('')}</ul>
  <p class="hint">Available evidence covers <strong>${format(row.coverage*100)}%</strong> of the configured weight. With every criterion filled, the score could range from <strong>${format(row.low,1)} to ${format(row.high,1)}</strong>.</p>`;
}

export function createClipStore() {
  const clips=new Map();
  const key=(area,id)=>area+':'+id;
  return {
    get(area,id){return clips.get(key(area,id))},
    attach(area,id,file,observation){
      this.remove(area,id);
      clips.set(key(area,id),{file,url:URL.createObjectURL(file),name:file.name||'Street survey video',observation});
    },
    remove(area,id){
      const current=this.get(area,id);
      if (!current) return;
      URL.revokeObjectURL(current.url);
      clips.delete(key(area,id));
    }
  };
}

export function renderClip(target, {segment,clip,publicClip,previewExample,previewPublisher,attach,remove,toggleExample,togglePublisher}) {
  const publisherPlaying=previewPublisher&&publicClip?.video;
  const playing=publisherPlaying?{url:publicClip.video,name:publicClip.title}:
    clip??(previewExample?{url:exampleVideo,name:'FHWA US-101 demonstration'}:null);
  const oldVideo=target.querySelector('video');
  const keepVideo=oldVideo && playing && oldVideo.getAttribute('src')===playing.url;
  target.innerHTML=`<div class="charthead"><div><span class="eyebrow">Traffic evidence</span><h3>Street footage</h3></div><span class="rank-tag">${publisherPlaying?'Publisher clip':clip?'Session clip':previewExample?'Example clip':html(publicClip?.coverage??'Awaiting survey')}</span></div>
    <div class="clip-frame">${playing?'':publicClip?`<div class="source-preview"><strong>${html(publicClip.title)}</strong><span>${html(publicClip.publisher)}</span>${publicClip.video?'<button type="button" class="secondary publisher-toggle">Play traffic camera</button>':`<a class="secondary" href="${html(publicClip.url)}" target="_blank" rel="noopener noreferrer">Watch at the source</a>`}</div>`:'<p>No footage is attached to this street.</p>'}</div>
    <p class="hint clip-note">${publisherPlaying?'Rolling traffic camera feed. Availability and direction can change.':clip?html(clip.name)+' · Kept in this tab for the current session.':previewExample?'FHWA US-101 example footage illustrates the counting workflow.':publicClip?html(publicClip.note):'Attach your own survey clip or watch the separately labelled demonstration.'}</p>
    <div class="clip-actions"><label class="secondary file-pick"><input type="file" accept="video/*" aria-label="Attach traffic video to ${html(segment.name)}"><span>${clip?'Replace video':'Attach video'}</span></label>
    <a class="secondary" href="#evidence">Analyse traffic</a>
    <button type="button" class="link clip-toggle">${clip?'Remove clip':previewExample?'Hide example':'Watch example'}</button>
    ${publisherPlaying?'<button type="button" class="link publisher-toggle">Hide traffic camera</button>':clip&&publicClip?.video?'<button type="button" class="link publisher-toggle">Play traffic camera</button>':''}</div>
    ${publicClip?`<p class="hint source-credit"><strong>${html(publicClip.coverage)}</strong> · <a href="${html(publicClip.url)}" target="_blank" rel="noopener noreferrer">${html(publicClip.attribution??publicClip.publisher)}</a>${publicClip.verification?` · <a href="${html(publicClip.verification)}" target="_blank" rel="noopener noreferrer">Location reference</a>`:''}${publicClip.terms?` · <a href="${html(publicClip.terms)}" target="_blank" rel="noopener noreferrer">Data terms</a>`:''}</p>`:''}`;
  if (playing) {
    const video=keepVideo ? oldVideo : document.createElement('video');
    if (!keepVideo) {
      video.controls=true;
      video.playsInline=true;
      video.preload='metadata';
      video.src=playing.url;
      if(publisherPlaying) video.addEventListener('error',()=>{
        if(video.isConnected) target.querySelector('.clip-note').textContent='The publisher video is currently unavailable here. Try opening the source link.';
      });
    }
    video.setAttribute('aria-label',clip&&!publisherPlaying?'Survey footage for '+segment.name:playing.name);
    target.querySelector('.clip-frame').append(video);
  }
  if (clip?.observation) {
    const result=document.createElement('details');
    result.className='clip-observation';
    const summary=document.createElement('summary');
    summary.textContent=clip.observation.summary;
    result.append(summary);
    if (clip.observation.image) {
      const image=new Image();
      image.src=clip.observation.image;
      image.alt='Traffic detection and counting-line diagram';
      result.append(image);
    }
    target.append(result);
  }
  target.querySelector('input').addEventListener('change',event=>{
    const [file]=event.target.files;
    if (file) attach(file);
  });
  target.querySelector('.clip-toggle').onclick=clip?remove:toggleExample;
  const publisherButton=target.querySelector('.publisher-toggle');
  if(publisherButton)publisherButton.onclick=togglePublisher;
}
