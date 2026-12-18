# 兵种语音接入

所有可移动的己方兵种共用下表。每个时机可以挂一条、多条或留空。火蝠（`firebat` / `sc2_firebat`）已取消单独语音下拉项，与机枪兵及三族所有兵种统一跟随大厅及 GM 面板的**「全局配音（中文配音 / 英文原声）」**（`voiceLang`，按需加载 [voice-zh-firebat.ts](../sc2/packs/voice-zh-firebat.ts) 与 [voice-en-firebat.ts](../sc2/packs/voice-en-firebat.ts)，带 `PLACEHOLDER_SC2` 隔离标记）；[bank.ts](bank.ts) 仅保留自研原创录音覆盖槽位，正式发布前替换为自有原创录音并清零占位标记。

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
| `skillStart` | 技能开始生效。火蝠首次进入双臂平推 | 按 Q 瞄准、撤销指示器、施放失败 |
| `skillPeak` | 技能跨过强化阈值。火蝠平推中首次由低于 60% 跨入红温 | 持续红温、冷却降温 |
| `skillCancel` | 技能提前中止。火蝠主动停火 | 普攻停火、进入强制散热 |
| `skillExhausted` | 进入强制恢复。火蝠满热后开始向后排气 | 仅到达红温、提前停火 |
| `skillReady` | 结束强制恢复。火蝠两秒强制散热结束 | 余烟消散、自然降温 |
| `hurt` | 画面内存活单位生命值下降，同类至少间隔四秒 | 已阵亡、镜头外、仅出现攻击特效 |
| `death`、`burnt`、`exploded` | 画面内确认阵亡，按普通、烧死、爆炸三选一 | 失去视野、切换场景、重开 |

普通接令语音在玩家发出指令时回应，不承诺移动或建造已经完成。技能和阵亡读取可见快照。新增技能只需在 [skills.ts](skills.ts) 登记该兵种的状态变化。不要在模型逐帧更新里播音。

## 同时有几个人要说话

- 一次选中或指令由选择中第一个具备相应素材的单位回答。同一批快照只取最高优先级的一句。强制恢复优先，其后是阵亡、技能、命令、出兵或彩蛋、选中或受击。
- 同级语音不互相打断。被拒播的句子不排队、不占用下一条变体。多条录音按登记顺序轮换，时机和冷却规则见 [index.ts](index.ts)。
- 阵亡时先切断该单位正在播放或解码的声音，包括镜头外的单位。暂停、静音、窗口失焦和重开时停声，恢复后不补播。

## 配音准备好后

机枪兵 08 已在 [bank.ts](bank.ts) 登记空音组。选中、连点、移动、攻击、停止、坚守、受击和三种阵亡共用上表时机。手盾随身装备，没有施放语音。录音就绪后在此目录添加 `marine.ts`，导入 `assets/units/marine/08/voice/zh-CN/` 下的单句并替换空音组。

将定稿的单句音频放在 `assets/units/<兵种>/<版本>/voice/zh-CN/`。建议用单声道 WAV 或 MP3，另支持 OGG，实际解码格式取决于浏览器。开发过程的干声、不同读法和 API 配置都不打入游戏。

例如在本目录创建 `firebat.ts`，按实际文件名导入。以下为接入示例，未附带录音。

```ts
import push from '../../../assets/units/firebat/07/voice/zh-CN/skillStart-01.wav'
import vent from '../../../assets/units/firebat/07/voice/zh-CN/skillExhausted-01.wav'
import type {VoiceSet} from './bank.ts'

export const firebat = {skillStart:[push], skillExhausted:[vent]} satisfies VoiceSet
```

在 [bank.ts](bank.ts) 中导入该组并将 `firebat` 加入 `voiceBank`。执行 `npm run build` 后从原入口进入。运行时只播放本地嵌入数据，不访问合成服务。

## 火蝠喷火、界面、点击操作与建筑点选音效（与兵种语音分离）

- **火蝠普攻与 `Q` 技能喷火原版音效**：自研火蝠 07 的单臂普攻（`basic`）与双臂定向平推 `Q` 技能（`push`）现统一由 [sound.ts](../../platform/sound.ts) 的 `updateFirebats()` 复用原版火蝠火焰喷射采样（`firebat_attack_launch` 双变体无缝叠接循环，随温升微调声压与音高，停火/进强制散热/暂停时 `0.15s` 干净收尾）、火焰灼烧命中采样（`firebat_attack_impact`）及阵亡油箱殉爆采样（`firebat_explode`）；[heat.mjs](../../platform/heat.mjs) 已关闭旧的白噪合成喷火声，仅保留满热 `2s` 背部强制排汽（`vent`）蒸汽泄压声。
- 兵种语音（[index.ts](index.ts)）仅负责可移动己方作战/工程单位的无线电台词；**建筑点选音、点击操作准星音与局内 HUD 交互音效**统一走 [sound.ts](../../platform/sound.ts) 音频总线与懒加载包 [sfx-interaction.ts](../sc2/packs/sfx-interaction.ts)（`PLACEHOLDER_SC2`）：
  - **建筑点选（`bldg:*`）**：选中己方建筑（含《断层前线》`hq` / `bay` / `relay` / `turret` 与星际 II 人/虫/神三族全部 51 种设施）时，按镜头横坐标立体声声像播放对应建筑标志性点选音；建造/孵化/折跃中的未完工建筑播放对应种族施工点选音，脱离水晶塔灵能矩阵的星灵设施播放断电提示音。建筑点选走独立单通道，快速切换建筑或改选部队时自动以 35ms 平滑淡出上一座建筑余音，不叠音混浊。
  - **战场与小地图点击操作**：左键点选/框选（`select`）、右键地面移动/采集/返航/修理/装载（`move`）、右键设置建筑集结点（`rally`）、攻击/A 地板/定向技能确认（`attack`）、右键或 `Esc` 取消瞄准/建造预览（`uiClose`）均已绑定独立采样与首帧合成兜底。
  - **局内 UI 与指令卡**：HUD 顶栏与底部按钮悬停（`uiHover`）、指令卡下单/子菜单（`uiCmd`）、主动技能与科技研发（`uiAction`）、编队保存（`uiGroup`）、信息栏子单位焦点切换（`uiSubselect`）、空闲工人定位（`uiIdleWorker`）、小地图与警报/敌营跳转（`uiMinimap`）、生产调度台与战绩分页切换（`uiTab`）、弹窗/面板收起与撤销队列（`uiClose`）、资源/人口/前置/冷却不足拦截提示（`error`）及右上角 GM 面板交互均已接通。
