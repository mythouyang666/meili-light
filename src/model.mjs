import {viewpoints,defaultSite,summit} from '../public/viewpoints.mjs';
import { day, hour, minute, localDate, lightDirection, skyFor, lunarGoldSunLimit, silverSunLimit } from '../public/sky.mjs';
export const models = { EC: ['ecmwf_ifs025', 51, 16], GFS: ['gfs_seamless', 31, 35] };
// Peak, observation deck, then ~50 km up-light at azimuths 60°, 90°, 120°.
const lightPoints=[[28.6625,99.128],[28.438,99.196],[28.213,99.127]];
function ensemblePoints(siteIds){
  return [[+summit.lat.toFixed(5),+summit.lon.toFixed(5)],...siteIds.map(id=>[viewpoints[id].lat,viewpoints[id].lon]),...lightPoints];
}
export function modelUrl(name,siteIds=[defaultSite]) {
  const points=ensemblePoints(siteIds);
  const [model, , days] = models[name];
  return 'https://ensemble-api.open-meteo.com/v1/ensemble?' + new URLSearchParams({
    latitude: points.map(p=>p[0]).join(','), longitude: points.map(p=>p[1]).join(','),
    hourly: 'cloud_cover,precipitation,relative_humidity_500hPa,relative_humidity_600hPa',
    models: model, forecast_days: days, timezone: 'Asia/Shanghai', cell_selection: 'nearest',timeformat:'unixtime'
  });
}
export function prepare(rows,name,siteId=defaultSite,siteIds=[siteId]) {
  const points=ensemblePoints(siteIds);
  if(!Array.isArray(rows) || rows.length!==points.length) throw Error('缺少采样点');
  const times=rows[0].hourly.time;
  const stations=rows.map((r,i)=>{
    if(Math.abs(r.latitude-points[i][0])>0.4 || Math.abs(r.longitude-points[i][1])>0.4 ||
      r.hourly.time.length!==times.length || times.some((t,j)=>r.hourly.time[j]!==t || (j && t-times[j-1]!==3600)))
      throw Error('采样点或时次不匹配');
    return Array.from({length:models[name][1]},(_,n)=>{
      const suffix=n?'_member'+String(n).padStart(2,'0'):'';
      return ['cloud_cover','precipitation','relative_humidity_500hPa','relative_humidity_600hPa'].map(key=>r.hourly[key+suffix]);
    });
  });
  if(!siteIds.includes(siteId))throw Error('缺少观景台');
  return {stations:[stations[0],stations[1+siteIds.indexOf(siteId)],...stations.slice(1+siteIds.length)], start:times[0]*1000, name};
}

function value(series,index) {
  const i=Math.floor(index),f=index-i,a=series?.[i],b=series?.[Math.ceil(index)];
  if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<0||a>100||b>100)return null;
  return a+(b-a)*f;
}
function rain(series,index){
  const v=series?.[Math.ceil(index)];
  return Number.isFinite(v)&&v>=0 ? v : null;
}
export function evaluate(data,time,direction) {
  if(!data)return null;
  const {stations,start}=data, h=(time-start)/hour;
  const far=direction.alt < 12;
  const source=direction.az<75?2:direction.az>105?4:3;
  let valid=0,good=0,cloud=0,rh=0,blocked=0,wet=0;
  for(let n=0;n<stations[0].length;n++){
    const top=stations[0][n], deck=stations[1][n], east=stations[source][n];
    const a=value(top[0],h), b=value(deck[0],h);
    const summit=value(top[2],h), line=value(deck[3],h);
    const p=rain(top[1],h), q=rain(deck[1],h);
    const path=far?value(east[0],h):0;
    if([a,b,summit,line,p,q,path].includes(null))continue;
    valid++;cloud+=a;rh+=summit;
    const rainy=Math.max(p,q)>=0.2;
    if(rainy)wet++;
    if(path>60)blocked++;
    if(a<=60 && b<=75 && summit<88 && line<90 && !rainy && path<=60)good++;
  }
  if(valid<Math.ceil(stations[0].length*0.8))return null;
  const mean=x=>Math.round(x/valid);
  return {valid, good, pct:Math.round(100*good/valid), cloud:mean(cloud),rh:mean(rh),wet:mean(wet*100),blocked:far?mean(blocked*100):null};
}
function forecastWindow(kind,windows,inputs) {
  if(!windows.length)return null;
  const samples=[];
  for (const [a,b] of windows) {
    const width=b-a, count=Math.ceil(width/(kind==='silver'?20:5)/minute);
    for (let i=0;i<count;i++){
      const t=Math.round(a+(i+0.5)*width/count);
      const direction=lightDirection(kind,t);
      const EC=evaluate(inputs.EC,t,direction),GFS=evaluate(inputs.GFS,t,direction);
      const values=[EC,GFS].filter(Boolean);
      if(!values.length)continue;
      const pct=Math.round(values.reduce((sum,x)=>sum+x.good/x.valid,0)*100/values.length);
      samples.push({time:t,EC,GFS,pct,alt:+direction.alt.toFixed(1),az:Math.round(direction.az)});
    }
  }
  if(!samples.length)return null;
  // Choose a real instant, using both models where available. Break ties toward
  // first warm light or a better elevated moon, never maximise each model alone.
  const both=samples.filter(s=>s.EC&&s.GFS);
  const pool=both.length?both:samples;
  const rank=s=>s.pct-(kind==='silver'?Math.max(0,20-s.alt):Math.abs(s.alt-0.5))/100;
  const best=pool.reduce((a,b)=>rank(a)>=rank(b)?a:b);
  return {...best,series:samples.map(s=>[s.time,s.pct,s.EC?.pct??null,s.GFS?.pct??null])};
}
export function forecastForNight(sky,inputs){
  return Object.fromEntries(['solar','lunarGold','silver'].map(kind=>[kind,forecastWindow(kind,sky[kind],inputs)]));
}
export function predict(inputs,now=Date.now(),siteId=defaultSite){
  const days={};
  for(let n=0;n<35;n++){
    const date=localDate(now+n*day),sky=skyFor(date,siteId);
    days[date]=forecastForNight(sky,inputs);
  }
  return {siteId,generated:new Date(now).toISOString(),models:Object.keys(inputs),lunarGoldSunLimit,silverSunLimit,days};
}
