import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {inferSolar,requestSolar,solarRun,solarGeometry}=await import('../src/solar.mjs');
function fixture(date){return JSON.parse(gunzipSync(fs.readFileSync(new URL('./fixtures/'+date+'.json.gz',import.meta.url))))}
test('Sightline cloud and visibility reduce an overly optimistic forecast',()=>{
  const b=fixture('2026-11-24'),f=inferSolar(b.sky,b.run_utc,b.samples);
  assert.equal(f.pct,33);assert.equal(f.sightlinePenalty,26);assert.equal(f.visibilityM,260);
  assert.equal(f.referenceRun,true);
  assert.ok(Math.abs(solarGeometry(b.sky.date).centre-b.sky.centre)<1000);
});
test('A low visibility value alone does not obscure a clear mountain sightline',()=>{
  const b=fixture('2026-11-25'),f=inferSolar(b.sky,b.run_utc,b.samples);
  assert.ok(f.visibilityM<500);assert.equal(f.sightlinePenalty,0);assert.equal(f.pct,85);
});
test('An incomplete newer ICON run falls back to a usable, explicitly dated run',async()=>{
  const b=fixture('2026-11-24'),now=Date.parse('2026-11-23T21:00Z');
  const initial=solarRun(b.sky.date,now),seen=[];
  const result=await requestSolar([b.sky.date],now,async url=>{
    const q=new URL(url).searchParams,run=q.get('run');seen.push(run);
    return b.samples.map(r=>({latitude:r.lat,longitude:r.lon,hourly:run===initial?{...r.hourly,cloud_cover_low_icon_global:[]}:r.hourly}));
  });
  assert.deepEqual(seen,['2026-11-23T00:00','2026-11-22T12:00']);
  assert.equal(result[b.sky.date].referenceRun,false);assert.equal(result[b.sky.date].pct,33);
});
