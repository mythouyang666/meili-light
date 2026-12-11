import { writeFile, readFile, rename } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import Astronomy from '../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const { models,modelUrl,prepare,predict }=await import('../src/model.mjs');
const {requestSolar,solarDates}=await import('../src/solar.mjs');
const now=Date.now();
const sunlight=requestSolar(solarDates(now),now);
const inputs={};
for (const name of Object.keys(models)){
  for(let attempt=1;attempt<=3;attempt++){
    try{
      const input=process.env.MEILI_FIXTURES;
      let raw;
      if(input) raw=JSON.parse(await readFile(input+'/'+name+'.json','utf8'));
      else {
        const response=await fetch(modelUrl(name),{signal:AbortSignal.timeout(50000)});
        if(!response.ok)throw Error(response.status+' '+(await response.text()).slice(0,160));
        raw=await response.json();
      }
      inputs[name]=prepare(raw,name);
      console.log(name, raw.map(r=>[r.latitude,r.longitude]), 'hours',raw[0].hourly.time.length);
      break;
    }catch(error){
      console.warn(name,error.message);
      if(attempt<3)await pause(attempt*4000);
    }
  }
}
if(!Object.keys(inputs).length)throw Error('No ensembles returned');
let data=predict(inputs);
for(const name of Object.keys(inputs)){
  const dates=Object.keys(data.days).filter(d=>data.days[d].solar?.[name]);
  console.log(name,dates.length,'mornings through',dates.at(-1));
  if(!dates.length){
    console.warn('Skipping model without valid forecast windows:',name);
    delete inputs[name];
  }
}
if(!Object.keys(inputs).length)throw Error('No valid forecast windows in either model');
if(data.models.length!==Object.keys(inputs).length)data=predict(inputs);
data.solarForecasts=await sunlight;
if(!Object.keys(data.solarForecasts).length)throw Error('No complete EC and ICON sunrise run; keeping last deployment');
console.log('EC/ICON sunrise dates:',Object.keys(data.solarForecasts).sort());
const encoded=JSON.stringify(data);
for(const [name,body] of [['forecast.json',encoded],['forecast.local.js','globalThis.meiliLocalForecast='+encoded+';']]){
  await writeFile('public/'+name+'.tmp',body);
  await rename('public/'+name+'.tmp','public/'+name);
}
