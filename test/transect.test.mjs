import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
import {viewpoints,summit,sightPoint} from '../public/viewpoints.mjs';
import terrain from '../public/section-terrain.mjs';
globalThis.Astronomy=Astronomy;
const {layerBands,sectionScenario,sectionResult,sightHeight,sectionAxes}=await import('../public/transect.mjs');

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
  assert.match(html,/仅示几何路径/);assert.equal((html.match(/ray-dot ray-unknown/g)||[]).length,7);
  assert.equal((html.match(/<svg /g)||[]).length,1);
  for(const layer of ['峰顶','sun-line','ground-line','merged-section','cloud-probe'])assert.ok(html.includes(layer));
  assert.doesNotMatch(html,/class="raised-line"|class="edge-top"|NaN/);
});

test('Sunward and sightline clouds share only the summit and unknown vertical layers remain blank',async()=>{
  const {cloudStations,fieldCover,cloudPixels,levelCover}=await import('../public/cloud-field.mjs');
  const column=c=>[[4000,c],[6000,c],[8000,c]];
  const v={section:[column(10),column(80),column(80),column(80),column(40)],
    rayProfiles:[column(0),column(100),[],column(20),column(20),column(20),column(20)]};
  const {sight,sun}=cloudStations(v);
  assert.equal(sight.length,5);assert.equal(sun.length,8);
  assert.equal(fieldCover(sight,1,6740),40);assert.equal(fieldCover(sun,0,6740),40);
  assert.equal(fieldCover(sight,.5,6740),80);
  assert.equal(fieldCover(sun,(sun[1].t+sun[2].t)/2,6740).toFixed(1),'50.0');
  assert.equal(fieldCover(sun,(sun[2].t+sun[3].t)/2,6740),null);
  assert.equal(levelCover([[4000,80],[null,null],[7000,10]],5000),null);
  assert.equal(levelCover([[4000,80],[8000,10]],5000),null);
  const pixels=cloudPixels(sight,101,34),offset=(x,y)=>(y*101+x)*4;
  assert.equal(pixels[offset(0,4)+3],0);
  assert.equal(pixels[offset(0,24)+3],255);
  assert.ok(pixels[offset(22,24)]>pixels[offset(0,24)]);
});

test('The legend, cloud field and sunlight markers use the same distinct percentage bands',async()=>{
  const {cloudScale,coverBand,cloudStations,cloudPixels}=await import('../public/cloud-field.mjs');
  assert.equal(coverBand(null),null);
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const luminance=hex=>rgb(hex).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  let previousLightness=-10;
  for(const band of cloudScale){
    for(let c=band.min;c<=band.max;c++)assert.equal(coverBand(c),band);
    const p=[[5000,band.max],[7000,band.max]],section=Array(5).fill(p),rayProfiles=Array(7).fill(p);
    const v={section,rayProfiles,ray:Array(7).fill(band.max)};
    const px=cloudPixels(cloudStations(v).sight,3,34),pos=4*(24*3+1);
    assert.deepEqual([...px.slice(pos,pos+4)],[...rgb(band.color),255]);
    const html=sectionResult({diagnostics:{vertical:{EC:v}}},'feilaisi');
    assert.ok(html.includes('background:'+band.color+';color:'+band.ink));
    assert.ok(html.includes('class="ray-dot ray-known" fill="'+band.color+'"'));
    const y=luminance(band.color),ink=luminance(band.ink),lightness=116*Math.cbrt(y)-16;
    assert.ok(lightness-previousLightness>=9);
    assert.ok((Math.max(y,ink)+.05)/(Math.min(y,ink)+.05)>=4.5);
    previousLightness=lightness;
  }
});

test('Morning light and the viewing line point right and converge at the surveyed summit',async()=>{
  const {solarGeometry}=await import('../src/solar.mjs');
  const {rayKm}=await import('../src/cloud-profile.mjs');
  for(const site of Object.values(viewpoints)){
    for(const date of ['2026-12-16','2026-06-21']){
      const {az}=solarGeometry(date,site.id),a=sectionAxes(site,az,.37);
      assert.ok(a.angle>15&&a.angle<35);
      assert.ok(date.endsWith('12-16')?a.signed>0:a.signed<0);
      assert.ok(Math.abs(a.propagation-(az+180))<1e-8);
      assert.equal(a.sightT(0),a.split);assert.equal(a.sightT(1),1);
      assert.equal(a.sunT(382),0);assert.equal(a.sunT(0),1);
      assert.ok(Math.abs(a.sunT(a.atDeck)-a.split)<1e-10);
      for(const km of [0,5,a.atDeck,...rayKm]){
        assert.ok(Math.abs(a.sunKm(a.sunT(km))-km)<1e-8);
        if(km>0)assert.ok(a.sunT(km-1)>a.sunT(km));
      }
      const html=sectionResult(null,site.id,{sunAz:az,compact:true});
      assert.ok(html.includes('水平夹角 '+a.angle.toFixed(1)+'°'));
      assert.ok(html.includes(site.name+' → 主峰'));
      assert.ok(html.includes('阳光传播 '+a.propagation.toFixed(1)+'°'));
      assert.doesNotMatch(html,/← 日出光路|NaN/);
    }
  }
});
