import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {assessSunlight,proPanel,cloudTopBand}=await import('../public/pro.mjs');
const {rayKm,rayHeight,sampleHeight,addCloudProfiles}=await import('../src/cloud-profile.mjs');
function sample(){
  const surface=()=>({deck:90,middle:20,nearPeak:10,peakLow:30,peakMid:20,rain:0,rayHigh:rayKm.map(()=>5)});
  const profile=()=>({deck:[[3500,82],[4200,10]],peak:10,middle:10,ray:rayKm.map(()=>5)});
  return {siteId:'feilaisi',date:'2026-12-12',runUTC:'2026-12-10T00:00',time:Date.parse('2026-12-12T00:13Z'),
    visibilityM:500,az:117,pct:38,diagnostics:{version:1,bearing:116.7,EC:surface(),ICON:surface(),vertical:{EC:profile(),ICON:profile()}}};
}
const verdict=f=>assessSunlight(f,'feilaisi');
test('Cloud above the deck, summit cloud, and upstream sunlight obstruction give different conclusions',()=>{
  const f=sample();assert.match(verdict(f).headline,/机会见到金山/);
  for(const n of ['EC','ICON'])f.diagnostics.vertical[n].peak=90;
  assert.ok(verdict(f).causes.includes('峰顶附近可能在云中'));
  for(const n of ['EC','ICON']){f.diagnostics.vertical[n].peak=0;f.diagnostics.vertical[n].ray[2]=95}
  assert.match(verdict(f).explanation,/146 公里/);
  for(const n of ['EC','ICON']){f.diagnostics.vertical[n].ray[2]=0;f.diagnostics.vertical[n].middle=75}
  assert.match(verdict(f).headline,/云幕/);
});
test('Layer averages, disagreeing rays and missing vertical data do not prove cloud-top visibility',()=>{
  const f=sample();
  f.diagnostics.vertical.EC.ray[0]=90;f.diagnostics.vertical.ICON.ray[1]=90;
  assert.ok(verdict(f).disagreement);assert.ok(!verdict(f).causes.some(c=>c.includes('前可能受阻')));
  for(const n of ['EC','ICON'])f.diagnostics[n].nearPeak=95;
  delete f.diagnostics.vertical;
  assert.ok(!verdict(f).headline.includes('机会见到'));assert.ok(!verdict(f).causes.includes('峰顶附近可能在云中'));
  assert.match(proPanel(null,'wunongding','2026-12-23'),/暂无/);
  assert.match(proPanel({EC:{valid:45,cloud:57,wet:30,blocked:42}},'feilaisi','2026-12-23'),/集合/);
});
test('Layer bounds require nearby valid observations on both sides',()=>{
  assert.equal(sampleHeight([[6000,0],[7000,100]],6740),74);
  assert.equal(sampleHeight([[6000,null],[7000,90]],6740),null);
  assert.equal(sampleHeight([[6000,0],[10000,100]],6740),null);
  assert.deepEqual(cloudTopBand([[3500,85],[4000,45],[4200,30]],3433),[3500,4200]);
  assert.equal(cloudTopBand([[3500,85],[null,null],[4200,30]],3433),null);
  assert.equal(cloudTopBand([[5700,80],[7300,10]],3433),null);
  assert.ok(rayHeight(45)>6740&&rayHeight(382)>rayHeight(275));
});
test('Optional profile service failure keeps the ground forecast and missing cloud stays unknown',async()=>{
  const f=sample();delete f.diagnostics.vertical;
  await addCloudProfiles({feilaisi:{[f.date]:f}},async()=>{throw Error('offline test')});
  assert.equal(f.pct,38);assert.equal(f.diagnostics.vertical.EC.peak,null);
  assert.ok(f.diagnostics.vertical.ICON.ray.every(v=>v===null));
});

test('Tall or stacked clouds over the deck prevent an optimistic above-cloud conclusion',()=>{
  const f=sample();f.diagnostics.vertical.EC.deck.push([6900,92]);
  assert.match(verdict(f).headline,/延伸至峰顶高度/);
});
