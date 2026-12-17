import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultInputs,evaluate,proposals} from './model.mjs';

const segment={aadf:14000,cycleShare:.06,speed:50,capacity:2200,peakFraction:.09,lengthKm:.6};
const profile={way:{tags:{lanes:'4',maxspeed:'20 mph'}},signals:[{metres:14}]};
const inputs=defaultInputs(segment,profile);

test('refuge literature result and local outcomes retain separate eligibility',()=>{
  const pending=evaluate('refuge',segment,profile,inputs).crash;
  assert.equal(pending.applicable,false);
  assert.deepEqual(pending.reference,[54,54]);
  assert.equal(pending.local,undefined);
  const match=evaluate('refuge',segment,profile,{...inputs,control:'marked',crossWidth:'12',coverage:'50',targetCrashes:'10'});
  assert.equal(match.crash.applicable,true);
  assert.deepEqual(match.crash.range,[77,77]);
  assert.deepEqual(match.crash.local.range,[7.7,7.7]);
  assert.equal(match.metrics[0].after,5);
});

test('signal head start needs compatible current timing',()=>{
  const signal={...inputs,control:'signal',headstartBefore:0};
  assert.deepEqual(evaluate('headstart',segment,profile,signal).crash.range,[87,87]);
  assert.equal(evaluate('headstart',segment,profile,{...signal,headstartBefore:2}).crash.applicable,false);
});

test('executed evidence and engineering proxies keep separate units',()=>{
  const speed=evaluate('speed',segment,profile,{...inputs,speedBefore:60,speedAfter:30,capacityAfter:1100});
  assert.equal(speed.crash,null);
  assert.equal(speed.metrics[1].after,25);
  assert.equal(speed.metrics[2].after,speed.metrics[2].before*2);
  assert.equal(speed.metrics[3].after,speed.metrics[3].before*2);
  assert.equal(evaluate('cycling',segment,profile,inputs).metrics[0].before,null);
});

test('road diet gates screen for geometry and flow',()=>{
  const site={...inputs,undivided:true};
  const eligible=evaluate('diet',segment,profile,site);
  assert.equal(eligible.crash.applicable,true);
  assert.deepEqual(eligible.crash.range.map(x=>Math.round(x)),[53,81]);
  assert.equal(evaluate('diet',{...segment,aadf:21000},profile,site).crash.applicable,false);
  assert.equal(evaluate('diet',segment,{way:{tags:{oneway:'yes'}}},site).crash.applicable,false);
  assert.equal(proposals(segment,profile,{facilities:3},inputs)[0].id,'headstart');
});
