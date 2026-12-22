# 劫掠者 04A · 双语语音和退场

[返回制作卡](README.md) · 2026-12-22 · 04A 导弹兵及镜面甲壳 · `sc2_marauder`

<a id="voice-coverage"></a>
## 双语语音

两套装备共用 [`marauder` 语音键](../../../src/units/sc2-terran.ts)，按[该生产位的独立清单](../../../src/units/marauder.spec.json)的顶层 `voice` 登记。[中文 zhTW](../../../src/presentation/sc2/packs/voice-zh-marauder.ts)和[英文 enUS](../../../src/presentation/sc2/packs/voice-en-marauder.ts)各有 17 个独立音频路径。下表列实际声组数量，复用不重复计数。

| 事件 | 中文 | 英文 | 接令、触发与缺口 |
| --- | --- | --- | --- |
| `ready`、`select`、`repeat` | 1、3、2 | 1、3、2 | 就绪按完成训练的编号匹配，GM 投放不算生产。单选闲置单位，连续五次点选的间隔均不超过一秒，申请连点台词 |
| `move`、`attack` | 3、3 | 3、3 | 巡逻和装载接令复用移动，攻击推进和通用能力接令复用攻击。连续出拳或开炮不逐次应答 |
| `stop`、`hold` | 选中 01、03 | 选中 01、03 | 停止与坚守各复用一条 |
| `build`、`harvest` | 不适用 | 不适用 | 步兵无施工或采集指令 |
| `enterBunker`、`exitBunker` | 未接入 | 未接入 | 可进出地堡。双语索引列有 EnterBunker00 和 ExitBunker00，当前语音包与[出入堡分派](../../../src/presentation/voice/events.ts)均未覆盖该单位 |
| `skillStart` | 未接入 | 未接入 | 兴奋剂接令用攻击组，未在当前双语包找到独立生效声组，[技能状态分派](../../../src/presentation/voice/skills.ts)未登记本单位 |
| `skillPeak`、`skillCancel`、`skillExhausted`、`skillReady` | 无独立事件 | 无独立事件 | 兴奋剂扣血后限时生效，没有蓄力峰值、主动撤销、能量耗尽或回能阶段。震撼弹与自研镜甲属被动研究，命中、吸收与水纹消退均不加台词 |
| `hurt` | 未接入 | 未接入 | 双语索引列有 Help00，未放入存活受击声组。镜面吸收本身不扣血，不触发受击台词 |
| `death`、`burnt`、`exploded` | 5，后两组复用 | 5，后两组复用 | 同一语言三组均引用相同五条录音。狙杀及四类生命周期退场禁播惨叫，静默移除全程无声 |

按[语音调度](../../../src/presentation/voice/index.ts)，混编指令由首名有资格的己方士兵应答，一次手势或一个快照最多播一条。连点台词间隔 10 秒，阵亡各声组间隔 0.8 秒。死亡会打断本人的应答，镜头内的敌我阵亡都可申请惨叫。先过滤禁播，再根据火焰或爆炸死因及伤害类型选组。酸、电等技能即便经爆炸伤害路径选中 `exploded`，听到的仍是同组人声。

**清单范围**　04A 战场低模及三套外置动作资源在同一独立清单中登记。04A 的引导和双箱机构采用局部运动曲线与新增关节。两枚导弹各沿用原有发射、命中事件音效，连续锁定不反复播放语音。02D 与雷神 Walk 的记录见[历史清单](../../../tools/art/sc2_marauder/02/field-manifest.json)。`sc2_marauder` 已迁出历史阵容，[语音构建检查](../../../scripts/check-voices.mjs)按本兵种核对两种语言的声组数量和复用关系。清单列出四项缺口，分别为兴奋剂生效、进驻地堡、撤出地堡和存活受击。索引依据为工作区 `参考/sc2-placeholder/data/casc_all_files.txt` 的 zhTW、enUS 劫掠者目录，仅核对文件名，未提取或试听。

<a id="death-coverage"></a>
## 九种战斗死因和四种生命周期退场

04A 使用相同的普通组、特殊死亡片段与九类死因映射。退场时立即移除激光，已发导弹保留。完整尸体双箱按现场开度逐步失压回落；分离模型把左袖与右臂残件接回对应死亡关节。标为普通组回退的死因仍依赖原片叠加附属效果。实机未验。

受击表面为 [`armour`](../../../src/presentation/effects/responses.mjs)，沿用现有模型清单所给的表现高度 37 战场单位。两套装备共享生物、重甲、地面目标资格。命中被吸收时只在命中侧处理甲面波纹，未被吸收的致死伤害照常进入[统一结算](../../../src/domain/sim.ts)。下列战斗死因默认计击杀，GM 的人体爆裂和虫壳崩解只覆盖本次预览。

[独立死亡模型](../../../src/presentation/sc2/manifest.ts)提供六条原轨，每条文件时长 10 秒。两套穿戴甲的[选片器](../../../src/presentation/models/marauder/death.mjs)按死因选专属轨。下表的“普通组”仅含 `marauder_death` 的 `Death`、`Death 01`、`Death 02`，依单位编号确定变体。原版外观仍走既有选择逻辑。

| 死因 | 可用来源或限制 | 穿戴甲动作和表现 | 装备音与人声 |
| --- | --- | --- | --- |
| `normal` 普通 | 常规步枪伤害 | 普通组，少量溅血 | 沿用装备音，普通惨叫 |
| `blast` 爆炸 | 坦克炮、惩罚者榴弹 | `Death Blast`，沿用碎片与爆炸反馈 | 沿用装备音，爆炸组 |
| `fire` 火焰 | 火蝠、恶火 | 普通组加火焰挂载与本作首帧焦化，缺独立火焰原轨 | 沿用装备音和焦化声，烧死组 |
| `disintegrate` 酸蚀 | 酸液、腐蚀胆汁 | 普通组加酸蚀挂载，缺独立溶解原轨 | 沿用装备音，允许惨叫 |
| `eviscerate` 撕裂 | 雷兽镰刃、蟑螂近战 | `marauder_death_eviscerate` 的 `Death Eviscerate`，分件运动及血雾 | `sc2:death_eviscerate`，允许惨叫 |
| `silentkill` 狙杀 | 幽灵狙击生物目标 | `Death Silentkill`，少量血点，无爆风 | `sc2:death_silent`，禁止惨叫 |
| `electrocute` 电击 | 灵能风暴持续伤害 | 普通组加电弧，缺独立电击原轨 | 沿用装备音，允许惨叫 |
| `eat` 吞噬 | 可用 GM，未找到本单位实战来源 | 普通组加溅血，缺专属咬蚀形态 | 沿用装备音，允许惨叫 |
| `squish` 碾压 | 可用 GM，未找到本单位实战来源 | 普通组加溅血，缺专属压扁姿态 | 沿用装备音，允许惨叫 |
| `timeout` 到期 | 不适用，非限时召唤物 | 无到期动作，不计击杀 | 禁止惨叫 |
| `under_construction` 在建被毁 | 不适用，训练队列没有独立可受击步兵 | 兵营被毁由建筑结算 | 禁止惨叫 |
| `salvage` 回收 | 不适用，劫掠者无回收能力 | 无回收动作，不计击杀 | 禁止惨叫 |
| `remove` 静默移除 | 系统直接清理时适用 | 不发死亡事件，不留残骸或爆风，不计击杀 | 全程静音 |

**装备音沿用范围**　[现有事件映射](../../../src/units/sc2-gamedata.generated.ts#L40052)中普通、火焰、吞噬、碾压指向 `sc2:marauder_explode`。爆炸、酸蚀、电击按普通条目取资源。普通倒地仍可能听见该装备音，动作筛选不更换音效。双炮发射与命中另走[战斗音效包](../../../src/presentation/sc2/packs/sfx-terran.ts)，不计入人物录音。

**交接与清理**　[模型层](../../../src/presentation/models/sc2/index.mjs)在死亡模型可用时停止存活混合器，隐藏原身体和炮口，继承队色及镜甲状态。专属片段缺失时选片器报告缺口，仅尝试同文件普通组。独立包尚未加载时，活体文件本身没有死亡片段，不能将通用残骸记录成原轨。模型按 1 倍速播放，动作阶段最多 4.2 秒，火焰与酸蚀为 4.4 秒。其后保留 1.5 秒，最后 0.9 秒由[残骸控制器](../../../src/presentation/effects/casualty.mjs)淡出并释放。现有撞地参数取 0.75 秒，尚未按新壳逐段核实接地点。

**载员**　地堡被毁走卸载，其他运输载具被毁走联动损失。进出运输、换外观或离开视野不自行生成死亡动画。联动损失的击杀计数、选圈和声音还需实机检查。

**来源与验收**　[武器效果](../../../src/units/sc2-gamedata.generated.ts)、[技能结算](../../../src/domain/sc2-economy.ts)、[GM 死因](../../../src/presentation/stage/gm-death.mjs)和[舞台挂载](../../../src/presentation/stage/actors.mjs)为源码依据。复用的双语录音、原版战斗音效、外置骨架和原动作均为 `PLACEHOLDER_SC2`，沿用本地按需包和[资产打包脚本](../../../tools/sc2/build_actor_vfx_packs.py)，正式发布前需替换。主工程用 `npm run build` 重建，构建状态见[制作卡](README.md)。本页只记静态依据，未做中英试听、混编和禁播检查、GM、实战、全死因回归或制作人验收。
