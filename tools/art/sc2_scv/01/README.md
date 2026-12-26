# SCV 01B · 资产源工程

以[制作卡](../../../../docs/units/sc2_scv/README.md)为当前依据。实际兵种 ID 为 `sc2_scv`，清单短名 `scv`。旧训练场的 `worker` 独立维护。模型与运行代码都以 +Y 向上、+Z 向前、驾驶员右侧为 −X。

## 从根目录重建

1. `node tools/art/sc2_scv/01/export.mjs`　按同一套装配和关节生成战场低模、高模与十段动作，参数 `Low` 或 `High` 可单独出一档。装配使用 [cab.mjs](cab.mjs)、[arms.mjs](arms.mjs)、[tracks.mjs](tracks.mjs)，表面复用火蝠 07 的金属磨损、法线、环境遮蔽和颜色处理。玻璃单独处理，不让透明面遮黑驾驶员。
2. `node tools/art/sc2_scv/01/blast.mjs --write`　提取三段飞散轨迹。独立装甲、工具、软管及履带分配见[战场分件](../../../../src/presentation/models/scv/blast.mjs)。输出均在 [01 目录](../../../../assets/units/sc2_scv/01)。
3. `blender --factory-startup --background --python-exit-code 1 --python tools/art/sc2_scv/01/studio.py`　用 Cycles 绘制透明头像、正交视图和多种作业姿势。只重建头像时末尾加 `-- Portrait`。按名称出图时可用 `-- Hero Rear Field Mining Side Low Attack Front Back Left Right Top Over Loss Gas`。姿态直接取自 GLB，灯光与游戏不同。
4. `node tools/art/sc2_scv/01/wire.mjs` 从战场低模导出 96 × 96 透明灰度生命线框。取 Stand 0.36 秒，单独调整转台和双臂取景，用深度、法线和舱窗材质区分外轮廓、内缝和反光。只输出 `SCV-01B-Wire-96.png`，血量色由 HUD 提供。
5. `npm run build` 和 `npm run build:showcase` 分别更新[主工程](../../../../StarCraft3.html)与[展示台](../../../../UnitShowcase.html#scv)。日常构建只读已入库资产。以上命令不包括测试。

## 绑定、动作与替换

[动作转接](motion.mjs)在导出时读取本地 `assets/placeholder-sc2/terran/models/scv.glb` 与 `scv_death.glb`。动作为开发期 `PLACEHOLDER_SC2`。保留片段相位、上体转动、两条作业臂的方向、钻轴自转和指爪间距，根据新臂长重算肘部、转台幅度、收起角度和软管。驾驶舱与底盘独立。原始动画和美术设计的归属分别记录，导出器不复制原版外壳。正式替换需重建两档模型与飞散轨道。

第一台进入场景时，按零件顺序把刚性面片合并为不透明壳体和透明舱罩，共用一套带独立骨骼矩阵的蒙皮。材质、几何和片段按工厂共享。GLB 的移动片段预演闭合履带循环。整局使用实际行程和绕 Y 轴的转角差，左侧减去 0.69 × 转角，右侧加上 0.69 × 转角。两侧板节各自沿闭合路径滚动，转台轻微反向跟随。挂点为 `DrillTip`、`WeldTip`、`Carry`。停驻、作业与运货切换沿用对局时钟。外部播放器的 `Walk Gather` 默认携带矿石，气罐由运行时或展示台选择。

[清单](../../../../src/units/scv.spec.json)的网格预算统计 GLB 原始材质图元。战场由[资产工厂](../../../../src/presentation/models/scv/asset.mjs)合批，实际性能与主画面、阴影通道绘制次数待实测。

## 01B · 色块和矿钻改型

同一资产目录更新。旧版取景保存在 [01A](../../../../docs/units/sc2_scv/01A/)。[原画](../../../../docs/units/sc2_scv/SCV-01B-Turnaround.png)更新后按右钻转轴重算两档实体、动作挂点和警示带，采集和近战规则不变。在上方导出和出图完成后，执行以下命令重建制作卡参考。

- `node tools/art/sc2_scv/01/fit-sheet.mjs`　输出两档绑定尺寸和十段动作中的工具行程，按同机位像素估算蓝色面积变化。
- `node tools/art/sc2_scv/01/review-paint.mjs`　读取 01A 及当前 Field、Over、Top 三个视图制作离线对照板。

雪地接触见[环境组件说明](../../../../src/presentation/stage/environment/README.md#雪地接触)。模型重新导出不会改写雪迹或雪量。
