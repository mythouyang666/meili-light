// Same sunrise and initialisation as the published ground forecast. The 0.25° EC
// product supplies pressure levels unavailable in the finer EC surface product.
import {solarLayout,interpolate} from './solar.mjs';
import {summit,sightPoint} from '../public/viewpoints.mjs';
import terrain from '../public/horizon.mjs';

export const rayKm=[45,95,146,210,275,330,382];
export const sectionFractions=[0,.25,.5,.75,1];
const levels=[850,800,700,600,500,400,300,250,200,150,100];
const variables=['surface_pressure',...levels.flatMap(p=>['geopotential_height_'+p+'hPa','cloud_cover_'+p+'hPa'])];
const modelIds={EC:'ecmwf_ifs025',ICON:'icon_global'};
export function rayHeight(km){
  const radius=8500000,alt=.25*Math.PI/180;
  return Math.round((radius+summit.height)*Math.cos(alt)/Math.cos(alt+km*1000/radius)-radius);
}
export function sampleHeight(profile,height){
  for(let i=1;i<profile.length;i++){
    const [z0,c0]=profile[i-1],[z1,c1]=profile[i];
    if(![z0,c0,z1,c1].every(Number.isFinite))continue;
    if(z0<=height&&height<=z1&&z1-z0<=3000)return Math.round(c0+(c1-c0)*(height-z0)/(z1-z0));
  }
  return null;
}
function column(row,model,time){
  const at=key=>interpolate(row,key+'_'+model,time/1000);
  const pressure=at('surface_pressure');
  if(!Number.isFinite(pressure))return [];
  const result=[];
  for(const p of levels){
    if(p>=pressure)continue;
    const z=at('geopotential_height_'+p+'hPa'),cloud=at('cloud_cover_'+p+'hPa');
    // Retain holes in the profile to avoid bridging a missing pressure level.
    result.push([Number.isFinite(z)?Math.round(z):null,Number.isFinite(cloud)&&cloud>=0&&cloud<=100?Math.round(cloud):null]);
  }
  return result;
}
async function readRun(url){
  const res=await fetch(url,{signal:AbortSignal.timeout(40000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  return res.json();
}
export async function addCloudProfiles(products,getJson=readRun){
  const groups=new Map();
  for(const daily of Object.values(products))for(const f of Object.values(daily)){
    if(!f.diagnostics)continue;
    if(!groups.has(f.runUTC))groups.set(f.runUTC,[]);
    groups.get(f.runUTC).push(f);
  }
  for(const [run,forecasts] of groups){
    const points=new Map(),locations=new Map();
    const key=p=>p.lat.toFixed(4)+','+p.lon.toFixed(4);
    for(const f of forecasts){
      // Use the actual sunrise bearing (before rounding for display).
      const path=solarLayout(f.diagnostics.bearing,f.siteId).filter(p=>p.name.startsWith('path'));
      const spots=[...sectionFractions.map(t=>sightPoint(f.siteId,t)),...path];
      for(const p of spots)points.set(key(p),p);
      locations.set(f,spots.map(key));
    }
    const coords=Array.from(points.values()),rows=new Map();
    const days=Math.ceil((Math.max(...forecasts.map(f=>f.time))+3600000-Date.parse(run+'Z'))/86400000);
    for(let i=0;i<coords.length;i+=16){
      const batch=coords.slice(i,i+16);
      const q=new URLSearchParams({run,models:Object.values(modelIds).join(','),latitude:batch.map(p=>p.lat).join(','),
        longitude:batch.map(p=>p.lon).join(','),hourly:variables.join(','),forecast_days:days,elevation:batch.map(()=>'nan').join(','),
        cell_selection:'nearest',timeformat:'unixtime'});
      try{
        const raw=await getJson('https://single-runs-api.open-meteo.com/v1/forecast?'+q);
        const data=Array.isArray(raw)?raw:[raw];
        if(data.length!==batch.length)throw Error('剖面坐标数不符');
        batch.forEach((p,j)=>{
          const r=data[j];
          if(r?.hourly?.time?.length && Math.abs(r.latitude-p.lat)<.3 && Math.abs(r.longitude-p.lon)<.3)rows.set(key(p),r);
        });
      }catch(e){console.warn('专业模式剖面',run,e.message)}
    }
    for(const f of forecasts){
      const ground=terrain.sites[f.siteId].ground,spatial=f.diagnostics;
      const columns={};
      for(const [name,model] of Object.entries(modelIds)){
        const profiles=locations.get(f).map(k=>rows.has(k)?column(rows.get(k),model,f.time):[]);
        const section=profiles.slice(0,sectionFractions.length),ray=profiles.slice(sectionFractions.length);
        const [deck,,mid,,peak]=section;
        columns[name]={section,rayProfiles:ray,deck:deck.filter(([h])=>h===null||h>=ground),
          peak:sampleHeight(peak,summit.height),middle:sampleHeight(mid,(ground+summit.height)/2),
          ray:ray.map((p,i)=>sampleHeight(p,rayHeight(rayKm[i])))};
      }
      spatial.vertical=columns;
    }
  }
}
