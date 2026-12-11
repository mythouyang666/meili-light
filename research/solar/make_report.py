"""Write an auditable Chinese report from the actual held-out predictions."""
import json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent
r=json.loads((ROOT/'results.json').read_text());scores=r['scores']; held=[x for x in r['dates'] if x['group']=='test']
base='https://www.xiaohongshu.com/explore/'
def link(note,label):return '['+label+']('+base+note+')'
def row(title,x):
    return '| '+title+' | '+str(x['n'])+' | '+str(x['mae_pp'])+' | '+str(x['rmse_pp'])+' | '+f"{x['high_matches']}/{x['n']}"+' |'
text=['# 飞来寺日照金山概率初版回测','', '本页保留 v1 的冻结结果。加入视线遮挡修正后的发布验收见[单日偏差复核](单日偏差复核.md)。','',
      '本次以“一块打工砖（梅里金山预测）”的次日预报为参照。实际观测单独列出。总计 '+str(len(r['dates']))+' 个目标晨，其中训练 '+str(scores['candidate_train']['n'])+' 天，连续留出 '+str(len(held))+' 天。',
      '', '## 发布验收','', '用户要求留出日期的平均绝对误差 ≤10 个百分点，同时按 70% 分界的高概率判定一致率 ≥80%。本次'+('达到' if r['release'] else '未达到')+'联合条件。','',
      '| 方法 | 留出日数 | 平均绝对误差（百分点） | 均方根误差（百分点） | 高概率判定一致 |','|---|---:|---:|---:|---:|']
for key,label in [('candidate','拟合后的 EC＋ICON'),('static','固定云量规则'),('training_median','训练期博主概率中位数'),('previous_blogger','沿用上一条博主概率')]:
    text.append(row(label,scores[key]))
s=scores['candidate'];text+=['',f"博主在留出组给出 {s['ref_high']} 个高概率日。新模型多报 {s['false_high']} 天，漏判 {s['missed_high']} 天。选定的回归形式为 {r['link']}，岭回归惩罚系数为 {r['ridge']}。", '',
'## 计算口径','',
'固定从目标日的前一日 00 UTC 起报，提取 ECMWF IFS 与 ICON Global 在目标日出前后的分层资料。模型资料在日出前已经发布，不同时次的现场回顾不作为模型输入。两套模式的云量特征按 60% 与 40% 汇总。能见度采用 EC 的地面变量。GFS 不参与此次拟合。',
'',
'以卡瓦格博山顶直射时刻为基础，使用太阳中心高度 −0.5°、0.25°、1°，等效地球半径 8500 公里，假定云顶 8、10、12、14 公里。取日出实际方位上的 7 个远端格点，最远采到 382 公里。−0.5° 时，对 10 和 12 公里云顶算得约 321 和 382 公里，与博主更新后的文字相符。实际云顶未知，扇区由中心线近似，高于 12 公里的部分远端光路超出采样范围。',
'',
'山顶至机位方向采用 12 个分段格点近似低云空间平均，距离权重 1.2、1.0 和 0.8。数值模式原生网格较粗，多个坐标可能对应同一格点。加入主峰与周边中云、高云、降水、地面能见度，以及日出前低云持续性、中高云消散和反弹。风切变只在 ICON 有可用的地面以上气压层时辅助判定。当地高海拔使原图的 800 hPa 和 925 hPa 常在地面以下；本试验仅尝试有效的 700–600 hPa 风差。地面能见度和模式分层云量都与实测的山体视线遮挡存在差异。',
'',
'博主未公开完整的概率映射、全部云顶分档和动力修正系数。本站用训练日期拟合单调回归，用按周分块交叉验证选择链接函数及惩罚系数。留出组只用于最终检验。误差指标用于衡量模型对博主次日预报的接近程度。'+link('663b5176000000001e034526','技术笔记')+' · [起报归档说明](https://open-meteo.com/en/docs/single-runs-api)',
'', '## 辅助实况对照','',
'日期只按可追溯的具体记录入表。雾浓顶的实况不能直接用于判断飞来寺低云是否挡峰。独立样本很少，发表偏好也可能使有影像的成功日占比偏高。Brier 分数按预测概率与 0/1 实况之差的平方求平均，越低越好。','',
'| 留出期实况来源 | 样本 | 出现 | 本模型 Brier | 博主 Brier |','|---|---:|---:|---:|---:|']
for key,v in r['secondary'].items():
    text.append('| '+{'author_review':'博主事后回顾，部分未细分机位','independent':'独立现场笔记或观者留言'}[key]+' | '+' | '.join(str(v[k]) for k in ('n','observed','candidate_brier','blogger_brier'))+' |')
text+=['','## 逐日验收','', '| 目标日 | 博主 | 新模型 | 相差（百分点） | 原帖 |','|---|---:|---:|---:|---|']
for d in held:
    text.append(f"| {d['date']} | {d['reference']:.0f}% | {d['candidate']:.0f}% | {d['candidate']-d['reference']:+.0f} | "+link(d['note_id'],'发布记录')+' |')
text+=['','## 复现与覆盖范围','','历史数据采自 Open-Meteo 单次起报接口，保留所需时段于 runs/。reference.tsv 为每日事前参照，observations.tsv 记录辅助实况及来源。用 Node 24 和含 NumPy 的 Python 运行以下命令。','','```sh','python3 fetch_history.py','python3 backtest.py --fit-only','python3 backtest.py','python3 make_report.py','python3 predict.py 2026-12-11','```','','本轮验证覆盖 2026 年 10 月下旬至 12 月上旬的次日日出。尚需另行检验雨季、其他预报提前量和其他机位。']
(ROOT/'回测报告.md').write_text('\n'.join(text)+'\n')
