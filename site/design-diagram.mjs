// Schematic plan view of the selected treatment. Pixels convey layout, while the
// metrics panel reports calculated dimensions and explicitly entered values.
const palette={road:'#384841',walk:'#c9c7a9',park:'#adc7a8',green:'#648d70',paint:'#f7f5e8',
  island:'#eadb9e',accent:'#ad4828',blue:'#62adab',dark:'#1b2d25'};

export function drawDesign(canvas,{id,after,lanes,oneway,leftTraffic,control,speedBefore,speedAfter,headstart,headstartBefore,
  crossWidth,refugeWidth,routeProtected,protectedBefore,lengthMetres}) {
  const c=canvas.getContext('2d'), w=720,h=320, y=76,r=166;
  const rect=(x,y,width,height,col)=>{c.fillStyle=col;c.fillRect(x,y,width,height)};
  const line=(x,y,x2,y2,col,width=2,dash=[])=>{
    c.strokeStyle=col;c.lineWidth=width;c.setLineDash(dash);
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();c.setLineDash([]);
  };
  const txt=(s,x,y,col=palette.dark,size=18)=>{
    c.fillStyle=col;c.font='600 '+size+'px system-ui';c.fillText(s,x,y);
  };
  const arrow=(x,y,d,col=palette.paint)=>{
    line(x-d*15,y,x+d*16,y,col,2);
    line(x+d*16,y,x+d*8,y-6,col,2);
    line(x+d*16,y,x+d*8,y+6,col,2);
  };
  const tree=(x,y)=>{
    c.fillStyle=palette.green;c.beginPath();c.arc(x,y,15,0,Math.PI*2);c.fill();
    c.fillStyle='#7ba181';c.beginPath();c.arc(x-3,y-4,10,0,Math.PI*2);c.fill();
  };
  canvas.width=w;
  canvas.height=h;
  rect(0,0,w,h,palette.park);
  rect(0,32,w,44,palette.walk);
  rect(0,242,w,46,palette.walk);
  rect(0,y,w,r,palette.road);
  for(const x of [38,106,190,530,614,682]){tree(x,16);tree(x,304)}
  const share=id==='cycling'?(after?Number(routeProtected)/100:Number(protectedBefore)/lengthMetres):0;
  const hasCycle=share>0, diet=after&&id==='diet';
  const showCross=id==='refuge'||id==='headstart'||control==='marked'||control==='signal';
  const count=diet?3:Math.max(1,Math.min(10,Number(lanes)||2));
  const inset=hasCycle?25:0, laneTop=y+inset, laneHeight=(r-inset*2)/count;
  if(hasCycle) {
    const protectedPixels=Math.min(w,w*share);
    rect(0,y,protectedPixels,19,palette.blue);
    rect(0,y+r-19,protectedPixels,19,palette.blue);
    rect(0,y+19,protectedPixels,6,palette.island);
    rect(0,y+r-25,protectedPixels,6,palette.island);
    if(protectedPixels>135) txt('Protected track',24,y+14,palette.dark,13);
  }
  for(let i=0;i<count;i++){
    const center=laneTop+(i+.5)*laneHeight;
    if(i>0) line(0,laneTop+i*laneHeight,w,laneTop+i*laneHeight,'#c9caba',1.5,[14,10]);
    const dir=oneway?1:(i<count/2?-1:1)*(leftTraffic?-1:1);
    if(diet&&i===1){
      rect(0,center-laneHeight*.35,w,laneHeight*.70,'#81785d');
      txt('Centre turn lane',32,center+5,palette.paint,15);
    } else {
      arrow(183,center,dir);
      arrow(538,center,dir);
    }
  }
  if(showCross){
    for(let i=y+6;i<y+r-4;i+=12)rect(327,i,65,6,palette.paint);
    if(after&&id==='refuge'){
      const islandPixels=Math.max(24,Math.min(72,r*Number(refugeWidth)/(Number(crossWidth)||12)));
      rect(309,y+(r-islandPixels)/2,102,islandPixels,palette.island);
      txt('Refuge',331,y+r/2+5,palette.dark,16);
    }
    if(id==='headstart'){
      const seconds=after?headstart:headstartBefore;
      rect(397,48,90,25,after?'#e6f0db':'#e7dfd0');
      txt(Number(seconds)>0?'WALK +'+seconds+' s':'WALK',408,66,palette.dark,14);
      rect(310,252,114,26,after?'#d99c81':'#c5d2b2');
      txt(after?'TRAFFIC HOLDS':'TRAFFIC',320,269,palette.dark,13);
    }
  }
  if(id==='speed'){
    const speed=after?speedAfter:speedBefore;
    c.fillStyle='#f5f0dd';c.strokeStyle=palette.accent;c.lineWidth=4;
    c.beginPath();c.arc(360,157,36,0,2*Math.PI);c.fill();c.stroke();
    txt(String(speed||'—'),345,156,palette.dark,23);
    txt('km/h',345,178,palette.dark,13);
    if(after) for(const x of [250,465]){
      rect(x,82,10,152,'#d5ab78');
      line(x+13,82,x+13,234,palette.paint,2,[8,4]);
    }
  }
  txt('Footway',24,60,palette.dark,14);
  txt('Footway',24,271,palette.dark,14);
}

export function drawCoverageCurve(canvas, reductions, coverage) {
  const ctx=canvas.getContext('2d');
  canvas.width=720;
  canvas.height=265;
  const left=65,right=690,top=24,bottom=215;
  const x=value=>left+(right-left)*value/100;
  const y=value=>bottom-(bottom-top)*(value-50)/50;
  const label=(text,x,y)=>{
    ctx.font='17px system-ui';
    ctx.fillStyle='#40574e';
    ctx.fillText(text,x,y);
  };
  for(const tick of [50,60,70,80,90,100]){
    ctx.strokeStyle='#d7e0d9';
    ctx.beginPath();
    ctx.moveTo(left,y(tick));
    ctx.lineTo(right,y(tick));
    ctx.stroke();
    label(String(tick),21,y(tick)+5);
  }
  for(const tick of [0,25,50,75,100]) label(tick+'%',x(tick)-12,bottom+23);
  const end=reductions.map(reduction=>100*(1-reduction));
  ctx.fillStyle='#eac4ae';
  ctx.strokeStyle='#ac512d';
  ctx.lineWidth=2;
  ctx.beginPath();
  ctx.moveTo(x(0),y(100));
  ctx.lineTo(x(100),y(end[0]));
  ctx.lineTo(x(100),y(end[1]));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle='#274c41';
  ctx.setLineDash([4,4]);
  ctx.beginPath();
  ctx.moveTo(x(coverage),y(100));
  ctx.lineTo(x(coverage),bottom);
  ctx.stroke();
  ctx.setLineDash([]);
  for(const reduction of new Set(reductions)){
    ctx.fillStyle='#274c41';
    ctx.beginPath();
    ctx.arc(x(coverage),y(100-coverage*reduction),5,0,Math.PI*2);
    ctx.fill();
  }
}
