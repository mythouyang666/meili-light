import {rayKm,rayHeight} from '../src/cloud-profile.mjs';
import terrain from './horizon.mjs';
import {summit} from './viewpoints.mjs';
import {clock,localDate} from './sky.mjs';
import {sectionFigure} from './transect.mjs';

const names=['EC','ICON'];
const valid=v=>Number.isFinite(v)&&v>=0&&v<=100;
const pct=v=>valid(v)?Math.round(v)+'%':'—';
const height=v=>Number.isFinite(v)?Math.round(v).toLocaleString('zh-CN')+' m':'—';
const covers=(a,b)=>pct(a)+' / '+pct(b);
function condition(a,b){
  if(!valid(a)||!valid(b))return '缺资料';
  if(Math.abs(a-b)>=35)return '模式分歧';
  if(Math.min(a,b)>=65)return '云量偏多';
  if(Math.max(a,b)<=35)return '云量偏少';
  return '局部或不确定';
}
const jointlyHigh=(a,b)=>valid(a)&&valid(b)&&Math.min(a,b)>=65;
const jointlyClear=(a,b)=>valid(a)&&valid(b)&&Math.max(a,b)<=35;

// Coarse model-layer transition, only if a near-deck cloudy layer is resolved.
export function cloudTopBand(profile,ground){
  if(!Array.isArray(profile)||!profile.length)return null;
  let last=null,lastCloudy=null;
  for(const row of profile){
    if(!Array.isArray(row))return null;
    const [z,c]=row;
    if(!Number.isFinite(z)||!valid(c))return null;
    if(z<ground)continue;
    if(last===null){
      if(z-ground>1200||c<65)return null;
    }else{
      if(z<=last||z-last>1800)return null;
      if(c<=35)return [lastCloudy,z];
    }
    if(c>=65)lastCloudy=z;
    last=z;
  }
  return null;
}
const peakLabel='峰顶附近可能在云中';
const rayLabel='阳光到达主峰前可能受阻';
const corridorLabel='观景台与山峰之间可能有云幕';
export function assessSunlight(f,siteId){
  const d=f?.diagnostics;
  if(d?.version!==1||!d.EC||!d.ICON||!names.every(n=>Array.isArray(d[n].rayHigh)&&d[n].rayHigh.length===rayKm.length))return null;
  const a=d.EC,b=d.ICON,va=d.vertical?.EC,vb=d.vertical?.ICON;
  const local=jointlyHigh(a.deck,b.deck),near=jointlyHigh(a.nearPeak,b.nearPeak);
  const peak=jointlyHigh(va?.peak,vb?.peak),mid=jointlyHigh(va?.middle,vb?.middle);
  // Report coincident signals at the same ray sample. Avoid combining maxima
  // from two models at different locations to claim common blocking.
  const relevant=rayKm.map((km,i)=>({km,i})).filter(p=>rayHeight(p.km)<=14000);
  const ray=relevant.filter(({i})=>jointlyHigh(va?.ray?.[i],vb?.ray?.[i]));
  const high=relevant.filter(({i})=>jointlyHigh(a.rayHigh[i],b.rayHigh[i]));
  const rayClear=relevant.every(({i})=>jointlyClear(va?.ray?.[i],vb?.ray?.[i]));
  const localClouds=local?'机位附近低云偏多':'';
  const causes=[localClouds,near?'靠山一侧低云偏多':'',mid?corridorLabel:'',peak?peakLabel:'',ray.length?rayLabel:''].filter(Boolean);
  if(!ray.length&&high.length)causes.push('日出方向高云偏多，是否挡光仍不确定');
  const ground=terrain.sites[siteId].ground;
  const tops=names.map(n=>cloudTopBand(d.vertical?.[n]?.deck,ground));
  const peakClear=jointlyClear(va?.peak,vb?.peak);
  const midClear=jointlyClear(va?.middle,vb?.middle);
  const bandsAgree=tops.every(Boolean)&&Math.max(...tops.map(t=>t[0]))<=Math.min(...tops.map(t=>t[1]));
  const dry=[a.rain,b.rain].every(v=>Number.isFinite(v)&&v<.2);
  const tallLocalCloud=tops.some(t=>t&&t[1]>=summit.height)||names.some(n=>
    d.vertical?.[n]?.deck?.some(row=>Array.isArray(row)&&Number.isFinite(row[0])&&Math.abs(row[0]-summit.height)<700&&valid(row[1])&&row[1]>=65));
  const positive=!tallLocalCloud&&dry&&local&&!near&&jointlyClear(a.nearPeak,b.nearPeak)&&peakClear&&midClear&&rayClear&&!high.length;
  if(!causes.length&&f.visibilityM<1000)causes.push('EC 预计机位能见度不足 1 公里');
  const disagreement=['deck','nearPeak','peakMid'].some(k=>condition(a[k],b[k])==='模式分歧')||
    condition(va?.peak,vb?.peak)==='模式分歧'||condition(va?.middle,vb?.middle)==='模式分歧'||
    relevant.some(({i})=>condition(va?.ray?.[i],vb?.ray?.[i])==='模式分歧');
  let headline,explanation;
  if(peak||ray.length){
    headline='即使位于当地云层上方，仍有明显障碍';
    explanation=[peak?'两模式在 6,740 米峰顶高度都给出较多云量，山顶可能藏在云里。':'',
      ray.length?'两模式在日出方向距主峰 '+ray.map(p=>p.km).join('、')+' 公里的光线高度都给出较多云量，暖色直射光可能受削弱。':''].filter(Boolean).join('');
  }else if(mid){
    headline='越过机位低云后，山前仍可能有云幕';
    explanation='两模式在机位至主峰的视线中段均报较多云量。仅越过机位附近的云层，仍可能看不清主峰。';
  }else if(local&&tallLocalCloud){
    headline='机位上空云层可能延伸至峰顶高度';
    explanation='至少一套机位剖面提示厚云或高处仍有云层。即使越过较低的一层，向主峰的视线是否通畅仍不确定。';
  }else if(positive){
    headline=bandsAgree?'若视点已在局地云层上方，有机会见到金山':'局地低云可能是主要遮挡，云上有条件可见';
    explanation='两模式均提示机位低云偏多，靠山一侧、视线中点、峰顶高度及所查光线高度的云量偏少。'+(bandsAgree?'两套垂直剖面也显示低层云量向上减小。':'机位云层上界仍缺乏一致判断。');
  }else if(dry&&!local&&!near&&jointlyClear(a.deck,b.deck)&&jointlyClear(a.nearPeak,b.nearPeak)&&peakClear&&midClear&&rayClear&&!high.length&&f.visibilityM>=5000){
    headline='地面视线和受光条件较好';
    explanation='所查位置都没有明显的双模式遮挡信号，抬高视点带来的改善可能有限。';
  }else if(peakClear&&rayClear&&!high.length&&near){
    headline='主峰有受光机会，靠山一侧仍有低云';
    explanation='两模式对峰顶和来光高度给出的云量偏少，但都在山前报出较多低云。抬高机位后，能否越过整段视线上的云幕仍不确定。';
  }else if(peakClear&&rayClear&&!high.length&&disagreement){
    headline='主峰有受光机会，视线遮挡有分歧';
    explanation='峰顶与来光高度的采样较晴，两模式对机位或山前云层判断不同，仍难判定云上的视野。';
  }else{
    headline='云上能否看见金山尚不确定';
    explanation=disagreement?'两套模式对关键位置的云量判断不同，云隙及遮挡位置仍有不确定性。':
      high.length?'日出方向高云偏多。云层的厚度、透光程度及与光线的交叠仍有不确定性。':
      near?'山体附近低云较多，低层云量本身不足以判定云能否盖住峰顶。':
      !va||!vb||!valid(va.peak)||!valid(vb.peak)?'缺少能同时核实峰顶和来光路径的垂直资料。':'部分采样位置的云量处在中间范围，局地云隙可能改变结果。';
  }
  let lighting;
  if(ray.length)lighting='距主峰 '+ray.map(p=>p.km).join('、')+' km 的光线高度有较多云，阳光可能被削弱。';
  else if(!rayClear)lighting='部分光路层存在云、模式分歧或缺测，峰顶直射光待定。';
  else if(peak)lighting='东侧采样光路较通畅，但峰顶本身可能处在云中。';
  else if(high.length)lighting='光线高度的云量偏少，上层高云较多，实际透光程度仍有不确定性。';
  else lighting=peakClear?'两模式在峰顶和所查光线高度均报少云，主峰有直接受光机会。':'东侧采样光路较通畅，峰顶附近云量仍需留意。';
  return {headline,explanation,lighting,causes,tops,disagreement};
}
function table(headers,rows,label){
  return '<div class="pro-scroll"><table aria-label="'+label+'"><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(([first,...cells])=>'<tr><th scope="row">'+first+'</th>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function summaryBox(title,body){
  return '<div class="pro-verdict"><h3>'+title+'</h3><p>'+body+'</p></div>';
}
function fallback(f){
  if(!f)return summaryBox('暂无该日的空间诊断','此日期缺少可用的日出气象资料。');
  const availability='当前只有集合预报，无法区分机位低云、峰顶云及云顶位置，云上可见性待定。';
  const rows=['EC','GFS'].filter(n=>f[n]&&Number.isFinite(f[n].valid)).map(n=>{
    const m=f[n];return [n,pct(m.cloud),pct(m.wet),pct(m.blocked)];
  });
  if(!rows.length)return summaryBox('当前批次缺少专业分层资料','地面概率仍可在下方查看，云上可见性待定。');
  return summaryBox('远期集合参考',availability)+table(['模式','峰区平均总云量','有降水成员','来光方向多云成员'],rows,'集合诊断');
}
export function sectionTop(f,siteId,model){
  return cloudTopBand(f?.diagnostics?.vertical?.[model]?.deck,terrain.sites[siteId].ground);
}
export function proPanel(f,siteId,date,options={}){
  const assessment=assessSunlight(f,siteId);
  const figure=sectionFigure(f,siteId,options,sectionTop(f,siteId,options.model||'EC'));
  if(!assessment)return fallback(f)+figure;
  const d=f.diagnostics,va=d.vertical?.EC,vb=d.vertical?.ICON;
  const issue=Date.parse(f.runUTC+'Z');
  function row(label,a,b){return [label,pct(a),pct(b),condition(a,b)]}
  const rows=[row('观景台格点 · 低云',d.EC.deck,d.ICON.deck),row('距主峰约半程 · 低云',d.EC.middle,d.ICON.middle),
    row('靠山一侧约 5 km · 低云',d.EC.nearPeak,d.ICON.nearPeak),row('主峰格点 · 低云',d.EC.peakLow,d.ICON.peakLow),
    row('主峰格点 · 中云',d.EC.peakMid,d.ICON.peakMid),row('视线中点高度 · 云量',va?.middle,vb?.middle),
    row('峰顶高度 6,740 m · 云量',va?.peak,vb?.peak)];
  const rays=rayKm.map((km,i)=>[km+' km',height(rayHeight(km)),covers(d.EC.rayHigh[i],d.ICON.rayHigh[i]),covers(va?.ray?.[i],vb?.ray?.[i])]);
  const vis=Number.isFinite(f.visibilityM)?height(f.visibilityM):'—';
  function modelText(n){
    const s=d[n],v=d.vertical?.[n],risks=[];
    if(s.deck>=65)risks.push('机位低云');
    if(s.nearPeak>=65)risks.push('靠山一侧低云');
    if(v?.middle>=65)risks.push('视线中段云幕');
    if(v?.peak>=65)risks.push('峰顶高度多云');
    if(v?.ray?.some((p,i)=>p>=65&&rayHeight(rayKm[i])<=14000))risks.push('来光受阻风险');
    if(Number.isFinite(s.rain)&&s.rain>=.2)risks.push('机位或山地有降水');
    return risks.length?risks.join('、'):'现有采样未见突出遮挡信号';
  }
  const notes=assessment.causes.length?'<p class="pro-causes">'+assessment.causes.join(' · ')+'</p>':'';
  const bandText=assessment.tops.map((t,i)=>names[i]+' '+(t?height(t[0])+' 至 '+height(t[1]):'未解析')).join('，');
  const deckRows=names.flatMap(n=>{
    const levels=d.vertical?.[n]?.deck;
    if(!Array.isArray(levels))return [];
    return levels.filter(r=>Array.isArray(r)&&Number.isFinite(r[0])&&r[0]<=8000&&valid(r[1])).map(([z,c])=>[n,height(z),pct(c)]);
  });
  return '<div class="pro-meta">'+date+' · 北京时间 '+clock(f.time)+' · '+localDate(issue).slice(5)+' '+clock(issue)+' 起报</div>'+
    summaryBox(assessment.headline,assessment.explanation)+
    '<p class="pro-light"><b>峰顶能否受光</b>　'+assessment.lighting+'</p>'+notes+
    '<p class="pro-note"><b>EC</b>　'+modelText('EC')+'<br><b>ICON</b>　'+modelText('ICON')+'</p>'+
    figure+
    '<h4>从观景台到峰顶</h4>'+table(['位置与高度','EC','ICON','两模式判断'],rows,'各位置云量')+
    '<p class="pro-note">EC 预计机位水平能见度 '+vis+'。云量表示格点内的覆盖比例。低云可能在峰顶以下，峰顶高度一行更接近“山尖会不会被云盖住”。</p>'+
    '<details><summary>日出光路 · 查看 7 个采样点</summary><p class="pro-note">由主峰朝日出方位 '+f.az+'° 取样。上层高云量与光线所处高度的云量分别列出，数值按 EC / ICON 排列。</p>'+
    table(['距主峰','光线海拔','高云量','光线高度云量'],rays,'沿日出方向的光路')+'</details>'+
    '<details><summary>机位上空 · 云层高度剖面</summary><p class="pro-note">观景台地面海拔约 '+height(terrain.sites[siteId].ground)+'。低层云量由多转少的高度区间为 '+bandText+'，均为海拔。未解析表示模式层距或云量证据不足。</p>'+
    (deckRows.length?table(['剖面模式','气压层海拔','该层云量'],deckRows,'机位上空垂直剖面'):'<p class="pro-note">本次没有可展示的垂直层。</p>')+'</details>'+
    '<p class="pro-note">云上判断假设观察者已经位于局地云层上方。全球模式无法确定无人机所在位置的实时云顶、可达高度或穿云后的实景。</p>'+
    '<details><summary>资料与判据</summary><p class="pro-note">分层云量取自与地面预报相同批次的 EC 与 ICON。垂直剖面使用 EC 0.25° 与 ICON 全球模式的气压层云量和位势高度，排除模式地面以下层。气压层云量由湿度估算。云量 ≤35% 记为偏少，≥65% 记为偏多，两模式相差 ≥35 个百分点标为分歧。按太阳中心高度 0.25° 和等效地球半径 8,500 km 估算光线高度，以海拔 14 km 以下的采样点作受光筛查。云量不能直接给出光学厚度或实拍成功率。缺测标为 —。<a href="https://open-meteo.com/en/docs#pressure_level_variables">气压层资料说明</a></p></details>';
}
