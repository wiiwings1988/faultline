# 星际三族工人作业与建筑阶段

本地开发版沿用制作人提供的《星际争霸Ⅱ》3.1.4.41219 原始模型，统一标为 `PLACEHOLDER_SC2`。游戏规则、采集数量和资源到账时机仍由模拟决定。表现只读取快照和可见事件。

## 作业与交付

| 环节 | 本地原始依据 | 战场表现 |
| --- | --- | --- |
| SCV 采集、施工和维修 | Liberty 的 SCV 与 `Work` 动作 | 沿用 SCV 01 的工装和机械臂。采集跟随 `DrillTip`，施工和维修跟随 `WeldTip`。按当前作业动作的相位采样原 SCV 的亮光、火星发射曲线。 |
| 矿骡采集和维修 | `MULEGather`、`MULERepair` 以及 `Stand Work` 系列动作 | 接合、作业循环、原地停工收臂。移动和战斗优先。火星来自 `Star2Part02sparks`。 |
| 探机采集和起建 | `ProbeHarvest`、`Star2Part03gather01`、`GasCube` | 保留现有钳间蓝光、接触脉冲和折跃点火。气体方块的粒子跟随携带挂点。 |
| 工蜂采集和建造 | `DroneHarvest`、`Work`、`ZergBuild` | 保留矿石碎片，补下颚附近的泥屑和粉尘。工蜂开始变建筑后由工地接管，沿用原有消耗工蜂的规则。 |
| 携带 | `CarryAnim` 和 `SOpAttachHardPoint` | 保留 SCV 01 自带矿气部件。其他工人的矿晶、气罐、气囊和气体方块继续使用原挂点。跨规则时按星际单位原有携带外观显示两个资源栏，黄金和木材沿用对应的矿晶和气体外观。 |
| 交付 | Void 的 `CarryMineralFieldMineralsDeath`、`CarryHarvestableVespeneGeyserGas*Death` | 实际交付时冻结上一帧货物的位置和朝向。晶体沿原关节曲线变化并消散，33 毫秒发出 8 片碎晶和 11 点蓝光。交气时 33 毫秒发出 8 团绿雾，66 毫秒展开一轮气浪。没有前一帧挂点时回退至事件点。 |
| 气矿 | `ExtractAnim` 与 `HarvestableVespeneGeyserGas*.Deplete/Restore` | 三族共用实际采气状态。工人处于采集舱内或已在可见工位接触矿井时开工，排队人数只用于饱和度。耗尽时切 B 组动作，停止排气，按 255、170、170 着色。恢复时回到 D 组和白色。 |

[Liberty ActorData](../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/actordata.xml) 的第 3291、3890、6681、7967 行起分别是四种工人。第 3849、5003、8126 行起是三种气矿。第 11853–11891 行定义携带物挂点。[Void ActorData](../../参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/actordata.xml) 第 9503–9540 行在携带行为结束时创建一次性演员，要求保持位置与旋转。[Void ModelData](../../参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/modeldata.xml) 第 7426–7436 行指向 `Crystal_Death.m3` 和 `GasCube_Death.m3`。

本作把一次性消散绑定到实际入账的 `delivery` 事件。死亡、移出视野、切换模型和重开都不会伪造交付。当前快照不区分高产矿货物，没有启用独立的高产晶体消散。工人自身动作沿用已有作业状态，目标及用途取可见的 `work`。待命、排队、走向工位不发射作业火花。

原表 `ExtractAnim` 把三族的采气动作统一到 1.981 秒。星灵吸纳舱的 `Stand D` 在原 M3 中没有骨骼关键帧，GLB 省去了这个动作。未枯竭且闲置时回到初始骨架姿势，保留 `Stand B` 给已枯竭的气矿。

## 工地与升级

- 人族脚手架取 `TerranBuild` 的 `Birth A–D`。地基扬尘、吊臂火星、闪光和焊烟按当前动作播放。指挥中心升级行星要塞、轨道指挥部时分别读取 `Morph A` 和 `Morph B` 的排气口。
- 星灵使用 `ProtossBuild` 的 `Stand Build Start / Stand Build / Stand Build End`。沿用既有核心、闪电、向内汇集的光点、能量罩和完工闪光，补原有薄雾、散射光点和竖向光迹。传送门变换时读取 `Gateway` 的 `Morph` 和 `Morph End`。
- 异虫使用 `ZergBuild` 的 `Build D Start` 破茧。孵化场、虫穴升级时读取共用 `Hatchery` 的 A、B 组变异动作。原始 `Spire` 和 `GreaterSpire` 的 `Morph` 未发现非零的独立粒子轨道，保留原骨骼动作。

发射器读取实际动画时间，停工、暂停及末帧静止时停止新增。切回视野只采当前阶段，避免补播整段积压。原始发射参数、贴图帧序列、尺寸、颜色、初速度和加速度经过战场单位换算。运行时采用两组共用图集批次，最多 1536 个粒子，预留 160 个交付位置。晶体共用 24 个循环实例。这个适配使用现有折跃闪电和光照，晶体的局部光强用于自身亮度。没有另建屏幕折射通道，也未逐项重建原引擎的粒子物理和动态灯。

## 导出与预热

[转换脚本](../../scripts/sc2-worker-effects.py)通过 `python3 -B scripts/sc2-worker-effects.py` 离线读取本地 CASC 和 XML，生成 `.work/sc2-worker-effects/index.json`，共 12 个 M3、24 组贴图与遮罩。原有 GLB 提供作业骨骼。原生贴图缩放后合成 1024 × 1024 的图集。[本地打包](../../scripts/sc2-worker-effects.mjs)将共享包注册为 `presentation/sc2/packs/worker-effects.js`。

[工人表现](../../src/presentation/stage/sc2-worker-effects.mjs)在场景加载时解码图集，使用战场目标预热晶体与[粒子批次](../../src/presentation/stage/sc2-worker-batches.mjs)。[模型工厂](../../src/presentation/models/sc2/index.mjs)按参战阵营预载携带模型，使用与实际携带一致的矿晶和气体材质。耗尽和恢复共用着色器，参数按每座建筑更新。

已完成原始数据核对、离线导出和整局构建。未运行测试或客户端。工人密集作业、暂停与换目标、交付方向、建筑升级，以及首次显示时的帧耗仍需实机验收。
