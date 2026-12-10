// Sample Mapzen/Skadi 1 arc-second elevation tiles. Input directory contains
// N27E098 ... N29E100.hgt.gz from elevation-tiles-prod/skadi/{Nlat}/.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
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
const site=[28.4412,98.87618],peak=[28.438631,98.684911];
const ground=elevation(...site);
const result={ground,peak:skyline(...peak,6740,150000),site:skyline(...site,ground+2,55000)};
console.log(ground,elevation(...peak),[59,68,90,116,122].map(az=>[az,result.peak[az*2],result.site[az*2]]));
writeFileSync('public/horizon.mjs','export default '+JSON.stringify(result)+';\n');
