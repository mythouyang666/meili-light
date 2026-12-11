import {rayHeight,rayKm,sampleHeight,sectionFractions} from '../src/cloud-profile.mjs';
import {viewpoints,summit} from './viewpoints.mjs';
import terrain from './section-terrain.mjs';

const dense=65, sparse=35, left=51, right=447;
const horizon=t=>left+t*(right-left);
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

function mainPlot(id,profiles,start){
  const z=terrain[id],s=viewpoints[id],ground=z[0],peak=summit.height;
  const floor=1500,ceiling=Math.max(8500,Math.ceil((start||0)/1000)*1000+500);
  const y=h=>193-(h-floor)/(ceiling-floor)*159;
  const yTicks=[];
  for(let h=2000;h<ceiling;h+=2000)yTicks.push(line(left,y(h),right,y(h),'grid')+label(left-5,y(h)+4,String(h),'end'));
  const sky=sectionFractions.map((t,i)=>{
    const x1=horizon(i===0?t:(sectionFractions[i-1]+t)/2),x2=horizon(i===4?t:(t+sectionFractions[i+1])/2);
    const {bands,edges}=layerBands(profiles[i]);
    return bands.map(b=>'<rect class="air-'+b.kind+'" x="'+round(x1)+'" width="'+round(x2-x1)+'" y="'+round(y(b.hi))+'" height="'+round(y(b.lo)-y(b.hi))+'"/>').join('')+
      edges.map(e=>line(x1,y(e.z),x2,y(e.z),'edge-'+e.side)).join('');
  }).join('');
  const landscape=z.map((h,i)=>[horizon(i/(z.length-1)),y(h)]);
  const groundPath=path([[left,y(floor)],...landscape,[right,y(floor)]],'land');
  function sight(origin,style){
    const pts=Array.from({length:33},(_,i)=>[horizon(i/32),y(sightHeight(origin,i/32,s.distanceKm))]);
    return path(pts,style)+'<circle class="'+style+' origin" cx="'+left+'" cy="'+round(y(origin))+'" r="3.5"/>';
  }
  return '<svg class="section-svg" viewBox="0 0 480 231" role="img" aria-label="'+s.name+'到卡瓦格博的地形、云底云顶和视线剖面">'+
    '<defs><clipPath id="section-clip"><rect x="'+left+'" y="34" width="'+(right-left)+'" height="159"/></clipPath>'+
    '<pattern id="section-gap" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#172331"/><path d="M-1,1l2,-2M0,7l7,-7M6,8l2,-2" stroke="#344451" stroke-width=".8"/></pattern></defs>'+
    label(left,22,'海拔 m','start')+label(right,22,'卡瓦格博 6,740 m','end')+
    '<g clip-path="url(#section-clip)"><rect x="'+left+'" y="34" width="'+(right-left)+'" height="159" fill="url(#section-gap)"/>'+sky+'</g>'+
    yTicks.join('')+groundPath+path(landscape,'ridge')+
    line(right,y(z.at(-1)),right,y(peak),'summit-stem')+sight(ground+2,'ground-line')+(Number.isFinite(start)?sight(start,'raised-line'):'')+
    '<circle cx="'+right+'" cy="'+round(y(peak))+'" r="3.8" class="summit-dot"/>'+
    sectionFractions.map(t=>line(horizon(t),193,horizon(t),197,'tick')+label(horizon(t),210,t===0?'0':(t*s.distanceKm).toFixed(1))).join('')+
    label((left+right)/2,228,'距'+s.name+'观景台 / km')+'</svg>';
}
function sunlightPlot(f,model){
  const az=f?.diagnostics?.bearing;
  const x=km=>horizon(1-km/400),y=h=>108-(h-6000)/12000*80;
  const points=Array.from({length:65},(_,i)=>{const km=382*(1-i/64);return [x(km),y(rayHeight(km))]});
  const v=f?.diagnostics?.vertical?.[model],values=[v?.peak,...(v?.ray||[])];
  function dot(km,i){
    const c=values[i],kind=Number.isFinite(c)?cloudClass(c):'unknown';
    return '<circle cx="'+round(x(km))+'" cy="'+round(y(rayHeight(km)))+'" r="4.4" class="ray-dot ray-'+kind+'"><title>'+
      km+' km · '+metres(rayHeight(km))+' · '+(Number.isFinite(c)?'云量 '+c+'%':'缺测')+'</title></circle>';
  }
  const bearing=Number.isFinite(az)?'从主峰朝 '+Math.round(az)+'° 取样':'太阳中心高度 0.25° · 仅示几何路径';
  return '<h5>日出光路 <span>'+bearing+'</span></h5>'+
    '<svg class="section-svg ray-svg" viewBox="0 0 480 144" role="img" aria-label="日出方向至主峰的直射光路与沿线云量">'+
    label(left,16,'海拔 m','start')+label(right,16,'光照向峰顶 →','end')+
    [7000,12000,17000].map(h=>line(left,y(h),right,y(h),'grid')+label(left-5,y(h)+4,String(h),'end')).join('')+
    path(points,'sun-line')+[0,...rayKm].map(dot).join('')+
    [382,275,146,45,0].map(k=>label(x(k),124,String(k))).join('')+label((left+right)/2,142,'距主峰 / km')+'</svg>'+
    '<p class="section-caption">金线表示到达峰顶的直射光。圆点标出光线所在高度的云量，空心虚线圆为缺测。</p>';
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
export function sectionResult(f,id,{model='EC',choice='auto'}={},top){
  const profiles=f?.diagnostics?.vertical?.[model]?.section||[];
  const result=sectionScenario(f,id,model,choice,top);
  const origin=Number.isFinite(result.start)?(choice==='auto'?'机位低云上方参考视点':'假设视点')+' · 海拔 '+metres(result.start):'机位云顶待定';
  return '<div class="section-legend">'+key('land','地形')+key('ground','地面视线')+key('raised','抬高后视线')+key('base','估计云底')+key('top','估计云顶')+'</div>'+
    mainPlot(id,profiles,result.start)+'<div class="section-legend cloud-key">'+key('clear','少云 ≤35%')+key('patchy','局部云 35–65%')+key('dense','多云 ≥65%')+key('gap','缺资料')+'</div>'+
    '<p class="section-reading" role="status"><strong>'+origin+'</strong>　'+result.text+'</p>'+
    reportColumns(profiles,id,result.start)+
    sunlightPlot(f,model);
}
export function sectionFigure(f,id,options,top){
  const {model='EC',choice='auto'}=options||{};
  const option=(v,text,selected)=>'<option value="'+v+'"'+(String(v)===String(selected)?' selected':'')+'>'+text+'</option>';
  return '<figure class="transect"><figcaption>机位至主峰云层剖面</figcaption>'+
    '<div class="section-controls"><label>气象模式 <select id="section-model">'+['EC','ICON'].map(m=>option(m,m,model)).join('')+'</select></label>'+
    '<label>观察视点 <select id="section-eye">'+option('auto','按机位云顶估算',choice)+offsets.map(m=>option(m,'假设高出机位 '+m+' m',choice)).join('')+'</select></label></div>'+
    '<div id="section-result">'+sectionResult(f,id,{model,choice},top)+'</div>'+
    '<details><summary>如何读这张剖面图</summary><p class="pro-note">地形沿观景台至主峰的大圆线取 257 个高程点，主峰瞄准高度取 6,740 米。云量沿途取五根气压层剖面，相邻位置可能属于同一模式格点。每段色带代表最近采样柱，横向边界仅用于分区。云量跨过 65% 的高度标作估计云底或云顶。斜纹表示层间缺测、超出覆盖或层距过大；靠近谷底时尤其常见。</p>'+
    '<p class="pro-note">自动视点取机位低云从多云转为少云的高度区间上界。也可以手动比较不同的假设视点，文字结论只评价当前所选模式。视线通畅与主峰能否受光分别判断。下图沿实际日出方位绘制，使用独立的距离和高度坐标。模型无法解析实时云顶或给出飞行高度。</p></details></figure>';
}
