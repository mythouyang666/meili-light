import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
import {viewpoints,summit,sightPoint} from '../public/viewpoints.mjs';
import terrain from '../public/section-terrain.mjs';
globalThis.Astronomy=Astronomy;
const {layerBands,sectionScenario,sectionResult,sightHeight}=await import('../public/transect.mjs');

test('The sampled terrain matches each actual deck and the surveyed summit is a separate target',()=>{
  for(const [id,site] of Object.entries(viewpoints)){
    assert.equal(terrain[id].length,257);
    assert.deepEqual(sightPoint(id,0),{lat:site.lat,lon:site.lon});
    assert.deepEqual(sightPoint(id,1),{lat:summit.lat,lon:summit.lon});
    assert.ok(terrain[id].every(Number.isFinite));
    assert.equal(sightHeight(terrain[id][0],1,site.distanceKm),summit.height);
    assert.equal(terrain[id].at(-1),6589);
    assert.ok(Math.min(...terrain[id])<2300);
  }
  assert.equal(terrain.feilaisi[0],3433);assert.equal(terrain.wunongding[0],3553);
});
test('Cloud boundaries track independent layers and never cross a missing or underground interval',()=>{
  const column=[[2800,0],[3800,100],[4800,0],[null,null],[6000,95],[7000,0],[11000,100]];
  const {edges,bands}=layerBands(column);
  assert.deepEqual(edges.map(e=>e.side),['base','top','top']);
  assert.equal(edges[0].z,3450);assert.equal(edges[1].z,4150);
  for(const h of [2500,5200,8000])assert.ok(!bands.some(b=>b.lo<=h&&h<=b.hi));
});
test('A hypothetical raised line tests intervening cloud, even with clear weather at the summit',()=>{
  const clear=[[3000,5],[5000,5],[7000,5],[8000,5]],wall=[[3000,90],[5000,90],[7000,90]];
  const section=[clear,clear,wall,clear,clear];
  const f={diagnostics:{vertical:{EC:{section},ICON:{section:section.map(()=>clear)}}}};
  const result=(model,choice,top)=>sectionScenario(f,'feilaisi',model,choice,top);
  assert.match(result('EC','600').text,/9.4 km/);
  assert.match(result('EC','600').text,/仍在云中/);
  assert.match(result('ICON','600').text,/未发现明显/);
  assert.equal(result('EC','auto').start,null);
  assert.equal(result('EC','auto',[3900,4550]).start,4550);
  assert.deepEqual(sectionScenario(f,'wunongding','ICON','600').start,4153);
  section[2]=[];assert.match(result('EC','600').text,/缺少资料/);
});
test('Missing weather preserves terrain and light geometry while all ray samples are marked unknown',()=>{
  const html=sectionResult(null,'feilaisi',{model:'EC',choice:'auto'},null);
  assert.match(html,/机位云顶待定/);assert.match(html,/机位低云的上界未解析/);
  assert.match(html,/仅示几何路径/);assert.equal((html.match(/ray-dot ray-unknown/g)||[]).length,8);
  assert.doesNotMatch(html,/class="raised-line"|class="edge-top"|NaN/);
});
