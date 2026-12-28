# 第九轮 · 亡灵和异虫的连续失利

[对照规则](WC-SC-Compatibility.md) · [第八轮](WC-SC-Round-08.md) · [旧记录](../../.work/round8/swap/matchups.csv) · [本轮逻辑脚本](../../scripts/wc3-balance-review.mjs)

## 先查旧对局

上轮魔兽规则亡灵 5 负 1 未决，单独复查未决局后为 6 负。星际规则异虫 8 负。本轮先核对旧逐分钟账本、部队、施法和阵亡记录，再按实际执行路径修正。几个因素一起变更，无法把胜负变化精确拆成各自的贡献。

| 类别 | 魔兽规则的亡灵 | 星际规则的异虫 |
| --- | --- | --- |
| 种族机制 | 驻矿、伐木、尸体与回血已有实现。电脑缺失食尸和复生决策，直接跳过天灾契约。 | 幼虫和注卵倒计时在基地变形期间停转。八场均升过虫穴，会跨过 57 秒产卵期。注卵还同时即时发放和到期发放，重复施放又会扣能量。前者少供，后者多供。 |
| 资源和兵种 | 六场阵亡 240 只食尸鬼、15 只地穴恶魔。第 2 分钟平均 835 金。原先只要有 120 金就可能买食尸鬼，难攒到地穴恶魔的 215 金、40 木。 | 八场阵亡 860 只跳虫、42 只蟑螂和 3 只刺蛇。第 2 分钟平均 8.6 只工蜂。工蜂造建筑后消耗，继续铺科技又压缩采集人手。50 晶矿买一对跳虫也会挤掉 75 晶矿、25 瓦斯的蟑螂订单。 |
| AI 的用法 | 只有死亡缠绕的施法记录，死亡骑士合计阵亡 13 次，5 场达到二本，6 场均没有第二位英雄同时在场。 | 第 4 分钟常规部队平均仅占 2.4 人口，8 场均未建成第二座基地。虫后没有根据伤情输血，远离基地后也不会主动回到注卵范围。 |

**数值判断。** [已有同预算对打](../../.work/r4-line-converted.jsonl)中，魔兽规则的食尸鬼换边都能打赢陆战队员和狂热者，星际规则的跳虫也能打赢食尸鬼和弓箭手。没有依据直接给这两个兵种统一加血加攻。本轮保留原伤害、护甲、造价、人口、开局资源和采集单次收益，修正可直接定位的计时、消费顺序和部队用法。对手构成和科技时点仍会影响强弱。

**记录纠错。** 旧脚本按实体编号去重，幼虫变成虫卵、再变成成虫会沿用编号。只查到场表会误判为从未出过蟑螂。旧局按阵亡表与分钟账本交叉核对。新到场表按编号和形态组合记录，同一形态反复切换只记一次，仍不等于逐笔训练订单。临时召唤单列在技能和伤亡中。

## 实际修改

- [生产与工位](../../src/domain/crosscraft/opponent.ts)优先补驻矿侍僧。亡灵按木材余量安排第二只伐木食尸鬼，补足地穴恶魔后再考虑雕像、通灵师或憎恶。已有通灵塔按真实差价升级。异虫优先补回施工消耗的工蜂，达到蟑螂科技和基本防卫门槛后可提早派人侦察分矿。
- [生产选择](../../src/domain/crosscraft/opponent-production.ts)根据已就绪设施、在训数量、剩余人口和可见空军确定缺口，再决定是否留钱。防线告急或缺副资源时保留紧急补兵。没有按敌方种族、出生方向或胜负修改战斗倍率。
- [亡灵技能](../../src/domain/crosscraft/opponent-undead.ts)保护工人和伐木岗位。死亡骑士危急时优先用召唤物自救。食尸鬼和憎恶脱战后按已研究的技能食尸。通灵师只用可见尸体，雕像按伤势和法力选择支援。补入骷髅棒的购买与使用决策。
- [幼虫时钟](../../src/domain/sc2-economy.ts)在完成的基地变形时继续运行。一次有效注卵消耗 25 能量，沿用项目 18 秒计时，到期一次给 3 条且受容量限制。拒绝超距及已有注卵的重复扣费。时钟纳入对战状态校验。[虫后决策](../../src/domain/crosscraft/opponent-brood.ts)按各基地分工，遇袭时先救治受伤单位。

## 一次换边的结果

[48 场逐方账本](../../.work/round9/swap/matchups.csv) · [汇总](../../.work/round9/swap/metrics.txt) · [逻辑源码标识](../../.work/round9/swap/source-id.txt)

| 目标 | 上一轮 | 本轮 | 可观察到的变化 |
| --- | --- | --- | --- |
| 魔兽规则，亡灵 | 0 胜 6 负 | 3 胜 3 负 | 前 120 秒平均入账 835 → 882 金。常规部队人口峰值均值 10.5 → 15.5。有 3 场同时拥有两名英雄。 |
| 星际规则，异虫 | 0 胜 8 负 | 5 胜 3 负 | 第 2 分钟平均工蜂数 8.6 → 11，主资源入账 881 → 922。第 4 分钟平均常规部队人口 2.4 → 4.7。5 场完成第二基地。 |

亡灵换边均胜星际人类，对星灵一胜一负，对异虫仍两负。亡灵六场记录到天灾契约 5 次、食尸 10 次，4 场完成食尸研究。地穴恶魔到场从 15 增至 26，黑曜石雕像从 0 增至 6。亡灵这六场未观察到通灵师复生，相关决策只在受控专项验证。死亡骑士和其他英雄累计阵亡从 13 降到 11。六场一共赢下三场，不能据此断定打异虫已平衡。

异虫换边均胜兽人和暗夜，面对亡灵一胜一负，面对联盟人族两负。八场记录到 101 次注卵指令生效，最终实际交付仍取决于孵化完成与容量。按同口径的阵亡事件，跳虫由 860 降为 506，蟑螂由 42 增至 62，刺蛇由 3 增至 17。阵亡数也受时长和胜负影响，不能代替存活率。

下表以**魔兽方**为视角，每格先列魔兽方在 0 号席、再列魔兽方在 1 号席。看异虫战绩时需反向读异虫列。每一项都链接到该局原始数据。

| 规则与魔兽阵营 | 星际人类 | 异虫 | 星灵 |
| --- | --- | --- | --- |
| 魔兽 · 联盟人族 | [负](../../.work/round9/swap/matches/wc_human-terran-warcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_human-terran-warcraft-1.json) | [负](../../.work/round9/swap/matches/wc_human-zerg-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_human-zerg-warcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_human-protoss-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_human-protoss-warcraft-1.json) |
| 魔兽 · 兽人 | [胜](../../.work/round9/swap/matches/wc_orc-terran-warcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_orc-terran-warcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_orc-zerg-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_orc-zerg-warcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_orc-protoss-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_orc-protoss-warcraft-1.json) |
| 魔兽 · 亡灵 | [胜](../../.work/round9/swap/matches/wc_undead-terran-warcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_undead-terran-warcraft-1.json) | [负](../../.work/round9/swap/matches/wc_undead-zerg-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_undead-zerg-warcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_undead-protoss-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_undead-protoss-warcraft-1.json) |
| 魔兽 · 暗夜精灵 | [胜](../../.work/round9/swap/matches/wc_nightelf-terran-warcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_nightelf-terran-warcraft-1.json) | [未决](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_nightelf-protoss-warcraft-0.json) / [负](../../.work/round9/swap/matches/wc_nightelf-protoss-warcraft-1.json) |
| 星际 · 联盟人族 | [胜](../../.work/round9/swap/matches/wc_human-terran-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_human-terran-starcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_human-zerg-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_human-zerg-starcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_human-protoss-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_human-protoss-starcraft-1.json) |
| 星际 · 兽人 | [负](../../.work/round9/swap/matches/wc_orc-terran-starcraft-0.json) / [负](../../.work/round9/swap/matches/wc_orc-terran-starcraft-1.json) | [负](../../.work/round9/swap/matches/wc_orc-zerg-starcraft-0.json) / [负](../../.work/round9/swap/matches/wc_orc-zerg-starcraft-1.json) | [负](../../.work/round9/swap/matches/wc_orc-protoss-starcraft-0.json) / [负](../../.work/round9/swap/matches/wc_orc-protoss-starcraft-1.json) |
| 星际 · 亡灵 | [胜](../../.work/round9/swap/matches/wc_undead-terran-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_undead-terran-starcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_undead-zerg-starcraft-0.json) / [负](../../.work/round9/swap/matches/wc_undead-zerg-starcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_undead-protoss-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_undead-protoss-starcraft-1.json) |
| 星际 · 暗夜精灵 | [胜](../../.work/round9/swap/matches/wc_nightelf-terran-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_nightelf-terran-starcraft-1.json) | [负](../../.work/round9/swap/matches/wc_nightelf-zerg-starcraft-0.json) / [负](../../.work/round9/swap/matches/wc_nightelf-zerg-starcraft-1.json) | [胜](../../.work/round9/swap/matches/wc_nightelf-protoss-starcraft-0.json) / [胜](../../.work/round9/swap/matches/wc_nightelf-protoss-starcraft-1.json) |

魔兽规则下魔兽方 12 胜 11 负 1 未决，星际规则下 15 胜 9 负。目标 14 场全部自然结束。另有[暗夜对异虫的魔兽规则局](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-0.json)到 30 分钟仍未结束。双方各累计入账 12500 金，均未开出第二基地，最后五分钟主资源余额分别停在 5 和 25。双方仍有有效建筑，未按存量或击杀强判胜负。此局与星际规则下异虫八场的统计分开。

## 验证口径

- 使用主工程 Sim 直接跑规则，每秒 20 步。训练图、legacy 天气、种子 19、双方 full 电脑，保留正常视野和资源约束。固定同一份逻辑源码跑 24 对反向座位，核对全部出生点、胜方和参数。每个方向 1 场，不能推算跨地图或人类对战胜率。
- [逻辑专项](../../.work/round9/special.log)通过 87 项，包括[幼虫时钟、输血和预留费用](../../tests/crosscraft-brood9.test.mjs)与[天灾契约、食尸和复生](../../tests/crosscraft-undead9.test.mjs)。模拟入口类型检查通过。未构建、加载或试玩客户端，已有试玩入口仍为先前版本。
- 本机运行记录在 `.work/round9/swap/`。运行前对 `src/units` 和 `src/domain` 的 TypeScript 源文件生成同一份摘要，运行后复核。用 `scripts/wc3-balance-review.mjs` 的 `--logic` 模式按四族分组写入独立样本，不覆盖第八轮的记录。
