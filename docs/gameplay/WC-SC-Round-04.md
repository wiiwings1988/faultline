# 第四轮双规则跨族对局

2026-12-27 · [整局试玩](../../StarCraft3.html) · [兼容约定](WC-SC-Compatibility.md) · [跨族技能](WC-SC-Interactions-04.md) · [伤害与护盾](WC-SC-Damage-04.md) · [动作与死亡](WC-SC-Visual-04.md)

24 种组合各完成一场，四场复打也自然结算。28 场合计魔兽方 15 胜、13 负。对局跨越多个开发版本，地图、电脑对手和开局策略也会影响胜负。以下保留失利、重试和复打的原因，胜负只用于找问题。

## 魔兽地表

回音群岛出现规则的矩形泥地。原图每个画笔样本对应四乘四个相同的细格，地面只在最窄的一圈细格内混合，实体草丛又按同一组直角边缘筛选。现在按相邻四个画笔中心计算权重，再混合颜色、法线梯度、表面参数和雪层。地表与可见草石使用同一张世界坐标偏移图，草从交界处逐渐稀疏。SC 原图的精细过渡遮罩仍按原方式读取。

| 位置 | 修正前 | 修正后 |
| --- | --- | --- |
| 回音群岛，开局第 2 秒，暴雨，议政厅正下方 | [方形裸土](../../.work/round4-field/human-base/town.jpg) | [同一视角](../../.work/round4-field/human-smooth/town.jpg) |
| 回音群岛，镜头向林缘移动 | [外侧直边](../../.work/round4-field/human-base/edge.jpg) | [林缘渐变](../../.work/round4-field/human-smooth/edge.jpg) |
| 扭曲草地，阵风 | 未取旧版同镜位 | [大厅附近](../../.work/round4-field/orc-meadows/town.jpg) · [林缘](../../.work/round4-field/orc-meadows/wood.jpg) |

从正式入口选择本地 W3X，以正常战场镜头查看。复查时打开了 Weather-02 与 03.3 原件。此次只处理「跟随原图」的魔兽画笔与地被，没有改动地图解包、高度、通行、资源树、水岸或视野。复杂高差、雪图、全图库、WebGPU 和跨设备表现仍待验证。[渲染说明](../../src/presentation/stage/environment/README.md) · [地表专项](../../tests/environment-crosscraft-brush.test.mjs)

## 整局结果

使用[正式入口驱动](../../scripts/wc3-playthrough.mjs)从酒馆进入单机对战。魔兽方由自动操作控制，星际方使用原有电脑。界面选阵营和规则、下首个建筑、招募与首次学技能。其余命令经本地测试模式调用实际选兵、指令卡、瞄准和队列。仅读取玩家可见单位和公开的出生点、矿点。使用加速的本地 20 Hz 对局时钟，没有赠送资源、改伤害、指定胜负或打开全图。记录含操作、采样和战斗事件，不能当作每帧录像。未启动原版客户端进行逐帧对比。

异虫对局使用灰烬之地，人类与星灵使用回音群岛，同一对阵的两套规则地图一致。每格按最初一局、复打顺序列出，链接包含[本地记录目录](../../.work/round4)内的结果和操作。时间取实际结算步向下取整，胜负为魔兽方视角。

| 对阵 | 魔兽规则 | 星际规则 |
| --- | --- | --- |
| 联盟人族 对 人类 | [负 15:49](../../.work/round4/human-terran-warcraft/result.json) · [操作](../../.work/round4/human-terran-warcraft/orders.jsonl) · [终局](../../.work/round4/human-terran-warcraft/end.jpg) | [负 19:42](../../.work/round4/human-terran-starcraft/result.json) · [操作](../../.work/round4/human-terran-starcraft/orders.jsonl) · [终局](../../.work/round4/human-terran-starcraft/end.jpg) |
| 联盟人族 对 星灵 | [胜 12:04](../../.work/round4/human-protoss-warcraft/result.json) · [操作](../../.work/round4/human-protoss-warcraft/orders.jsonl) · [终局](../../.work/round4/human-protoss-warcraft/end.jpg)<br>[负 14:15](../../.work/round4/human-protoss-warcraft-1798360052672/result.json) · [操作](../../.work/round4/human-protoss-warcraft-1798360052672/orders.jsonl) · [终局](../../.work/round4/human-protoss-warcraft-1798360052672/end.jpg) | [胜 12:26](../../.work/round4/human-protoss-starcraft-1798360165503/result.json) · [操作](../../.work/round4/human-protoss-starcraft-1798360165503/orders.jsonl) · [终局](../../.work/round4/human-protoss-starcraft-1798360165503/end.jpg) |
| 联盟人族 对 异虫 | [负 11:08](../../.work/round4/human-zerg-warcraft/result.json) · [操作](../../.work/round4/human-zerg-warcraft/orders.jsonl) · [终局](../../.work/round4/human-zerg-warcraft/end.jpg) | [胜 13:34](../../.work/round4/human-zerg-starcraft/result.json) · [操作](../../.work/round4/human-zerg-starcraft/orders.jsonl) · [终局](../../.work/round4/human-zerg-starcraft/end.jpg) |
| 兽人 对 人类 | [负 9:04](../../.work/round4/orc-terran-warcraft/result.json) · [操作](../../.work/round4/orc-terran-warcraft/orders.jsonl) · [终局](../../.work/round4/orc-terran-warcraft/end.jpg)<br>[负 15:39](../../.work/round4/orc-terran-warcraft-1798360486481/result.json) · [操作](../../.work/round4/orc-terran-warcraft-1798360486481/orders.jsonl) · [终局](../../.work/round4/orc-terran-warcraft-1798360486481/end.jpg) | [胜 8:42](../../.work/round4/orc-terran-starcraft-1798360181762/result.json) · [操作](../../.work/round4/orc-terran-starcraft-1798360181762/orders.jsonl) · [终局](../../.work/round4/orc-terran-starcraft-1798360181762/end.jpg) |
| 兽人 对 星灵 | [胜 18:45](../../.work/round4/orc-protoss-warcraft/result.json) · [操作](../../.work/round4/orc-protoss-warcraft/orders.jsonl) · [终局](../../.work/round4/orc-protoss-warcraft/end.jpg) | [胜 9:12](../../.work/round4/orc-protoss-starcraft-1798360165490/result.json) · [操作](../../.work/round4/orc-protoss-starcraft-1798360165490/orders.jsonl) · [终局](../../.work/round4/orc-protoss-starcraft-1798360165490/end.jpg) |
| 兽人 对 异虫 | [负 17:40](../../.work/round4/orc-zerg-warcraft/result.json) · [操作](../../.work/round4/orc-zerg-warcraft/orders.jsonl) · [终局](../../.work/round4/orc-zerg-warcraft/end.jpg) | [负 9:24](../../.work/round4/orc-zerg-starcraft/result.json) · [操作](../../.work/round4/orc-zerg-starcraft/orders.jsonl) · [终局](../../.work/round4/orc-zerg-starcraft/end.jpg)<br>[胜 11:47](../../.work/round4/orc-zerg-starcraft-1798360052512/result.json) · [操作](../../.work/round4/orc-zerg-starcraft-1798360052512/orders.jsonl) · [终局](../../.work/round4/orc-zerg-starcraft-1798360052512/end.jpg) |
| 亡灵 对 人类 | [负 13:54](../../.work/round4/undead-terran-warcraft-1798360095431/result.json) · [操作](../../.work/round4/undead-terran-warcraft-1798360095431/orders.jsonl) · [终局](../../.work/round4/undead-terran-warcraft-1798360095431/end.jpg) | [胜 10:43](../../.work/round4/undead-terran-starcraft/result.json) · [操作](../../.work/round4/undead-terran-starcraft/orders.jsonl) · [终局](../../.work/round4/undead-terran-starcraft/end.jpg) |
| 亡灵 对 星灵 | [胜 16:34](../../.work/round4/undead-protoss-warcraft/result.json) · [操作](../../.work/round4/undead-protoss-warcraft/orders.jsonl) · [终局](../../.work/round4/undead-protoss-warcraft/end.jpg) | [胜 11:38](../../.work/round4/undead-protoss-starcraft/result.json) · [操作](../../.work/round4/undead-protoss-starcraft/orders.jsonl) · [终局](../../.work/round4/undead-protoss-starcraft/end.jpg)<br>[胜 11:12](../../.work/round4/undead-protoss-starcraft-1798360486482/result.json) · [操作](../../.work/round4/undead-protoss-starcraft-1798360486482/orders.jsonl) · [终局](../../.work/round4/undead-protoss-starcraft-1798360486482/end.jpg) |
| 亡灵 对 异虫 | [负 17:10](../../.work/round4/undead-zerg-warcraft/result.json) · [操作](../../.work/round4/undead-zerg-warcraft/orders.jsonl) · [终局](../../.work/round4/undead-zerg-warcraft/end.jpg) | [胜 11:28](../../.work/round4/undead-zerg-starcraft/result.json) · [操作](../../.work/round4/undead-zerg-starcraft/orders.jsonl) · [终局](../../.work/round4/undead-zerg-starcraft/end.jpg) |
| 暗夜精灵 对 人类 | [负 14:30](../../.work/round4/nightelf-terran-warcraft/result.json) · [操作](../../.work/round4/nightelf-terran-warcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-terran-warcraft/end.jpg) | [负 34:32](../../.work/round4/nightelf-terran-starcraft/result.json) · [操作](../../.work/round4/nightelf-terran-starcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-terran-starcraft/end.jpg) |
| 暗夜精灵 对 星灵 | [胜 14:53](../../.work/round4/nightelf-protoss-warcraft/result.json) · [操作](../../.work/round4/nightelf-protoss-warcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-protoss-warcraft/end.jpg) | [胜 12:36](../../.work/round4/nightelf-protoss-starcraft/result.json) · [操作](../../.work/round4/nightelf-protoss-starcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-protoss-starcraft/end.jpg) |
| 暗夜精灵 对 异虫 | [负 14:35](../../.work/round4/nightelf-zerg-warcraft/result.json) · [操作](../../.work/round4/nightelf-zerg-warcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-zerg-warcraft/end.jpg) | [胜 10:58](../../.work/round4/nightelf-zerg-starcraft/result.json) · [操作](../../.work/round4/nightelf-zerg-starcraft/orders.jsonl) · [终局](../../.work/round4/nightelf-zerg-starcraft/end.jpg) |

- 星际规则的兽人对异虫，初局只造工人，跳虫到矿区时一个战斗兵都没出。复打先留首兵预算并调整采集，最终取胜。策略和版本同时变化，无法归因到单一改动。
- 魔兽规则的人族对星灵，首次赢在对手缺乏出兵设施。电脑原先只在主基地周围采样，树林间的供能地带没有被找到。在回音群岛同一席位按 360 秒单独复查，[修正前](../../.work/r4-echocpu.txt)仅有星灵枢纽、气矿、水晶塔和英雄设施，黄金存量 4190。加上以水晶塔为中心的合法选址后，[修正后](../../.work/r4-pylon-after.txt)有传送门、机械台和多种科技建筑，复打时星灵取胜。
- 基础兵价格调整后选兽人对人类的魔兽局、亡灵对星灵的星际局各复打一场，分别落败和获胜。前者记录到星际三名英雄与先知的交战，后者无英雄。两场均未发生页面异常。其余组合的整局证据保留各自当时版本。
- 试跑期间酒馆更新为两次点击，六次停留在开场画面的等待超时，未开局，未计为负场。更新操作脚本后重进。第一次抢在开场动画就绪前换场曾报告 WebGL 上下文丢失，旧版对照图仍成功取得。现在等待开场画面就绪再点击，修订后两图的检查及全部 28 场结算记录均无浏览器异常。开场快速连点在不同设备上仍未排除风险。

## 采集与竞争

[采集脚本](../../scripts/wc3-income-review.mjs)固定第二席初始分工，不建造、不训练，分别读取 60 秒和 120 秒的累计入账。下表是调整后的第二分钟末，先列主资源后列副资源。没有统一工人数量或强制调到满载，星际三族在星际规则下未建气矿就没有瓦斯。[修改前](../../.work/r4-income-baseline.txt) · [修改后](../../.work/r4-income-after.txt)

| 阵营 | 灰烬 · 魔兽 | 回音 · 魔兽 | 灰烬 · 星际 | 回音 · 星际 |
| --- | --- | --- | --- | --- |
| 联盟人族 | 630 / 80 | 880 / 80 | 477 / 64 | 854 / 92 |
| 兽人 | 630 / 80 | 880 / 80 | 477 / 64 | 854 / 92 |
| 亡灵 | 690 / 160 | 690 / 140 | 531 / 88 | 886 / 88 |
| 暗夜精灵 | 920 / 70 | 920 / 70 | 616 / 88 | 616 / 88 |
| 人类 | 890 / 65 | 1170 / 160 | 702 / 0 | 1264 / 0 |
| 星灵 | 890 / 65 | 1150 / 155 | 696 / 0 | 1240 / 0 |
| 异虫 | 890 / 65 | 1150 / 155 | 696 / 0 | 1240 / 0 |

- 魔兽规则下，普通工人共用矿井每秒最多交出一份 10 金的节奏。原先星际工人能绕过矿井出口的间隔，人族和兽人却在上一个工人出矿后才重新开始整段等待。现在可提前准备，出口仍需排队，矿井本体与采集建筑同步扣减。侍僧、小精灵仍按驻矿工位结算。星际普通工人收集木材改为每次 5 单位，矿骡每次 12 单位。
- 星际规则下，灰烬之地前两分钟，人族和兽人的主资源从 318 到 477，亡灵从 324 到 531。回音群岛人兽从 634 到 854。魔兽普通往返工人每次主资源改为 9，两人口食尸鬼 12，小精灵 7。有限矿点按实际载量扣库存，附树保持原有规则。起始人数、矿距、驻矿与往返仍有差异，未移动矿点，也未按输赢给资源。
- 这些换算都是本项目试行值。样本显示在星际规则下，亡灵后期有主资源积压、气矿紧张的情况。灰烬之地的往返工人仍比驻矿工人更易受矿距影响。

## 兵种和人口

[首轮交战比较](../../scripts/wc3-frontline-review.mjs)对四种魔兽基础兵与三种星际基础兵做两套规则的正面接敌。每种组合左右互换，45 秒仍有双方部队就单列。兵力按每边 600 的预算整批购入，副资源等权计入，仅用于本组对照。没有英雄、支援、增援、科技和手动拉扯。另按每方 12 人口比较。它检验单位投入，不代表完整对局平衡。

| 口径 | 魔兽规则，魔兽方胜 / 负 / 未决 | 星际规则，魔兽方胜 / 负 / 未决 |
| --- | --- | --- |
| [沿用双方原价](../../.work/r4-line-cost.jsonl) | 0 / 22 / 2 | 0 / 24 / 0 |
| [双方各 12 人口](../../.work/r4-line-supply.jsonl) | 11 / 8 / 5 | 7 / 17 / 0 |
| [按房主规则换算基础兵价格](../../.work/r4-line-converted.jsonl) | 11 / 11 / 2 | 7 / 17 / 0 |

[训练价格](../../src/domain/shared.ts)只在使用另一游戏的规则时换算。星际规则下，步兵、兽人步兵、食尸鬼、弓箭手依次消耗 100、150、100、100 主资源。魔兽规则下，陆战队员、一对跳虫、狂热者依次消耗 65、65、130 主资源。副资源、本族原价与训练模式不变。指令卡、生产面板、电脑预算、扣款、普通队列取消、虫卵取消均按同一价格计算。星际规则下同人口的近战、远程和集火优劣仍需更多样本，未按特定对手加伤。

异虫变异在下令时预占人口增量，两个蟑螂不能重复使用最后一格。孵化中的两只跳虫按一对计算。维护费只看已有人口，排队和变异差额不提前收税，尾数计入同步校验。整局记录中星际规则下暗夜最高到 118 人口，魔兽规则下实际观察到低维护费。100 / 200 上限和高维护费另经模拟检查。[经济、人口和前摇专项](../../tests/crosscraft-economy4.test.mjs)

## 战斗与表现

- [技能与目标](WC-SC-Interactions-04.md)包括盟友狙击误伤、输血、仅损失护盾的治疗、闪电链、魔免、蛛网、空中枷锁、驱散、召唤与可用尸体。四席位协同采用预置交战单位的真实命令模拟，不能视为多人联网实测。
- [伤害和护盾](WC-SC-Damage-04.md)修正潜伏者变形掉血、旧兵与新兵升级后上限不同、连续命中破盾后仍按护盾甲减伤及部分武器重复计入升级。武器自身特长保留，护甲再按所选规则计算。
- [表现专项](WC-SC-Visual-04.md)检查攻击前摇、取消、移动施法、跨族尸体和消耗。整局采集到普通、撕裂、火焰、施工中摧毁、计时消散、解体、无声击杀、电击及爆炸九类事件。完整局没有覆盖全部十三类死因，也未逐个兵种人工核对每种死亡。可见事件数和对局击杀数分别统计。
- 复查实景见[兽人对人类](../../.work/round4/orc-terran-warcraft-1798360486481/cross.jpg)、[亡灵对星灵](../../.work/round4/undead-protoss-starcraft-1798360486482/cross.jpg)以及[跳虫尸体](../../.work/wc3/r4-raise-239.jpg)与[复生后](../../.work/wc3/r4-raise-253.jpg)。

## 验证范围

第四轮最后一次[本地构建](../../.work/r4-final-build.log)的摘要前缀为 `2f1f6ed30e2b`。[静态和架构检查](../../.work/r4-final-check.log)与 [221 项定向测试](../../.work/r4-final-tests.log)通过。末次两场完整复打使用 `091a58131c77`，其后调整的跨族残骸与狙击线另外做了受控交火检查。没有在最后构建重复 28 场。原版数据与本地素材来自制作人提供的资源包，对局在本项目的 Chrome WebGL2 客户端运行。未逐帧比对原版客户端，未验多人联网与大规模性能。历史全量 `verify` 的 24 项失败及 `smoke` 启动时钟超时[保留原记录](WC-SC-Compatibility.md#7-当前实现与验收状态)，本轮未重跑两套全量。

复现单局可在本地整合工作树使用 `node --experimental-strip-types scripts/wc3-playthrough.mjs undead --against=zerg`。加 `--sc` 选择星际规则，`--echo` 载入回音群岛。对局驱动保留旧记录，重跑另建目录。后续配置、策略和运行时若变化，结果可能不同。地图导入器仍由 Antigravity 维护。
