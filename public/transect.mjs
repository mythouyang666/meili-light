import {rayHeight,rayKm,sampleHeight,sectionFractions} from '../src/cloud-profile.mjs';
import {viewpoints,summit} from './viewpoints.mjs';
import terrain from './section-terrain.mjs';

import {cloudStations,cloudBitmap,cloudScale,coverBand,fieldCover,floor,ceiling} from './cloud-field.mjs';

const dense=65, sparse=35;
const round=n=>Number(n.toFixed(2));
const metres=z=>Math.round(z).toLocaleString('zh-CN')+' m';
const cloudClass=c=>c>=dense?'dense':c>sparse?'patchy':'clear';
const goodRow=r=>Array.isArray(r)&&Number.isFinite(r[0])&&Number.isFinite(r[1])&&r[1]>=0&&r[1]<=100;
const label=(x,y,str,anchor='middle')=>'<text x="'+round(x)+'" y="'+round(y)+'" text-anchor="'+anchor+'">'+str+'</text>';
const line=(x1,y1,x2,y2,style)=>'<line class="'+style+'" x1="'+round(x1)+'" y1="'+round(y1)+'" x2="'+round(x2)+'" y2="'+round(y2)+'"/>';
const path=(points,style)=>'<path class="'+style+'" d="M'+points.map(([x,y])=>round(x)+','+round(y)).join('L')+'"/>';

// Use only adjacent measured levels. Missing levels and unbracketed air stay unclassified.
export function layerBands(profile){
  const bands=[],edges=[];
  for(let i=1;i<(profile?.length??0);i++){
    const a=profile[i-1],b=profile[i];
    if(!goodRow(a)||!goodRow(b)||b[0]<=a[0]||b[0]-a[0]>3000)continue;
    const stops=[a,b];
    for(const limit of [sparse,dense]){
      if((a[1]<limit&&b[1]>=limit)||(b[1]<limit&&a[1]>=limit)){
        const z=a[0]+(b[0]-a[0])*(limit-a[1])/(b[1]-a[1]);
        stops.push([z,limit]);
        if(limit===dense)edges.push({z,side:b[1]>a[1]?'base':'top'});
      }
    }
    stops.sort((u,v)=>u[0]-v[0]);
    for(let j=1;j<stops.length;j++){
      const [lo,c1]=stops[j-1],[hi,c2]=stops[j];
      if(hi>lo)bands.push({lo,hi,kind:cloudClass((c1+c2)/2)});
    }
  }
  return {bands,edges};
}
export function sightHeight(start,t,km){
  return start+(summit.height-start)*t-(km*1000)**2*t*(1-t)/(2*8500000);
}
const offsets=[300,600,1000,1500,2000];
export function sectionScenario(f,id,model,choice,top){
  const site=viewpoints[id],ground=terrain[id][0],profiles=f?.diagnostics?.vertical?.[model]?.section||[];
  const manual=offsets.includes(Number(choice)),start=manual?ground+Number(choice):top?.[1];
  if(!Number.isFinite(start))return {start:null,text:'机位低云的上界未解析。可切换到假设视点，查看指定高度的视线是否经过山前云层。'};
  const h=t=>sightHeight(start,t,site.distanceKm);
  const ridge=terrain[id].some((z,i,arr)=>i>0&&i<arr.length-1&&z>=h(i/(arr.length-1)));
  const sample=sectionFractions.map((t,i)=>sampleHeight(profiles[i]||[],h(t)));
  const inside=sample.slice(1,-1),kmList=inside.flatMap((c,i)=>Number.isFinite(c)&&c>=dense?[(sectionFractions[i+1]*site.distanceKm).toFixed(1)]:[]);
  let text;
  if(ridge)text='地形剖面与这条视线相交，山脊可能挡住峰顶。';
  else if(kmList.length)text='山前仍有遮挡风险。距机位 '+kmList.join('、')+' km 的视线高度预计云量至少 65%。';
  else if(inside.some(c=>!Number.isFinite(c)))text='山前部分采样点在视线高度缺少资料，遮挡情况待定。';
  else if(inside.some(c=>c>sparse))text='山前视线经过局部多云区域，能否透过云隙看到主峰仍不确定。';
  else text='山前三个中间采样点在视线高度均为少云，未发现明显的沿途云幕。格点之间仍可能有局地云。';
  if(sample.at(-1)>=dense)text+=' 峰顶高度本身也有较多云。';
  if(manual)text+=!top?' 机位云顶未知，这一视点可能仍在云中。':start<top[1]?' 该视点尚未高过估计云顶区间的上界。':' 该视点已高于估计云顶区间的上界。';
  return {start,text,sample};
}

function layout(compact){
  const width=compact?366:850,height=compact?438:504;
  const left=compact?27:38,right=width-(compact?12:20),top=compact?104:106,bottom=height-52;
  const split=compact?.37:.40;
  const x=t=>left+(right-left)*t,y=z=>bottom-(bottom-top)*(z-floor)/(ceiling-floor);
  return {width,height,left,right,top,bottom,split,x,y};
}
function groundAt(id,t){
  const a=terrain[id],p=t*(a.length-1),i=Math.floor(p);
  return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(p-i);
}
// Along-axis distance is the local horizontal projection of the solar ray.
// Beyond the deck, compress the far field while retaining native ray distances on its ticks.
export function sectionAxes(site,sunAz,split){
  const known=Number.isFinite(sunAz);
  const propagation=known?(sunAz+180)%360:null;
  const signed=known?(propagation-site.bearing+540)%360-180:null;
  const angle=known?Math.abs(signed):null;
  const far=rayKm.at(-1);
  // At Meili the rising Sun is on the deck side of the peak throughout the year.
  const atDeck=site.distanceKm/(known?Math.cos(angle*Math.PI/180):1);
  const sunT=km=>km<=atDeck?1-(1-split)*km/atDeck:split*(far-km)/(far-atDeck);
  const sunKm=t=>t>=split?(1-t)*atDeck/(1-split):far-(far-atDeck)*t/split;
  return {split,atDeck,sunAz,propagation,signed,angle,sunT,sunKm,sightT:u=>split+(1-split)*u};
}
const degrees=v=>v.toFixed(1)+'°';
function compass(site,axis){
  if(axis.angle===null)return label(38,40,'当日方位待定 · 仅示几何路径','start');
  const cx=55,cy=43;
  const polar=(bearing,r)=>[cx+r*Math.sin(bearing*Math.PI/180),cy-r*Math.cos(bearing*Math.PI/180)];
  const arrow=(bearing,r,cls)=>{
    const [ex,ey]=polar(bearing,r);
    return line(cx,cy,ex,ey,cls)+'<path class="'+cls+'" transform="translate('+round(ex)+' '+round(ey)+') rotate('+round(bearing-90)+')" d="M0 0l-6 -2.7v5.4Z"/>';
  };
  const arc=[polar(site.bearing,19),polar(axis.propagation,19)].map(p=>p.map(round).join(' '));
  return '<g class="section-compass">'+label(cx,12,'北')+line(cx,cy,cx,17,'north')+
    '<path class="angle-arc" d="M'+arc[0]+' A19 19 0 0 '+(axis.signed>=0?1:0)+' '+arc[1]+'"/>'+
    arrow(site.bearing,35,'view-bearing')+arrow(axis.propagation,32,'light-bearing')+
    label(98,23,'水平夹角 '+degrees(axis.angle)+'（俯视）','start')+
    label(98,44,'观景 '+degrees(site.bearing)+'　阳光传播 '+degrees(axis.propagation),'start')+
    label(98,64,'太阳方位 '+degrees(axis.sunAz)+' · 正北起顺时针','start')+'</g>';
}
function mergedPlot(f,id,model,start,compact,sunAz){
  const g=layout(compact),{width,height,left,right,top,bottom,split,x,y}=g;
  const deckX=x(split),peakX=right,s=viewpoints[id],z=terrain[id],v=f?.diagnostics?.vertical?.[model];
  const peak=summit.height,far=rayKm.at(-1),axis=sectionAxes(s,sunAz,split);
  const {sight,sun}=cloudStations(v);
  function image(cols,plane,x1,x2,from,to){
    const bitmap=cloudBitmap(v,cols,compact,plane,from,to);
    return bitmap?'<image class="cloud-field" data-plane="'+plane+'" x="'+round(x1)+'" y="'+top+'" width="'+round(x2-x1)+'" height="'+(bottom-top)+'" preserveAspectRatio="none" href="'+bitmap+'"/>':'';
  }
  const field=image(sun,'sun',left,deckX,1,axis.atDeck/far)+image(sight,'sight',deckX,right,0,1);
  const xSight=t=>x(axis.sightT(t)),xSun=km=>x(axis.sunT(km));
  const landscape=z.map((h,i)=>[xSight(i/(z.length-1)),y(h)]);
  const drawSight=(h,style)=>path(Array.from({length:33},(_,i)=>[xSight(i/32),y(sightHeight(h,i/32,s.distanceKm))]),style)+
    '<circle class="'+style+' origin" cx="'+round(deckX)+'" cy="'+round(y(h))+'" r="3.5"/>';
  const sunPoints=(from,to)=>Array.from({length:49},(_,i)=>{const km=from+(to-from)*i/48;return [xSun(km),y(rayHeight(km))]});
  function arrow(km){
    const xx=xSun(km),yy=y(rayHeight(km)),rotation=Math.atan2(y(rayHeight(km-1))-yy,xSun(km-1)-xx)*180/Math.PI;
    return '<path class="sun-arrow" transform="translate('+round(xx)+' '+round(yy)+') rotate('+round(rotation)+')" d="M5 0L-4 -3.4L-2 0L-4 3.4Z"/>';
  }
  const sunMarks=rayKm.map((km,i)=>{
    const c=v?.ray?.[i],h=rayHeight(km),band=coverBand(c);
    return '<circle class="ray-dot '+(band?'ray-known':'ray-unknown')+'"'+(band?' fill="'+band.color+'"':'')+' cx="'+round(xSun(km))+'" cy="'+round(y(h))+'" r="'+(compact?3.3:4)+'"><title>距主峰 '+km+' km，海拔 '+metres(h)+'，光线高度云量 '+(band?c+'%':'缺测')+'</title></circle>';
  }).join('');
  const eye=Number.isFinite(start)?start:z[0]+2;
  const front=sectionFractions.slice(1,-1).map((t,i)=>{
    const h=sightHeight(eye,t,s.distanceKm);
    return {t,h,c:sampleHeight(v?.section?.[i+1]||[],h)};
  }).filter(p=>Number.isFinite(p.c)&&p.c>=35).sort((a,b)=>b.c-a.c)[0];
  let sightLabel='';
  if(front){
    const cx=xSight(front.t),cy=y(front.h),endX=Math.max(deckX+2,Math.min(cx-6,peakX-(compact?80:87)));
    sightLabel='<g class="sight-tag">'+line(cx,cy,endX+9,cy-20,'leader')+
      '<circle cx="'+round(cx)+'" cy="'+round(cy)+'" r="3"/>'+label(endX,cy-24,'视线 '+front.c+'%','start')+'</g>';
  }
  let rayLabel='';
  const samples=rayKm.map((km,i)=>({km,c:v?.ray?.[i]})).filter(p=>Number.isFinite(p.c));
  if(samples.length){
    const best=samples.reduce((a,b)=>b.c>a.c?b:a);
    const cx=xSun(best.km),cy=y(rayHeight(best.km)),roomLeft=cx-left>65;
    rayLabel='<g class="light-tag">'+label(cx+(roomLeft?-6:5),Math.max(top+14,cy-14),'光线 '+best.c+'%',roomLeft?'end':'start')+'</g>';
  }
  const grid=[2000,4000,6000,8000,10000,12000,14000,16000,18000].map(h=>line(left,y(h),right,y(h),'grid')+label(left-4,y(h)+4,String(h/1000),'end')).join('');
  const ticks=(cx,txt)=>line(cx,bottom,cx,bottom+4,'tick')+label(cx,bottom+17,txt);
  const sightTicks=(compact?[0,.5,1]:sectionFractions).map(t=>ticks(xSight(t),t===0?'0':(t*s.distanceKm).toFixed(1))).join('');
  const solarTicks=(compact?[146,382]:[95,146,210,275,330,382]).map(k=>ticks(xSun(k),String(k))).join('');
  const cloudTag=side=>{
    let chosen;
    const cols=side==='sight'?sight.slice(1,-1):sun.slice(1);
    for(const station of cols){
      for(const row of station.profile||[]){
        if(!goodRow(row))continue;
        const [h,c]=row;
        if(c<25||h>ceiling-500||h<(side==='sight'?groundAt(id,station.t)+150:floor+250))continue;
        if(!chosen||c>chosen.c)chosen={t:station.t,h,c};
      }
    }
    if(!chosen)return '';
    const xx=side==='sight'?xSight(chosen.t):xSun(chosen.t*far),yy=y(chosen.h),toLeft=right-xx<48;
    return '<g class="cloud-tag"><circle cx="'+round(xx)+'" cy="'+round(yy)+'" r="2.8"/>'+
      label(xx+(toLeft?-5:5),yy-5,chosen.c+'%',toLeft?'end':'start')+'</g>';
  };
  const distant=sunPoints(far,axis.atDeck),local=sunPoints(axis.atDeck,0);
  return '<svg class="section-svg merged-section" viewBox="0 0 '+width+' '+height+'" tabindex="0" role="group" aria-label="'+s.name+'在左、卡瓦格博在右。晨光从左向右照向峰顶。点击读数，左右键选择采样点，上下键调整海拔。">'+
    '<defs><pattern id="section-gap" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#151e2c"/><path d="M-1,1l2,-2M0,7l7,-7M6,8l2,-2" stroke="#3a4653" stroke-width=".9"/></pattern></defs>'+
    compass(s,axis)+label(left,top-21,'海拔 km','start')+
    '<g class="route-title">'+label((left+deckX)/2,top-4,'日出侧 →')+label((deckX+right)/2,top-4,s.name+' → 主峰')+'</g>'+
    '<rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(bottom-top)+'" fill="url(#section-gap)"/>'+field+grid+
    line(deckX,top,deckX,bottom,'fold')+path([[deckX,bottom],...landscape,[peakX,bottom]],'land')+path(landscape,'ridge')+
    line(peakX,y(z.at(-1)),peakX,y(peak),'summit-stem')+drawSight(z[0]+2,'ground-line')+(Number.isFinite(start)?drawSight(start,'raised-line'):'')+
    path(distant,'sun-halo')+path(distant,'sun-line')+path(local,'sun-halo sun-projection')+path(local,'sun-line sun-projection')+sunMarks+arrow(4)+arrow(246)+
    cloudTag('sight')+cloudTag('sun')+sightLabel+rayLabel+'<circle class="summit-dot" cx="'+round(peakX)+'" cy="'+round(y(peak))+'" r="4"/>'+
    '<g class="peak-tag">'+line(peakX,y(peak)-6,peakX-3,y(peak)-36,'summit-stem')+
    label(peakX-3,y(peak)-40,'卡瓦格博','end')+label(deckX+4,y(z[0])+15,s.name,'start')+'</g>'+
    solarTicks+sightTicks+
    label((left+deckX)/2,bottom+39,'距主峰 / km')+label((deckX+right)/2,bottom+39,'距'+s.name+' / km')+
    '<g class="probe-mark" style="display:none"><circle r="5"/><path d="M-10 0h6m8 0h6M0 -10v6m0 8v6"/></g></svg>';
}

export function inspectCloud(event,f,id,{model,compact,sunAz}){
  const svg=event.target.closest?.('.merged-section');
  if(!svg)return;
  const g=layout(compact),mark=svg.querySelector('.probe-mark'),v=f?.diagnostics?.vertical?.[model];
  const s=viewpoints[id],far=rayKm.at(-1),axis=sectionAxes(s,f?.diagnostics?.bearing??sunAz,g.split);
  const {sight,sun}=cloudStations(v);
  const stops=[...rayKm.slice().reverse().map(k=>axis.sunT(k)),...sectionFractions.map(u=>axis.sightT(u))];
  let t=Number(mark.dataset.t??1),z=Number(mark.dataset.z??summit.height),onRay=false;
  if(event.type==='keydown'){
    const next=stops.find(u=>u>t+.00001),prev=stops.filter(u=>u<t-.00001).at(-1);
    switch(event.key){
      case 'ArrowLeft':t=prev??0;break;
      case 'ArrowRight':t=next??1;break;
      case 'ArrowUp':z=Math.min(ceiling,z+500);break;
      case 'ArrowDown':z=Math.max(floor,z-500);break;
      case 'Home':t=1;z=summit.height;break;
      default:return;
    }
    event.preventDefault();
  }else{
    const ctm=svg.getScreenCTM();
    if(!ctm)return;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
    if(p.x<g.left-4||p.x>g.right+4||p.y<g.top-4||p.y>g.bottom+4)return;
    t=Math.max(0,Math.min(1,(p.x-g.left)/(g.right-g.left)));
    const stop=stops.find(u=>Math.abs(g.x(u)-p.x)<3);
    if(stop!==undefined)t=stop;
    z=Math.round(Math.max(floor,Math.min(ceiling,floor+(g.bottom-p.y)*(ceiling-floor)/(g.bottom-g.top))));
    const lightZ=rayHeight(axis.sunKm(t));
    onRay=Math.abs(g.y(lightZ)-p.y)<=5;
    if(onRay)z=lightZ;
  }
  const local=t>=g.split,isPeak=Math.abs(t-1)<1e-8;
  const u=(t-g.split)/(1-g.split),rayDistance=axis.sunKm(t);
  const alongSun=!local||onRay;
  const location=isPeak?'峰顶所在位置':alongSun?(onRay?'光线上，':'日出方向，')+'距主峰 '+rayDistance.toFixed(1)+' km':
    '观景方向，距'+s.name+' '+(u*s.distanceKm).toFixed(1)+' km';
  const below=local&&!onRay&&z<(isPeak?summit.height:groundAt(id,u));
  let cover=alongSun?fieldCover(sun,rayDistance/far,z):fieldCover(sight,u,z);
  const rayIndex=rayKm.findIndex(k=>Math.abs(k-rayDistance)<.001);
  if((alongSun||isPeak)&&z===rayHeight(rayDistance)&&!Number.isFinite(cover))cover=isPeak?v?.peak:v?.ray?.[rayIndex];
  const interpolated=onRay&&!isPeak&&rayIndex<0;
  const status=below?'地形内':Number.isFinite(cover)?(interpolated?'光路插值云量 ':'云量 ')+Math.round(cover)+'%':'此高度缺资料';
  svg.parentElement.querySelector('.cloud-probe').textContent=location+' · 海拔 '+metres(z)+' · '+status;
  mark.dataset.t=t;mark.dataset.z=z;mark.style.display='';
  mark.setAttribute('transform','translate('+round(g.x(t))+' '+round(g.y(z))+')');
}

function key(sym,text){return '<span><i class="key-'+sym+'"></i>'+text+'</span>'}
function reportColumns(profiles,id,eye){
  const s=viewpoints[id],z=terrain[id];
  const rows=sectionFractions.map((t,i)=>{
    const ground=z[Math.round(t*(z.length-1))],column=profiles[i]||[];
    const edges=layerBands(column).edges.filter(e=>e.z>=ground);
    const bounds=side=>edges.filter(e=>e.side===side).map(e=>metres(Math.round(e.z/100)*100)).join('、')||'未解析';
    const cloud=Number.isFinite(eye)?sampleHeight(column,sightHeight(eye,t,s.distanceKm)):null;
    const where=i===0?'机位':i===sectionFractions.length-1?'峰顶':(t*s.distanceKm).toFixed(1)+' km';
    return '<tr><th scope="row">'+where+'</th><td>'+bounds('base')+'</td><td>'+bounds('top')+'</td><td>'+(Number.isFinite(cloud)?cloud+'%':'—')+'</td></tr>';
  });
  return '<details><summary>沿线云底、云顶与抬高视线的云量</summary><div class="pro-scroll"><table aria-label="沿线估计云层边界"><thead><tr><th>距机位</th><th>云底海拔</th><th>云顶海拔</th><th>视线云量</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div><p class="pro-note">边界海拔取整到百米。多层云可有多个边界。模式未同时解析边界两侧时标为“未解析”。</p></details>';
}
const scaleKey='<div class="scale-key" aria-label="预报云量分档色标"><div class="scale-heading"><b>预报云量</b><span class="section-legend">'+key('gap','缺资料')+'</span></div>'+
  '<div class="scale-bands">'+cloudScale.map(b=>'<span style="background:'+b.color+';color:'+b.ink+'">'+(b.min===b.max?'0%':b.min+'–'+b.max+'%')+'</span>').join('')+'</div></div>';
function lightReading(v){
  const sampled=rayKm.map((km,i)=>({km,c:v?.ray?.[i]})).filter(p=>Number.isFinite(p.c));
  if(!sampled.length)return '日出光路缺少分层云量。';
  const m=sampled.reduce((best,p)=>p.c>best.c?p:best);
  return '光路上 '+sampled.length+' 个有资料的采样点中，'+(m.c===0?'光线高度云量均为 0%。':'距主峰 '+m.km+' km 处的云量最高，为 '+m.c+'%（海拔 '+metres(rayHeight(m.km))+'）。');
}
export function sectionResult(f,id,{model='EC',choice='auto',compact=false,sunAz}={},top){
  const v=f?.diagnostics?.vertical?.[model],profiles=v?.section||[];
  const result=sectionScenario(f,id,model,choice,top);
  const origin=Number.isFinite(result.start)?(choice==='auto'?'机位低云上方参考视点':'假设视点')+' · 海拔 '+metres(result.start):'机位云顶待定';
  return '<div class="section-legend">'+key('ground','地面视线')+key('raised','抬高后视线')+key('sun','日出光路')+key('base','估计云底')+key('top','估计云顶')+'</div>'+
    scaleKey+
    mergedPlot(f,id,model,result.start,compact,f?.diagnostics?.bearing??sunAz)+
    '<p class="cloud-probe" role="status">点图查看该位置的距离、海拔和云量。</p>'+
    '<p class="section-caption">金色箭头从日出侧照向峰顶。机位以左的底色取自光路云层，机位至主峰的底色取自观景视线。金色虚线是光路在观景剖面上的投影，点选它可读实际光路方向的估计云量。</p>'+
    '<p class="section-reading" role="status"><strong>'+origin+'</strong>　'+result.text+'</p>'+
    '<p class="light-reading"><strong>阳光经过的云层</strong>　'+lightReading(v)+'</p>'+
    reportColumns(profiles,id,result.start);
}
export function sectionFigure(f,id,options,top){
  const {model='EC',choice='auto'}=options||{};
  const option=(v,text,selected)=>'<option value="'+v+'"'+(String(v)===String(selected)?' selected':'')+'>'+text+'</option>';
  return '<figure class="transect"><figcaption>观景视线与日出光路云量剖面</figcaption>'+
    '<div class="section-controls"><label>气象模式 <select id="section-model">'+['EC','ICON'].map(m=>option(m,m,model)).join('')+'</select></label>'+
    '<label>观察视点 <select id="section-eye">'+option('auto','按机位云顶估算',choice)+offsets.map(m=>option(m,'假设高出机位 '+m+' m',choice)).join('')+'</select></label></div>'+
    '<div id="section-result">'+sectionResult(f,id,options,top)+'</div>'+
    '<details><summary>如何读这张剖面图</summary><p class="pro-note">地形沿观景台至主峰的大圆线取 257 个高程点，主峰瞄准高度取 6,740 米。云量沿途取五根气压层剖面，相邻位置可能属于同一模式格点。从峰顶朝当天日出方位另取七根云量剖面。色带由相邻有效采样柱按距离和海拔线性插值，百分数标注来自采样层。云量跨过 65% 的高度标作估计云底或云顶。斜纹表示层间缺测、超出覆盖或层距过大；靠近谷底时尤其常见。</p>'+
    '<p class="pro-note">自动视点取机位低云从多云转为少云的高度区间上界。也可以手动比较不同的假设视点，文字结论只评价当前所选模式。视线通畅与主峰能否受光分别判断。俯视图的夹角按阳光传播方位与机位朝向的最小水平角计算。左段刻度为沿太阳方位到主峰的距离，右段刻度为沿观景方向到机位的距离，机位附近的水平比例放大。金色虚线使用沿观景方向的水平投影距离，虚线上的云量由光路上的预报柱插值。光线上实心圆为有资料的采样点，空心虚线圆为缺测。模型无法解析实时云顶或给出飞行高度。</p></details></figure>';
}
