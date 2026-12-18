# 兵种语音接入

所有可移动的己方兵种共用下表。每个时机可以挂一条、多条或留空。空位保持安静，原有界面提示音、喷射、泄压和机械撞击独立播放。火蝠当前经制作人指令**默认挂载 1 代原版占位语音（`PLACEHOLDER_SC1`，见 [placeholder-sc1-firebat.ts](placeholder-sc1-firebat.ts) 与 [`assets/placeholder-sc1/README.md`](../../../assets/placeholder-sc1/README.md)）**，并可在右上角 GM 面板「单位语音」下拉框中即时切换为 **2 代中文占位语音（`PLACEHOLDER_SC2`，见 [placeholder-sc2-firebat.ts](placeholder-sc2-firebat.ts)）**，其余兵种留空；正式发布前须替换为自有原创录音并清零占位标记。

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

## 并行会话待合并记录（2026-12-18）

- 当前主工作树在 [bank.ts](bank.ts) 维护 `voicePacks`（默认 `sc1` 1 代原版英文，`sc2` 为 2 代中文），由 [UnitVoices.setBank()](index.ts) 与 GM 面板 `#gm-voice-pack` 驱动即时切换。
- **待 Merge 项**：另一并行会话已接入 **2 代英文（`enus`）** 语音。合并时保留 `defaultVoicePack = 'sc1'`、`UnitVoices.setBank()` 与 GM 切换通路，将另一会话的 2 代英文音组并入 `voicePacks` 及 `#gm-voice-pack` 选项（如 `sc1` / `sc2-en` / `sc2-zh`，或按制作人定夺替换 `sc2`），避免直接覆盖丢失任一侧改动。详细文件摘要见 `.work/unit-voice/integration.md`。
