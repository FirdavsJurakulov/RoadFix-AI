export function makePresets(london,tashkent) {
  const common={capacity:3200,peakFraction:0.09,speed:48,costPerKm:600000,complaints:null,distress:null};
  return {
    london:london.map(s=>({...common,...s,source:'DfT 2022–24 mean · '+s.id,flowSource:'DfT annual average',assumptions:'Capacity, peak share, speed and works cost are scenario assumptions.'})),
    tashkent:tashkent.map((s,i)=>({...common,...s,id:'tas-'+(i+1),aadf:[23000,17800,28500,16200,34000,21400][i],
      lengthKm:[0.8,0.6,1.2,0.7,0.9,0.5][i],category:'PA',goodsShare:0.12,busShare:0.04,motorcycleShare:0.025,cycleShare:0.018,
      speed:50,costPerKm:7000000000,source:'Illustrative survey · mapped road',flowSource:'Scenario assumption',assumptions:'All traffic, cost, speed, capacity and length inputs are illustrative. No local collision calibration.'}))
  };
}
