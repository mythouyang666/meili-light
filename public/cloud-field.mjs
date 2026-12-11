// Scalar cloud cover over an unfolded route. Columns are ordered from the
// observation deck to the summit, then from the summit toward the rising Sun.
import {rayKm,sectionFractions} from '../src/cloud-profile.mjs';

export const cloudScale=[
  [0,[17,37,58]],[15,[24,56,86]],[35,[40,100,136]],[55,[79,151,178]],
  [75,[158,203,213]],[90,[215,232,234]],[100,[251,251,244]]
];
const colors=Array.from({length:101},(_,c)=>{
  let i=1;
  while(cloudScale[i][0]<c)i++;
  const [lo,a]=cloudScale[i-1],[hi,b]=cloudScale[i];
  return a.map((v,j)=>Math.round(v+(b[j]-v)*(c-lo)/(hi-lo)));
});
const valid=row=>Array.isArray(row)&&Number.isFinite(row[0])&&Number.isFinite(row[1])&&row[1]>=0&&row[1]<=100;
export function levelCover(p,z){
  if(!p)return null;
  for(let i=0;i<p.length;i++){
    if(!valid(p[i]))continue;
    const [h,c]=p[i];
    if(z===h)return c;
    if(i===0||!valid(p[i-1]))continue;
    const [h0,c0]=p[i-1];
    if(z>h0&&z<h&&h-h0<=3000)return c0+(c-c0)*(z-h0)/(h-h0);
  }
  return null;
}
export function cloudStations(v,split){
  const sight=sectionFractions.map((t,i)=>({t:split*t,profile:v?.section?.[i]}));
  return [...sight,...rayKm.map((km,i)=>({t:split+(1-split)*km/rayKm.at(-1),profile:v?.rayProfiles?.[i]}))];
}
function bracket(stations,t){
  let i=1;
  while(i<stations.length-1&&t>stations[i].t)i++;
  return [i,(t-stations[i-1].t)/(stations[i].t-stations[i-1].t)];
}
function mix(a,b,w){
  if(w<1e-8)return a;
  if(w>1-1e-8)return b;
  return a===null||b===null?null:a+(b-a)*w;
}
export function fieldCover(stations,t,z){
  if(t<0||t>1)return null;
  const [i,w]=bracket(stations,t);
  return mix(levelCover(stations[i-1].profile,z),levelCover(stations[i].profile,z),w);
}
export const floor=1500,ceiling=18000;
// The same interpolation drives the chart and the numerical readout. Blank
// pixels expose the SVG hatch under the image, including gaps in one column.
export function cloudPixels(stations,width,height){
  const columns=stations.map(s=>Array.from({length:height},(_,j)=>levelCover(s.profile,ceiling-j*(ceiling-floor)/(height-1))));
  const pixels=new Uint8ClampedArray(width*height*4);
  for(let x=0;x<width;x++){
    const [i,w]=bracket(stations,x/(width-1));
    let prev=null;
    for(let j=0;j<height;j++){
      const c=mix(columns[i-1][j],columns[i][j],w);
      if(c!==null){
        let color=colors[Math.round(c)];
        // Scan down from the sky. Mark only boundaries bracketed by valid air.
        if(prev!==null&&prev<65&&c>=65)color=[184,157,255];
        if(prev!==null&&prev>=65&&c<65&&x%9<6)color=[76,231,192];
        const pos=4*(j*width+x);
        pixels[pos]=color[0];pixels[pos+1]=color[1];pixels[pos+2]=color[2];pixels[pos+3]=255;
      }
      prev=c;
    }
  }
  return pixels;
}
const bitmaps=new WeakMap();
export function cloudBitmap(v,stations,compact){
  if(!v||typeof document==='undefined')return '';
  const key=compact?'mobile':'desktop',cache=bitmaps.get(v)||{};
  if(cache[key])return cache[key];
  const canvas=document.createElement('canvas');
  canvas.width=compact?480:850;canvas.height=compact?370:395;
  const ctx=canvas.getContext('2d');
  if(!ctx)return '';
  const frame=ctx.createImageData(canvas.width,canvas.height);
  frame.data.set(cloudPixels(stations,canvas.width,canvas.height));
  ctx.putImageData(frame,0,0);
  cache[key]=canvas.toDataURL('image/png');bitmaps.set(v,cache);
  return cache[key];
}
