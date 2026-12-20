# 劫掠者 01B · 原模底图和原画排版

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
