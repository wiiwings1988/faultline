# 第三轮四族完整对局

2026-12-27 · [整局试玩](../../StarCraft3.html) · [兼容设计](WC-SC-Compatibility.md) · [技能衔接](WC-SC-Chains.md) · [伤亡规则](WC-SC-Fatal.md) · [受击和死亡表现](WC-SC-Casualties.md)

四族各有一局完成了开局采集、建设、英雄招募、练级、升到三本、后期团战和自然结算。八场中五胜三负，保留失败与中途修正的版本。各局的策略、地图与实现有变动，这组结果不能推算胜率。

## 开局

制作人看到亡灵只有侍僧。沿「酒馆 → 单机对战 → 亡灵 → 开始」复现，未手选规则时，旧版从训练预设跳到星际，发了七名侍僧。前两轮手选魔兽所以漏过此路径。[旧版画面](../../.work/r2-ud-baseline-initial.jpg)和[首帧记录](../../.work/r3-ud-default.log)保留原始情况。

对照制作人提供的 1.36.1.21015 本地资源，依据 `scripts/blizzard.j` 第 74–77、8292–8305、8630–8938 行的标准开局及 V1 资源常量。两套规则共用[初始编制](../../src/domain/crosscraft/opening.ts)，[资源分派](../../src/domain/crosscraft/economy.ts)服从房主选项。单机从训练预设直接选择魔兽阵营默认用魔兽规则，明确选项优先。开局自动分工、镜头中心、地形避让和星际资源换算属于本项目适配。

| 阵营 | 两套规则的初始单位 | 魔兽规则自动分工 |
| --- | --- | --- |
| [联盟人族](../../.work/round3/human-echo/opening.jpg) | 初始议政厅、5 农夫 | 4 采金、1 伐木，初始主城可鸣钟 |
| [兽人](../../.work/round3/orc-echo/opening.jpg) | 大厅、5 苦工 | 4 采金、1 伐木 |
| [亡灵](../../.work/round3/undead-default.jpg) | 大墓地、闹鬼金矿、3 侍僧、1 食尸鬼 | 侍僧在矿外工作，食尸鬼在主城旁出发伐木。靠近主城一侧的矿前作业区额外铺设腐地 |
| [暗夜精灵](../../.work/round3/nightelf/opening.jpg) | 生命之树、缠绕金矿、5 小精灵 | 4 驻矿、1 附树 |

灰烬之地不点任何按钮补工，亡灵在第 24 秒由 500 金、150 木增到 [620 金、170 木](../../.work/r3-default-final.log)。同一入口[手选星际](../../.work/round3/undead-starcraft.jpg)也有食尸鬼，资源从 300、50 增到 [360、66](../../.work/r3-sc-final.log)。星际规则关闭英雄，初始两名侍僧和食尸鬼采主资源，一人驻矿。全军快捷选择避开正在采集和交付的食尸鬼，仍可直接选择调动。[开局和操作回归](../../tests/crosscraft-opening.test.mjs)

## 对局记录

表内时间是终局模拟步除以 20 后舍去不足一秒的部分。点击结果查看日志摘要，点击对阵查看命令、资源采样和玩家可见事件。等级为我方英雄最高等级。

| 我方与电脑 | 地图 | 局时 | 最高本级 / 英雄等级 | 结算 | 局内观察 |
| --- | --- | ---: | ---: | --- | --- |
| [人族对兽人](../../.work/round3/human/orders.jsonl) | 灰烬之地 | 19:46 | 2 / 4 | [负](../../.work/round3/human/result.json) | [大法师](../../.work/round3/human/skill.jpg)多次阵亡、复活，后半局缺木 |
| [兽人对暗夜](../../.work/round3/orc/orders.jsonl) | 灰烬之地 | 17:02 | 3 / 2 | [胜](../../.work/round3/orc/result.json) | 对手没造出足够部队，只得 5 次击杀，暴露驻矿统计问题 |
| [亡灵对人族](../../.work/round3/undead/orders.jsonl) | 灰烬之地 | 16:38 | 3 / 4 | [胜](../../.work/round3/undead/result.json) | [第一名敌方步兵倒下时的守城战](../../.work/round3/undead/loss.jpg)，巫妖阵亡后由祭坛复活，使用冰霜新星与霜甲参加[后期攻防](../../.work/round3/undead/late.jpg) |
| [暗夜对亡灵](../../.work/round3/nightelf/orders.jsonl) | 灰烬之地 | 13:21 | 3 / 3 | [胜](../../.work/round3/nightelf/result.json) | [附树、驻矿和月井](../../.work/round3/nightelf/economy.jpg)，[丛林守护者带队推进](../../.work/round3/nightelf/late.jpg) |
| [人族复打](../../.work/round3/human-fix/orders.jsonl) | 灰烬之地 | 10:46 | 1 / 1 | [负](../../.work/round3/human-fix/result.json) | 木材积压，来袭前未能完成升级 |
| [兽人复打](../../.work/round3/orc-fix/orders.jsonl) | 灰烬之地 | 12:02 | 1 / 2 | [负](../../.work/round3/orc-fix/result.json) | 修正后暗夜电脑能建井、扩军并摧毁我方基地 |
| [人族对兽人](../../.work/round3/human-echo/orders.jsonl) | 回音群岛 | 16:36 | 3 / 5 | [胜](../../.work/round3/human-echo/result.json) | [暴风雪](../../.work/round3/human-echo/spell.jpg)、牧师治疗、[后期交战](../../.work/round3/human-echo/late.jpg)和[结算](../../.work/round3/human-echo/end.jpg) |
| [兽人对暗夜](../../.work/round3/orc-echo/orders.jsonl) | 回音群岛 | 14:49 | 3 / 5 | [胜](../../.work/round3/orc-echo/result.json) | 先知野性之魂、闪电链，法力不足时第二招被拒，随后[推进取胜](../../.work/round3/orc-echo/end.jpg) |

## 实战中发现的问题

- 伐木工砍完一棵树后会被改派至金矿。现在记住上一处采集类型，优先补同类目标。暗夜电脑原先遗漏矿内工人，反复派人进矿，缺木卡人口。现在同时统计驻矿和附树工人。灰烬之地人兽往返金矿路程仍长，且受工人配比和对手压力影响。回音群岛上两族能完成升级，现有结果不足以把差异完全归于矿距。未移动矿点或给任何一方补钱。
- 同类施法者多选时，优先找技能可用者。修正追击、持续施法、控制和自动施法抢占，修复 Shift 点即时物品会打断暴风雪。大法师整局学了召唤水元素，完整局未记录到成功施放。暴风雪接水元素的六波衔接在[专项](WC-SC-Chains.md)验证。技能下令次数与真正生效次数分开统计。
- 暗夜原局第 7691 步，纠缠根须与 Shift 追加的自然之力同一步生效，第二个动作覆盖第一个。现在后续排队技能按施法者的 `castpt` 等待，重新检查目标、法力和冷却。首次复打时技能分两次下令，未出现同一步排队。第二次保留自然之力等到目标靠近再追加，[战斗日志](../../.work/r3-ne-chain.log)显示第 7516 步[先缠绕](../../.work/round3/nightelf-chain/follow-1.jpg)，第 7530 步[再召树人](../../.work/round3/nightelf-chain/follow-15.jpg)，相隔 0.7 秒。第二招生效时法力从 105 变为 5。这两次均是短程复核，未计入八场结算。
- 受击按实际承伤与元素表现。视野外来袭不泄露敌方方向。回音群岛兽人第 13027 步发现建筑整片泛橙，按同一局势复核了[修改前](../../.work/round3/orc-echo/late.jpg)和[修改后](../../.work/round3/orc-light/late.jpg)的纹理和队色。另看人族实战中立守军的[致死](../../.work/round3/human-echo/loss.jpg)、[倒下](../../.work/round3/human-echo/falling.jpg)、[落地](../../.work/round3/human-echo/fallen.jpg)和[后续](../../.work/round3/human-echo/remains.jpg)。
- 八局可见事件包含普通死亡、撕裂、燃烧、爆炸、解体、施工中摧毁、限时消散共 7 类。例如[暗夜弓箭手被撕裂](../../.work/round3/nightelf/loss.jpg)和[兽人召唤狼解体](../../.work/round3/orc/loss.jpg)分别由当局阵亡事件标记。不能把可见事件数当作击杀数。另用短交火复核电击、冰霜、英雄消散、残基与尸体。食尸、复活和亡灵召唤共用可见尸体，消费后立即移除。传输、计分、胜负与剩余限制见[伤亡结算](WC-SC-Fatal.md)。

## 验证方法与范围

用 [Playwright 驱动](../../scripts/wc3-playthrough.mjs)从正式入口进入 Chrome WebGL2 单机对战。界面完成阵营、电脑选项、载图、放置祭坛、首发英雄和首次学习技能。其余选兵、指令卡、选目标和排队通过离线测试模式调用同一个玩家控制器，战术读取玩家快照和公开的地图出生点。加速本地 20 Hz 时钟，接敌和伤亡阶段缩短采样间隔。未增发资源或兵力、修改伤害和等级、揭开战争迷雾或触发胜负。八场均由对局自行结算，浏览器错误列表为空。记录是分段采样，不能用作逐帧回放。没有以原速全程手动操作，也没有启动原版客户端逐帧比对。

在本地开发包构建后执行 `node --experimental-strip-types scripts/wc3-playthrough.mjs undead` 可跑单局，另可选 `human`、`orc`、`nightelf`，追加 `--echo` 使用本机回音群岛。已存在的记录保留，后续运行另写目录。地图导入由 Antigravity 维护，本轮只通过既有入口选图。图片与详细记录均在本地工作树 `.work/`。

本轮最终构建摘要 `d076df59c444`，[构建](../../.work/r3-current-build.log)、[静态检查](../../.work/r3-current-check.log)、[179 项定向测试](../../.work/r3-current-tests.log)通过。完整对局取自本轮不同构建阶段，修正项另作针对性复查。未在最终构建重新跑八局。工程 13 类死因未逐一在完整对局触发，部分原版粒子和死亡片段仍有替代表现。未验跨机联机与全地图平衡。[历史全量回归的失败和超时](WC-SC-Compatibility.md#7-当前实现与验收状态)仍保留，本轮没有重跑全量。
