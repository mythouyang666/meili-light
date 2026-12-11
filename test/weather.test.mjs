import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {checkedSnapshot,freshFor,usableFor}=await import('../public/weather.mjs');
const now=Date.parse('2026-12-11T02:00:00Z');
function windowAt(pct){return {pct,time:now,series:[[now,pct,pct,null]],EC:{valid:51,pct}}}
function sample(age){
  return {generated:new Date(now-age).toISOString(),models:['EC'],lunarGoldSunLimit:-12,silverSunLimit:-10,
    days:{'2026-12-11':{solar:windowAt(0),lunarGold:windowAt(10),silver:windowAt(60)}}};
}
test('Keep genuinely usable dated data, discard expired and future timestamps',()=>{
  assert.equal(checkedSnapshot(sample(freshFor+1),now).days['2026-12-11'].solar.pct,0);
  for(const age of [usableFor+1,-3600000])assert.equal(checkedSnapshot(sample(age),now),null);
  assert.equal(checkedSnapshot({generated:'invalid',days:{}},now),null);
  const bad=sample(0);bad.days['2026-12-11']={solar:{pct:90}};assert.equal(checkedSnapshot(bad,now),null);
});
test('A cached earlier Moon criterion never supplies probabilities under the new criterion',()=>{
  const data=sample(0);data.silverSunLimit=-9;
  const accepted=checkedSnapshot(data,now);
  assert.equal(accepted.days['2026-12-11'].silver,null);
  assert.equal(accepted.days['2026-12-11'].lunarGold.pct,10);
});
test('A missing or mismatched daylight product cannot replace the ensemble fallback',()=>{
  const snapshot=sample(0),date='2026-12-11',cloud={low:40,mid:25,high:10};
  const f={method:'feilaisi-ec-icon-v2',date,pct:33,visibilityM:260,sightlinePenalty:26,
    time:now-3600000,runUTC:'2026-12-10T00:00',EC:cloud,ICON:cloud,az:117};
  snapshot.solarForecasts={[date]:f};
  assert.equal(checkedSnapshot(snapshot,now).solarForecasts[date].referenceRun,true);
  for(const overrides of [{ICON:null},{visibilityM:null},{date:'2026-12-12'},{pct:110}]){
    snapshot.solarForecasts[date]={...f,...overrides};
    const s=checkedSnapshot(snapshot,now);assert.deepEqual(s.solarForecasts,{});
    assert.equal(s.days[date].solar.pct,0);
  }
});
