import { writeFile,readFile,rename } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
import {viewpoints,snapshotBase} from '../public/viewpoints.mjs';
globalThis.Astronomy=Astronomy;
const {models,modelUrl,prepare,predict}=await import('../src/model.mjs');
const {requestSolarForSites,solarDates}=await import('../src/solar.mjs');
const now=Date.now(),ids=Object.keys(viewpoints);
const sunlight=requestSolarForSites(solarDates(now),ids,now);
const inputs=Object.fromEntries(ids.map(id=>[id,{}]));
for(const name of Object.keys(models)){
  for(let attempt=1;attempt<=3;attempt++){
    try{
      let rows;
      if(process.env.MEILI_FIXTURES)rows=JSON.parse(await readFile(process.env.MEILI_FIXTURES+'/'+name+'.json','utf8'));
      else{
        const response=await fetch(modelUrl(name,ids),{signal:AbortSignal.timeout(50000)});
        if(!response.ok)throw Error('HTTP '+response.status);
        rows=await response.json();
      }
      for(const id of ids)inputs[id][name]=prepare(rows,name,id,ids);
      break;
    }catch(error){
      console.warn(name,error.message);
      if(attempt<3)await pause(attempt*4000);
    }
  }
}
const solar=await sunlight,files=[];
const {addCloudProfiles}=await import('../src/cloud-profile.mjs');
await addCloudProfiles(solar).catch(e=>console.warn('专业模式剖面未完成',e.message));
for(const id of ids){
  const sources=inputs[id];
  if(!Object.keys(sources).length)throw Error(id+' has no ensemble data');
  let data=predict(sources,now,id);
  for(const name of Object.keys(sources)){
    if(!Object.values(data.days).some(d=>d.solar?.[name]))delete sources[name];
  }
  if(!Object.keys(sources).length)throw Error(id+' has no valid ensemble windows');
  if(data.models.length!==Object.keys(sources).length)data=predict(sources,now,id);
  data.solarForecasts=solar[id];
  if(!Object.keys(solar[id]).length)throw Error(id+' has no complete EC and ICON sunrise run');
  const encoded=JSON.stringify(data),stem='public/'+snapshotBase(id);
  files.push([stem+'.json',encoded],[stem+'.local.js','globalThis.meiliLocalForecasts??={};globalThis.meiliLocalForecasts["'+id+'"]='+encoded+';']);
  console.log(id,data.models,Object.keys(solar[id]).sort());
}
for(const [name,body] of files)await writeFile(name+'.tmp',body);
for(const [name] of files)await rename(name+'.tmp',name);
