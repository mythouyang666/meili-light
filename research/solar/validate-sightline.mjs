import fs from 'node:fs';
import Astronomy from '../../public/assets/astronomy-2.1.19.js';
globalThis.Astronomy=Astronomy;
const {inferSolar}=await import('../../src/solar.mjs');
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
const dataset=file=>read(file).trim().split('\n').slice(1).map(line=>{
  const [,date,pct,id]=line.split('\t');
  const b=JSON.parse(read('runs/'+date+'.json'));
  const f=inferSolar(b.sky,b.run_utc,b.samples);
  return {date,id,ref:Number(pct),v1:f.pct+f.sightlinePenalty,v2:f.pct,visibilityM:f.visibilityM};
});
function scores(rows,version){
  const n=rows.length,errors=rows.map(r=>r[version]-r.ref);
  const mean=a=>+(a.reduce((s,v)=>s+v,0)/n).toFixed(2);
  const falseHigh=rows.filter(r=>r[version]>=70&&r.ref<70).length;
  const missedHigh=rows.filter(r=>r[version]<70&&r.ref>=70).length;
  return {n,mae:mean(errors.map(Math.abs)),meanOver:mean(errors.map(e=>Math.max(0,e))),bias:mean(errors),maxOver:Math.max(0,...errors),maxUnder:-Math.min(0,...errors),over20:errors.filter(e=>e>=20).length,falseHigh,missedHigh,agree:n-falseHigh-missedHigh};
}
const old=dataset('reference.tsv'),external=dataset('external.tsv');
const wet=dataset('external-wet.tsv');
const groups={development:old.filter(r=>r.date<='2026-11-22'),diagnostic:old.filter(r=>r.date>'2026-11-22'),external,externalWet:wet,externalAll:[...wet,...external]};
const output={};
for(const [group,rows] of Object.entries(groups))output[group]={v1:scores(rows,'v1'),v2:scores(rows,'v2'),rows};
const obs=new Map(read('observations.tsv').trim().split('\n').slice(1).map(line=>{const [date,seen,source]=line.split('\t');return [date,{seen:Number(seen),source}]}));
const secondary={};
for(const row of groups.diagnostic){
 const observation=obs.get(row.date);if(!observation)continue;
 const list=secondary[observation.source]??=[];list.push([row,observation.seen]);
}
output.observations=Object.fromEntries(Object.entries(secondary).map(([s,list])=>[s,{n:list.length,seen:list.reduce((s,[,v])=>s+v,0),...Object.fromEntries(['v1','v2','ref'].map(k=>[k,+(list.reduce((s,[r,v])=>s+(r[k]/100-v)**2,0)/list.length).toFixed(4)]))}]));
fs.writeFileSync(new URL('sightline-results.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
for(const k of Object.keys(groups))console.log(k,output[k].v1,output[k].v2);
const {v2:ext}=output.externalAll;
const passed=ext.mae<=10&&ext.agree/ext.n>=.8;
console.log('Independent dates meet both release thresholds:',passed);
const parts=['# 飞来寺次日日照金山单日偏差复核','',
  '以博主“一块打工砖（梅里金山预测）”提前一天发布的最新可核实数值为参照。高概率阈值为 70%。所有预测只使用目标日前一天 00 UTC 起报的 EC 和 ICON 资料。比较对象 v1 是本轮拟合的第一版，v2 是加入机位至主峰遮挡修正的版本。','',
  '## 误差与发布门槛','',
  '| 日期用途 | 天数 | 版本 | 平均绝对偏差 | 最大高估 | 最大低估 | 高估至少 20 点 | 高概率一致 | 误报高概率 | 漏报高概率 |',
  '|---|---:|---|---:|---:|---:|---:|---:|---:|---:|'];
for(const [key,label] of [['diagnostic','11/23–12/11 诊断'],['external','10/10–10/26 独立检验'],['externalWet','9/23–10/9 扩展检验'],['externalAll','独立日期合计']]){
  for(const v of ['v1','v2']){
    const m=output[key][v];
    parts.push('| '+[label,m.n,v,m.mae,m.maxOver,m.maxUnder,m.over20,m.agree+'/'+m.n,m.falseHigh,m.missedHigh].join(' | ')+' |');
  }
}
parts.push('', '独立日期合计的平均绝对误差为 '+ext.mae+' 个百分点，按 70% 划分的一致率为 '+(100*ext.agree/ext.n).toFixed(1)+'%。验收要求分别为 ≤10 个百分点和 ≥80%。两项联合验收'+(passed?'通过':'未通过')+'。10 月 10–26 日预先指定为独立检验期，博主给出 16 个高概率日。扩展期紧邻这段时间，参数保持冻结。各段均早于训练期，不能替代未来季节的前瞻检验。','',
  '9/23–10/9 单独计算，平均偏差 10.76 点，高概率判定一致 13/17（76.5%），两项均未达标。10 月 4 日两模式近场低云为 89% 和 93%，主峰中云为 27% 和 18%，机位能见度约 6.0 公里。模型给出 70%，博主为 30%，为独立样本中最大高估。34 天平均正向偏差（逐日取高估部分，低估计零）由 3.26 降到 2.62 点，但平均绝对偏差由 6.09 增至 8.15 点，最大低估从 18 增至 30 点。网页在两模式近场低云均达七成时另行提示遮峰风险。','',
  '## 修正了什么','',
  '初版对云、能见度及降水分别加减分。远处来光通畅、无降水时，观景台到卡瓦格博的局地遮挡在总分中体现不足。v2 要求 EC 和 ICON 同时预报近场低云，再用主峰周边中云及连续两小时的 EC 机位能见度估计折减幅度。近地面能见度不能直接代表约 18.7 公里、向上倾斜的整条视线。','',
  '11 月 24 日，EC 预报机位能见度约 260 米，两模式近场低云为 83% 和 55%，主峰中云为 77% 和 60%，远处光路高云指标只有 2% 和 0%。博主给出 10%，两版分别给出 59% 和 33%。次日的博主回顾称前两晨未见雪山。11 月 25 日的 EC 机位能见度也很低，但近场两模式低云只有 6% 和 0%，未触发降权，预报保持 85%，博主给出 86%。[11 月 24 日预报](https://www.xiaohongshu.com/explore/6b03ed7e000000002b036c12) · [随后回顾](https://www.xiaohongshu.com/explore/6b04ce90000000001c031c91)','',
  '## 辅助现场核对','',
  '| 11/23–12/11 已核对的实况来源 | 日数 | 见到金山 | 初版 Brier | 修正版 Brier | 博主 Brier |','|---|---:|---:|---:|---:|---:|');
for(const [key,o] of Object.entries(output.observations))parts.push('| '+[key==='author_review'?'博主回顾，部分未细分机位':'独立现场笔记或观者留言',o.n,o.seen,o.v1,o.v2,o.ref].join(' | ')+' |');
parts.push('','分数越低表示预报与所记实况越接近。独立实况极少，实际命中率和各概率档的校准程度仍未知。博主预报常涉及梅里多个山峰或多个机位，飞来寺主峰的能见条件可能不同。','',
  '## 独立日期逐日记录','',
  '| 目标日 | 博主 | 初版 | 修正版 | 修正版偏差（百分点） | 当期来源 |','|---|---:|---:|---:|---:|---|');
for(const r of groups.externalAll)parts.push('| '+[r.date,r.ref+'%',r.v1+'%',r.v2+'%',r.v2-r.ref,'[事前预报](https://www.xiaohongshu.com/explore/'+r.id+')'].join(' | ')+' |');
parts.push('','原始资料按固定批次由 Open-Meteo 提供。依次运行 python3 research/solar/fetch_history.py 和 node research/solar/validate-sightline.mjs 可重算本表。初版回归训练和静态规则对照见[原始回测](回测报告.md)。[逐次起报数据](https://open-meteo.com/en/docs/single-runs-api)');
fs.writeFileSync(new URL('单日偏差复核.md',import.meta.url),parts.join('\n')+'\n');
