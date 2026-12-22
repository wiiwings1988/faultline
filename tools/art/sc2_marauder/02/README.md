# 劫掠者 02D · 穿戴式雷神

[当前制作卡](../../../../docs/units/sc2_marauder/README.md) · [多视图和部件约定](../../../../docs/units/sc2_marauder/Marauder-02D-Production.md) · [运行时清单](../../../../src/units/marauder.spec.json)

从工程根目录执行。模型源只读本作设定图、共用翼徽、工业微贴图和手工布置的装备数据。GLB 不包含参考模型、外置动作或整张设定图。

```sh
node tools/art/sc2_marauder/02/export.mjs
node tools/art/sc2_marauder/01/fit-sheet.mjs --02d
node tools/art/sc2_marauder/01/fit-sheet.mjs --02d --mirror
node tools/art/sc2_marauder/01/fit-sheet.mjs --02d --march
node tools/art/sc2_marauder/01/fit-sheet.mjs --02d --mirror --march
npm run build
```

- [胸腹与面罩](wearer.mjs)以分层腹甲接腰带，从 02D 吞弹原画的面罩区域为金色镜片烘入低分辨率顶点色。面罩没有独立可动人脸。若变更原画，需重新标定面罩四角。
- 导出时在绑定姿势下调用[火蝠的几何遮蔽烘焙](../../firebat/07/model/finish.mjs)，按部件为队漆、标志和外壳保留亮度下限。仅在烘焙空间内缩放、居中。结果通过顶点色与 `_PANEL.w` 携带，取代旧腰部高度近似。镜面反射仍由独立材质控制。[局内材质](../../../../src/presentation/models/marauder/field.mjs)按每像素覆盖的战场尺寸减弱远景微法线，离线装配图只显示分色和结构。
- [肩梁](bridge.mjs)、[炮架](cannons.mjs)、[髋腿](legs.mjs)在同一绑定空间装配。[表面通道](shell.mjs)沿用 01 的成型算子和[共用导出器](../write-field.mjs)，额外给每个顶点写入 `_MIRROR`。第一分量依次以 0、1、2 表示固定材质、可镜化甲壳、基础型接缝。第二分量的负、正、零分别表示自身右肩、左肩、无受击波纹。末两项为沿甲面展开的波纹坐标。
- 两个状态共用缓冲区。仅基础型绘制末尾的 616 个三角面。升级后以 `platedCount` 截止，保留完整肩壳，移除外露的限位片与接缝。导出预算 14,000 面，基础型 13,840 面，镜甲型 13,224 面。旧档的面数、绑定校验和导出命令保留。
- 组装图与步态图共用现有本地动作包。出图读取原骨架，不绘制参考网格。立姿与抬炮使用劫掠者。行走直接播放雷神 Walk，与主工程使用同一套装甲映射。图中的反射为离线近似示意。步态图每秒取 60 帧，前六格从第 14 帧起每隔 20 帧展示左右脚交替，跨过第 120 帧的循环接缝后于第 136 帧停止。交战、滑步、着色器编译和性能以制作人发起的主入口验收为准。
- 02D 步态图的行进距离按清单 `runtime.groundMovement.customRosterBaseSpeed` 换算，常速时 `marauderWalkRate` 为 1。局内同名快照字段相对自研底盘常速计算。修改底盘速度后同步清单和两版步态图，01B3 历史图沿用 67.2。
- [旧步态控制器](archive/thor-walk.mjs)仅保留先前 120 帧采样与强制承重窗口的专项基线。现行代码直接以 [原片](../../../../src/presentation/models/marauder/thor-walk.mjs) 驱动 [02D](../../../../src/presentation/models/marauder/weight-02d.mjs)，模型无需重导出。
