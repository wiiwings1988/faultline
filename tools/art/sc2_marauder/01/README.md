# 劫掠者 · 01B3 战场档与结构图

主工程已切换到 [02D 穿戴式劫掠者](../02/README.md)。下列命令重建历史档。

## 01B3 历史本体

从工程根目录导出[下肢装配](../../../../docs/units/sc2_marauder/Marauder-01B3-Production.md)、[整身低模](../../../../assets/units/sc2_marauder/01/Marauder-01B3-Low.glb)与模型返图。低模使用 [legs-01b3.mjs](legs-01b3.mjs) 和原版上身成型代码。01B3 和 01B2 仅供离线对照。

```sh
node tools/art/sc2_marauder/01/export.mjs
node tools/art/sc2_marauder/01/fit-sheet.mjs --b3
node tools/art/sc2_marauder/01/fit-sheet.mjs --b3 --mirror
node tools/art/sc2_marauder/01/fit-sheet.mjs --b3 --march
node tools/art/sc2_marauder/01/fit-sheet.mjs --b3 --march --mirror
```

2026-12-21 按制作人要求撤下两根动力管、卡箍和接头，01B3 基础型由 13,236 面减至 12,088 面。旧 01B2 仍保留外露管线与 12,916 面断言，基础档 14,000 面预算和绑定包围盒容差不变。镜甲版由 11,360 面本体与运行时双肩组成，共 14,832 面。步态图按 60 Hz 取姿，直线匀速 67.2，第 91 和 97 帧取同一次落地停顿，第 136 帧停止行进。原始 Walk 只留在动作清单和原版外观。

## 01B2 历史本体

从工程根目录按顺序执行。出图无需进入游戏。整局用 `npm run build` 打包入库的 GLB，普通构建不自动重做模型。

```sh
node tools/art/sc2_marauder/01/export.mjs --b2
node tools/art/sc2_marauder/01/fit-sheet.mjs
node tools/art/sc2_marauder/01/fit-sheet.mjs --mirror
node tools/art/sc2_marauder/01/fit-sheet.mjs --weight
node tools/art/sc2_marauder/01/fit-sheet.mjs --mirror --weight
```

[结构交接与低背设定](../../../../docs/units/sc2_marauder/Marauder-01B2-Production.md)规定造型。[成型和表面色](foundry.mjs)、[头胸背与腰](cuirass.mjs)、[双炮、供弹管与肩壳](ordnance.mjs)、[下肢](legs.mjs)共同生成一份独立的 [Marauder-01B2-Low.glb](../../../../assets/units/sc2_marauder/01/Marauder-01B2-Low.glb)。导出器不读取参考模型。三张贴图取人族共用微贴图，翼徽用共用轮廓。普通肩甲置于索引末段，升级时截取 `unarmouredIndices` 之前的范围，复用球体和球座。

单网格按绑定空间出图，编辑器预览用蓝色。每顶点 `_BIND` 存两枚关节名索引与第二权重，`_PANEL` 存粗糙度、金属度、队漆或琥珀灯标志和法线强度。队漆最后一个分量为明暗系数。GLB 的 `Muzzle_R/L` 保存端面位置和方向，场内按同源的 `ports` 取挂点。刚性板件只跟一根骨，供弹管在背盒与肘部之间逐段混合。外置动作由[清单](../../../../src/units/marauder.spec.json)和[关节映射](../../../../src/presentation/models/marauder/rig.mjs)指定。

基础装配图读取本体和本地骨架的三张静态姿态。`--weight` 另出动作对照图，使用实际重装姿势控制器，逐帧独立取样，保留未调整的同姿对照。镜甲图使用运行时球座与球体几何，反光为示意。构建结果、专项与美术反馈分列在制作卡。

## 01B 历史底图

[制作卡与图纸](../../../../docs/units/sc2_marauder/README.md) · [内置生图提示词和输入次序](../../../../docs/units/sc2_marauder/Marauder-01B-Prompts.md)

在工程根目录使用项目已有的 Node.js、Three.js 与 `@napi-rs/canvas`。制图字体来自 macOS 的 Hiragino Sans GB、Avenir Next 和 Menlo。脚本只读取本地 `PLACEHOLDER_SC2` 参考与本轮原画，写入设定集和 `output/Marauder-01/`。不导出模型或动画，不参与整局构建。

```sh
node tools/art/sc2_marauder/01/measure.mjs
node tools/art/sc2_marauder/01/sheets.mjs
node tools/art/sc2_marauder/01/guides.mjs
node tools/art/sc2_marauder/01/compare.mjs
```

1. `measure.mjs` 从逆绑定矩阵、蒙皮与姿态采样重建尺寸表。两侧端面角点编号只适用下列原模。变更拓扑需重新选点。
2. `sheets.mjs` 读取尺寸表并用 `reference.mjs` 取姿，`panels.mjs` 负责正交投影、深度与结构分色。生成 Structure、Assembly、Motion 三张底图。
3. `guides.mjs` 生成绘制原画所用的灰模参考 Guide、Orthos、Field，均在 `output/Marauder-01/`。约 40° 的前后视图使用方位角 −28°、152°。这些图不含原贴图。
4. `compare.mjs` 读取保存在设定集的 Hero、Turnaround、Field、Low 四张原画，整图排入 Review、Alignment 与 Size 三页，保留原稿。三视图按 01B 的 667 px 全高排版，80 px 缩排沿用同一张斜俯画中的前后两人。若替换原画，重新量取样张边界与版面坐标。脚本不会调用图像生成服务。

参考文件位于 `assets/placeholder-sc2/terran/models/`。本次输入 SHA-256 如下。

```text
86f08ee21a336e380052fc2ac834be36a07b6c549f2254be02ccb52b241bfd60  marauder.glb
0ca1461abaf999678af11f79aaf543ee7edbd1ff78bdef9dcc23d5f5df79cddf  marauder_death.glb
```
