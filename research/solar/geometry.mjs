import Astronomy from '../../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {skyFor,peak,lightDirection}=await import('../../public/sky.mjs');
for(const date of process.argv.slice(2)){
  const s=skyFor(date);
  const centre=Astronomy.SearchAltitude('Sun',peak,1,new Date(s.dawn),0.5,0.25).date.getTime();
  const direction=lightDirection('solar',centre);
  console.log(JSON.stringify({date,centre,az:direction.az,lit:s.solar.some(([a,b])=>a<=centre && centre<b)}));
}
