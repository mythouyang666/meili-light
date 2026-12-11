import {addCloudProfiles,rayKm} from '../src/cloud-profile.mjs';
import {proPanel,sectionTop} from './pro.mjs';
import {sectionResult,inspectCloud} from './transect.mjs';
import {viewpoints,defaultSite} from './viewpoints.mjs';
import {solarMethod,solarDates,solarRun,solarGeometry,requestSolar} from '../src/solar.mjs';
import {skyFor,clock,localDate,shift,phaseName,midnight,day,hour,lunarGoldSunLimit,silverSunLimit,nextMoonWindows,moonSearchNights} from './sky.mjs';
import {freshFor,usableFor,cachedSnapshot,rememberSnapshot,publishedSnapshot,liveSnapshot} from './weather.mjs';
const $=s=>document.querySelector(s);
const icons={
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.2 2.7Q12 12 12 14M12 17h.01"/>',
  share:'<path d="M12 15V3m-4 4 4-4 4 4M6 10H4v10h16V10h-2"/>',
  pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h1m3 0h1M7 17h2"/>',
  left:'<path d="m15 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
  solar:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  lunarGold:'<path d="M17 16a7 7 0 0 1-9-10 8 8 0 0 0-4 10m-2 4h20M14 6h6m-3-3v6M7 20l5-6 5 6"/>',
  silver:'<path d="M20.5 14.5a9 9 0 1 1-11-11 8 8 0 0 0 11 11Z"/><path d="M17 3v6m-3-3h6"/>',
  dawn:'<path d="M2 17h20M5 21h14M6 17a6 6 0 0 1 12 0M12 8V2m-3 3 3-3 3 3M3 10l2 2m14 0 2-2"/>',
  dusk:'<path d="M2 17h20M5 21h14M6 17a6 6 0 0 1 12 0M12 8V2m-3 3 3 3 3-3M3 10l2 2m14 0 2-2"/>'
};
const icon=name=>'<i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg></i>';
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
const kinds={solar:'日照金山',lunarGold:'月照金山',silver:'月照银山'};
const dayName=d=>'周'+'日一二三四五六'[new Date(midnight(d)+8*hour).getUTCDay()];
const md=d=>d.slice(5).replace('-','/');
const showDate=d=>d.split('-').map(Number).map((n,i)=>n+'年月日'[i]).join('');
let today=localDate(), date=today, anchor=today, sky, forecast, error, expanded=false;
const valid=d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(midnight(d))&&localDate(midnight(d))===d;
const localFile=location.protocol==='file:';
const pageParams=new URLSearchParams(location.search);
const professional=pageParams.get('mode')==='pro';
const narrowSection=window.matchMedia('(max-width:620px)');
const sectionOptions={model:'EC',choice:'auto',compact:narrowSection.matches};
const selected=pageParams.get('site');
const siteId=Object.hasOwn(viewpoints,selected)?selected:defaultSite;
const deck=viewpoints[siteId];
const trial=siteId!==defaultSite;
const calibrationNote=trial?'雾浓顶采用飞来寺拟合的参数，尚未用雾浓顶现场记录独立校准。':'日照金山近期参考概率对照博主次日预报拟合。';
document.title='梅里雪山光照预报 · '+deck.name+'观景台';
$('#bearing').textContent='向西 '+Math.round(deck.bearing)+'°';
$('#siteMap').href='https://www.openstreetmap.org/node/'+deck.osm;
$('#calibrationNote').textContent=calibrationNote;
function pageQuery(id,d,pro=professional){
  const params=new URLSearchParams({site:id});
  if(d)params.set('date',d);
  if(pro)params.set('mode','pro');
  return '?'+params;
}
const query=(localFile&&new URLSearchParams(location.hash.slice(1)).get('date'))||new URLSearchParams(location.search).get('date');
if(valid(query))date=query;
if(date<today || date>=shift(today,7))anchor=date;
const skyCache=new Map();
function getSky(d){
  if(!skyCache.has(d)){
    if(skyCache.size>=180)skyCache.delete(skyCache.keys().next().value);
    skyCache.set(d,skyFor(d,siteId));
  }
  return skyCache.get(d);
}
const time=t=>clock(t,date);
const range=pair=>time(pair[0])+' – '+(localDate(pair[0])===localDate(pair[1])?clock(pair[1]):time(pair[1]));
const ranges=windows=>windows.map(range).join('、')||'无合适窗口';
const percent=x=>x===undefined||x===null?'—':x+'%';
const age=()=>forecast?Date.now()-Date.parse(forecast.generated):Infinity;
function data(d){
  if(age()>usableFor||!forecast?.days[d])return;
  const night=forecast.days[d],solar=forecast.solarForecasts?.[d];
  return solar?{...night,solar}:night;
}
function visibility(m){return m<1000?Math.round(m)+' 米':(m/1000).toFixed(1)+' 公里'}
const lowCloudRisk=f=>f?.method===solarMethod&&Math.min(f.EC.low,f.ICON.low)>=70;
const leadLabel=f=>f.referenceRun?'前一日 08 时起报':'较早起报 · 趋势参考';
const solarAttempts=new Map(),profileAttempts=new Set();
function fillMissingProfile(f){
  if(!professional||!f?.diagnostics||!solarDates(Date.now()).includes(f.date))return;
  const columns=f.diagnostics.vertical;
  const usableColumn=c=>Array.isArray(c)&&c.some((r,i)=>i>0&&[...r,...c[i-1]].every(Number.isFinite));
  if(['EC','ICON'].every(n=>Number.isFinite(columns?.[n]?.peak)&&columns[n].section?.length===5&&columns[n].section.every(usableColumn)
      &&columns[n].rayProfiles?.length===rayKm.length&&columns[n].rayProfiles.every(usableColumn)))return;
  const key=f.date+'/'+f.runUTC;
  if(profileAttempts.has(key))return;
  profileAttempts.add(key);
  const copy={...f,diagnostics:{...f.diagnostics}};
  addCloudProfiles({[siteId]:{[f.date]:copy}}).then(()=>{
    const current=forecast?.solarForecasts?.[f.date];
    if(current?.runUTC!==f.runUTC||current.time!==f.time||!copy.diagnostics.vertical)return;
    for(const n of ['EC','ICON']){
      const profile=copy.diagnostics.vertical[n];
      if(!profile?.section?.some(usableColumn)&&!profile?.rayProfiles?.some(usableColumn))continue;
      current.diagnostics.vertical??={};
      const old=current.diagnostics.vertical[n];
      current.diagnostics.vertical[n]={deck:usableColumn(profile.deck)?profile.deck:(old?.deck||[]),
        peak:profile.peak??old?.peak??null,middle:profile.middle??old?.middle??null,
        ray:profile.ray.map((v,i)=>v??old?.ray?.[i]??null),
        section:profile.section.map((v,i)=>usableColumn(v)?v:(old?.section?.[i]||[])),
        rayProfiles:profile.rayProfiles.map((v,i)=>usableColumn(v)?v:(old?.rayProfiles?.[i]||[]))};
    }
    rememberSnapshot(forecast);
    if(date===f.date)render();
  }).catch(()=>{/* The two-dimensional forecast remains available. */});
}
async function refreshSolar(){
  const now=Date.now(),target=date;
  if(!forecast||age()>usableFor||!solarDates(now).includes(target))return;
  const run=solarRun(target,now),f=forecast.solarForecasts?.[target];
  if(f?.runUTC===run||f&&age()<=3*hour||now-(solarAttempts.get(target+run)||0)<30*60000)return;
  solarAttempts.set(target+run,now);
  const fresh=(await requestSolar([target],now,undefined,siteId))[target];
  if(!fresh||!forecast?.days[target]||fresh.runUTC<(forecast.solarForecasts?.[target]?.runUTC||''))return;
  forecast.solarForecasts={...forecast.solarForecasts,[target]:fresh};
  rememberSnapshot(forecast);render();
}
const stat=(key,val,cls='')=>'<div class="stat '+cls+'"><span>'+key+'</span><b>'+val+'</b></div>';
function modal(title,html){
  $('#dialogTitle').textContent=title;
  $('#dialogBody').innerHTML=html;
  if(!$('#modal').open)$('#modal').showModal();
  $('#modal').scrollTop=0;
}
$('.close').onclick=()=>$('#modal').close();
$('#modal').onclick=e=>{if(e.target===$('#modal')){
  const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
}};
function choose(d,scroll=false){
  if(!valid(d))return;
  date=d;if(d<anchor||d>=shift(anchor,7))anchor=d;
  history.replaceState(null,'',localFile?'#date='+date:pageQuery(siteId,date));
  $('#modal').close();render();refreshSolar();
  if(scroll)$('.calendar').scrollIntoView({behavior:'smooth',block:'start'});
}
function calendar(d){
  if(!valid(d))return;
  const first=d.slice(0,7)+'-01',month=first.slice(0,7);
  const offset=(new Date(midnight(first)+8*hour).getUTCDay()+6)%7;
  const end=shift(first,31).slice(0,7)+'-01';
  let numbers='<div></div>'.repeat(offset);
  for(let i=0;i<(midnight(end)-midnight(first))/day;i++){
    const key=shift(first,i);
    numbers+='<button data-date="'+key+'" class="'+(key===date?'focus':'')+'" aria-label="'+showDate(key)+'">'+(i+1)+'<small>'+percent(data(key)?.solar?.pct)+'</small></button>';
  }
  modal('选择观测日期','<div class="monthHead"><button data-month="'+shift(first,-1)+'" aria-label="上个月">'+icon('left')+'</button><b>'+month.replace('-',' 年 ')+' 月</b><button data-month="'+end+'" aria-label="下个月">'+icon('right')+'</button></div><div class="month">'+[...'一二三四五六日'].map(d=>'<span>'+d+'</span>').join('')+numbers+'</div><p>日期下方为日照金山参考概率。超出天气预报范围仍可查天文时刻。</p><button id="jump" data-date="'+today+'">回到今天</button>');
}
$('#openDate').onclick=()=>calendar(date);
$('#today').onclick=()=>{anchor=today;choose(today)};
for(const [id,n] of [['prev',-7],['next',7]])$('#'+id).onclick=()=>{const d=shift(date,n);if(valid(d)){anchor=shift(anchor,n);choose(d)}};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.date)choose(b.dataset.date,b.closest('#trend')!==null);
  if(b.dataset.month)calendar(b.dataset.month);
  if(b.dataset.kind)detail(b.dataset.kind);
});
$('#share').onclick=async()=>{
  const base=localFile?'https://mythouyang666.github.io/meili-light/':location.origin+location.pathname;
  const url=base+pageQuery(siteId,date);
  try{
    await navigator.clipboard.writeText(url);
    $('#toast').textContent='已复制 '+md(date)+' 的预报链接';
    setTimeout(()=>$('#toast').textContent='',2100);
  }catch{modal('分享预报','<p>复制下方链接即可分享当天预报。</p><p style="overflow-wrap:anywhere">'+url+'</p>')}
};
const art=k=>'<svg class="peakArt" viewBox="0 0 180 110" aria-hidden="true" fill="none"><defs><linearGradient id="g'+k+'" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".55"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>'+
(k==='solar'?'<circle cx="112" cy="38" r="22" fill="url(#gsolar)" stroke="currentColor" stroke-width=".9"/><circle cx="112" cy="38" r="28" stroke="currentColor" opacity=".3"/>':'<path d="M108 10a18 18 0 1 0 21 22 19 19 0 0 1-21-22" fill="currentColor"/><path d="M79 27h8m-4-4v8m61-16h6m-3-3v6" stroke="currentColor"/>')+
'<path fill="url(#g'+k+')" d="M0 100 37 61 47 65 62 48 72 58 94 37 114 61 132 50 144 62 160 40 180 52V110H0Z"/><path stroke="currentColor" stroke-width="1.1" d="m4 98 33-37 10 4 15-17 10 10 22-21 20 24 18-11 12 12 16-22 20 12M31 90 72 58m-9 34 31-55-5 19 8 3-4 7 12 5m-9 19 36-40-9 22 9-2 14 9m-13 12 27-51-3 20 7 6-4 5 18 11M18 88l19-27-5 15 7-1m8-10 4 7m2-6 9-18 3 12"/></svg>';
function noLight(k){
  if(k==='lunarGold' && sky.goldBeforeDusk)return '太阳约 '+time(sky.goldDusk)+' 降到地平线下 '+Math.abs(lunarGoldSunLimit)+'°，届时低角度月光照亮山顶的时段已过。';
  const minimum=k==='silver'?50:65;
  if(sky.fraction*100 < minimum)return '月面照明约 '+Math.round(sky.fraction*100)+'%，月光偏弱。';
  return k==='silver'?'夜色、月亮高度和东坡受光条件未能同时满足。':'低角度月光与夜色没有重叠，难见暖色雪峰。';
}
let searchDate,searchTimer,upcoming={};
function nextLink(k){
  const hit=upcoming[k];
  if(hit===undefined)return '<span>正在查找下一次窗口…</span>';
  if(!hit)return '<span>'+ (shift(date,moonSearchNights)>'2099-12-31'?'到可选日期末尾':'随后 '+moonSearchNights+' 晚')+'未找到天文窗口</span>';
  const d=hit.date,[a,b]=hit.window;
  const label=(d.slice(0,4)!==date.slice(0,4)?d.slice(0,4)+'/':'')+md(d)+'　'+clock(a,d)+'–'+(localDate(a)===localDate(b)?clock(b):clock(b,d));
  return '<button data-date="'+d+'" aria-label="'+kinds[k]+'下一次窗口 '+showDate(d)+' '+clock(a,d)+'至'+clock(b,d)+'">下一次窗口　'+label+icon('right')+'</button>'+
    '<span>天文窗口 · '+(data(d)?.[k]?'点击查看天气概率':!forecast&&!error?'天气资料读取中':'暂无对应天气概率')+'</span>';
}
function searchAfter(d){
  if(searchDate===d)return;
  clearTimeout(searchTimer);
  searchDate=d;upcoming={};
  const nights=nextMoonWindows(d,getSky);
  function step(){
    if(searchDate!==d)return;
    const {value,done}=nights.next();
    for(const k of ['lunarGold','silver']){
      if(value?.[k])upcoming[k]=value[k];
      else if(done&&upcoming[k]===undefined)upcoming[k]=null;
      else continue;
      const slot=$('#next-'+k);
      if(slot)slot.innerHTML=nextLink(k);
    }
    if(!done)searchTimer=setTimeout(step,0);
  }
  searchTimer=setTimeout(step,0);
}
function summary(k,f){
  if(!sky[k].length)return noLight(k);
  if(!f)return !forecast&&!error?'正在核对两套集合预报…':'仅显示天文受光时间，暂无对应气象资料。';
  const best=time(f.time);
  if(f.method===solarMethod){
    const risk=lowCloudRisk(f)?'EC 和 ICON 均预计沿线低云达七成以上，'+deck.name+'可能看不见主峰。':f.sightlinePenalty>=5?'近场低云和主峰中云可能遮峰。':f.visibilityM<1000?'EC 预计机位能见度仅 '+visibility(f.visibilityM)+'，请留意谷雾。':'参考时刻 '+best+'。';
    return 'EC＋ICON · '+leadLabel(f)+'。'+risk;
  }
  const models=[f.EC,f.GFS].filter(Boolean);
  const label=models.length===1?(f.EC?'仅 EC':'仅 GFS')+' · ':'';
  if(models.length===2 && Math.abs(f.EC.pct-f.GFS.pct)>=30)return '两模式分歧较大，建议临近时再确认。';
  if(f.pct<20){
    const mean=key=>models.reduce((s,x)=>s+x[key],0)/models.length;
    return label+(mean('cloud')>60?'主峰附近云量较多，容易遮峰。':mean('wet')>40?'山间可能有降水，视线受限。':mean('blocked')>50?'来光方向云层可能遮光。':'符合观赏条件的集合成员较少。');
  }
  return label+(f.pct>=60?'建议关注 ':'可留意 ')+best+' 前后。';
}
function pair(k,m){
  return '<div><div class="stat"><span>'+k+'</span><b>'+percent(m?.pct)+'</b></div><div class="track"><i style="width:'+(m?.pct||0)+'%"></i></div></div>';
}
function card(k){
  const has=!!sky[k].length, f=has?data(date)?.[k]:null;
  const quality=lowCloudRisk(f)?'低云遮峰风险':f?f.pct<20?'机会很低':f.pct<40?'机会较低':f.pct<70?'有机会':f.pct<90?'机会较高':'机会很高':'';
  return '<article class="card '+k+'">'+art(k)+'<div class="cardhead"><div class="label">'+icon(k)+'<h3>'+kinds[k]+'</h3></div><button class="info" data-kind="'+k+'" aria-label="'+kinds[k]+'详情">详情'+icon('right')+'</button></div>'+
    '<div class="score">'+(f?'<b>'+f.pct+'<em>%</em></b><span>'+quality+'</span>':'<b class="no">'+(!has?'无窗口':!forecast&&!error?'读取中':'暂无概率')+'</b>')+'</div>'+
    '<div class="when '+(has?'':'empty')+'">'+(has?ranges(sky[k]):k==='silver'?'今晚不宜拍摄银山':'今晚不宜拍摄月照金山')+'</div>'+
    '<p class="desc">'+summary(k,f)+'</p>'+
    (has?'<div class="pairs">'+(f?.method===solarMethod?pair('EC 近场低云',{pct:f.EC.low})+pair('ICON 近场低云',{pct:f.ICON.low}):pair('EC 成员支持率',f?.EC)+pair('GFS 成员支持率',f?.GFS))+'</div>':'')+
    (k==='solar'?'':'<div class="alternative" id="next-'+k+'">'+nextLink(k)+'</div>')+'</article>';
}
function phaseSVG(){
  const width=20*sky.fraction, side=sky.phase<180?1:0;
  const arc=side?'M11 1A10 10 0 0 1 11 21':'M11 1A10 10 0 0 0 11 21';
  return '<svg width="22" height="22" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10" fill="#29394d" stroke="#71849b"/><path fill="#f7e6ca" d="'+arc+' A'+Math.abs(10-width)+' 10 0 0 '+(width>=10?side:1-side)+' 11 1Z"/></svg>';
}
function renderTimes(){
  const s=sky;
  $('#moonphase').innerHTML=phaseSVG()+phaseName(s.phase)+' · 月面照明 '+Math.round(s.fraction*100)+'%';
  const section=(label,name,accent,rows)=>'<div class="timeColumn" style="--accent:'+accent+'"><h3>'+icon(name)+label+'</h3>'+rows.map(row=>stat(row[0],row[1],row[2]?'accent':'')).join('')+'</div>';
  $('#times').innerHTML=section('清晨','dawn','#ffcb87',[
    ['天文晨光',range([s.dawn,s.nautical])],['航海晨光',range([s.nautical,s.morning[0]])],['清晨蓝调',range(s.morning),1],
    ['日照金山',ranges(s.solar),1],['日出',time(s.sunrise)],['日出越岭',time(s.sunVisible)]])+
  section('傍晚与星空','dusk','#b4c7ff',[
    ['日落',time(s.sunset),1],['傍晚蓝调',range(s.evening),1],['天文暮光',range([s.nauticalEnd,s.dark])],
    ['天文黑夜',range([s.dark,s.tomorrow]),1],['无月黑夜',s.moonless.length?ranges(s.moonless):'无'],['次日晨光',clock(s.tomorrow)]])+
  section('月光','silver','#acd8ee',[
    ['月升',time(s.moonrise)+(s.moonrise?' · '+s.moonAz+'°':''),1],['月升越岭',time(s.moonVisible)],['月落',time(s.moonset)],
    ['夜间月升',s.aboveAtSunset?'日落时已升起':time(s.nightRise)],['月照金山',ranges(s.lunarGold),1],['月照银山',ranges(s.silver),1]]);
}
function trend(){
  const rows=Object.keys(forecast?.days||{}).filter(d=>d>=today&&Object.values(data(d)||{}).some(Boolean));
  const list=rows.slice(0,expanded?rows.length:7);
  const cell=f=>'<span class="'+(!f?'mute':f.pct>=70?'hot':'')+'">'+percent(f?.pct)+'</span>';
  $('#trend').innerHTML=rows.length?'<div class="trendBox"><div class="trendLine thead"><span>日期</span><span>日照金山</span><span>月照金山</span><span>月照银山</span></div>'+
    list.map(d=>'<button data-date="'+d+'" class="trendLine '+(d===date?'active':'')+'"><span>'+md(d)+' '+(d===today?'今天':dayName(d))+'</span>'+Object.keys(kinds).map(k=>cell(data(d)[k])).join('')+icon('right')+'</button>').join('')+'</div>'+
    (rows.length>7?'<button id="more">'+(expanded?'收起日期':'查看全部 '+rows.length+' 天')+icon('down')+'</button>':'')+
    '<p class="footnote">— 表示无窗口或缺少资料。清晨详情列出所用模式。前一日 08 时以外的起报均供趋势参考。</p>':'<p class="footnote">'+(error||'正在获取预报…')+'</p>';
  if($('#more'))$('#more').onclick=()=>{expanded=!expanded;trend()};
}
function render(){
  sky=getSky(date);
  searchAfter(date);
  $('#chosen').textContent=showDate(date);
  const switcher=$('#modeSwitch');
  switcher.textContent=professional?'返回普通模式':'专业模式';
  switcher.href=localFile?pageQuery(siteId,null,!professional)+'#date='+date:pageQuery(siteId,date,!professional);
  $('#proPanel').hidden=!professional;
  if(professional){
    const solar=data(date)?.solar;
    sectionOptions.sunAz=solar?.diagnostics?.bearing??(sky.referenceAz??=solarGeometry(date,siteId,sky).az);
    const content=$('#proContent');
    const html=(!forecast&&!error)?'<p class="pro-note">正在读取所选机位的预报…</p>':proPanel(solar,siteId,date,sectionOptions);
    if(content.savedHTML!==html){content.innerHTML=html;content.savedHTML=html}
    fillMissingProfile(data(date)?.solar);
  }
  for(const link of document.querySelectorAll('[data-site]')){
    const id=link.dataset.site;
    link.href=localFile?pageQuery(id)+'#date='+date:pageQuery(id,date);
    if(id===siteId)link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
  $('#dates').innerHTML=Array.from({length:7},(_,i)=>{
    const d=shift(anchor,i);
    return '<button data-date="'+d+'" aria-label="'+showDate(d)+'" aria-pressed="'+(d===date)+'"><span>'+(d===today?'今天':dayName(d))+'</span><strong><span class="monthpart'+(d.slice(8)==='01'?' boundary':'')+'">'+d.slice(5,7)+'/</span>'+d.slice(8)+'</strong></button>';
  }).join('');
  const fresh=forecast&&age()<=freshFor;
  const usable=forecast&&age()<=usableFor;
  const notes=[];
  if(usable){
    const t=Date.parse(forecast.generated);
    const label=fresh?(forecast.source==='direct'?'直连获取 ':'资料更新 '):'上期预报 ';
    $('#fresh').textContent=label+md(localDate(t))+' '+clock(t);
    if(!fresh)notes.push('当前显示上期预报。'+(loadingLive?'正在从气象源重新获取。':'最新资料暂未取得。'));
  }else{
    $('#fresh').textContent=loadingLive?'正在直连气象源…':error?'气象资料暂缺':'正在读取集合预报…';
    if(error&&!loadingLive)notes.push(error);
  }
  $('#fresh').className=fresh?'ready':'';
  if(fresh&&!data(date)?.solar)notes.push('所选日期的清晨暂无气象资料。');
  if(data(date)?.solar && midnight(date)-midnight(today)>=7*day)notes.push('远期趋势参考，出发前请再次核对。');
  if(data(date)?.solar && data(date).solar.method!==solarMethod && (!data(date).solar.EC||!data(date).solar.GFS))notes.push('清晨仅有 '+(data(date).solar.EC?'EC':'GFS')+' 模式。');
  if(data(date)?.solar && data(date).solar.method!==solarMethod)notes.push('清晨概率采用集合成员支持率，供趋势参考。');
  if(data(date)?.solar&&date===today&&Date.now()>sky.solar.at(-1)?.[1])notes.push('今天的日照金山时段已过，可切换到明天查看。');
  $('#disclaimer').textContent=notes.join(' ');
  $('#cards').innerHTML=Object.keys(kinds).map(card).join('');
  renderTimes();trend();
}
$('#proContent').addEventListener('change',event=>{
  if(!['section-eye','section-model'].includes(event.target.id))return;
  sectionOptions.model=$('#section-model').value;
  sectionOptions.choice=$('#section-eye').value;
  const f=data(date)?.solar;
  $('#section-result').innerHTML=sectionResult(f,siteId,sectionOptions,sectionTop(f,siteId,sectionOptions.model));
});
if(professional){
  for(const type of ['click','keydown'])$('#proContent').addEventListener(type,e=>inspectCloud(e,data(date)?.solar,siteId,sectionOptions));
  narrowSection.addEventListener('change',e=>{sectionOptions.compact=e.matches;render()});
}
const criteria={
  solar:'主峰顶日面上缘预计越过东侧地形，至太阳中心高度约 4°。暖色常在窗口前段更明显。',
  lunarGold:deck.name+'的太阳中心须低于地平线 '+Math.abs(lunarGoldSunLimit)+'°，同时月面照明至少 65%，月光能越过东侧山脊直射主峰，且月亮中心高度低于 4°。这条经验线用于避开较亮的暮光和晨光。即使满足条件，雪峰能否显出暖色仍取决于大气透明度和云况。',
  silver:deck.name+'的太阳中心须低于地平线 '+Math.abs(silverSunLimit)+'°，月面照明至少 50%，月亮高度至少 4°，光线能直射近似东坡。'
};
function detail(k){
  const f=data(date)?.[k];
  let body='<h3>'+showDate(date)+' · '+ranges(sky[k])+'</h3><p>'+criteria[k]+'</p>';
  if(!sky[k].length)body+='<p>'+noLight(k)+'</p>';
  else if(!f)body+='<p>这个时段缺少有效的集合预报，暂不提供概率。</p>';
  else if(f.method===solarMethod){
    const issue=Date.parse(f.runUTC+'Z');
    body+='<h3>日照金山参考概率　'+f.pct+'%</h3><p>'+leadLabel(f)+'。北京时间 '+md(localDate(issue))+' '+clock(issue)+' 起报，计算日出方向 '+f.az+'°、太阳中心约 0.25° 的受光情况。</p>'+
      stat(deck.name+'机位能见度（EC 预报）',visibility(f.visibilityM),'data')+
      stat('机位至主峰遮挡修正','下调 '+f.sightlinePenalty+' 个百分点','data')+
      '<h3>影响观赏的云层</h3><p>以下为 EC / ICON 云量。近场低云影响能否看到山，沿日出光路的高云影响阳光能否到达主峰。</p>';
    for(const [field,label] of [['low','近场低云'],['mid','主峰及周边中云'],['high','日出方向高云指标']])body+=stat(label,percent(f.EC[field])+' / '+percent(f.ICON[field]),'data');
    body+='<p>'+calibrationNote+' 实拍命中率仍需更多当地现场记录验证。</p>';
  }else{
    body+='<h3>参考时刻　'+time(f.time)+' · '+f.pct+'%</h3><p>来光方位 '+f.az+'°，高度 '+f.alt+'°。优先比较两套模式共同覆盖的时刻，取窗口中成员支持率最高的一档。</p>';
    for(const name of ['EC','GFS']){
      const m=f[name];
      body+='<h3>'+name+'　'+(m?m.good+' / '+m.valid+' 个成员符合条件':'暂无资料')+'</h3>';
      if(m)body+=stat('成员支持率',percent(m.pct),'data')+stat('主峰格点平均总云量',percent(m.cloud),'data')+
        stat('500 hPa 平均相对湿度',percent(m.rh),'data')+stat('出现明显降水的成员',percent(m.wet),'data')+
        (m.blocked===null?'':stat('远处来光方向多云的成员',percent(m.blocked),'data'));
    }
    body+='<h3>窗口内变化</h3><p>按 EC / GFS 顺序显示。相邻时刻来自同一批预报插值，分钟差异仅供参考。</p>'+
      f.series.map(([t,p,ec,gfs])=>stat(time(t),percent(ec)+'　/　'+percent(gfs),'data')).join('');
  }
  modal(kinds[k]+'详情',body);
}
$('#method').onclick=()=>modal('预报说明',
  '<h3>观景台与峰顶</h3><p>'+deck.name+'观景台（'+deck.lat.toFixed(5)+'°N，'+deck.lon.toFixed(5)+'°E），面向约 '+deck.distanceKm.toFixed(1)+' 公里外的卡瓦格博峰（6,740 米）。地形取自 Mapzen 高程瓦片。沿东侧方位采样并计入地球曲率及近似折射，峰顶和观景台分别计算。山脊遮挡与现场天气可能造成数分钟或更大的偏差。</p>'+
  '<h3>时刻与蓝调</h3><p>全部时间为北京时间。天文晨光按太阳中心高度 −18° 至 −12°，早晚蓝调按 −6° 至 −4°，天文黑夜按低于 −18°。无月黑夜额外要求月亮在水平地平线以下。月面照明为当晚 22 点的估算。日月升落为天文时刻，越岭指观景台可能看见日月圆面的时刻。</p>'+
  Object.keys(kinds).map(k=>'<h3>'+kinds[k]+'</h3><p>'+criteria[k]+'</p>').join('')+
  '<h3>日照金山</h3><p>近六天优先采用 EC 和 ICON 的同批次逐小时预报。分层云量按 6∶4 汇总，同时检查日出光路、机位能见度、云层消散和机位至主峰的遮挡。只有前一日北京时间 08 时起报与回测时效相同。超出资料范围的日期采用集合趋势。<a href="https://github.com/mythouyang666/meili-light/blob/main/research/solar/单日偏差复核.md">查看飞来寺逐日回测</a></p>'+
  '<h3>月光及远期集合概率</h3><p>使用 Open-Meteo 提供的 EC（IFS，最多 51 个成员）和 GFS（GEFS，最多 31 个成员）。在每个候选时刻，逐成员检查主峰、观景台及来光方向。两模式各算符合条件的成员占比，再等权平均。有一套缺报时仅显示另一套，并注明来源。</p>'+
  '<p>经验判据为主峰和观景台总云量分别不超过 60% 和 75%，主峰 500 hPa 相对湿度低于 88%，观景台 600 hPa 相对湿度低于 90%，两地小时降水均低于 0.2 毫米。光源低于 12° 时，另查主峰以东约 50 公里处最接近来光方向的格点，要求总云量不超过 60%。月光照射按坡度约 45° 的东坡近似。</p>'+
  '<p>每个模式至少要有 80% 成员资料完整。0% 表示没有成员符合条件，100% 表示所有有效成员都符合。两者都不保证实况。天气网格约 25–50 公里，不能分辨局部帽子云、谷雾及每处坡向。预报未用当地实拍样本校准，远期仅宜看趋势。</p>'+
  '<h3>数据时效</h3><p>每 3 小时计划刷新，实际更新时间受上游和 GitHub 排队影响。站点资料超过 12 小时或无法读取时，浏览器会直连气象源重新计算。直连失败时，36 小时内的上期预报会标明原获取时间。月光窗口归到日落当天，凌晨时刻标为次日。<a href="https://open-meteo.com/en/docs/ensemble-api">集合预报数据说明</a></p>');
let loadingLive=false,refreshing=false,lastAttempt=0;
function acceptSnapshot(json){
  if(json&&(!forecast||Date.parse(json.generated)>=Date.parse(forecast.generated))){
    const solarForecasts={...json.solarForecasts};
    for(const [d,f] of Object.entries(forecast?.solarForecasts||{})){
      if(age()<=usableFor&&json.days[d]&&(!solarForecasts[d]||f.runUTC>solarForecasts[d].runUTC))solarForecasts[d]=f;
    }
    // Retain a usable ensemble snapshot, with its original timestamp, if only
    // the deterministic sunlight route could refresh this time.
    if(!json.models.length&&forecast?.models?.length&&age()<=usableFor){
      forecast={...forecast,solarForecasts};
    }else forecast={...json,solarForecasts};
    rememberSnapshot(forecast);
  }
}
async function refresh(){
  if(refreshing)return;
  refreshing=true;
  try{
    try{acceptSnapshot(await publishedSnapshot(siteId))}catch{/* Try the model API below. */}
    if(forecast&&age()<=freshFor){error='';return}
    if(Date.now()-lastAttempt<10*60000)return;
    lastAttempt=Date.now();loadingLive=true;render();
    acceptSnapshot(await liveSnapshot(siteId));
    error='';
  }catch{error='气象源暂时无法连接，暂无可用的近期预报。'}
  finally{refreshing=false;loadingLive=false;render();refreshSolar()}
}
forecast=cachedSnapshot(siteId);
render();refresh();
setInterval(refresh,900000);
function rollover(){
  const next=localDate();
  if(next!==today){
    const follow=date===today&&!new URLSearchParams(location.search).has('date')&&!location.hash;
    today=next;if(follow)anchor=date=next;
    refresh();
  }
}
setInterval(rollover,60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){rollover();if(age()>3*hour)refresh()}});
