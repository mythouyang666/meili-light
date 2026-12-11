// The reference calibration is from Feilaisi. Each deck supplies its own sightline. The frozen coefficients and held-out audit
// are in research/solar. The node parity check compares this implementation to every run.
import {viewpoints,defaultSite,summit} from '../public/viewpoints.mjs';
import calibration from '../research/solar/calibration.json' with {type:'json'};
import {skyFor,peak,lightDirection,hour,day,localDate,shift} from '../public/sky.mjs';
const EC='ecmwf_ifs', ICON='icon_global';
const fields=['cloud_cover_low','cloud_cover_mid','cloud_cover_high','visibility','precipitation','surface_pressure','wind_speed_700hPa','wind_direction_700hPa','wind_speed_600hPa','wind_direction_600hPa'];
const radians=Math.PI/180, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export const solarMethod='feilaisi-ec-icon-v2';
export function solarGeometry(date,siteId=defaultSite){
  const sky=skyFor(date,siteId);
  const t=globalThis.Astronomy.SearchAltitude('Sun',peak,1,new Date(sky.dawn),.5,.25).date.getTime();
  return {date,siteId,centre:t,az:lightDirection('solar',t).az,lit:sky.solar.some(([a,b])=>a<=t&&t<b)};
}
function point(name,bearing,distance){
  const a=summit.lat*radians, b=summit.lon*radians, c=bearing*radians,d=distance/6371;
  const lat=Math.asin(Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(c));
  const lon=b+Math.atan2(Math.sin(c)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(lat));
  return {name,lat:+(lat/radians).toFixed(4),lon:+(lon/radians).toFixed(4)};
}
export function solarLayout(az,siteId=defaultSite){
  const deck=viewpoints[siteId];
  const rows=[{name:'peak',lat:summit.lat,lon:summit.lon},{name:'deck',lat:deck.lat,lon:deck.lon}];
  // Keep the original 20 km quadrature used for the Feilaisi calibration.
  const length=siteId===defaultSite?20:deck.distanceKm;
  const bearing=siteId===defaultSite?89:deck.fromPeak;
  for(const d of [5,10,15,20])for(const delta of [-24,0,24])rows.push(point('near'+d+'_'+delta,bearing+delta,d*length/20));
  for(const angle of [0,180,270])rows.push(point('ring'+angle,angle,18));
  for(const d of [45,95,146,210,275,330,382])rows.push(point('path'+d,az,d));
  return rows;
}
function reach(altitude,top){
  const r=8500,h=6.740,a=altitude*radians,vertical=(r+h)*Math.sin(a);
  const t=-vertical+Math.sqrt(vertical**2+(top-h)*(2*r+top+h));
  return r*Math.atan2(t*Math.cos(a),r+h+t*Math.sin(a));
}
const reaches=[8,10,12,14].flatMap(top=>[-.5,.25,1].map(alt=>reach(alt,top)));
export function interpolate(row,key,t){
  const stamps=row.hourly.time,arr=row.hourly[key],x=(t-stamps[0])/3600,i=Math.floor(x),j=Math.ceil(x);
  if(i<0||j>=stamps.length||!Number.isFinite(arr?.[j]))return null;
  if(key.startsWith('precipitation_'))return arr[j];
  if(!Number.isFinite(arr[i]))return null;
  return arr[i]+(arr[j]-arr[i])*(x-i);
}
export function inferSolar(sky,run,samples){
  if(!sky.lit)return null;
  const rows=Object.fromEntries(samples.map(r=>[r.name,r]));
  const names=Object.keys(rows),near=names.filter(n=>n.startsWith('near')),path=names.filter(n=>n.startsWith('path'));
  const ring=['ring0','ring180','ring270','deck','peak'];
  const t=sky.centre/1000;
  function value(name,field,model,dt=0){
    return interpolate(rows[name],field+'_'+model,t+dt*3600);
  }
  function need(v){if(!Number.isFinite(v))throw Error('缺少日出时段分层资料');return v}
  function byModel(model){
    const v=(n,k,d=0)=>need(value(n,k,model,d));
    const weights=near.map(n=>+n.slice(4).split('_')[0]<=10?1.2:n.startsWith('near15')?1:.8);
    const low=d=>near.reduce((sum,n,i)=>sum+weights[i]*v(n,'cloud_cover_low',d),0)/(weights.reduce((a,b)=>a+b));
    const mid=d=>(v('peak','cloud_cover_mid',d)+mean(ring.map(n=>v(n,'cloud_cover_mid',d))))/2;
    const high=d=>{
      const cover=path.map(n=>[+n.slice(4),v(n,'cloud_cover_high',d)]);
      return mean(reaches.map(limit=>{
        const included=cover.filter(([km])=>km<=limit).map(([,x])=>x);
        included.push(v('peak','cloud_cover_high',d),v('deck','cloud_cover_high',d));
        return .6*Math.max(...included)+.4*mean(included);
      }));
    };
    const [l2,l1,l0]=[-2,-1,0].map(low),[m2,m1,m0,mp]=[-2,-1,0,1].map(mid),h0=high(0);
    const falling=clamp((m2-m0)/20)*clamp((m1-m0)/20);
    const acceleration=m0<m1?clamp(-(m0-2*m1+m2)/25):0;
    const sustained=clamp((l2-l1)/15)*clamp((l1-l0)/15);
    const shear=[];
    if(model===ICON)for(const n of ['peak','deck',...near,...ring.slice(0,3)]){
      const pressure=value(n,'surface_pressure',model);
      if(!Number.isFinite(pressure)||pressure<700)continue;
      const vectors=[];
      for(const lev of [700,600]){
        const speed=value(n,'wind_speed_'+lev+'hPa',model),dir=value(n,'wind_direction_'+lev+'hPa',model);
        if(!Number.isFinite(speed)||!Number.isFinite(dir))break;
        vectors.push([speed*Math.sin(dir*radians),speed*Math.cos(dir*radians)]);
      }
      if(vectors.length===2)shear.push(Math.hypot(vectors[0][0]-vectors[1][0],vectors[0][1]-vectors[1][1]));
    }
    const trend=clamp(.5+.35*clamp((mp-m0)/40)-.2*falling-.15*acceleration-.15*clamp((high(-2)-h0)/50)-.1*(shear.length?clamp(mean(shear)/10):0)*falling);
    const rain=mean(['deck','peak'].map(n=>v(n,'precipitation')));
    const features=[clamp(.5+(m0-60)/70),clamp(.5+(h0-50)/70),clamp((.65*l0+.35*Math.max(l0,v('deck','cloud_cover_low'))-10*sustained)/100),clamp(rain/.4),clamp((l1-l0-Math.max(0,l2-l1)-10)/50)*clamp(l1/60),trend];
    const lowAt=distance=>Math.round(mean(near.filter(n=>n.startsWith('near'+distance+'_')).map(n=>v(n,'cloud_cover_low'))));
    const spatial={
      rain:Math.max(v('deck','precipitation'),v('peak','precipitation')),deck:Math.round(v('deck','cloud_cover_low')),middle:lowAt(10),nearPeak:lowAt(5),
      peakLow:value('peak','cloud_cover_low',model),peakMid:Math.round(v('peak','cloud_cover_mid')),
      rayHigh:[...path].sort((a,b)=>Number(a.slice(4))-Number(b.slice(4))).map(n=>Math.round(v(n,'cloud_cover_high')))
    };
    return {features,spatial,mid:Math.round(m0),high:Math.round(h0),low:Math.round(l0)};
  }
  const ec=byModel(EC),icon=byModel(ICON);
  const x=ec.features.map((v,i)=>.6*v+.4*icon.features[i]);
  const vis=need(value('deck','visibility',EC));
  const nearVis=near.map(n=>value(n,'visibility',EC)).filter(Number.isFinite);
  if(!nearVis.length)throw Error('缺少近场能见度');
  const siteId=sky.siteId??defaultSite;
  const sightlineM=siteId===defaultSite?18700:viewpoints[siteId].distanceKm*1000;
  x.splice(3,0,.7*clamp(1-vis/sightlineM)+.3*clamp(nearVis.filter(n=>n<5000).length/nearVis.length/.4));
  let score=x.reduce((sum,v,i)=>sum+v*calibration.coefficients[i],calibration.intercept);
  if(calibration.link==='logit')score=100/(1+Math.exp(-clamp(score,-40,40)));
  // A clear incoming ray can illuminate a peak that is hidden from the camera.
  // Require shared low cloud and cloud near summit level. Local visibility alone
  // cannot describe the sloping 18.7 km sightline or prove that the peak is hidden.
  const sharedLow=clamp((Math.min(ec.low,icon.low)-25)/50);
  const summitCloud=clamp((.6*ec.mid+.4*icon.mid-20)/50);
  const priorVis=need(value('deck','visibility',EC,-1));
  const persistentHaze=clamp(1-Math.max(priorVis,vis)/10000);
  const blocked=sharedLow*summitCloud*(.2+.8*persistentHaze);
  const unadjusted=Math.round(clamp(score,1,99));
  score=clamp(score,1,99)*(1-.75*blocked);
  const diagnostic=m=>({low:m.low,mid:m.mid,high:m.high});
  return {diagnostics:{version:1,bearing:sky.az,EC:ec.spatial,ICON:icon.spatial},method:solarMethod,siteId,date:sky.date,runUTC:run,time:sky.centre,pct:Math.round(clamp(score,1,99)),az:Math.round(sky.az),
    visibilityM:Math.round(vis),sightlinePenalty:unadjusted-Math.round(clamp(score,1,99)),referenceRun:run===shift(sky.date,-1)+'T00:00',EC:diagnostic(ec),ICON:diagnostic(icon)};
}
// Use a completed 00/12 UTC run. For a given morning, never select a later run than the one validated.
export function solarRun(date,now=Date.now()){
  const desired=Date.parse(date+'T00:00Z')-day;
  const latest=Math.floor((now-7*hour)/(12*hour))*12*hour;
  return new Date(Math.min(desired,latest)).toISOString().slice(0,16);
}
async function fetchRun(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(85000)});
  if(!response.ok)throw Error('EC/ICON HTTP '+response.status);
  return response.json();
}
export async function requestSolarForSites(dates,siteIds,now=Date.now(),getJson=fetchRun){
  const result=Object.fromEntries(siteIds.map(id=>[id,{}]));
  const geometry=siteIds.flatMap(id=>dates.map(date=>solarGeometry(date,id)));
  async function loadRun(run,skies){
    // One request per run. The peak, deck and 15 local points are shared across dates.
    const points=[],indices=new Map(),layouts=new Map();
    for(const sky of skies){
      const layout=solarLayout(sky.az,sky.siteId);layouts.set(sky,layout);
      for(const p of layout){const k=p.lat+','+p.lon;if(!indices.has(k)){indices.set(k,points.length);points.push(p)}}
    }
    const q=new URLSearchParams({latitude:points.map(p=>p.lat).join(','),longitude:points.map(p=>p.lon).join(','),
      run,models:EC+','+ICON,hourly:fields.join(','),elevation:points.map(()=>'nan').join(','),cell_selection:'nearest',wind_speed_unit:'ms',timeformat:'unixtime'});
    try{
      const data=await getJson('https://single-runs-api.open-meteo.com/v1/forecast?'+q);
      if(!Array.isArray(data)||data.length!==points.length)throw Error('采样点缺失');
      for(const sky of skies){
        try{
          const sample=layouts.get(sky).map(p=>{
            const row=data[indices.get(p.lat+','+p.lon)];
            if(!row?.hourly||Math.abs(row.latitude-p.lat)>.3||Math.abs(row.longitude-p.lon)>.3)throw Error('格点不匹配');
            return {name:p.name,hourly:row.hourly};
          });
          const f=inferSolar(sky,run,sample);if(f)result[sky.siteId][sky.date]=f;
        }catch(e){console.warn('EC/ICON',sky.date,e.message)}
      }
    }catch(e){console.warn('EC/ICON',run,e.message)}
  }
  for(let back=0;back<=2;back++){
    const groups=new Map();
    for(const sky of geometry){
      if(!sky.lit||result[sky.siteId][sky.date])continue;
      const stamp=Date.parse(solarRun(sky.date,now)+'Z')-12*hour*back;
      if(sky.centre-stamp>=6.5*day)continue;
      const run=new Date(stamp).toISOString().slice(0,16);
      const skies=groups.get(run)||[];
      skies.push(sky);groups.set(run,skies);
    }
    if(!groups.size)break;
    await Promise.all(Array.from(groups,([run,skies])=>loadRun(run,skies)));
  }
  return result;
}
export async function requestSolar(dates,now=Date.now(),getJson=fetchRun,siteId=defaultSite){
  const bySite=await requestSolarForSites(dates,[siteId],now,getJson);
  return bySite[siteId];
}
export const solarDates=now=>Array.from({length:6},(_,i)=>shift(localDate(now),i));
