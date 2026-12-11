// Sample Mapzen/Skadi 1 arc-second elevation tiles. Input directory contains
// N27E098 ... N29E100.hgt.gz from elevation-tiles-prod/skadi/{Nlat}/.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {viewpoints,summit,sightPoint} from '../public/viewpoints.mjs';
const root=process.argv[2], tiles=new Map(), rad=Math.PI/180;
const radius=6371000;
function elevation(lat,lon){
  const y=Math.floor(lat),x=Math.floor(lon);
  const id='N'+y+'E'+String(x).padStart(3,'0');
  if(!tiles.has(id)){
    const raw=gunzipSync(readFileSync(root+'/'+id+'.hgt.gz'));
    if(raw.length!==3601*3601*2)throw Error(id);
    tiles.set(id,raw);
  }
  return tiles.get(id).readInt16BE(2*(3601*Math.round(3600*(y+1-lat))+Math.round(3600*(lon-x))));
}
function skyline(lat,lon,z,limit){
  const a=lat*rad,sa=Math.sin(a),ca=Math.cos(a);
  const angles=[];
  for(let i=0;i<=360;i++){
    const b=i/2*rad;let high=-90;
    for(let m=150;m<=limit;m+=m<15000?35:m<50000?100:220){
      const d=m/radius, x=Math.asin(sa*Math.cos(d)+ca*Math.sin(d)*Math.cos(b));
      const y=lon+Math.atan2(Math.sin(b)*Math.sin(d)*ca,Math.cos(d)-sa*Math.sin(x))/rad;
      const h=elevation(x/rad,y);
      if(h<0)continue;
      high=Math.max(high,Math.atan2((radius+h)*Math.cos(d)-radius-z,(radius+h)*Math.sin(d))/rad);
    }
    angles.push(+high.toFixed(3));
  }
  return angles;
}
const section={};
for(const site of Object.values(viewpoints)){
  section[site.id]=Array.from({length:257},(_,i)=>{
    const p=sightPoint(site.id,i/256),z=elevation(p.lat,p.lon);
    if(z<0)throw Error('Missing transect terrain at '+p.lat+','+p.lon);
    return z;
  });
}
writeFileSync('public/section-terrain.mjs','export default '+JSON.stringify(section)+';\n');
if(process.argv.includes('--section-only'))process.exit(0);
const sites={};
for(const {id,lat,lon} of Object.values(viewpoints)){
  const ground=elevation(lat,lon);
  sites[id]={ground,profile:skyline(lat,lon,ground+2,55000)};
  console.log(id,ground);
}
const result={peak:skyline(summit.lat,summit.lon,summit.height,150000),sites};
writeFileSync('public/horizon.mjs','export default '+JSON.stringify(result)+';\n');
