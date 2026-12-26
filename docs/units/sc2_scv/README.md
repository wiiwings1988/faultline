# 人族农民 · SCV 01B 履带式维修机

**SCV 01B 生命线框 · 制作人确认风格基准**　自研外观的单选、多选和堆叠卡使用[独立 96 × 96 线框](../../../assets/units/sc2_scv/01/SCV-01B-Wire-96.png)，按生命比例着色。生产及编组保留[76 × 76 彩色全身图](../../../assets/units/sc2_scv/01/SCV-01B-Icon-Full-02-76.png)。原版外观使用双足线框，三维通讯头像未改。[离线三版对照](../../../.work/hud-portraits/wire/SCV-01B-Compare.png) · 构建通过，未实机验证。

**2026-12-18 · 制作人已认可 SCV 01B 局内观感。** [进入人族开局](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom) · [高模及装配图](../../../UnitShowcase.html?art=01#scv) · [低模抱矿](../../../UnitShowcase.html?level=low&clip=mineral#scv) · [红队运瓦斯编队](../../../UnitShowcase.html?team=red&view=squad&clip=gas#scv) · [设定集与属性](SCV-01-Assembly.md)

## 01B · 矿线视角返工

制作人反馈 01A 在雪地与蓝色晶矿之间不易辨认，钻头显小，移动后出现脚印。此轮保留车体、货位、武器与经济规则，回到结构和分色重新制作。详见[更新后的装配图](SCV-01B-Turnaround.png)、[实模同帧对照](SCV-01-Paint-Comparison.png)和[结构量测](SCV-01B-Fit.md)。

| 检查点 | 01B 处理与证据 |
| --- | --- |
| 1–2　辨识与结构 | 前罩、肩壳和舱顶在斜俯视下连成大片队色。原钻头长 0.62 米，向下收放时与车体投影重叠。保留[上一版低模](01A/SCV-01-Field.png)、[背面](01A/SCV-01-Over.png)、[顶视](01A/SCV-01-Top.png) |
| 3　原画与部件 | 改为骨白舱顶中片、前履带罩、灰金属检修盖和肩侧衬片，队漆保留双肩、舱顶侧眉、履带后罩和钻臂小件。左右钳钻关系不变。原画提供轮廓方向，模型米制表和实模图用于复核尺寸 |
| 4–5　试装与运动 | 矿钻长 0.90 米、最大刃径 0.524 米。同步移动 DrillTip、加宽钻座及黑黄带、调整待机与移动时的收放角。保留 Work、Attack 的原始节奏，不放大交战或采矿范围。按十段动作记录钻尖行程、钻刃离地高度 |
| 6–7　高低模 | 两档重新烘焙与装配。重导三种爆裂、HUD 头像、作业图和正交图。相同光照与 39° 抱矿低模取景下，明显蓝色像素相对减少约 39.5%，属于离线估计 |
| 8　整局与雪地 | [风暴矿脊降雪](../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&scene=terrain&weather=snow)与[低模抱矿展示](../../../UnitShowcase.html?level=low&clip=mineral&camera=field#scv)已构建。当前接触和历史压雪共用两条接地带，转向按车身角度扫出双辙。切回原版双足按旧路径。制作人已认可整体观感，单项回归与动态雪迹未单独验收 |

![SCV 01B 实际高模 · 斜前视](SCV-01-Hero.png)

制作人指定保留维修机上身与履带底盘，接受原版动作分析后的右钻、左钳抱矿和后置低工具箱。按驾驶员本人区分左右。首轮草图的露天矿斗已取消。驾驶员、反光防滚架、琥珀舱罩、独立风扇与工具箱随转台运动。外壳由自有建模代码生成，参考动画按新结构重定向。制作人反馈“农民 ok”。确认范围为 01B 整体观感，未逐项确认动作、退场和不同地表。

| 当前依据 | 对照入口 |
| --- | --- |
| 原画与部件 | [首轮草图](SCV-01-Tracked-Sketch.png) · [01A 装配图](SCV-01-Turnaround.png) · [01B 装配图](SCV-01B-Turnaround.png) · [图像生成记录](SCV-01-Tracked-Sketch-prompt.md) · [结构与颜色](SCV-01-Assembly.md) |
| 正交视图 | [正](SCV-01-Front.png) · [背](SCV-01-Back.png) · [左](SCV-01-Left.png) · [右](SCV-01-Right.png) · [顶](SCV-01-Top.png) · [背斜俯](SCV-01-Over.png) |
| 同角度精度对照 | [高模](SCV-01-Hero.png) · [战场低模](SCV-01-Low.png) · [背面装备](SCV-01-Rear.png) |
| 作业与退场 | [原地作业](SCV-01-Mining.png) · [右侧净空](SCV-01-Side.png) · [抱矿](SCV-01-Field.png) · [运瓦斯](SCV-01-Gas.png) · [红队近战](SCV-01-Attack.png) · [失去动力](SCV-01-Loss.png) |
| 交付资产 | [高模 GLB](../../../assets/units/sc2_scv/01/SCV-01-High.glb) · [低模 GLB](../../../assets/units/sc2_scv/01/SCV-01-Low.glb) · [HUD 图标](../../../assets/units/sc2_scv/01/SCV-01B-Icon-Full-02-76.png) · [资产清单](../../../src/units/scv.spec.json) · [重建方法](../../../tools/art/sc2_scv/01/README.md) |

## 接入与动作

主工程「新做兵种优先」使用战场低模，单位 ID 为 `sc2_scv`，展示台和模型清单使用短名 `scv`。切换原版外观仍读取原有 SC2 模型。保留原有生产、采矿、瓦斯、维修、施工、近战、经济与配音。旧训练场 `worker` 采掘车未替换。自有外观的生产按钮采用 01B 全身缩略图，训练场状态图保留原有高模透明渲染。

[局内表现](../../../src/presentation/models/scv/view.mjs)读取玩家快照，移动和机身朝向由整局提供。1 模型米对应 12.6 战场单位。低模 18,711、高模 132,593 个三角面，绑定外形约宽 2.97、高 2.68、纵深 2.12 米，未按外壳调整碰撞。两档均有 99 个网格、21 种材质及三张 1024 纹理，运行时合批。车顶侧眉、两肩及履带后罩换队色。每侧 28 节履带和 5 只轮子，积雪接触采用两段底部平直区。血条复用蒙皮最高点，投影跟随当前姿势。

| 玩家状态 | 本轮实现 | 切换与复核 |
| --- | --- | --- |
| 空载待机与环顾 | Stand、Stand 01、Fidget | 移动打断环顾。暂不启用大回转 Fidget 01、02 和带肩座平移的 Stand Start |
| 移动与原地转向 | Walk 上身，独立差速履带 | 机身反向补偿，快速转向时看钻头和护板净空。原腿和喷口不沿用 |
| 作业、维修、施工 | Work，右钻自转、左钳配合，分别保留钻尖与焊点 | 作业粒子和声音仍由已有事件控制，受命移动后退出 |
| 持货与交付 | Walk Gather、Stand Gather、Fidget Gather | 左钳携蓝色矿物或绿色罐体，随资源快照交付和隐藏。运输载具出舱的 Unload、Unload End 未迁移 |
| 近战 | Attack，聚变切割器右钻前送 | 伤害时序保持原规则，退回待机或行驶 |
| 阵亡 | SCV 本体无普通阵亡片段。独立死亡文件中 Death 03 驱动原骨链，其余三段有分件轨迹 | 放开货物、停履带、保留致死姿势衔接，不继承双足接地 |

<a id="voice-coverage"></a>
## 语音交付 · SCV 01B

[必交项](../../Soldier-Production.md#voice-workflow) · [工程约定](../../Soldier-Engineering.md#voice-contract) · [清单 `voice`](../../../src/units/scv.spec.json) · [中文 zhTW](../../../src/presentation/sc2/packs/voice-zh-scv.ts) · [英文 enUS](../../../src/presentation/sc2/packs/voice-en-scv.ts)

- 运行单位 `sc2_scv` 使用语音键 `scv`。两包均有出兵、选中、移动、攻击、连点和普通阵亡。旧训练场采掘车 `worker` 不使用此包。
- 停止和坚守复用选中。采集与施工没有专属录音，回退到移动应答。维修与返还资源指令也使用移动应答。烧死和爆炸在包内均指向普通阵亡录音。
- **2026-12-19 补齐受击求援。** 本地 Liberty 的 SCV 中英文各有 `Help00`、`Help01`、`Help02` 三条，在画面内存活受击时轮换。SCV 不在地堡可驻载步兵列表中，故未挂进出地堡台词。现有工程作业按指令应答，没有平推、热量或施术阶段。[整局构建报告](../../../out/Voice-Coverage.md)已更新，未运行测试或试听。
- **禁播与验收**　狙杀、到期、施工中被毁、回收和静默移除均不播阵亡人声。两包随全局配音切换，来源为开发期占位 `PLACEHOLDER_SC2`。按源码登记，双语实机试听与混编验收待进行。

<a id="death-coverage"></a>
## 全死因与生命周期退场

[流程](../../Soldier-Production.md#death-workflow) · [表现分派](../../../src/presentation/models/scv/fall.mjs) · [分件动画](../../../src/presentation/models/scv/blast.mjs) · [工程约定](../../Soldier-Engineering.md#death-routing)

受害者为自有外观 SCV 01B。普通阵亡由履带支撑，风扇与工具箱随舱下沉。保留原有伤害事件、击杀和视野口径，以下触发举例不是实战验收。特效和音效共用项目系统。首帧焦化、末段淡出、重开释放由共用残骸模块接管。缺少专属动作的项目在表内注明。

| 死因 | 触发与动作来源 | 本轮效果、声音及退场 |
| --- | --- | --- |
| normal | 普通击杀，Death 03 骨链映射 | 机舱前倾，工具失力，SCV 失效音和约 1.47 秒机械撞击，3.45 秒退出 |
| blast | 榴弹或重炮，按单位编号选择 Death 01、02、04 | 两臂、上舱、后包、车桥与履带分组飞散，爆炸声和扬尘。原片隐藏的部件归入邻近组，04 的舱体借 01 低幅回落。3 秒后保持落点，3.9 秒退出 |
| fire | 火焰致死，Death 03 | 本作首帧焦化，灯灭、灰烟和烧灼声，6.4 秒退出 |
| disintegrate | 酸蚀伤害，Death 03 | 腐蚀切口与投影同步，绿酸、蒸气跟随上舱，酸蚀声，2.9 秒退出 |
| eviscerate | 劈斩伤害 | 分件低抛并向两侧分离，血花与劈斩声，3.9 秒退出。非独立腰斩原片 |
| silentkill | 狙击 | 无专属片段，以 0.85 倍速失力，消音命中，不播惨叫与重击，无爆风 |
| electrocute | 电击伤害 | 失力动作叠加机舱抽动、挂点电弧、EMP 声与撞击声 |
| eat | GM 可触发，缺自然对战来源 | 加速失力，吞噬切口、湿响，无爆风，2.9 秒退出 |
| squish | GM 可触发，缺自然对战来源 | 加速失力，约 0.46 秒压缩、血花与闷响 |
| timeout | 常驻步兵无计时寿命 | 不适用，静默清理 |
| under_construction | SCV 施工时是工人，不是未完成建筑 | 建筑单独结算，SCV 自身不适用 |
| salvage | 无主动回收规则 | 不适用，不计额外击杀 |
| remove | 系统移除时执行 | 无阵亡事件、残骸、叫声及击杀 |

**验收进度**　已生成模型、独立动作数据、离线图和主工程接线。未运行测试、未打开页面。九种战斗死亡均待 GM 单项复看，实战击杀、生命周期、坡面与雪地、操作中断、成队性能、局内模型及 HUD 观感均未实测。重点看满载时左钳遮挡、作业时钻尖离目标的距离、转弯与后箱的间隙。若出现穿插，先回结构检查点调整对应关节或壳体。未改已有测试及验收基线。

<a id="motion"></a>
## 检查点 2 · 履带改型的动作取舍

[20 秒原片对照](../../../output/SCV-01/SCV-01-Motion.mp4)　2026-12-18。首轮设计前的原片分析。此处记录当时的可用性判断，最终采用的方案和接入状态以上文为准。

本体 [scv.glb](../../../assets/placeholder-sc2/terran/models/scv.glb) 有 16 段，独立 [scv_death.glb](../../../assets/placeholder-sc2/terran/models/scv_death.glb) 有 4 段。它们是开发参考 `PLACEHOLDER_SC2`。按原始时间轴取样，短动作循环或停在末帧。简化了材质、灯光，未合成粒子和声音。携矿使用原独立矿物，死亡仅列每段前 4 秒，`Death 03` 只显示骨架。画面为原模型分析，不代表新履带机实机表现。

| 片中时间与静帧 | 原始片段 | 能保留什么 | 对 01 草图的要求 |
| --- | --- | --- | --- |
| [00:00 作业](../../../output/SCV-01/SCV-01-01.png) | Stand、Stand 01、Work、Attack | 保留上体节奏、双臂与钻头的局部轨道。Work 约 1.33 秒，Attack 约 1 秒，后者探身更深 | 首先按肩、肘、钻轴和指爪轴定位，核对钻尖工作距离与前护板净空。作业和伤害按本作事件结算 |
| [00:04 搬运](../../../output/SCV-01/SCV-01-02.png) | Walk、Walk Gather、Stand Gather、Fidget Gather | 空载沿用上身微动。原片携货时左钳开度基本固定，矿物和气罐跟着左前臂 | 履带按实际距离滚动。若保留左钳抱矿，可复用持货关系。若改用后斗，另设货物挂点并调整左钳姿势 |
| [00:08 闲置](../../../output/SCV-01/SCV-01-03.png) | Fidget、Fidget 01、Fidget 02、Stand Start | 常规环顾可取上半身。Fidget 01 转过正后方，Fidget 02 和 Stand Start 有肩座平移 | 转台和手臂先扫过满载时的矿斗、履带及舱框，未确认前暂缓大幅动作 |
| [00:13 转向与出舱](../../../output/SCV-01/SCV-01-04.png) | Stand Left、Stand Right、Unload、Unload End | 转向时根部与躯干相反转动约 71°，驾驶舱朝向变化约 3° 以内。出舱片段仅供参考 | 新底盘用履带差速，转台保留反向补偿关系。运输落地改为悬挂压缩。`Unload` 是出舱高位定姿，不能用作交矿 |
| [00:16 死亡](../../../output/SCV-01/SCV-01-05.png) | Death 01、Death 02、Death 04、Death 03 | 前三段有独立碎件轨迹。03 有双足与躯干骨骼动作，当前 GLB 的网格权重却只在七个碎件节点上 | 复用可匹配的飞散轨迹。给驾驶舱、钻臂、左钳、双履带及货物重新分件和定落点，03 可另试上身映射。四个片段不等于四种死因 |

**本轮已采用的方向**　先保留左钳抱矿，把后斗作为低矮工具托盘。若转台需要大幅转身，托盘宜随舱转动。行驶收起时让钻尖高过履带前缘。先用 Work、Attack 和 Walk Gather 三段核定操作空间，再定稿侧面和背面。动态净空仍待实机审阅。

**依据**　[SC2 事件表](../../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/actordata.xml#L3890)把采集、维修、施工分别指向 `Work`。本作[动作选择](../../../src/presentation/models/sc2/index.mjs#L306)与[携货挂接](../../../src/presentation/models/sc2/index.mjs#L1060)按快照判断，参考库中存在的动作未必在整局触发。下半身与 `Bone_Spine` 是 `Bone_Root` 下的并列分支，钻头、左钳和两侧机械臂都在脊柱下。新骨架可把上身接到转台，根骨位移和腿脚约束需单独处理。原版喷口尾焰也不应驱动履带。
