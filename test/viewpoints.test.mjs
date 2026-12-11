import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
import {viewpoints} from '../public/viewpoints.mjs';
globalThis.Astronomy=Astronomy;
const {skyFor,minute}=await import('../public/sky.mjs');
const {solarLayout,solarGeometry}=await import('../src/solar.mjs');
const {modelUrl,prepare}=await import('../src/model.mjs');
const {checkedSnapshot}=await import('../public/weather.mjs');
const ids=Object.keys(viewpoints);

test('Observation deck changes the local sky and terrain, with one shared illuminated peak',()=>{
  const date='2026-12-25';
  const [f,w]=ids.map(id=>skyFor(date,id));
  assert.notEqual(w.moonrise,f.moonrise);assert.notEqual(w.dawn,f.dawn);
  assert.ok(Math.abs(w.sunVisible-f.sunVisible)>5*minute);
  assert.ok(Math.abs(w.solar[0][0]-f.solar[0][0])<minute);
  assert.ok(Math.abs(solarGeometry(date,ids[0]).centre-solarGeometry(date,ids[1]).centre)<1000);
  const a=solarLayout(110,ids[0]),b=solarLayout(110,ids[1]);
  assert.deepEqual(a.at(-1),b.at(-1));
  assert.notDeepEqual(a[1],b[1]);assert.notDeepEqual(a.find(x=>x.name==='near20_0'),b.find(x=>x.name==='near20_0'));
  assert.ok(Math.abs(b.find(x=>x.name==='near20_0').lon-viewpoints.wunongding.lon)<.001);
});

test('A combined ensemble request maps each deck to its own station',()=>{
  const q=new URL(modelUrl('EC',ids)).searchParams;
  const lat=q.get('latitude').split(',').map(Number),lon=q.get('longitude').split(',').map(Number);
  const rows=lat.map((latitude,i)=>({latitude,longitude:lon[i],hourly:{time:[0],cloud_cover:[i]}}));
  const deckCloud=id=>prepare(rows,'EC',id,ids).stations[1][0][0][0];
  assert.equal(deckCloud('feilaisi'),1);assert.equal(deckCloud('wunongding'),2);
  assert.equal(lon[2],viewpoints.wunongding.lon);
  assert.ok(new URL(modelUrl('GFS',['wunongding'])).searchParams.get('longitude').includes(String(viewpoints.wunongding.lon)));
});

test('Snapshots and deterministic probabilities cannot leak between viewpoints',()=>{
  const date='2026-12-11',now=Date.parse(date+'T02:00Z'),cloud={low:10,mid:12,high:0};
  const f={siteId:'wunongding',date,method:'feilaisi-ec-icon-v2',time:now,pct:60,visibilityM:9000,az:117,
    sightlinePenalty:2,runUTC:'2026-12-10T00:00',EC:cloud,ICON:cloud};
  const s={siteId:'wunongding',generated:new Date(now).toISOString(),models:[],days:{[date]:{}},solarForecasts:{[date]:f}};
  assert.equal(checkedSnapshot(s,now,'wunongding').solarForecasts[date].pct,60);
  assert.equal(checkedSnapshot(s,now,'feilaisi'),null);
  assert.equal(checkedSnapshot({...s,siteId:undefined},now,'wunongding'),null);
  assert.equal(checkedSnapshot({...s,solarForecasts:{[date]:{...f,siteId:'feilaisi'}}},now,'wunongding'),null);
});
