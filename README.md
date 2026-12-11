# 梅里光影

[梅里雪山光照预报](https://mythouyang666.github.io/meili-light/) 是独立的 GitHub Pages 站点，提供日照金山、低角度月照金山和月照银山的拍摄窗口与集合预报参考概率。在页首切换飞来寺或雾浓顶，所选日期会保留，分享链接会带上机位和日期。无需账号。日期均按北京时间解释，夜间归入日落所在日。

## 专业模式

在“观赏预报”旁打开专业模式，或访问[飞来寺专业预报](https://mythouyang666.github.io/meili-light/?site=feilaisi&mode=pro)。切换机位、日期或分享时会保留所选模式。普通模式继续显示原有的三类光照预报。

近期专业诊断使用地面预报的同一次起报和同一个日出参考时刻，分别展示机位低云、靠山一侧低云、机位至主峰视线中点的云量、海拔 6,740 米的峰顶云量，以及朝日出方位的 7 个光路采样点。可展开机位高度剖面查看云量随海拔的变化。垂直诊断采用有压层数据的 ECMWF IFS 0.25° 与 ICON Global。气压层云量由湿度估算，只在有值且位于模式地面以上的相邻高度间插值。云上可见性是定性判断，尚无无人机实拍校验。仅有集合资料的日期显示集合诊断。新增剖面缺报时仍可查看原有地面概率。[数据说明](https://open-meteo.com/en/docs/single-runs-api)

## 观景台

| 机位 | WGS84 坐标 | 至卡瓦格博主峰 | DEM 地面海拔 |
|---|---|---:|---:|
| [飞来寺](https://www.openstreetmap.org/node/3154070663) | 28.44120°N，98.87618°E | 18.7 公里，269° | 3433 米 |
| [雾浓顶十三白塔迎宾台](https://www.openstreetmap.org/node/551208116) | 28.45011°N，98.91100°E | 22.1 公里，267° | 3553 米 |

两处共用卡瓦格博峰顶的受光条件。机位日月升落、晨暮光、越岭时刻按各自的经纬度、高度与山脊剖面计算。近期日照预报分别提取机位气象格点，并沿各自至主峰的方向取 12 个近场低云样点。雾浓顶沿用飞来寺拟合系数，尚缺雾浓顶独立实况校准。全球模式可能将邻近观景台映射到同一气象格点。月光及远期日照使用集合预报，按实际机位与天文窗口计算。

## 计算范围

- 两处观景台均以[卡瓦格博主峰](https://www.peakbagger.com/peak.aspx?pid=6530)为目标，坐标 28.438631°N、98.684911°E，峰顶海拔 6740 米。受光计算采用主峰近似东坡。
- 太阳、月亮的地平坐标和照明比例由 [Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy) 在本地计算。时刻以分钟显示。天文晨暮光采用太阳中心在地平线下 12 至 18 度的定义，天文黑夜低于 −18°，摄影蓝调约为 −6° 至 −4°。可参阅[美国海军天文台](https://aa.usno.navy.mil/faq/RST_defs)与[蓝调时段定义](https://www.timeanddate.com/astronomy/blue-hour.html)。
- 峰顶与机位的东侧地平线分别从 [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) 的 Skadi 一角秒高程计算，计入地球曲率和近似折射。按 0.5° 方位采样，主峰搜索约 150 公里，机位约 55 公里。地形分辨率和折射误差会影响时间。月升和日出为本地水平地平线时刻，越岭时刻另列。峰顶可能更早受光。
- 晨间金山从日面上缘越过主峰地形视界算到太阳中心高度 4°。夜间以坡度 45°、朝向 89° 的雪坡作近似，入射方向与坡面法线夹角的余弦至少为 0.15。月照金山要求月面至少 65% 受光，月面上缘露出主峰东侧地形，且月亮中心高度小于 4°。只保留飞来寺太阳中心高度低于 −12° 的部分，从傍晚降到 −12° 起，到次日清晨升回 −12° 为止。此经验门槛用来减少暮光或晨光仍强时的误报，尚未用当地实拍样本标定。月照银山要求太阳低于 −10°、月面至少 50% 受光、月亮高度至少 4°。暖色和银色外观还取决于气溶胶、雪况、云和相机白平衡。
- 两张月光卡片的“下一次窗口”从所选观测夜之后逐夜计算，最多向后查 62 晚。即使当晚已有窗口、天气资料缺失或过期，也可跳转到下一次天文窗口。只有在气象模式覆盖时才显示参考概率。
- 近六天日照金山优先采用 EC IFS 与 DWD ICON Global 的同次起报。云量按 6∶4 汇总，结合机位能见度、日出方向光路、主峰中云、机位与峰顶间低云和云层演变。模型会在两模式都预测到近场低云且主峰有中云时下调参考概率，持续低能见度会加重下调。概率以博主次日预报作为拟合参照。只有前一日北京时间 08 时起报接受过回测，其他提前量均注明趋势参考。详见[单日偏差复核](research/solar/单日偏差复核.md)和[气象资料说明](https://open-meteo.com/en/docs/single-runs-api)。最新批次缺少必需变量时，尝试前一至两个 12 小时批次，页面显示实际起报时间。
- 月光概率与无 EC＋ICON 输入的日照趋势使用 [Open-Meteo Ensemble API](https://open-meteo.com/en/docs/ensemble-api) 获取 ECMWF IFS ENS 和 NOAA GEFS Seamless 逐小时资料。按峰顶、机位和东北、东、东南约 50 公里共五个位置请求各成员的云量、小时降水和气压层湿度。数据实际覆盖有限，远期常仅余 GFS。上游空间分辨率约 25 至 50 公里，不能分辨个别山脊云、谷雾或局地降水。
- 逐成员条件见 [src/model.mjs](src/model.mjs)。主峰和机位总云量分别不超过 60% 和 75%，主峰 500 hPa 和机位 600 hPa 相对湿度分别低于 88% 和 90%，两处小时降水均小于 0.2 毫米。光源低于 12° 时，最接近来光方向的远处格点总云量须不超过 60%。湿度、云量线性插值，小时降水取包含该时刻的时段。有效成员不足 80% 不给该模式的概率。
- 两种模式的符合条件成员比例等权平均，任一模式缺报则注明单模式。每个窗口在可用时刻中优先选择双方都有资料、综合比例最高的时刻。展示的是该时刻的参考概率，未用实景样本校准，也不代表整晚连续可见的概率。

## 运行与发布

使用 Node.js 24。以下命令生成浏览器脚本和气象快照。随后可以直接打开 public/index.html，也可以访问本地 8080 端口。

```sh
npm ci
npm run build
node --test test/*.test.mjs
node scripts/update.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory public
```

GitHub Pages 来源选择 GitHub Actions。[自动发布工作流](.github/workflows/publish.yml) 在推送、手动触发和每三小时的第 27 分钟运行。定时任务可能受队列影响。刷新失败时不部署空数据，浏览器在文件超过 12 小时或无法获取时直连同一 EC/GFS 接口重新计算，优先显示最新成功快照，超过 36 小时的资料不再显示。上期预报明确标注实际获取时间。预报文件只随站点发布，不写入 Git 历史。

重新生成东侧地平线时，从 `https://s3.amazonaws.com/elevation-tiles-prod/skadi/N28/N28E098.hgt.gz` 所在的公开数据集中按相同路径规则获取北纬 27、28、29 度和东经 98、99、100 度的九个瓦片，运行 `node scripts/horizon.mjs 瓦片目录`。

## 数据与素材

- 日月时刻单元测试参考 [飞来寺日历](https://www.timeanddate.com/sun/@10140350?month=12&year=2026)和[飞来寺月历](https://www.timeanddate.com/moon/@10140350?month=12&year=2026)。测试覆盖新月、满月、跨日、夏季和缺测。天文时刻对照不能验证天气预报准确率。
- 图像 [Kawagarbo Sunrise banner](https://commons.wikimedia.org/wiki/File:Kawagarbo_Sunrise_banner.jpg)，归零者，授权 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。保持原文件，网页自适应裁切并叠加明暗渐变，图片及其展示改编沿用相同许可。
- Astronomy Engine © Don Cross，MIT 许可文本随库文件保留。地形来自 Mapzen / SRTM，机位来自 © OpenStreetMap contributors。气象数据来自 [Open-Meteo](https://open-meteo.com/)、ECMWF、DWD 和 NOAA，经本站进行条件筛选与汇总，数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名。
