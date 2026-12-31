# 兵种语音接入

## wc-sc 战役英雄

十二位英雄和奥丁、龙骑士两种形态通过 [sc-heroes.ts](sc-heroes.ts) 选择独立中英录音，施法确认见 [skills.ts](skills.ts)。一代与二代素材、缺项、按需包和 3D 通讯头像的构建方式均见[英雄媒体说明](../../../tools/art/sc-heroes/README.md)。

所有可移动的己方兵种共用下表。语音为兵种必交项。按[工程契约](../../../docs/Soldier-Engineering.md#voice-contract)登记双语录音、复用、回退和例外。缺录音或不适用时，须明确填写对应语言、事件及原因。火蝠（`firebat` / `sc2_firebat`）已取消单独语音下拉项，与机枪兵及三族所有兵种统一跟随大厅及 GM 面板的**「全局配音（中文配音 / 英文原声）」**（`voiceLang`，按需加载 [voice-zh-firebat.ts](../sc2/packs/voice-zh-firebat.ts) 与 [voice-en-firebat.ts](../sc2/packs/voice-en-firebat.ts)，带 `PLACEHOLDER_SC2` 隔离标记）；[bank.ts](bank.ts) 仅保留自研原创录音覆盖槽位，正式发布前替换为自有原创录音并清零占位标记。

## 训练、雇佣与施法语音

[英雄预热](../../../docs/gameplay/WC-SC-Hero-Warmup.md)按本局公开种族读取祭坛英雄的本地语音包，只有本方提前解码 `ready`。英雄进入本方生产队列首位后，提前准备手动施法命令共用的 `attack` 应答。准备期间不播放声音，真实出场继续服从下表的事件约束和语音优先级。

本方普通兵排到训练首位时准备出场和手动施法应答。酒馆英雄与模型使用同一份[首售时序](../wc3-recruitment.ts)，按可见的酒馆和本方征召设施分批准备，临近购买的选项提前处理。星际战役英雄随队列准备出场与技能语音，奥丁、龙骑士按当前可学的变形技能准备。预解码复用实际播放缓存，不改游戏事件。

## 酒馆里的移动回应

[酒馆形象](../ui/pages/main-menu/tavern-scene/README.md)使用 `move` 和游戏语音通道，不向对局发送操作。WC3 形象沿用现有 enUS 包，星际常规单位按全局配音语言加载。迷你金甲虫只在本地酒馆提供，在两种语言设置下共用原有四条机械接令音（PLACEHOLDER_SC2），不使用移动底噪。局外移动由玩家实际起步触发，宾客和沙盘单位保持安静。

## 语音交付记录

2026-12-19，语音纳入[标准生产流程](../../../docs/Soldier-Production.md#voice-workflow)。主工程已带检查构建成功。按[独立清单与历史阵容](../../../docs/Soldier-Engineering.md#voice-contract)核对运行时映射、录音引用和输出包。缺失原因与事件覆盖见[本次成功构建的报告](../../../out/Voice-Coverage.md)。未执行回归或实机试听。

## 地面医疗兵 01C

2026-12-19，制作人指定开发期复用项目提供的《自由之翼》战役地面医疗兵语音。全局语言切换按需加载 [zhTW 国语](../sc2/packs/voice-zh-medic.ts) 或 [enUS 英语](../sc2/packs/voice-en-medic.ts)，每种语言 45 段独立录音。当前参考库的简中 zhCN 条目标为不可用。两包以 `PLACEHOLDER_SC2` 隔离，保留 `voiceBank.medic` 供后续原创录音覆盖，正式发布前替换。仅用于本地主工程。

| 触发 | 录音与规则 |
| --- | --- |
| 出兵、选中、移动、推进、连点 | Ready、What、Yes、Attack、Pissed。出兵按实际完成训练的单位 ID 匹配，GM 投放不触发。停止和坚守共用选中录音。混编点敌或使用其他单位技能时，护士不抢答 |
| 手动治疗与自动救护 | 超出射程先应答移动。实际开始治疗才播 Heal，包含一次恢复满血的短疗程。按组至少间隔 5 秒，持续治疗脉冲只播音效 |
| 治疗能量耗尽 | EnergyLow 至少间隔 10 秒。恢复至 5 点能量后才重新启用该护士的治疗与缺能提示。治疗规则仍为 1 点能量即可工作 |
| 地堡与受击 | 依据己方地堡驻载人员变化播 EntBunk 或 ExitBunk。受击走 Help，常规死亡走 Death。狙杀和生命周期退场不播惨叫 |

同一语种与兵种的预加载和首次应答共享请求。只允许当前最高优先级的候选在加载完成后发声。更换语言、静音、重开及单位阵亡会取消未播的应答。

[构建工具](../../../tools/sc2/build_terran_packs.py)从项目内的 `参考/` 数据读取 `campaignunits/medic`，精确指定类型和编号，排除剧情对白、神经寄生变体和其他角色。工程根目录执行 `python3 -B tools/sc2/build_terran_packs.py --medic-voices` 可单独补齐缺失录音、两份语音模块和清单项。日常更新只需 `npm run build`。

## 火蝠、机枪兵与工程车的受击和地堡应答

2026-12-19，按制作人要求从工程提供的 Liberty 双语资料补齐七个事件。战役 `CampaignUnits/Firebat` 和基础模组 `TerranUnitVO/Marine` 各用本人的 `EnterBunker00`、`ExitBunker00`、`Help00`。`TerranUnitVO/SCV` 使用 `Help00` 至 `Help02`。每个语种九段，均按 `PLACEHOLDER_SC2` 管理。Help 是受击求援，沿用存活受击时机。火蝠提前停火没有找到对应原声，保留 `skillCancel` 缺项。

按需运行 `python3 -B tools/sc2/build_terran_packs.py --field-voices` 可补齐这 18 个本地音频文件，已有的六份语音模块随工程保留。全量生成也登记同一组事件。日常运行 `npm run build` 即可更新[整局及语音交付报告](../../../out/Voice-Coverage.md)。本轮构建已通过，未执行回归与实机试听。

## 什么时候播

| 事件名 | 触发时机 | 不触发的情况 |
| --- | --- | --- |
| `ready` | 生产完成，己方新单位首次出现在快照中 | 开局配发、加入队列、建筑完工 |
| `select` | 单击、框选、快捷选择或召回编队 | 自动初选、敌军、资源、建筑、取消选择 |
| `repeat` | 同一名空闲单位连续被选中五次，间隔不超过一秒 | 多选、移动中、开火中。两次彩蛋至少间隔十秒 |
| `move` | 玩家发出移动命令 | 寻路转弯、绕行、集结点移动 |
| `attack` | 玩家发出攻击或攻击移动命令 | 自动索敌、持续普攻、每次命中 |
| `stop`、`hold` | 玩家发出停止、坚守命令 | 到达终点、临时停步 |
| `harvest`、`build` | 玩家向采掘车发出采集、建造命令 | 自动往返、建造预览 |
| `enterBunker`、`exitBunker` | 已登记的机枪兵、火蝠、医疗兵在同一座己方存活地堡的前后快照中，驻载名单发生实际变化 | 仅下令、接近、登运输机、地堡被毁、单位仅从画面消失 |
| `skillStart` | 技能开始生效。火蝠首次进入双臂平推 | 按 Q 瞄准、撤销指示器、施放失败 |
| `skillPeak` | 技能跨过强化阈值。火蝠平推中首次由低于 60% 跨入红温 | 持续红温、冷却降温 |
| `skillCancel` | 技能提前中止。火蝠主动停火 | 普攻停火、进入强制散热 |
| `skillExhausted` | 进入强制恢复。火蝠满热后开始向后排气 | 仅到达红温、提前停火 |
| `skillReady` | 结束强制恢复。火蝠两秒强制散热结束 | 余烟消散、自然降温 |
| `hurt` | 画面内存活单位生命值下降，同类至少间隔四秒 | 已阵亡、镜头外、仅出现攻击特效 |
| `death`、`burnt`、`exploded` | 画面内确认阵亡，按普通、烧死、爆炸三选一 | 失去视野、切换场景、重开 |

普通接令语音在玩家发出指令时回应，不承诺移动或建造已经完成。技能和阵亡读取可见快照。新增技能需在 [skills.ts](skills.ts) 登记该兵种的状态变化，并更新双语事件声明和制作卡。不要在模型逐帧更新里播音。

## 同时有几个人要说话

- 一次选中或指令由选择中第一个具备相应素材的单位回答。同一批快照只取最高优先级的一句。强制恢复优先，其后是阵亡、技能、命令、出兵或彩蛋、选中或受击。
- 同级语音不互相打断。被拒播的句子不排队、不占用下一条变体。多条录音按登记顺序轮换，时机和冷却规则见 [index.ts](index.ts)。
- 阵亡时先切断该单位正在播放或解码的声音，包括镜头外的单位。暂停、静音、窗口失焦和重开时停声，恢复后不补播。

## 接入自有配音

[事件列表与回退规则](events.ts)同时供运行时及构建检查使用。加载顺序见 [index.ts](index.ts)。中文自有录音覆盖会替换该运行 ID 的整套中文应答。英文按主工程的英文包选择，不能把中文覆盖当成英文来源。机枪兵 12 B2、火蝠 07、SCV 01B、医疗兵 01C 当前均使用已登记的中英文按需包。

将定稿的单句音频放在 `assets/units/<兵种>/<版本>/voice/zh-CN/`。建议用单声道 WAV 或 MP3，另支持 OGG，实际解码格式取决于浏览器。开发过程的干声、不同读法和 API 配置都不打入游戏。

例如在本目录创建 `firebat.ts`，按实际文件名导入。以下为接入示例，未附带录音。

```ts
import push from '../../../assets/units/firebat/07/voice/zh-CN/skillStart-01.wav'
import vent from '../../../assets/units/firebat/07/voice/zh-CN/skillExhausted-01.wav'
import type {VoiceSet} from './bank.ts'

export const firebat = {skillStart:[push], skillExhausted:[vent]} satisfies VoiceSet
```

在 [bank.ts](bank.ts) 中导入该组并将 `firebat` 加入 `voiceBank`。同步补全兵种清单中的全部事件和语种。以上示例只展示导入方式，完整交付须同时满足声明的其他声组。执行 `npm run build` 后查看[语音报告](../../../out/Voice-Coverage.md)。运行时只播放本地嵌入数据，不访问合成服务。

## 火蝠喷火、界面、点击操作与建筑点选音效（与兵种语音分离）

- **火蝠普攻与 `Q` 技能喷火原版音效**：自研火蝠 07 的单臂普攻（`basic`）与双臂定向平推 `Q` 技能（`push`）现统一由 [sound.ts](../../platform/sound.ts) 的 `updateFirebats()` 复用原版火蝠火焰喷射采样（`firebat_attack_launch` 双变体无缝叠接循环，随温升微调声压与音高，停火/进强制散热/暂停时 `0.15s` 干净收尾）、火焰灼烧命中采样（`firebat_attack_impact`）及阵亡油箱殉爆采样（`firebat_explode`）；[heat.mjs](../../platform/heat.mjs) 已关闭旧的白噪合成喷火声，仅保留满热 `2s` 背部强制排汽（`vent`）蒸汽泄压声。
- [兵种语音](index.ts)负责单位无线电台词。建筑点选和战场准星反馈由 [sound.ts](../../platform/sound.ts) 加载 [sfx-interaction.ts](../sc2/packs/sfx-interaction.ts)（`PLACEHOLDER_SC2`）。七族的 HUD 操作和取消瞄准共用[界面音效](../ui/README.md#界面音效)。
  - **建筑点选（`bldg:*`）**：选中己方建筑（含《断层前线》`hq` / `bay` / `relay` / `turret` 与星际 II 人/虫/神三族全部 51 种设施）时，按镜头横坐标立体声声像播放对应建筑标志性点选音；建造/孵化/折跃中的未完工建筑播放对应种族施工点选音，脱离水晶塔灵能矩阵的星灵设施播放断电提示音。建筑点选走独立单通道，快速切换建筑或改选部队时自动以 35ms 平滑淡出上一座建筑余音，不叠音混浊。
  - **战场与小地图点击操作**：左键点选/框选（`select`）、右键地面移动/采集/返航/修理/装载（`move`）、右键设置建筑集结点（`rally`）、攻击/A 地板/定向技能确认（`attack`）均已绑定独立采样与首帧合成兜底。右键或 `Esc` 取消瞄准或建造预览时播放 `uiClose`。
  - **局内 UI 与指令卡**：HUD 顶栏与底部按钮悬停（`uiHover`）、指令卡下单/子菜单（`uiCmd`）、主动技能与科技研发（`uiAction`）、编队保存（`uiGroup`）、信息栏子单位焦点切换（`uiSubselect`）、空闲工人定位（`uiIdleWorker`）、小地图与警报/敌营跳转（`uiMinimap`）、生产调度台与战绩分页切换（`uiTab`）、弹窗/面板收起与撤销队列（`uiClose`）、资源/人口/前置/冷却不足拦截提示（`error`）及右上角 GM 面板交互均已接通。
