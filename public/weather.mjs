import {hour, localDate, shift, skyFor, lunarGoldSunLimit, silverSunLimit} from './sky.mjs';
import {models, modelUrl, prepare, forecastForNight} from '../src/model.mjs';

import {solarMethod,requestSolar,solarDates} from '../src/solar.mjs';

export const freshFor=12*hour, usableFor=36*hour;
const storageKey='meili.ensemble.snapshot.v4';
const hasProbabilities=days=>Object.values(days).some(night=>night && Object.values(night).some(x=>x && Number.isFinite(x.pct)));

function checkedWindow(item){
  if(!item||!Number.isFinite(item.time)||!Number.isFinite(item.pct)||item.pct<0||item.pct>100)return null;
  if(!Array.isArray(item.series)||!item.series.length||!item.series.every(row=>Array.isArray(row)&&row.length===4))return null;
  const hasModel=[item.EC,item.GFS].some(m=>m && Number.isFinite(m.pct)&&Number.isInteger(m.valid)&&m.valid>0);
  return hasModel?item:null;
}
export function checkedSnapshot(json,now=Date.now()){
  const stamp=Date.parse(json?.generated), age=now-stamp;
  if(!Number.isFinite(stamp)||age < -5*60000||age>usableFor||!json.days||!Array.isArray(json.models))return null;
  const days={};
  for(const [date,entry] of Object.entries(json.days)){
    if(!/^20\d\d-\d\d-\d\d$/.test(date)||!entry)continue;
    days[date]={solar:checkedWindow(entry.solar),
      lunarGold:json.lunarGoldSunLimit===lunarGoldSunLimit?checkedWindow(entry.lunarGold):null,
      silver:json.silverSunLimit===silverSunLimit?checkedWindow(entry.silver):null};
  }
  const solarForecasts={};
  for(const [date,f] of Object.entries(json.solarForecasts||{})){
    const run=Date.parse(f?.runUTC+'Z');
    if(!days[date]||f?.date!==date||f?.method!==solarMethod||!Number.isFinite(run)||run>now||
       !Number.isFinite(f.time)||localDate(f.time)!==date||f.time<run||f.time-run>7*24*hour||
       !Number.isInteger(f.pct)||f.pct<1||f.pct>99||!Number.isFinite(f.az)||
       !Number.isFinite(f.visibilityM)||f.visibilityM<0||!Number.isInteger(f.sightlinePenalty)||
       ![f.EC,f.ICON].every(m=>m&&[m.low,m.mid,m.high].every(p=>Number.isFinite(p)&&p>=0&&p<=100)))continue;
    solarForecasts[date]={...f,referenceRun:f.runUTC===shift(date,-1)+'T00:00'};
  }
  return hasProbabilities(days)||Object.keys(solarForecasts).length?{...json,days,solarForecasts}:null;
}
export function cachedSnapshot(){
  try{return checkedSnapshot(JSON.parse(localStorage.getItem(storageKey)))}catch{return null}
}
export function rememberSnapshot(json){
  try{localStorage.setItem(storageKey,JSON.stringify(json))}catch{/* Storage can be disabled. */}
}
async function fetchJson(url,timeout){
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),timeout);
  try{
    const response=await fetch(url,{signal:ctl.signal,cache:'no-cache'});
    if(!response.ok)throw Error('HTTP '+response.status);
    return await response.json();
  }finally{clearTimeout(timer)}
}
export async function publishedSnapshot(){
  if(location.protocol==='file:')return checkedSnapshot(globalThis.meiliLocalForecast);
  return checkedSnapshot(await fetchJson('forecast.json',10000));
}
export async function liveSnapshot(){
  const sources=await Promise.allSettled(Object.keys(models).map(async name=>{
    const rows=await fetchJson(modelUrl(name),45000);
    return [name,prepare(rows,name)];
  }));
  const inputs=Object.fromEntries(sources.filter(x=>x.status==='fulfilled').map(x=>x.value));
  if(!Object.keys(inputs).length){
    const now=Date.now(),solarForecasts=await requestSolar(solarDates(now),now);
    if(!Object.keys(solarForecasts).length)throw Error('暂无可用气象预报');
    const days=Object.fromEntries(Object.keys(solarForecasts).map(d=>[d,{solar:null,lunarGold:null,silver:null}]));
    return {generated:new Date(now).toISOString(),models:[],days,lunarGoldSunLimit,silverSunLimit,source:'direct',solarForecasts};
  }
  const now=Date.now(),days={};
  const first=localDate(now);
  for(let i=0;i<35;i++){
    const date=shift(first,i);
    days[date]=forecastForNight(skyFor(date),inputs);
    if(i%2===0)await new Promise(r=>setTimeout(r,0));
  }
  const available=Object.keys(inputs).filter(name=>Object.values(days).some(n=>n.solar?.[name]));
  if(!available.length)throw Error('没有有效集合成员');
  return {generated:new Date(now).toISOString(),models:available,days,lunarGoldSunLimit,silverSunLimit,source:'direct'};
}
