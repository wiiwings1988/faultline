# 七族整合版建筑照明

2026-12-28 · [整合版主入口](../../../StarCraft3.html) · [整合配置](../../../src/presentation/effects/integration-sites.mjs) · [本地构建记录](../../../.work/six-sites/build.log)

当前工作树为 `feat/wc-sc-integration`。本轮补齐星际人族之外六族常规建筑与形态 89 项。晴天暗调等主工程环境改动未随之整体合并。两个工作树可独立构建，未建立跨工作树源码依赖。

| 种族 | 配置数 | 载体和表现 |
| --- | ---: | --- |
| 星灵 | 15 | [晶面、星门和能量轨道](../../../src/presentation/effects/swarm-crystal-sites.mjs)。保留折跃，断电熄灭，恢复供能有短脉冲 |
| 异虫 | 18 | [虫茧、囊膜与巢口](../../../src/presentation/effects/swarm-crystal-sites.mjs)。亮度和组织光晕一起起伏。拔起时停用建筑照明，隐身肿瘤不向外投光 |
| 联盟人族 | 16 | [暖窗、灯笼、铁匠炉与奥术嵌件](../../../src/presentation/effects/wc-forts.mjs)。三档主城和四种塔按当前显示部件选择 |
| 兽人 | 12 | [门帘、火盆、锻炉、笼栏和图腾](../../../src/presentation/effects/wc-forts.mjs)。高阶大厅分别取对应火盆位置 |
| 暗夜精灵 | 13 | [古树眼部、灯笼、月井、手部微光与树根](../../../src/presentation/effects/wc-groves.mjs)。随当前骨架摆动，拔根不投地面光 |
| 亡灵 | 15 | [悬浮主楼、通灵塔、祭坛、矿井与献祭法阵](../../../src/presentation/effects/wc-groves.mjs)。幽火与符文按等级及工作状态显现 |

另有四项沿用原型。主宰孵育巢复用感染深渊，营养囊室复用进化腔，英灵圣殿复用圣堂武士文库，相位补给库复用锻炉。整合版同时复用[星际人族既有灯位](../../../src/presentation/effects/terran-fixtures.mjs)，军官学院和战地军需站分别沿用幽灵军校和工程站。中立设施和用户替换的自定义模型不套用这些坐标。

## 控制与资源

GM 面板的“建筑灯光”可关闭本次效果。场景使用[同一绘制批次](../../../src/presentation/effects/building-light-batch.mjs)和[按种族控制的光型](../../../src/presentation/effects/building-lights.mjs)。按实际着色网格、骨骼和原模型空间的发光点定位，只有明确的开口设置定向光束。具备施工截面的模型使用当前工架立柱，原生建造动画只读取当下可用挂点。挂点缺失时跳过，保留原有贴地、动画、战斗和视野规则。

[整合分支的既有战斗灯池](../../../src/presentation/effects/battle-lights.mjs)先处理战斗光，空余灯位再交给建筑。每栋最多请求一盏点灯。低、中、高档照明名额分别为一、二、三，灯具自身光晕不占额外硬件灯位。点灯不额外生成阴影图。模型加载仍采用[本地资源流程](../../../src/presentation/models/wc3/README.md)。

构建 `5e3dc0f9810e` 已完成。按制作人要求未打开游戏、未运行测试。未核验所有建筑的实际遮挡、等级切换、亮度和帧耗。
