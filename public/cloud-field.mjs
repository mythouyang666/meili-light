// Scalar cloud cover over an unfolded route. Columns are ordered from the
// observation deck to the summit, then from the summit toward the rising Sun.
import {rayKm,sectionFractions} from '../src/cloud-profile.mjs';

// Ordered by lightness as well as hue. 35% and 65% match the diagnostic thresholds.
export const cloudScale=[
  {min:0, max:0,   color:'#101b2b', ink:'#ffffff'},
  {min:1, max:15,  color:'#49316e', ink:'#ffffff'},
  {min:16,max:35,  color:'#365da8', ink:'#ffffff'},
  {min:36,max:49,  color:'#117fa9', ink:'#000000'},
  {min:50,max:64,  color:'#24a698', ink:'#07191e'},
  {min:65,max:79,  color:'#9dcc60', ink:'#101b20'},
  {min:80,max:89,  color:'#efdf76', ink:'#101b20'},
  {min:90,max:100, color:'#fff9eb', ink:'#101b20'}
];
const byPercent=Array.from({length:101},(_,c)=>cloudScale.find(b=>b.max>=c));
export const coverBand=c=>Number.isFinite(c)&&c>=0&&c<=100?byPercent[Math.round(c)]:null;
const colors=byPercent.map(b=>[1,3,5].map(i=>parseInt(b.color.slice(i,i+2),16)));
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
      const raw=mix(columns[i-1][j],columns[i][j],w);
      const c=raw===null?null:Math.round(raw);
      if(c!==null){
        let color=colors[c];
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
