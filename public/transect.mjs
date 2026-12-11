import {rayHeight,rayKm,sampleHeight,sectionFractions} from '../src/cloud-profile.mjs';
import {viewpoints,summit} from './viewpoints.mjs';
import terrain from './section-terrain.mjs';

import {cloudStations,cloudBitmap,cloudScale,fieldCover,floor,ceiling} from './cloud-field.mjs';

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
  const width=compact?366:850,height=compact?366:432;
  const left=compact?27:38,right=width-(compact?12:20),top=compact?32:34,bottom=height-52;
  const split=compact?.45:.47;
  const x=t=>left+(right-left)*t,y=z=>bottom-(bottom-top)*(z-floor)/(ceiling-floor);
  return {width,height,left,right,top,bottom,split,x,y};
}
function groundAt(id,t){
  const a=terrain[id],p=t*(a.length-1),i=Math.floor(p);
  return a[i]+(a[Math.min(i+1,a.length-1)]-a[i])*(p-i);
}
function mergedPlot(f,id,model,start,compact){
  const g=layout(compact),{width,height,left,right,top,bottom,split,x,y}=g;
  const peakX=x(split),s=viewpoints[id],z=terrain[id],v=f?.diagnostics?.vertical?.[model];
  const peak=summit.height,far=rayKm.at(-1),az=f?.diagnostics?.bearing;
  const stations=cloudStations(v,split);
  const bitmap=cloudBitmap(v,stations,compact);
  const field=bitmap?'<image class="cloud-field" x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(bottom-top)+'" preserveAspectRatio="none" href="'+bitmap+'"/>':'';
  const xSight=t=>x(t*split),xSun=km=>x(split+(1-split)*km/far);
  const landscape=z.map((h,i)=>[xSight(i/(z.length-1)),y(h)]);
  const sight=(h,style)=>path(Array.from({length:33},(_,i)=>[xSight(i/32),y(sightHeight(h,i/32,s.distanceKm))]),style)+
    '<circle class="'+style+' origin" cx="'+left+'" cy="'+round(y(h))+'" r="3.5"/>';
  const sunPoints=Array.from({length:81},(_,i)=>{const km=far*(1-i/80);return [xSun(km),y(rayHeight(km))]});
  function arrow(km){
    const xx=xSun(km),yy=y(rayHeight(km)),rotation=Math.atan2(y(rayHeight(km-1))-yy,xSun(km-1)-xx)*180/Math.PI;
    return '<path class="sun-arrow" transform="translate('+round(xx)+' '+round(yy)+') rotate('+round(rotation)+')" d="M5 0L-4 -3.4L-2 0L-4 3.4Z"/>';
  }
  const sunMarks=rayKm.map((km,i)=>{
    const c=v?.ray?.[i],h=rayHeight(km);
    return '<circle class="ray-dot '+(Number.isFinite(c)?'ray-'+cloudClass(c):'ray-unknown')+'" cx="'+round(xSun(km))+'" cy="'+round(y(h))+'" r="'+(compact?2.8:3.6)+'"><title>距主峰 '+km+' km，海拔 '+metres(h)+'，光线高度云量 '+(Number.isFinite(c)?c+'%':'缺测')+'</title></circle>';
  }).join('');
  const eye=Number.isFinite(start)?start:z[0]+2;
  const front=sectionFractions.slice(1,-1).map((t,i)=>{
    const h=sightHeight(eye,t,s.distanceKm);
    return {t,h,c:sampleHeight(v?.section?.[i+1]||[],h)};
  }).filter(p=>Number.isFinite(p.c)&&p.c>=35).sort((a,b)=>b.c-a.c)[0];
  let sightLabel='';
  if(front){
    const cx=xSight(front.t),cy=y(front.h),endX=Math.max(left+5,Math.min(cx-6,peakX-(compact?80:87)));
    sightLabel='<g class="sight-tag">'+line(cx,cy,endX+9,cy-20,'leader')+
      '<circle cx="'+round(cx)+'" cy="'+round(cy)+'" r="3"/>'+label(endX,cy-24,'视线 '+front.c+'%','start')+'</g>';
  }
  let rayLabel='';
  const samples=rayKm.map((km,i)=>({km,c:v?.ray?.[i]})).filter(p=>Number.isFinite(p.c));
  if(samples.length){
    const best=samples.reduce((a,b)=>b.c>a.c?b:a);
    const cx=xSun(best.km),atEnd=right-cx<(compact?60:80);
    rayLabel='<g class="light-tag">'+label(cx+(atEnd?-6:4),Math.min(bottom-6,y(rayHeight(best.km))+19),'光线 '+best.c+'%',atEnd?'end':'start')+'</g>';
  }
  const grid=[2000,4000,6000,8000,10000,12000,14000,16000,18000].map(h=>line(left,y(h),right,y(h),'grid')+label(left-4,y(h)+4,String(h/1000),'end')).join('');
  const ticks=(cx,txt)=>line(cx,bottom,cx,bottom+4,'tick')+label(cx,bottom+17,txt);
  const leftTicks=(compact?[0,.5]:[0,.25,.5,.75]).map(t=>ticks(xSight(t),t===0?'0':(t*s.distanceKm).toFixed(1))).join('');
  const rightTicks=(compact?[146,275,382]:rayKm).map(k=>ticks(xSun(k),String(k))).join('');
  // Label a cloudy sampled level on each side, in addition to point readout.
  const cloudTag=side=>{
    let chosen;
    for(const [i,station] of stations.entries()){
      if(side==='sight'?(i===0||i>=4):i<=4)continue;
      for(const row of station.profile||[]){
        if(!goodRow(row))continue;
        const [h,c]=row;
        if(c<25||h>ceiling-500||h<(side==='sight'?groundAt(id,sectionFractions[i])+150:floor+250))continue;
        if(!chosen||c>chosen.c)chosen={t:station.t,h,c};
      }
    }
    if(!chosen)return '';
    const xx=x(chosen.t),yy=y(chosen.h),toLeft=right-xx<48;
    return '<g class="cloud-tag"><circle cx="'+round(xx)+'" cy="'+round(yy)+'" r="2.8"/>'+
      label(xx+(toLeft?-5:5),yy-5,chosen.c+'%',toLeft?'end':'start')+'</g>';
  };
  const dir=Number.isFinite(az)?Math.round(az)+'°':'仅示几何路径';
  return '<svg class="section-svg merged-section" viewBox="0 0 '+width+' '+height+'" tabindex="0" role="group" aria-label="'+s.name+'至卡瓦格博再沿日出方向的云量、视线和日出光路。点击读数，左右键选择采样点，上下键调整海拔。">'+
    '<defs><pattern id="section-gap" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#151e2c"/><path d="M-1,1l2,-2M0,7l7,-7M6,8l2,-2" stroke="#3a4653" stroke-width=".9"/></pattern></defs>'+
    label(left,16,'海拔 km','start')+
    '<g class="route-title">'+label((left+peakX)/2,top-4,'观景视线')+label((right+peakX)/2,top-4,'← 日出光路 · '+dir)+'</g>'+
    '<rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(bottom-top)+'" fill="url(#section-gap)"/>'+field+grid+
    line(peakX,top,peakX,bottom,'fold')+path([[left,bottom],...landscape,[peakX,bottom]],'land')+path(landscape,'ridge')+
    line(peakX,y(z.at(-1)),peakX,y(peak),'summit-stem')+sight(z[0]+2,'ground-line')+(Number.isFinite(start)?sight(start,'raised-line'):'')+
    path(sunPoints,'sun-halo')+path(sunPoints,'sun-line')+sunMarks+arrow(22)+arrow(246)+
    cloudTag('sight')+cloudTag('sun')+sightLabel+rayLabel+'<circle class="summit-dot" cx="'+round(peakX)+'" cy="'+round(y(peak))+'" r="4"/>'+
    '<g class="peak-tag">'+label(peakX-4,y(peak)-11,'卡瓦格博','end')+'</g>'+
    leftTicks+ticks(peakX,compact?'峰':'峰顶')+rightTicks+
    label((left+peakX)/2,bottom+39,'距'+s.name+' / km')+label((right+peakX)/2,bottom+39,'距主峰 / km')+
    '<g class="probe-mark" style="display:none"><circle r="5"/><path d="M-10 0h6m8 0h6M0 -10v6m0 8v6"/></g></svg>';
}

export function inspectCloud(event,f,id,{model,compact}){
  const svg=event.target.closest?.('.merged-section');
  if(!svg)return;
  const g=layout(compact),mark=svg.querySelector('.probe-mark'),v=f?.diagnostics?.vertical?.[model];
  const stations=cloudStations(v,g.split),s=viewpoints[id],far=rayKm.at(-1);
  let t=Number(mark.dataset.t??g.split),z=Number(mark.dataset.z??summit.height);
  if(event.type==='keydown'){
    const next=stations.find(p=>p.t>t+.00001),prev=stations.filter(p=>p.t<t-.00001).at(-1);
    switch(event.key){
      case 'ArrowLeft':t=prev?.t??0;break;
      case 'ArrowRight':t=next?.t??1;break;
      case 'ArrowUp':z=Math.min(ceiling,z+500);break;
      case 'ArrowDown':z=Math.max(floor,z-500);break;
      case 'Home':t=g.split;z=summit.height;break;
      default:return;
    }
    event.preventDefault();
  }else{
    const ctm=svg.getScreenCTM();
    if(!ctm)return;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
    if(p.x<g.left-4||p.x>g.right+4||p.y<g.top-4||p.y>g.bottom+4)return;
    t=Math.max(0,Math.min(1,(p.x-g.left)/(g.right-g.left)));
    const station=stations.find(a=>Math.abs(g.x(a.t)-p.x)<3);
    if(station)t=station.t;
    z=Math.round(Math.max(floor,Math.min(ceiling,floor+(g.bottom-p.y)*(ceiling-floor)/(g.bottom-g.top))));
    if(t>=g.split){
      const lightZ=rayHeight((t-g.split)/(1-g.split)*far);
      if(Math.abs(g.y(lightZ)-p.y)<=6)z=lightZ;
    }
  }
  const sight=t<g.split,isPeak=Math.abs(t-g.split)<1e-8;
  const km=sight?t/g.split*s.distanceKm:(t-g.split)/(1-g.split)*far;
  const location=isPeak?'峰顶所在位置':sight?'距'+s.name+' '+km.toFixed(1)+' km':'日出方向距主峰 '+km.toFixed(1)+' km';
  const below=(sight&&z<groundAt(id,t/g.split))||(isPeak&&z<summit.height);
  let cover=fieldCover(stations,t,z);
  // Older snapshots may have the ray-point value but no surrounding column.
  const rayIndex=rayKm.findIndex(d=>Math.abs(km-d)<.001);
  if(!sight&&z===rayHeight(km)&&!Number.isFinite(cover))cover=isPeak?v?.peak:v?.ray?.[rayIndex];
  const status=below?'地形内':Number.isFinite(cover)?'云量 '+Math.round(cover)+'%':'此高度缺资料';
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
const scaleStops=cloudScale.map(([pct,rgb])=>'rgb('+rgb.join(',')+') '+pct+'%').join(',');
function lightReading(v){
  const sampled=rayKm.map((km,i)=>({km,c:v?.ray?.[i]})).filter(p=>Number.isFinite(p.c));
  if(!sampled.length)return '日出光路缺少分层云量。';
  const m=sampled.reduce((best,p)=>p.c>best.c?p:best);
  return '光路上 '+sampled.length+' 个有资料的采样点中，'+(m.c===0?'光线高度云量均为 0%。':'距主峰 '+m.km+' km 处的云量最高，为 '+m.c+'%（海拔 '+metres(rayHeight(m.km))+'）。');
}
export function sectionResult(f,id,{model='EC',choice='auto',compact=false}={},top){
  const v=f?.diagnostics?.vertical?.[model],profiles=v?.section||[];
  const result=sectionScenario(f,id,model,choice,top);
  const origin=Number.isFinite(result.start)?(choice==='auto'?'机位低云上方参考视点':'假设视点')+' · 海拔 '+metres(result.start):'机位云顶待定';
  return '<div class="section-legend">'+key('ground','地面视线')+key('raised','抬高后视线')+key('sun','日出光路')+key('base','估计云底')+key('top','估计云顶')+'</div>'+
    '<div class="scale-key"><span>云量</span><div><i style="background:linear-gradient(to right,'+scaleStops+')"></i><div class="scale-ticks"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div></div>'+
    '<span class="section-legend">'+key('gap','缺资料')+'</span></div>'+
    mergedPlot(f,id,model,result.start,compact)+
    '<p class="cloud-probe" role="status">点图查看该位置的距离、海拔和云量。</p>'+
    '<p class="section-caption">两条路径在卡瓦格博峰会合。左侧沿观景方向，右侧沿日出方向，横向距离分别标度。颜色越浅，预报云量越多。</p>'+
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
    '<details><summary>如何读这张剖面图</summary><p class="pro-note">地形沿观景台至主峰的大圆线取 257 个高程点，主峰瞄准高度取 6,740 米。云量沿途取五根气压层剖面，相邻位置可能属于同一模式格点。峰顶另一侧沿当天日出方向再取七根云量剖面。色带由相邻有效采样柱按距离和海拔线性插值，百分数标注来自采样层。云量跨过 65% 的高度标作估计云底或云顶。斜纹表示层间缺测、超出覆盖或层距过大；靠近谷底时尤其常见。</p>'+
    '<p class="pro-note">自动视点取机位低云从多云转为少云的高度区间上界。也可以手动比较不同的假设视点，文字结论只评价当前所选模式。视线通畅与主峰能否受光分别判断。金色箭头指向受光的主峰，两个方向共用同一海拔轴。光线上实心圆为有资料的采样点，空心虚线圆为缺测。模型无法解析实时云顶或给出飞行高度。</p></details></figure>';
}
