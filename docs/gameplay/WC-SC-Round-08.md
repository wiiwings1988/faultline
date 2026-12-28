# 第八轮 · 七族平衡与换边对局

2026-12-27 · [试玩入口](../../StarCraft3.html) · [规则约定](WC-SC-Compatibility.md) · [采集](WC-SC-Harvest-08.md) · [英雄](WC-SC-Hero-08.md) · [电脑战术](WC-SC-Field-08.md) · [48 场双边数据](../../.work/round8/swap/matchups.csv)

**第七轮全败的九个同向组合，本轮魔兽方 4 胜 5 负。** 扩至全部 12 种配对、两个出生方向后，魔兽规则下魔兽方 9 胜 14 负，另有一局在 30 分钟时未决。单独修复残局搜索后，该局由星灵获胜。星际规则下魔兽方 20 胜 4 负。两套规则都还有显著的阵营差异。

## 九场为何全败

[上轮原记录](../../.work/round7/matches/)中的九局来自同一训练图、同一个出生方向和双电脑策略。不能从九局推断所有地图、所有玩家的胜率。第七轮结束前已经把星际征召设施加首位英雄的工期从 65 秒改为 115 秒，那九局发生在该修订之前。以下对比包含这项修订与第八轮的共同影响。

| 方面 | 旧记录与当时实现 | 本轮处理 |
| --- | --- | --- |
| 资源采集 | 旧逐分钟账本只记录余额。第四轮灰烬之地固定分工测到人兽前两分钟各 630 金，星际三族各 890 金。最近的树可能没有可站立的采集点，先调度的空闲单位还会挤掉已有工位。 | 优先保留在岗工人，检查站位和已有路线终点。资源紧缺时调整一人，分岛计算分工。保留各族开局人数、驻矿和普通工人往返。 |
| 生产效率 | 星际工人需 50 金、约 12 秒。农夫、苦工和侍僧需 75 金、15 秒。电脑有时为未选定的分矿长期留钱，已有部队不足也先研发。 | 魔兽规则下星际工人调整为 75 金、15 秒。队列、虫卵、退款、指令卡和预算共用价格与计时。星际规则及原训练目录不改价。缺首批护卫时保住生产线，选定真实分矿后再留钱。 |
| 人口 | 第 60 秒还没有击杀，魔兽方已占 5.8，星际方 13.3。这个数含排队预占，不能当作在场军队。按单位只数做决策还会把两只跳虫和两名兽人步兵等同。 | 提前计算首位英雄的 5 人口和下一批部队所需空位。按实际作战人口决定升本、扩张和第二英雄，排除英雄、临时召唤和未出场单位。上限和维护费分档不变。 |
| 兵种强度 | [第四轮换算后的首轮接敌](../../.work/r4-line-converted.jsonl)在魔兽规则下按每方 600 预算计，魔兽方 11 胜、11 负、2 未决。兽人步兵打陆战队员两次都胜，弓箭手打跳虫两次都负。 | 未按胜负给阵营添加攻防倍率。电脑按已见空军、前排和后排占比补兵，保留治疗和辅助，发现据点后允许出攻城兵。兵营繁忙且有富余时才增加第二条生产线。 |
| 英雄成长 | 九局魔兽方各只出现一种英雄。星际方三局出现两种、六局出现三种。星际后续英雄价格 225/40，魔兽为 400/100。星际英雄还同时吃到两路回蓝，开局法力高且瞬发。 | 七族本族英雄共用首发免费、后续 400 金 100 木、开局 100 法力。星际英雄按 0.4 秒前摇试行，移除重复回蓝，英灵圣殿停电暂停复活。保留玩家击杀经验分配余数。 |
| AI 战术 | 兽人三局的英雄施法记录仅有疾风步。旧策略把首个可学技能当优先项，部队未集结就出征，一个侦察兵也能把全军拉回。 | 优先能实战使用的技能，检查施法目标、集结与小营地强度，守军按威胁调动，残血英雄撤离。两方共用决策逻辑，未读取迷雾中的敌军位置或按对手发放资源。 |

**最有力的证据是接敌前已出现的差距，以及英雄价格和生产规则的实际差异。** 经济领先、英雄先到和部队损失会相互影响。旧记录无法分离每项改动的独立贡献，本轮也没有逐变量反复开局。

### 原九个组合，保持同图同向

| 指标 | 上轮魔兽 / 星际 | 本轮魔兽 / 星际 |
| --- | --- | --- |
| 第 60 秒平均占用人口，含队列 | 5.8 / 13.3 | 8.4 / 9.3 |
| 第 240 秒平均占用人口，含队列 | 18.6 / 29.8 | 21.2 / 23.2 |
| 达到第二英雄科技门槛 | 4 / 9 场，9 / 9 场 | 8 / 9 场，9 / 9 场 |
| 各局最高英雄等级均值 | 1.78 / 2.56 | 3.22 / 3.33 |
| 英雄施法事件总数 | 53 / 267 | 152 / 174 |

施法数含开关动作，受对局长短影响。四场从负转胜的是兽人和暗夜分别对星际人类、星灵。旧记录没有工人逐次入账明细，本轮不从钱包余额反推收入。

## 换边表

单元格均从魔兽方看，左边为魔兽方在 0 号席，右边为换到 1 号席。点击单局可看两侧的出生坐标、分钟账本、出兵、技能、科技与伤亡。两个出生点是 (510, 1130) 和 (2050, 534)。

| 规则与魔兽阵营 | 星际人类 | 异虫 | 星灵 |
| --- | --- | --- | --- |
| 魔兽 · 联盟人族 | [负](../../.work/round8/swap/matches/wc_human-terran-warcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_human-terran-warcraft-1.json) | [负](../../.work/round8/swap/matches/wc_human-zerg-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_human-zerg-warcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_human-protoss-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_human-protoss-warcraft-1.json) |
| 魔兽 · 兽人 | [胜](../../.work/round8/swap/matches/wc_orc-terran-warcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_orc-terran-warcraft-1.json) | [负](../../.work/round8/swap/matches/wc_orc-zerg-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_orc-zerg-warcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_orc-protoss-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_orc-protoss-warcraft-1.json) |
| 魔兽 · 亡灵 | [负](../../.work/round8/swap/matches/wc_undead-terran-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_undead-terran-warcraft-1.json) | [负](../../.work/round8/swap/matches/wc_undead-zerg-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_undead-zerg-warcraft-1.json) | [负](../../.work/round8/swap/matches/wc_undead-protoss-warcraft-0.json) / [未决](../../.work/round8/swap/matches/wc_undead-protoss-warcraft-1.json) |
| 魔兽 · 暗夜精灵 | [胜](../../.work/round8/swap/matches/wc_nightelf-terran-warcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_nightelf-terran-warcraft-1.json) | [负](../../.work/round8/swap/matches/wc_nightelf-zerg-warcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_nightelf-zerg-warcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_nightelf-protoss-warcraft-0.json) / [负](../../.work/round8/swap/matches/wc_nightelf-protoss-warcraft-1.json) |
| 星际 · 联盟人族 | [胜](../../.work/round8/swap/matches/wc_human-terran-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_human-terran-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_human-zerg-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_human-zerg-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_human-protoss-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_human-protoss-starcraft-1.json) |
| 星际 · 兽人 | [负](../../.work/round8/swap/matches/wc_orc-terran-starcraft-0.json) / [负](../../.work/round8/swap/matches/wc_orc-terran-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_orc-zerg-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_orc-zerg-starcraft-1.json) | [负](../../.work/round8/swap/matches/wc_orc-protoss-starcraft-0.json) / [负](../../.work/round8/swap/matches/wc_orc-protoss-starcraft-1.json) |
| 星际 · 亡灵 | [胜](../../.work/round8/swap/matches/wc_undead-terran-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_undead-terran-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_undead-zerg-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_undead-zerg-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_undead-protoss-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_undead-protoss-starcraft-1.json) |
| 星际 · 暗夜精灵 | [胜](../../.work/round8/swap/matches/wc_nightelf-terran-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_nightelf-terran-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_nightelf-zerg-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_nightelf-zerg-starcraft-1.json) | [胜](../../.work/round8/swap/matches/wc_nightelf-protoss-starcraft-0.json) / [胜](../../.work/round8/swap/matches/wc_nightelf-protoss-starcraft-1.json) |

按原始矩阵计，魔兽规则下，魔兽方在 0 号席 5 胜 7 负，换到 1 号席 4 胜 7 负 1 未决。星际规则下两侧均为 10 胜 2 负。单纯改变出生方向未消除偏差。每个方向仅一个样本。

### 仍然存在的差距

| 全部换边局，每列按魔兽方 / 星际方排列 | 魔兽规则 | 星际规则 |
| --- | --- | --- |
| 第 2 分钟累计主资源净入账均值 | 950 / 1158 | 1070 / 985 |
| 第 2 分钟累计副资源入账均值 | 145 / 174 | 235 / 302 |
| 首批常规部队出场中位秒数 | 99 / 93 | 99 / 89 |
| 第 4 分钟现役人口均值 | 19.7 / 21.1 | 19.9 / 14.5 |
| 第 4 分钟常规部队人口均值 | 5.0 / 5.2 | 7.9 / 3.5 |
| 各局常规部队人口峰值的均值 | 14.0 / 23.2 | 21.5 / 10.7 |
| 出现第二座就绪基地的局数 | 10 / 9 | 15 / 4 |

- 魔兽规则下，首位英雄出场中位时间已接近，分别是 117 和 119.5 秒。魔兽方仍然缺后续兵力。达到解锁第二英雄条件的对局中，魔兽方该时点中位数 361 秒，星际方 159 秒。两边对应的建筑和作用不同。亡灵 6 局没有第二名英雄同时在场，前 2 分钟平均只得 835 金，异虫在这一规则下 8 战 7 胜。
- 星际规则下，魔兽方两分钟的主资源略多，四分钟的兵力差距明显扩大。联盟人族、亡灵和暗夜各赢 6 局，兽人仅赢对异虫的 2 局。异虫在该规则下 8 场全负。第四轮同预算裸兵比较在星际规则下魔兽方只有 7 胜 17 负，整局优势不能直接归因于初级兵面板。作战损耗、补兵和开矿时机都值得分开看。
- 主资源由真实采集入账函数记录维护费前后金额，副资源按采集交付记录。初始赠款、退款与物品交易均不加进采集额。现役人口取维护费口径，常规部队人口另剔除英雄、工人、采集中的食尸鬼、临时召唤、乘员和未完成单位。事件与人口不同，出现次数按每秒就绪采样，不等于全部训练订单数。

## 唯一未决局

[原始 30 分钟记录](../../.work/round8/swap/matches/wc_undead-protoss-warcraft-1.json)里亡灵已无单位，只剩一座通灵塔。用相同输入恢复到截止步，状态校验值同为 `1329672037`。[延续观察](../../.work/round8/timeout.log)显示星灵仍在出生点、矿点间往返，(2441, 383) 的通灵塔从未进入这段采样的有效视野。

[搜索修订](../../src/domain/crosscraft/opponent-field.ts)只保存看见过的敌方主基地坐标。确认主基地消失后，若没有其他已知建筑，就搜索其周围尚未看到的外沿。保留原胜负规则。受控检查用两个不同的隐藏塔位，确认侦察方向相同、看见前不造成伤害。[原种子定向复查](../../.work/round8/cleanup/matches/wc_undead-protoss-warcraft-1.json)在 1641.85 秒由星灵获胜。此项独立记录，未回填上面的原始矩阵。

## 版本与验证

- [换边脚本](../../scripts/wc3-balance-review.mjs)使用训练图、20 Hz、原有天气模式 `legacy`、相同输入种子 19、双方 `full` 电脑策略和正常迷雾。每局最多 30 游戏分钟。构建 [a61051136876](../../.work/round8/swap/build.log) 执行 48 局，[汇总与核对](../../.work/round8/swap/metrics.txt)确认 24 对席位、出生点、输入和胜方归属。脚本只观测战斗，不注入经济、单位和战果。
- [集中专项](../../.work/round8/focus.log)覆盖经济、技能、战术、编队和生产。最初 233 项中 14 项未通过。补齐异虫兵种判断的导入，使用支持 TypeScript 参数属性的 Node 转换模式运行并行 UGC 依赖后，[只复查失败项](../../.work/round8/corrections.log)。其中开矿仍晚于原要求，改为侦察时预留建造费用，[原时限通过](../../.work/round8/expansion-check.log)。保留原验收阈值。
- 新增外围搜索用例首次发现 360 单位探点可见时，外侧塔位仍在雾中。根据 419 单位最外建造环，改为 480 单位的外围探点后，[两个隐藏位置通过](../../.work/round8/perimeter-final.log)。[交付构建 4a55a64a7abf](../../.work/round8/cleanup/build.log)与[静态、架构及语音检查](../../.work/round8/cleanup/check.log)通过。构建时另修了酒馆工作台中几何缓存与阴影贴图的局部变量重名。
- 本轮是正式规则层整局与专项验证。没有重复 47 场已结束对局，没有做浏览器人工微操、全地图、跨设备或全工程 smoke / verify。单图换边结果不足以推断竞技胜率。本机数据位于 `.work/round8/`。
