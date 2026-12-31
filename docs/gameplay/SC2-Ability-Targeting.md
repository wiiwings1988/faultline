# 星际三族普通技能的施法范围与指示器

本页核对 `SC2_ABILITIES` 的 81 个指令，包含兵种、建筑、召唤物共用指令。泰伦 39 项、异虫 26 项、星灵 16 项。其中 20 项点地、15 项点单位、46 项即时。英雄、地图脚本另行定义的指令不在这张技能表内。普通攻击武器仅在技能改变攻击形态或部署攻击单位时列出。

## 判定口径

- 本作每格 32 个世界单位。下表数字均为世界单位。用 C 表示释放者的 `D[kind].r`，T 表示当前有效单位目标的 `D[kind].r`，B 表示受影响单位的体半径。判定和输入预览共用 [sc2-targeting.ts](../../src/domain/sc2-targeting.ts)。单位技能在未锁定时只显示基础施距加 C，锁定后再计 T。
- 表中施距适用于正式星际与魔兽规则。超过硬上限的指令不会自动走近。越界时地贴变淡，指针显示无效。解放者和突进类则按允许的最远位置显示。指令会发给当前可执行者，混选时预览取活动子组中一个可用施法者，群发时各单位仍各自判定。
- 效果圈画名义半径。KD8、EMP、反甲、真菌按半径加 B 判定。防卫圈、胆汁、风暴、新星加 0.5B。防卫圈的数据驱动武器按原始单位碰撞半径取 B。扫描、毒云和守护盾按中心判定。风暴、胆汁、新星可伤友军，其他敌对范围排除友军。被动效果、普攻和已部署的持续圈由原战场模块维护。
- 保留没有指定 `rules` 的早期演练模式。此模式不新增通用的施距拦截，仍保留自定义幽灵、孵化幼虫、子肿瘤与指令落点裁切的原判定。

## 泰伦

| 技能 ID | 施距与目标 | 预览和实际效果 |
| --- | --- | --- |
| `kd8_charge` | 160+C，点地 | 半径 56，敌方地面非建筑。修正旧表 52，击退量 26 独立。AI 按技能半径选点时同步取 56 |
| `snipe` | 320+C+T，敌方生物非建筑 | 单体。站立手动狙击与阵位自动狙击分开 |
| `ghost_deploy` | 方向，取所选可部署幽灵的平均位置瞄准 | 原 `GhostGuide` 各自画 60° 扇形，盲区至 96，外缘 384。悬停显示内外边界 |
| `emp_round` | 320+C，点地 | 普通幽灵半径 60，自定义幽灵 56。清能、削盾与显隐同圈 |
| `lock_on` | 224+C+T，敌方 | 初次锁定后按双方中心距离 448 维持，悬停另标维持边界 |
| `liberator_ag_mode` | 中心最大 288，超出裁切 | 在实际部署点预览 160 防卫圈，攻击地面非建筑 |
| `auto_turret` | 96+C，点地 | 预览机炮台模型及攻击范围。已补上正式规则的距离拦截。武器范围随高警备自动追踪增加 32 |
| `anti_armor_missile` | 320+C+T，敌方 | 半径 64，吸附当前目标位置。空地和错误阵营无命中圈 |
| `yamato_cannon` | 320+C+T，敌方 | 单体引导，结束复核目标有效性，不重复施距判定 |
| `tactical_jump` | 任意点 | 预览距地图边界至少 60 的实际跃迁中心与舰体占位 |
| `calldown_mule` | 任意点，可指向矿区 | 寻可用出生位，再就近采矿。只有矿物指针反馈，无伤害圈 |
| `scanner_sweep` | 任意点 | 半径 384 探测，扫描专用贴图 |
| `extra_supplies` | 己方未强化的升起或降低补给站 | 单体，无施距圈 |
| `land_building` | 任意点，飞到后复核 | 排除自身后按 `siteAllowed` 预览建筑，不能压菌毯 |
| `repair_target` | 可维修的受损己方或友军机械、建筑 | 先靠近，再维修。施工距离为目标墙体或移动半径加 24。悬停显示 SCV 和矿骡的自动搜索 224，手动可走近 |
| `burrow_mine` | 自身 | 悬停看索敌 160，触发后以受击者为中心溅射 56 |
| `siege_mode` | 自身 | 悬停显示展开后武器的最小和最大射程，包括开火者碰撞半径 |
| `sentinel_missile` | 已潜地，敌方非建筑，含空军 | 手动与自动均为 160+T，不加地雷半径。锁定单位中心半径 56+B 溅射，周围非建筑可能受到友伤 |
| `medivac_heal` | 受伤生物友军，非建筑、非无敌 | 治疗中心距离 144。手动超距仍可前往，自动在圈内优先选择生命比例最低者，飞行死神保留受疗资格 |

其余 20 项无独立瞄准区域。状态与形态包括 `stimpack`、`ghost_pack`、`cloak_toggle`、`morph_hellbat`、`morph_hellion`、`unburrow_mine`、`tank_mode`、`assault_mode`、`fighter_mode`、`afterburners`、`liberator_aa_mode`。建筑和运输包括 `unload_all`、`morph_orbital`、`morph_planetary`、`lower_depot`、`raise_depot`、`salvage_bunker`、`build_tech_lab`、`build_reactor`、`lift_off`。卸载复用于人族、虫族、星灵载具及中立运输飞艇。附属建筑使用固定接口，起飞、变形、装卸仍由其各自规则核验空间。

## 异虫

| 技能 ID | 施距与目标 | 预览和实际效果 |
| --- | --- | --- |
| `spawn_larva` | 128+C+T，已完工己方孵化场、虫穴或虫巢 | 正在孵化时无效。点名单位后单次支付，18 秒后交付 |
| `transfusion` | 224+C+T，受伤友军生物或异虫建筑 | 单体治疗 |
| `build_creep_tumor` | 320+C，菌毯上的可见点 | 已补上正式规则的距离拦截。预览肿瘤放置和成熟后的 10 格最大菌毯范围 |
| `spread_creep_tumor` | 340，未繁殖的肿瘤 | 距离为原表 320 加本作固定 20，单次繁殖。遮挡、视野和菌毯同上 |
| `root_crawler` | 任意点，走到后复核 | 菌毯、建筑占地和扎根后射程 |
| `corrosive_bile` | 288+C，点地 | 半径 34，1.7 秒后命中，含建筑、友军和空中单位 |
| `spawn_locusts` | 指定进攻目标地点 | 在宿主身旁生成两只，再下进攻指令。表中 14 格用于 AI 选点，指令未据此裁切 |
| `fungal_growth` | 320+C，点地 | 半径 72，敌方非建筑 |
| `abduct` | 288+C+T，友军或敌方非建筑，排除自己 | 单体拉回。地面单位按实际可通行位置安置 |
| `blinding_cloud` | 352+C，点地 | 半径 64，敌方地面非建筑，持续 6 秒 |
| `burrow_lurker` | 自身 | 悬停显示潜伏后武器射程 |
| `generate_creep` | 自身 | 静止时最大 4 格菌毯，实际覆盖受地形与生长时间影响 |
| `sap_structure` | 敌方地面建筑，允许追击 | 悬停显示自动搜索边界（常态 5 格加自身 12，固守时按武器距离）和毒爆虫自身的爆炸范围 82.4。贴近后以毒爆虫为中心结算，手动点选不把建筑中心标作爆心 |
| `burrow_down` | 自身 | 研究遁地后切换潜地状态，无伤害圈 |
| `burrow_up` | 自身 | 悬停显示自动出土的搜索距离。毒爆虫 32、刺蛇和虫后 160、其余适用者 64，判定再加 T。刺蛇和虫后能搜到空中单位或建筑，其余搜索地面非建筑 |

其余 11 项无独立瞄准区域，包括 `morph_baneling`、`morph_ravager`、`morph_lurker`、`unburrow_lurker`、`morph_overseer`、`morph_brood_lord`、`morph_lair`、`morph_hive`、`morph_greater_spire`、`stop_generate_creep`、`uproot_crawler`。

## 星灵

| 技能 ID | 施距与目标 | 预览和实际效果 |
| --- | --- | --- |
| `chrono_boost` | 已完工己方建筑 | 实际无施距限制，不显示配置中的 200 格占位值 |
| `blink` | 最远 256，点地 | 预览沿瞄准方向裁切的中心与占位，最终由可用出生位修正 |
| `psionic_transfer` | 最远 288，点地 | 同上，不把移动路径画成伤害走廊 |
| `guardian_shield` | 自身 | 悬停显示随身半径 144 |
| `psi_storm` | 288+C，点地 | 半径 56 的专用风暴贴图，持续伤害非建筑，含空军与友军 |
| `feedback` | 320+C+T，敌方有能量单位 | 目标最大能量大于零，当前能量至少 1，无溅射 |
| `purification_nova` | 352+C，点地 | 本作固定落点，1.5 秒后半径 52，地面非建筑，含友军 |
| `warp_prism_phasing_mode` | 自身 | 悬停显示展开后供能半径 132 |
| `charge_target` | 敌方地面目标，含建筑 | 手动及自动冲锋使用 26 至 144 的中心距离闭区间，不加双方体半径，显示内外界限 |
| `immortal_barrier` | 自身 | 手动或受击自动触发，不选择其他单位 |
| `build_interceptors` | 自身机库 | 手动或自动补充库存，无射程或落点 |

其余 5 项无独立瞄准区域，包括 `morph_warpgate`、`morph_gateway`、`warp_prism_transport_mode`、`archon_warp`、`prismatic_alignment`。执政官合体按两名被选中圣堂的中点生成，不放置范围圈。

自动搜索边界仅说明启用对应自动施法后的条件。默认开关见 [自动施法目录](../../src/units/sc2-autocast.ts)，悬停不会改变开关。医疗运输机与哨兵导弹按 [逐帧战斗判定](../../src/domain/sc2-combat.ts) 复核，狂热者按 [冲锋启动判定](../../src/domain/sc2-data/physics.ts) 复核，攻击建筑按 `VolatileBurstBuilding`、`VolatileBurstU2` 与 [溅射算法](../../src/domain/sc2-data/effects.ts) 复核。

## 资料与验收边界

- 使用制作人提供的 LotV 3.1.4 本地开发资料 `PLACEHOLDER_SC2`。从 Liberty、Swarm、Void 的 `AbilData.xml`、`ActorData.xml`、`ModelData.xml` 确认指示器绑定。机炮台与肿瘤的原始施距分别是 `BuildAutoTurret` 的 3 格和 `CreepTumorBuild` 的 10 格，均与本作技能表一致。两项正式判定的修复及 KD8 选点参数会影响锁步，联机双方应使用同版。
- 技能形状按[普通技能表](../../src/units/sc2-terran.ts)、[施法和持续区域](../../src/domain/sc2-economy.ts)、[战斗](../../src/domain/sc2-combat.ts)及 [XML 武器](../../src/domain/sc2-data/weapons.ts)核对。模型自带比例和额外动画不改写本作判定。
- [离线脚本](../../scripts/sc2-ability-guide.py)复用 `scx-cast-art.py`，读取原始 M3 引用的 DDS。输出三族独立 JSON 到 `.work/sc2-ability-guide/`，随已有施法皮肤合并打包。雷达范围图标使用 RadarIcon2，对应扫描、解放者与风暴分别采用 TerranComSatAOECursor、Liberator_GroundTargetSplat_Placement 和 ProtossCursorEx2_Small。512 像素投影的外圈校准半径依次为 208、227、214。其余有范围的点选特效使用相应种族通用投影。
- [投影动画](../../src/presentation/stage/sc2-ability-guide-motion.mjs)按 M3 的投影和材质引用提取可见层、遮罩、独立 UV 旋转、缩放与亮度轨道。泰伦通用圈与扫描圈使用 Birth 的 10 秒双向旋转、箭头和内圈亮度，扫描文件另有 5 秒 GLstand，但其 CursorSplat 没有并发宏，不覆盖已生效的 Birth。异虫使用 6.666 秒 Stand 的旋转、缩放和强度，星灵通用圈与灵能风暴用 0.734 秒 Stand 脉冲和 GlobalLoopMacro 绑定的 20 秒 GLstand 反向旋转。解放者准星用 1.667 秒 Stand 亮度。以上随对局时间采样，暂停时冻结。没有从这些生效片段读到非零 UV 平移，未另外添加滚动。遮罩和发光叠加按本作材质适配，层图解码失败时回退静态图。
- [瞄准解析](../../src/presentation/models/sc2-cast/preview.ts)与指针只读玩家可见快照。地图可见障碍和视野可提前排除，隐藏占位、动态地形、真实施法时刻、移动末端和临时状态以模拟为准。开局解码当前皮肤、上传纹理和预编译，混合阵营在选中异族单位时追加其对应种族。
- 已生成本地指示器包，附[专项用例](../../tests/sc2-ability-guides.test.mjs)。此处未运行测试或实机验收，首显耗时、混合阵营切换及不同地形上的视觉对齐待核对。
