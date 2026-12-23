# 啄木鸟 04A 双箱反甲步兵

[制作卡](../../../../docs/units/sc2_marauder/README.md) · [设定图与原始说明](../../../../docs/units/sc2_marauder/Marauder-04A-Prompts.md) · [模型清单](../../../../src/units/marauder.spec.json)

从工程根目录执行。先确定 [手臂与双目镜](body-layout.mjs)和[支架、弹箱与铰轴](pods-layout.mjs)的安装关系，修改设计时先出人体、机构和镜盖三张设定图。装配图用实际低模和运行时姿势层取姿，反射与光照为示意。

```sh
node tools/art/sc2_marauder/04/body-design.mjs
node tools/art/sc2_marauder/04/pods-design.mjs
node tools/art/sc2_marauder/04/lids-design.mjs
node tools/art/sc2_marauder/04/export.mjs
node tools/art/sc2_marauder/01/fit-sheet.mjs --04a
node tools/art/sc2_marauder/01/fit-sheet.mjs --04a --march
node tools/art/sc2_marauder/01/fit-sheet.mjs --04a --carry
npm run build
```

## 绑定与运动

[行进图](../../../../docs/units/sc2_marauder/Marauder-04A-March.png)使用和主工程相同的[分层跑步动作](../../../../src/presentation/models/marauder/infantry-run.mjs)。前六格为左右承重换脚，后三格为转回 Stand 的过渡。各格相机跟随角色原点，地面标尺随行进距离移动。步态修改后只需重出装配图与行进图，无须重导模型。

机枪兵 12 B2 的腰、腿、胫部运动轴与劫掠者相容。复用原始非等距关键帧和 0.667 秒周期，保留 04A 的父骨与缩放，脚踝从 B2 的靴底坐标转换到 04A 的绑定轴。前掌按原有窄靴的触地高度和脚跟抬起程度屈趾。按原片 240 Hz 插值，以前后掌均在地面上下 0.032 模型单位内的样本拟合脚底中心沿 Z 的速度，右约 91.08、左约 90.66 战场单位/秒。选用 90.9 校准，实际移动倍率仅乘一次。

- 人体和背包在同一中立坐标系制作。+Y 向上，+Z 朝目标，角色右手为负 X。身体沿用原战场骨架的腰、腿、踝和趾轴。小肩甲随胸背，头盔绕颈转向。右手握镜，左手在行军时离镜摆动，停步后复握。用实际上下臂长度解算肘部，抬镜路径中段向前绕开胸甲。
- [姿势与装配](../../../../src/presentation/models/marauder/pod-rig.mjs)为每个实例增加 24 个刚性关节。胸背逆绑定矩阵提供公共中立坐标。导引器一个，头盔一个，手套两个，双臂四个，箱、盖、套筒和推杆各两个，独立弹头八个。弹头后退时发射点仍固定在孔口。历史名称 Muzzle_R/L 表示两侧首孔，实际射击使用对应侧和格号。
- [曲线来源](motion.mjs)均为本地 PLACEHOLDER_SC2。保留劫掠者的 Stand、Walk 胸背轨与原退场骨架。导出时从 Ghost Fidget Superior 取右手抬放高度，从 Spell B 取头与腕相对微动。从 Thor Spell A 取 0.833–1.266 秒的 MissilePod07 转角。以原角度进度驱动两只新箱，各翻转 70°。保留原画站姿，未移植幽灵长枪或雷神机体。
- 开合曲线来自本地 SC2 3.1.4 的 mods/swarm.sc2mod/base.sc2assets/assets/units/terran/merccommander/merccommander.m3。以 MissilePodDoor_005 相对首帧的角位移为准。Cover Start 前 0.266 秒与 Cover End 前 0.533 秒各按原片 30 Hz 关键帧记录，末角 106.93°。这条翻盖轨道只用于早期铰链版，现役 04A 从出厂起使用悬浮镜盖。外展行程、液压杆伸缩、左右握点和出弹退让均为本作设计。
- 原始供体无需在运行时另开场景或加载完整模型。驱动曲线随机制参数放在 04A GLB 的 extras.mechanism。依赖旧档成型算子和人族工业贴图。本体 GLB 保持单网格单材质。03 的历史清单在 ../03/field-manifest.json。

## 二代装配与交付资产

- [持镜分解图](../../../../docs/units/sc2_marauder/Marauder-04A-Carry.png)通过 `--04a --carry` 生成，按同一动作轴取起步、左臂往返、停步接镜和双手瞄准。
- [镜盖](../../../../src/presentation/models/marauder/floating-lids.mjs)作为运行时分件装在 PodR 和 PodL。机械翻盖收进箱体，每侧 396 面，主体与阴影同步悬升、开孔。出厂装配图直接采样此分件，反射为示意。旧的 `--mirror` 仅供追溯已撤销的机身防御试装。仅历史机械盖使用 `legacyHinges`。
- [实体弹](../../../../src/presentation/sc2/adjacency-flight.mjs)由 `adjacencyDart()` 生成，+Z 朝前，尖端为挂点，弹身长 22、直径约 4.8 战场单位。几何由战场特效模块按需创建并回收。所有自研 04A 实体弹离架时都带 `podAdjacency`，已取消防御研究、空中方镜与目标倒影。历史参考图只在 `--04a --legacy-echo` 时生成。
- [侵蚀](../../../../src/presentation/effects/mirror-erosion.mjs)读取目标可见快照的覆盖率与破甲状态。初次命中按 [目标表面采样](../../../../src/presentation/effects/erosion-surface.mjs) 取带面积权重的落点，使用 `suitBind` 或原始顶点位置跨图层定位。[黑银材质](../../../../src/presentation/effects/erosion-metal.mjs) 继承原模型着色，在一次战场绘制中临时替换并立即恢复。调整侵蚀后只需 `npm run build`，不用重导人物。
