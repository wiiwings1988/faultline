# 魔兽四族 Shift 队列的路点旗

本机《Warcraft III: Reforged》1.36.1.21015 的四族皮肤各指定一款路点旗。移动、攻击、巡逻共用这一组模型。四份模型都只有 `Birth` 和 `Stand 1`，没有按这三类命令区分的动画。现有资料能确认落点旗的资产、比例和动作。战场连线的颜色、虚实、宽度和出现时机仍需实机对照，不能由这些模型推定。

## 原始资源和动作

来源为 [war3skins.txt](../../参考/wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt) 各种族的 `WaypointIndicator` 和[本机资源索引](../../参考/wc3-placeholder/data/casc_all_files.txt)。配置使用 `.mdl` 后缀，实际读取 `war3.w3mod:_hd.w3mod:ui/feedback/waypointflags/` 下对应的高清 `.mdx`。表中时间是原始动作秒数。

| 种族 | 配置行 | 高清模型 | Birth | Stand 1 | LOD0 三角面 | 骨骼 |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 联盟人族 | 51 | `waypointflag.mdx` | 1.967 | 4.967 | 518 | 6 |
| 兽人 | 111 | `orcwaypointflag.mdx` | 6 | 6 | 2,070 | 10 |
| 暗夜精灵 | 195 | `nightelfwaypointflag.mdx` | 6 | 6 | 492 | 9 |
| 亡灵 | 280 | `undeadwaypointflag.mdx` | 6 | 6 | 1,286 | 6 |

路点旗约为相应建筑集结旗的一半。人族直接采用较小的几何和骨架，兽人、暗夜精灵、亡灵的 `cog_bind_jnt` 在两个片段里均含 0.5 缩放。导出后应按原轨播放，不用再次缩小。人族的旗面和旗杆在 `Birth` 起始 0.1 秒共同淡入。原始材质透明度 `KMTA` 以秒和透明度交替排列，随 GLB 场景的 `extras.wcWaypointBirthAlpha` 提供给表现层。其他三族没有这项材质动画。

人族、兽人的路点模型引用 `RallyPoint` 目录的贴图，暗夜精灵与亡灵引用 `WaypointFlags` 目录的贴图。贴图名称中出现 RallyPoint 不影响模型归属。四族都保留原始法线、材质和 ORM 的队色遮罩。

## 路点、集结点和点击提示

- 建筑的集结旗使用 `RallyIndicatorDst`，紧邻各族的路点旗配置。默认皮肤第 533 行把通用路点指向集结旗，四族皮肤都覆写了该项。应优先选择四族本身的路点资产。
- `TargetUnitConfirm`、`TargetPointConfirm` 分别出现在第 534、535 行。人族第 39 行还有 `AttackMarker`。这些是独立的标记配置，不能据此把 Shift 队列里的攻击落点换成另一套旗。
- 第 877 行的 `MinimapWaypoint` 和 [miscdata.txt](../../参考/wc3-placeholder/raw/war3.w3mod:ui/miscdata.txt) 第 371 行的 `PingWaypointColor` 属于小地图提示。战场连线及命令区分以项目的队列显示逻辑为准。

## 小地图落点

默认皮肤的 `MinimapWaypoint` 指向 `war3.w3mod:ui/minimap/minimap-waypoint.mdx`。本机索引只有通用模型。它使用同目录的 `minimap-waypointmarker.dds`，左右两格各 64 × 64 像素。左格是常亮方点，实际有色区域约 19 × 20 像素，右格是空心方框。两层均使用加色混合，模型的网格颜色为绿色，界面表里的白色提示乘色保留了原色。

模型唯一的 `Stand` 动作从 4000 毫秒到 4833 毫秒，标为不循环。方点保持原尺寸和亮度。外框从透明变亮，在 0.4 秒处达到不透明，再淡出，同时缩至初始尺寸的约 16.36%。原文件没有指定小地图上的最终像素大小或队列点保留时长。

离线索引的 `minimap` 字段包含以下数据。

| 字段 | 含义 |
| --- | --- |
| `source`、`texture` | 本地模型和原始纹理的 CASC 路径 |
| `url`、`color` | 内嵌 PNG 与原始 RGB 乘色。导出时已将灰度强度转换为透明度并应用绿色，可直接加色绘制 |
| `duration`、`loop` | 片段时长 0.833 秒，不循环 |
| `core.rect`、`echo.rect` | 方点和回波的源图裁切框，按左、上、宽、高排列 |
| `core.width`、`echo.width` | 原始模型的两个方形面片宽度 0.012、0.0274，供相对缩放使用 |
| `echo.alpha`、`echo.scale` | 原始 `KMTA` 透明度与 `KGSC` 等比缩放。每个键依次保存片段内秒数、值、入控制值和出控制值。相邻两键之间按起始值、起点出控制值、终点入控制值和终值作三次贝塞尔插值 |

## 本地构建与边界

在 WC/SC 工作树根目录执行 `python3 -B scripts/wc3-waypoints.py`。[导出脚本](../../scripts/wc3-waypoints.py)沿用[本地战场转换器](../../scripts/wc3-models.py)，使用 0.375 世界单位换算、LOD0、最长边 512 的贴图。输出在 `.work/wc3/waypoints/`，包括 `wc_human.glb.gz`、`wc_orc.glb.gz`、`wc_nightelf.glb.gz`、`wc_undead.glb.gz` 及记录来源和时长的 `index.json`。原始模型与贴图缓存留在该目录的 `raw/`。这是制作人提供的本机开发资源，统一标为 `PLACEHOLDER_WC3`，不随源码提交或公开发行。

本次完成离线导出。战场显示由[旗帜组件](../../src/presentation/stage/wc3-rally.mjs)接入，整局构建由主会话统一记录。未执行测试或开局验收。待实机复核连续追加命令、选中已有队列、攻击目标移动或消失、巡逻折返、重复落点、坡地及暂停时的实际画面。
