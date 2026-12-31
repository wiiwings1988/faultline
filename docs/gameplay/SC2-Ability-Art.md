# 星际三族普通武器与非英雄能力的释放、命中和持续效果

按 [SC2_ABILITIES](../../src/units/sc2-terran.ts) 核对 81 个入口。按使用者归类为泰伦 39 项、异虫 26 项、星灵 16 项。表内包括已经有专用模型、动作或战场表现的能力。中立资源与英雄技能不额外计入 81 项。施法前指示器、视野、伤害、科技要求和冷却仍由各自模块负责。

## 普通武器

[本地武器目录](../../src/units/sc2-gamedata.generated.ts)中有 54 个带武器的单位或建筑形态，共 63 条武器挂接，引用 62 个不同的根效果。毒爆虫的单位攻击和建筑攻击共用 `VolatileBurst`。母舰、航母和拦截机按各自真实发射关系处理。静态核对范围如下。

| 阵营 | 形态 / 武器挂接 | 已核对的单位和建筑 |
| --- | --- | --- |
| 泰伦 | 21 / 23 | SCV、陆战队员、火蝠、劫掠者、死神、幽灵、恶火、恶蝠、攻城坦克两种形态、飓风、雷神、维京两种形态、解放者两种形态、自动机炮台、女妖、战列巡航舰、行星要塞、防空导弹塔 |
| 异虫 | 16 / 22 | 工蜂、跳虫、毒爆虫、虫后、蟑螂、破坏者、刺蛇、潜地的潜伏者、飞龙、腐化者、巢虫领主、巢虫、蝗虫、雷兽、脊针爬虫、孢子爬虫 |
| 星灵 | 17 / 18 | 探机、狂热者、追猎者、哨兵、使徒、黑暗圣堂、执政官、不朽者、巨像、凤凰、虚空辉光舰、先知、风暴战舰、航母、拦截机、母舰、光子炮台 |

攻击来源与到达时机由[武器分派](../../src/presentation/sc2/weapon-art.mjs)与[战场效果](../../src/presentation/sc2/vfx-runtime.mjs)共同处理。

- 探机、哨兵、执政官、先知、拦截机、母舰、虚空辉光舰、巨像和对地解放者各自读取相应 M3 束带。武器 ID 优先于音效样式，执政官普攻和净化新星分开。防空塔用自己的 Longbolt 弹体，巢虫领主使用 Symbiote。航母只指挥拦截机出动。
- SCV、近战武器和毒爆虫自爆保留专有动作与受击反应。脊针爬虫使用皮肤绑定的 `Ref_Weapon / Attacher` 伸缩，潜伏者沿实际搜索表给出的 10 个位置逐段露出原地刺。视觉上的短延迟不改伤害结算。
- [枪口选择](../../src/presentation/models/sc2/weapon-sockets.mjs)对照 ActorData、AttachMethodData 和 ModelData。女妖的两处发射点是 `Ref_Hit 01/04`，战列巡航舰按对空、对地与大和炮分组，地堡从面向实际目标的射口发射。并行驻军连射保留各自起点。
- 有确认命中的常规弹体按当前武器的 M3 绑定和游戏中的 20 Hz 飞行时长播放。弹体跟随最后可见的目标挂点，在命中事件出一次接触效果。落点不再重复叠加飞行结束的爆炸。范围法术的普通受击事件保留身体和护甲反应。角色的世界坐标已包含飞行高度。

## 泰伦

| 能力 ID | 触发位置与采用的美术 |
| --- | --- |
| `stimpack` | 注射和结束分别取 `StimpackStartImpact`、`StimpackEndImpact`，保留原有角色状态和加速。 |
| `kd8_charge` | `KD8ChargeWeapon` 磁雷沿抛物线飞向实际落点，`KD8Charge` 的 Death 播放爆炸。可独立传入飞行时间和命中事件。 |
| `snipe` | `GhostSnipeAttackLaunch`、`GhostSnipeAttackBeam`、`GhostSnipeAttackImpact` 分管枪口、轨迹和命中。 |
| `ghost_deploy`、`ghost_pack` | 本作幽灵阵位的专用展开、收拢动作。沿用本作模型。 |
| `emp_round` | 保留既有 EMP 飞弹与命中组。按实际命令区分自制幽灵和常规幽灵的半径。 |
| `cloak_toggle` | 模型使用既有隐形材质，切换时叠加 CloakUnitImpact。 |
| `morph_hellbat`、`morph_hellion` | 复用恶火与恶蝠的原变形骨骼。 |
| `burrow_mine`、`unburrow_mine` | 诡雷潜地及钻出动作，叠加 `BurrowFXSmall` 的对应动作。 |
| `sentinel_missile` | 寡妇雷发射时用 `WidowMineAttackLaunch`。原 Swarm 的地空导弹演员均指定 `TornadoMissileWeapon`，命中时按目标空地层区分 `WidowMineAirAttackImpact` 与 `WidowMineAttackImpact`。 |
| `medivac_heal` | 医疗运输机按可见的实际治疗目标接通 `MedivacHealBeam`，配合 Stand Work 和 `MedicHealModel`，双方移动时跟随挂点，失去目标时收束。自动和手动治疗共用该路径。 |
| `siege_mode`、`tank_mode` | 保留攻城坦克的 `Morph Start`、`Morph End` 及变形音效。 |
| `lock_on` | 仅在飓风和锁定目标均可见时连线。采用 `CycloneTargetingBeam` 的束带和目标纹理。每次真实的锁定射击另用 `CycloneMissileLaunch`、`CycloneMissileLarge`、`CycloneMissileImpactLarge`。 |
| `assault_mode`、`fighter_mode` | 维京突击与空战形态使用既有双向变形模型。 |
| `afterburners` | 医疗运输机实际加速时播放原 `Spell B` 动作和喷口粒子，结束后停止发射。 |
| `unload_all` | 各运输单位使用真实乘员卸载位置。折跃棱镜另用 `ShuttleTransportUnloadModel`。 |
| `liberator_ag_mode`、`liberator_aa_mode` | 保留解放者双向展开动画与按快照确定的防卫区。 |
| `auto_turret` | 实际生成的自动机炮台附带 `AutoTurretReleaseMissileImpact`。 |
| `anti_armor_missile` | 本机 3.1.4 中没有新版反装甲飞弹专用资源。借用铁鸦 `HunterSeekerWeapon` 与 `HunterSeekerAttackImpact`，减甲期间跟随实际受影响单位显示目标图案。 |
| `yamato_cannon` | 蓄力用 `BattlecruiserYamatoAttackChargeModel`，开火后沿用原大和炮飞弹和爆点。 |
| `tactical_jump` | 战列巡航舰原位蓄能，离开和到达分别取 `HyperjumpLaunch`、`HyperjumpImpact` 发射器。 |
| `morph_orbital`、`morph_planetary` | 同一指挥中心模型的 Morph B 和 Morph A，保留对应排气通道。 |
| `calldown_mule` | 在矿骡实际落点播放 `DropPodFalling` 的投放舱和烟尘。 |
| `scanner_sweep` | 对可见扫描区播放 `ScannerSweepModel` 的 Birth 和 Stand，范围仍取扫描区快照。 |
| `extra_supplies`、`lower_depot`、`raise_depot` | `SupplyDropModel` 投放后跟随增强补给站，依据站体升降切换 Burrow、Stand Burrow 和 Unburrow。 |
| `salvage_bunker` | 保留既有地堡回收下沉与接地层淡出。 |
| `build_tech_lab`、`build_reactor` | 挂件沿用建筑阶段及 Stand Attached 动作。 |
| `lift_off`、`land_building` | 保留飞行、降落和足迹渐显，机身高度与地面接触分开。 |
| `repair_target` | SCV 与矿骡的原工具挂点、作业动画和接触火星见[工人作业](SC2-Worker-Effects.md)。 |

## 异虫

| 能力 ID | 触发位置与采用的美术 |
| --- | --- |
| `morph_baneling`、`morph_ravager`、`morph_lurker` | 分别使用 `BanelingCocoon`、`RavagerCocoon`、`LurkerMPEgg` 的原生网格、Birth、Stand、Death。 |
| `morph_overseer`、`morph_brood_lord` | 飞行宿主使用 `OverlordCocoon`、`BroodLordCocoon`。随可见宿主高度移动，完成才展开出茧动作。 |
| `burrow_lurker`、`unburrow_lurker` | 保留潜伏者潜地形态和地刺攻击。动作切换时加 `BurrowFXMedium`。 |
| `burrow_down`、`burrow_up` | 跳虫、毒爆虫使用小型钻地效果。刺蛇、蟑螂、破坏者用中型，虫后、雷兽用大型。无独立地下待机动作的模型停在 Burrow 末帧。雷兽额外从 `UltraliskEx1_RequiredAnims.m3a` 读取潜地、地下待机、钻出三条骨骼动作。 |
| `sap_structure` | 沿用毒爆虫对建筑的实际攻击、自爆与命中路径，不额外触发一次施法特效。 |
| `morph_lair`、`morph_hive`、`morph_greater_spire` | 沿用孵化场系列两组 Morph 和尖塔 Morph。建筑破茧见[工地阶段](SC2-Worker-Effects.md)。 |
| `spawn_larva` | `SpawningMutantLarva` 和 `LarvaSuperEgg` 出现在实际注卵基地。注卵状态消失后收回。 |
| `transfusion` | `SquibTransfusion` 在受治疗的生物或建筑上喷发，跟随目标移动。 |
| `build_creep_tumor`、`spread_creep_tumor` | 肿瘤位置用 `QueenCreepBirth`，繁殖过程另有从母体出发的 `CreepTumorMissile`。 |
| `generate_creep`、`stop_generate_creep` | 王虫或眼虫静止且实际排放时取 `OverlordGenerateCreepModel`，停止后结束。 |
| `uproot_crawler`、`root_crawler` | 拔根和真正扎根时使用 `BurrowFXLarge`，保留爬虫原有移动、扎根及地面裂纹切换。 |
| `corrosive_bile` | 从破坏者发射 `RavagerCorrosiveBileMissile`，落点预兆用 Precursor，结算后才播放 Impact。 |
| `spawn_locusts` | 宿主释放时用 `LocustMPEggAttackLaunchModel`。两个实际蝗虫仍由单位层显示。 |
| `fungal_growth` | 真菌飞弹、FungalGrowthImpact 和附着效果分开。仅真实真菌减速挂上真菌层。 |
| `abduct` | `YoinkTentacle` 束带从飞蛇伸向公开的原目标点并回收，目标处播放 `YoinkImpactModel`。 |
| `blinding_cloud` | `BlindingCloud` 薄雾随真实危险区持续。战术场的圆盘和体积罩继续给出作用边界。 |

## 星灵

| 能力 ID | 触发位置与采用的美术 |
| --- | --- |
| `chrono_boost` | 生产或科技建筑使用原 `TimeWarp` 的 Birth 和 Stand，状态结束即撤下。 |
| `charge_target` | 狂热者手动与自动冲锋共用 Walk Spell 和双刃的原始发射器。 |
| `immortal_barrier` | 根据不朽者实际吸收状态，在炮塔上显示 `ImmortalOverload` 原生屏障，耗尽或到期后撤下。 |
| `build_interceptors` | 由航母机库实际库存和拦截机出动表现，保留原攻击与回收，不在入库时提前发射飞弹。 |
| `morph_warpgate`、`morph_gateway` | 保留同一传送门骨架的 Morph 和 Morph End，以及对应竖向光迹。 |
| `warp_prism_phasing_mode`、`warp_prism_transport_mode` | 保留棱镜 Stand Work Start、Stand Work End 和实际供能区。 |
| `blink` | 离开、到达只在各自的事件点播放 `BlinkOriginModel` 和 `BlinkStopModel`。 |
| `guardian_shield` | 以哨兵当前位置播放 `GuardianShield` 六角表面和射线，保留实际减伤半径及战术罩。 |
| `psionic_transfer` | 使徒灵能影像分别使用 `AdeptSpiritOut` 和 `AdeptSpiritIn`。 |
| `psi_storm` | `HighTemplarPsiStormModel` 在实际危险区持续，每次独立区域脉冲取 `HighTemplarPsiStormImpact`。 |
| `feedback` | `FeedbackLaunch` 在施法者处，`FeedbackImpact` 在接收者处。 |
| `archon_warp` | 两名圣堂合体后，保留合体点。开场和持续阶段取 `ArchonMergeStart` 及 `ArchonMerge`。 |
| `purification_nova` | 按实际落点依次播放 PurificationNovaBirth、PurificationNova 与到期 Impact，避免发射时提前炸一次。 |
| `prismatic_alignment` | 虚空辉光舰的 Stand Channel 配合三条原始 `VoidRayChargeBase` 光束，随实际校准状态关闭。 |

## 被动、科技、资源和复用边界

- 不朽者的被动屏障按实际剩余护盾状态驱动，`ImmortalOverload` 跟随炮塔。狂热者冲锋使用 Walk Spell 与刀刃粒子。训练折跃另读取 `WarpTrainModel`。普通科技通过生产建筑已有工作动画、按钮状态和完成提示显示。研究成功本身不会触发一次远程命中。
- `SC2_ABILITIES` 中没有独立的中立施法栏。矿晶、气泉、采集和交付沿用[现有资源与工人效果](SC2-Worker-Effects.md)，气泉的原始地贴见[建筑接地](SC2-Building-Ground.md)。
- 雷诺时空裂隙使用 `TemporalFieldGrowingBubbleModel` 及 `TemporalFieldImpactModel`。该素材与生产加速的 `TimeWarp` 独立。英雄共用的狙击、手雷、幻象等从 `emitAbilityArt` 进入，目标、时长和真实范围由英雄技能事件传入。
- 本次保留有实际坐标的投放、蓄力、升降和附着。表现中的飞行时间、抛物线高度、粒子密度、挂点尺寸和混合强度是本作适配。既有即时伤害的算账时机不因视觉弹道改变。复合材质的折射通道不运行，采用其中可读的标准发光层。

## 重建与验收

本机资料为制作人提供的《星际争霸Ⅱ》3.1.4.41219 本地库，统一标记 `PLACEHOLDER_SC2`。[离线提取器](../../scripts/sc2-ability-art.py)读取 Core、Liberty、Swarm、Void 和 VoidMulti 的 ModelData 及本地 CASC，结合 ActorData 的事件关系确定映射。专用命令为 `python3 -B scripts/sc2-ability-art.py`，输出 `.work/sc2-ability-art/index.json`。本轮导出 92 项 M3 效果来源、26 份网格与动作资产、142 个图集区域、9 条独立武器束带贴图，另有 3 条雷兽外部动作，约 9.46 MB。普通本地构建由[专用打包脚本](../../scripts/sc2-ability-art.mjs)装入独立资源包。

[事件分派](../../src/presentation/sc2/ability-art.mjs)优先使用能力 ID，将命中与持续状态分开。[原始发射数据](../../src/presentation/sc2/ability-m3.mjs)和[束带批次](../../src/presentation/sc2/ability-beams.mjs)共用一张图集。[网格池](../../src/presentation/sc2/ability-rigs.mjs)在加载阶段限制并行解码数量，提前创建动画实例，预热纹理和普通及发光材质。转换期间另行预载最终形态。

本专项完成离线资产导出和源码核对。整局构建见[七族技能与武器复核](WC-SC-Ability-Release.md)。未运行测试或启动客户端。多人视野、密集施法、弹道与伤害时序的视觉协调、原图色彩及首次显示帧耗仍待制作人验收。
