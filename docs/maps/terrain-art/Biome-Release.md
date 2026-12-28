# 全风貌接入与实机复查

2026-12-27 · [风暴矿脊 · 雨林降雨预览](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=jungle&weather=rain&direct=1) · [灰烬之地 · 冰原降雪](../../../StarCraft3.html?map=ashes&scenario=sc2&style=glacier&weather=snow&direct=1) · [工业试点](../../../StarCraft3.html?scene=storm-foundry&weather=rain)

10 种手选风貌已接入主工程。稳态帧率在本机约为 60 FPS。首次切换仍可能卡顿，自动冒烟和全量回归未通过。保留原试玩入口，未改变自然天气权重、地形通路或作战规则。

## 对标的范围

对照 [原视频](https://x.com/MengTo/status/2136478194568188283/video/1) 留存的 [4.6 秒](../../../.work/storm-foundry/visual-reference/ref.jpg)、[10.1 秒](../../../.work/storm-foundry/visual-reference/view10.1.jpg)、[38.6 秒](../../../.work/storm-foundry/visual-reference/view38.6.jpg)关键帧，以及[基地改绘](storm-riverside/02/02B-base.png)、[河岸改绘](storm-riverside/02/02A-riverbank.png)和重新打开的 [03.3 雨景](../../../.work/biome-release/03-3.png)。这次没有重新播放整段原视频。

- 晴天保留大范围战场视野。自然地貌用实际坡向安排层理和坡脚碎石，压实区与散料区使用不同粗糙度。人工地貌保留金属板和设施轮廓，原图保留源地格。
- 雨天减弱直射光，保留队色、发光构件和轮廓。高差地表复用深度和现有反射通道，按坡度、粗糙度、压实程度、雪层和水量筛选反射位置。只对有对应灯具的场景借用既有灯位。切换风貌和 GM 预览都不改规则天气。
- 参考视频采用近景。正常战场视距下能看到地形分区、局部冷暖和碎反光，门窗破损、积水中细小倒影仍不及视频近景。这里没有把参考片的整套暗夜曝光套到晴天和冰原。

## 画面对照

下图为本机主入口截图，点击可查看原图。选取地标和镜头位置沿用游戏 GM，额外的手动雨雪只用于检视表现。特别是太空平台和室内设施，强制降雨与自然天气发生率无关。

| 雨天地标 | 小雨 35% | 暴雨 100% |
| --- | --- | --- |
| 工业河岸 | [![小雨](../../../.work/biome-release/final/storm-focus/light-road.png)](../../../.work/biome-release/final/storm-focus/light-road.png) | [![暴雨](../../../.work/biome-release/final/storm-focus/rain-road.png)](../../../.work/biome-release/final/storm-focus/rain-road.png) |
| 雨林遗址 | [![小雨](../../../.work/biome-release/final/storm-focus/light-jungle.png)](../../../.work/biome-release/final/storm-focus/light-jungle.png) | [![暴雨](../../../.work/biome-release/final/storm-focus/rain-jungle.png)](../../../.work/biome-release/final/storm-focus/rain-jungle.png) |
| 熔岩裂谷 | [![小雨](../../../.work/biome-release/final/storm-focus/light-volcanic.png)](../../../.work/biome-release/final/storm-focus/light-volcanic.png) | [![暴雨](../../../.work/biome-release/final/storm-focus/rain-volcanic.png)](../../../.work/biome-release/final/storm-focus/rain-volcanic.png) |

| 满雪区域 | 高光调整前 | 高光调整后 |
| --- | --- | --- |
| 海岸 | [![原雪面](../../../.work/biome-release/flat-v2/coastal-base/snow-original.png)](../../../.work/biome-release/flat-v2/coastal-base/snow-original.png) | [![调整后](../../../.work/biome-release/snow-release/coastal-base/snow-original.png)](../../../.work/biome-release/snow-release/coastal-base/snow-original.png) |
| 平地训练 | [![原雪面](../../../.work/biome-release/flat-v2/training-base/snow-original.png)](../../../.work/biome-release/flat-v2/training-base/snow-original.png) | [![调整后](../../../.work/biome-release/snow-release/training-base/snow-original.png)](../../../.work/biome-release/snow-release/training-base/snow-original.png) |

相同开场机位下，对截图缩至 480 × 300 后的中心战场区域取样。RGB 三通道同时达到 250 的像素占比，海岸由 34.99% 降至 2.29%，平地由 28.93% 降至 3.09%。这个值用于检查亮部挤成白块的情况。[亮部取样](../../../.work/biome-release/brightness.json)

## 逐风貌截图索引

风暴矿脊主矿开场机位，点击风貌可进入对应的主入口对局。最后一列为同局切换至指定地标后的画面。

| 风貌 | 改前晴天 | 改后晴天 | 降雨 | 降雪 | 暴雨地标 |
| --- | --- | --- | --- | --- | --- |
| [丛林 · 盘根抱石](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=tree&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-tree.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-tree.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-tree.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-tree.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-tree.png) |
| [工业 · 风纹地表](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=road&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-road.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-road.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-road.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-road.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-road.png) |
| [丛林 · 雨林遗址](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=jungle&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-jungle.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-jungle.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-jungle.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-jungle.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-jungle.png) |
| [荒原 · 砾风台地](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=badlands&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-badlands.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-badlands.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-badlands.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-badlands.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-badlands.png) |
| [太空平台 · 轨道前哨](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=orbital&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-orbital.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-orbital.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-orbital.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-orbital.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-orbital.png) |
| [室内设施 · 深井机库](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=facility&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-facility.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-facility.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-facility.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-facility.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-facility.png) |
| [熔岩 · 黑曜裂谷](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=volcanic&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-volcanic.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-volcanic.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-volcanic.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-volcanic.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-volcanic.png) |
| [沙漠 · 赤砂油沼](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=desert&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-desert.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-desert.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-desert.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-desert.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-desert.png) |
| [冰原 · 霜脊冻湾](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=glacier&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-glacier.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-glacier.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-glacier.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-glacier.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-glacier.png) |
| [暮光 · 星痕遗迹](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&style=twilight&direct=1) | [原图](../../../.work/biome-release/ref/storm-base/clear-twilight.png) | [晴天](../../../.work/biome-release/after/storm-base/clear-twilight.png) | [雨天](../../../.work/biome-release/after/storm-base/rain-twilight.png) | [雪天](../../../.work/biome-release/after/storm-base/snow-twilight.png) | [地标](../../../.work/biome-release/final/storm-focus/rain-twilight.png) |

## 帧率与长帧

使用同一台 Mac、Chrome 159.0.8154.113、WebGPU 高画质、1600 × 1000 窗口、1× 战场视距。风暴矿脊的 10 种手选风貌加灰烬原图、海岸与平地，各测晴、暴雨、雪。每条独立进图，关闭敌方 AI，对局正常计时。每档天气切换后等待稳定，连续测约 3 秒，结束后截图。两版均在隔离浏览器固定了规则天气开局种子，正式入口仍随机。按主画布 WebGPU 取帧调用统计，按总耗时加权。未测显示器物理呈现时间。

| 39 组稳态样本 | 平均 FPS | 最长间隔 | ≥ 50 ms |
| --- | ---: | ---: | ---: |
| 改前 | 60.00 | 29.2 ms | 0 |
| 推广版 | 60.00 | 28.4 ms | 0 |

每侧约 116 秒有效采样，受 60 Hz 限制。不能推断 GPU 负载完全相同，也不能据此保证其他硬件或每一帧。配对样本对应 [改前 281e27d3468c](../../../.work/biome-release/start.hash) 和 [推广版 02f473f75586](../../../.work/biome-release/build2.log)。后续单独优化地标贴合、平地大范围雪迹上传和雪面亮部，分别做切换和满雪复查。最终构建为 [dfe018ae14ad](../../../.work/biome-release/build5.log)。[逐组数据](../../../.work/biome-release/perf.json)

### 需要单列的开销

- 风暴矿脊首次切雨林，改前约 1588 ms，分帧及局部贴合后同一路径约 280 ms。首次切回白盒曾出现 2933 ms，单独重测约 222 ms，之后晴天复查约 92 ms。灰烬之地首次回基础地表也出现过约 1026 ms 的停顿。保留这些异常，不将首次切换算作稳态帧率的一部分。[切换记录](../../../.work/biome-release/switches.json)
- [荒原雪天双基地围攻](../../../.work/snow-siege-1226/biome-pressure/first-assault.png)中两名敌方死神分别在第 147、682 步阵亡，随后坦克和步兵继续攻城并[正常结算](../../../.work/snow-siege-1226/biome-pressure/end.png)。平均 59.45 FPS，最长间隔约 119 ms。此次没有同编制、同到达时刻的改前荒原交火样本。[战斗时序](../../../.work/snow-siege-1226/biome-pressure/run.log)

[最终构建暴雨复查](../../../.work/biome-release/final-review.log)再走完 10 种风貌及 3 个回退选项。最大切换间隔为 282.2 毫秒，回到白盒时为 62.7 毫秒。未发现画面停更、GPU 校验失败或设备丢失。

## 渲染正确性和未通过项

改前同局从雨林进入荒原时出现 [已销毁 PMREM 仍被提交](../../../.work/biome-release/before/storm-base/work.jsonl)。WebGPU 现保留固定采样目标，切换时复制各面和粗糙度层，连同预热目标总量仍有上限。另修复离屏分块带回旧岩石材质、风程回采时倒退的问题。平地和海岸按实际变化的像素收窄上传区域，训练场和海岸的 641 × 417 雪迹图 GPU 读回与 CPU 数据一致。见[平地](../../../.work/biome-release/surface-training.log)和[海岸](../../../.work/biome-release/surface-coastal.log)。

连续切换路径包括[风暴矿脊](../../../.work/biome-release/final-storm-focus.log)、[灰烬之地](../../../.work/biome-release/final-ashes-base.log)、[海岸](../../../.work/biome-release/final-coastal-base.log)、[平地](../../../.work/biome-release/final-training-base.log)和[本地 96 × 64 矩形布局](../../../.work/biome-release/local-retry.log)。包含原图、基础地表、白盒回退及地标定位。监测页面报错、设备丢失、画布停更和 HDR 缓冲非有限值，成功完成的复查中未见上述故障。常规 Chrome 菜单的 [WebGPU](../../../.work/biome-release/menu-default.png) 和 [WebGL2](../../../.work/biome-release/menu-webgl.png) 快速训练都能进入并继续计时。WebGL2 未跑全风貌矩阵。

**未通过整体验收。** [自动冒烟](../../../.work/biome-release/smoke4.log)在软件渲染浏览器启动战场时超过原有 20 秒限制。测试已适配菜单解锁和 HUD 异步挂载，超时限制与图像断言未变。[verify](../../../.work/biome-release/verify-release.log) 通过编译和架构检查，420 项中 398 项通过、22 项失败，后面的整套浏览器验收未自动执行。失败项在 [f8cc90c 检查点复跑](../../../.work/biome-release/checkpoint2.log)中均可复现，按测试名比对[没有新增失败项](../../../.work/biome-release/verification.json)。[地表专项](../../../.work/biome-release/env-last.log) 105 项有 104 项通过，剩余失败是海岸对局的旧账本长度断言。未改动经济、编制、寻路和战斗规则。天气和医疗兵的类型依赖调整经过去类型后的[输出比对](../../../.work/biome-release/type-identity.json)。
