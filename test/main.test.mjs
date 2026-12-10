import test from 'node:test';
import assert from 'node:assert/strict';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {skyFor,clock,midnight,localDate,shift,minute,hour,day,site,lunarGoldSunLimit,silverSunLimit,nextMoonWindows,moonSearchNights}=await import('../public/sky.mjs');
const {evaluate,prepare,models}=await import('../src/model.mjs');

test('Beijing calendar handles midnight and year changes',()=>{
  assert.equal(localDate(Date.parse('2026-12-31T16:00:00Z')),'2027-01-01');
  assert.equal(shift('2028-02-28',1),'2028-02-29');
  assert.equal(clock(midnight('2026-12-25')+3*hour,'2026-12-24'),'次日 03:00');
  assert.equal(clock(null),'—');
});
test('Feilaisi ephemerides agree with timeanddate December 2026 within 3 minutes',()=>{
  for(const [d,sun,set,rise,az,dawn,dark] of [
    [10,'08:05','18:28','09:10',122,'06:41','19:52'],
    [24,'08:13','18:33','18:46',59,'06:49','19:58'],
    [25,'08:14','18:34','20:00',63,'06:50','19:58'],
    [26,'08:14','18:35','21:13',69,'06:50','19:59']]){
    const date='2026-12-'+d,s=skyFor(date);
    for(const [key,ref] of Object.entries({sunrise:sun,sunset:set,moonrise:rise,dawn,dark}))
      assert.ok(Math.abs(s[key]-Date.parse(date+'T'+ref+':00+08:00'))<3*minute,key+' '+date);
    assert.ok(Math.abs(s.moonAz-az)<=1);
    assert.ok(s.dawn<s.nautical&&s.nautical<s.morning[0]&&s.morning[1]<s.sunrise);
    assert.ok(s.sunset<s.evening[0]&&s.evening[1]<s.dark&&s.dark<s.tomorrow);
    assert.ok(s.solar[0][0]<s.sunVisible&&s.moonVisible>s.moonrise);
  }
});
test('A thin crescent has no window, full moon has separate warm and silver light',()=>{
  const crescent=skyFor('2026-12-10'), bright=skyFor('2026-12-25');
  assert.equal(crescent.silver.length+crescent.lunarGold.length,0);
  assert.ok(bright.lunarGold[0][0]<bright.moonrise);
  assert.ok(bright.lunarGold[0][1]<=bright.silver[0][0]);
  assert.ok(bright.silver[0][1]>midnight('2026-12-26'));
  assert.equal(bright.moonless.length,1);
  assert.ok(bright.nightRise===bright.moonrise || Math.abs(bright.nightRise-bright.moonrise)<minute);
});
test('Twilight can exclude, preserve, or shorten a low Moon window at Feilaisi',()=>{
  assert.equal(lunarGoldSunLimit,-12);
  assert.equal(silverSunLimit,-10);
  const early=skyFor('2026-12-24'), late=skyFor('2026-12-25'), partial=skyFor('2027-02-21');
  const times=(s,k)=>s[k].map(w=>w.map(t=>clock(t,s.date)));
  assert.equal(early.goldBeforeDusk,true);
  assert.equal(clock(early.goldDusk),'19:29');
  assert.deepEqual(early.lunarGold,[]);
  assert.deepEqual(times(early,'silver'),[['19:20','次日 04:59']]);
  assert.deepEqual(times(late,'lunarGold'),[['19:56','20:27']]);
  assert.deepEqual(times(partial,'lunarGold'),[['20:10','20:14']]);
  assert.equal(partial.lunarGold[0][0],partial.goldDusk);
  const d='2026-12-28', silverDawn=Astronomy.SearchAltitude('Sun',site,1,new Date(midnight(d)+day),1.01,-10);
  assert.equal(skyFor(d).silver.at(-1)[1],silverDawn.date.getTime());
});
test('Next Moon windows use the observing date even with no weather or an existing window',()=>{
  const after=d=>Object.assign({},...nextMoonWindows(d));
  const first=after('2026-12-10');
  assert.equal(first.lunarGold.date,'2026-12-25');
  assert.equal(first.silver.date,'2026-12-17');
  const on=after(first.lunarGold.date);
  assert.equal(on.lunarGold.date,'2026-12-26');
  const beyond=after('2026-12-29');
  assert.equal(beyond.lunarGold.date,'2027-01-23');
  assert.deepEqual(beyond.lunarGold.window,skyFor('2027-01-23').lunarGold[0]);
  assert.equal(beyond.silver.date,'2026-12-30');
  assert.equal(localDate(beyond.silver.window[0]),'2026-12-31');
});
test('Next Moon search ends cleanly at the search and picker boundaries',()=>{
  const empty=()=>({lunarGold:[],silver:[]});
  assert.equal([...nextMoonWindows('2026-12-07',empty)].length,moonSearchNights);
  assert.equal([...nextMoonWindows('2099-12-30',empty)].length,1);
  assert.equal([...nextMoonWindows('2099-12-31',empty)].length,0);
});
test('Both seasons generate chronologically valid events, including a day with no Moon rise',()=>{
  let none=false;
  for(let i=0;i<40;i++){
    const s=skyFor(shift('2027-06-01',i));
    if(s.moonrise===null){none=true;assert.equal(s.moonVisible,null)}
    for(const [a,b] of [...s.solar,...s.silver,...s.lunarGold,...s.moonless])assert.ok(a<b);
    for(const [k,limit] of Object.entries({lunarGold:lunarGoldSunLimit,silver:silverSunLimit}))for(const [a,b] of s[k])for(const instant of [a,(a+b)/2,b]){
      const t=new Date(instant), eq=Astronomy.Equator('Sun',t,site,true,true);
      assert.ok(Astronomy.Horizon(t,site,eq.ra,eq.dec).altitude<=limit+0.001);
    }
  }
  assert.ok(none);
});
test('Ensemble votes, true zero and unavailable members stay distinct',()=>{
  for(const name of Object.keys(models)){
    const N=models[name][1],locs=[[28.44,98.68],[28.44,98.88],[28.66,99.13],[28.44,99.2],[28.21,99.13]];
    const rows=locs.map(([latitude,longitude])=>{
      const hourly={time:[0,3600]};
      for(let i=0;i<N;i++){
        const k=i?'_member'+String(i).padStart(2,'0'):'';
        for(const v of ['cloud_cover','precipitation','relative_humidity_500hPa','relative_humidity_600hPa'])hourly[v+k]=[0,0];
      }
      return {latitude,longitude,hourly};
    });
    const data=prepare(rows,name),dir={alt:1,az:116};
    const value=()=>evaluate(data,1800000,dir);
    assert.equal(value().valid,N);assert.equal(value().pct,100);
    rows[0].hourly.precipitation[1]=0.3;assert.equal(value().good,N-1);
    for(const member of data.stations[4])member[0][0]=member[0][1]=91;
    assert.equal(value().pct,0);
    for(const member of data.stations[0])member[2][1]=null;
    assert.equal(value(),null);assert.equal(evaluate(data,4000000,dir),null);
  }
});
