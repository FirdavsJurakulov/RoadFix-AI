import assert from "node:assert/strict";
import test from "node:test";
import {LineCounter, rates} from "./tracker.mjs";
const car = (x,y,score=0.9) => ({box:[x-0.08,y-0.06,x+0.08,y+0.06],label:"car",score});
test("recovers a weak detection and counts a single crossing despite return travel",()=>{
  const counter = new LineCounter();
  [0.42,0.46,0.5,0.54,0.58,0.55,0.5,0.46].forEach((y,i)=>counter.step([car(0.6,y,i===2?0.2:0.9)]));
  assert.equal(counter.counts.car,1);
});
test("arbitrary vertical gate, opposite directions and simultaneous different vehicles",()=>{
  const counter = new LineCounter({axis:"vertical",line:0.3});
  for (let i=0;i<10;i++) counter.step([car(0.18+i*0.03,0.2),{...car(0.43-i*0.03,0.7),label:"bus"}]);
  assert.equal(counter.counts.car,1);
  assert.equal(counter.counts.bus,1);
});
test("motor-flow conversion excludes cycles and respects the full observation window",()=>{
  assert.deepEqual(rates({car:2,bus:1,truck:0,motorcycle:1,bicycle:3},60),{
    byClass:{car:120,bus:60,truck:0,motorcycle:60,bicycle:180},motorPerHour:240
  });
});

