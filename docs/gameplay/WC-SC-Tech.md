# 魔兽四族的生产链与科技

2026-12-27 · [规则总览](WC-SC-Compatibility.md) · [英雄与商店](WC-SC-Heroes.md) · [模型适配](../../src/presentation/models/wc3/README.md) · [科技专项](../../tests/crosscraft-tech.test.mjs)

数据来自制作人已提供的本机 `参考/wc3-placeholder`，目录标明 Warcraft III Reforged 1.36.1.21015。四字符 ID 区分大小写，运行时单位加 `wc3_` 前缀，研究与技能保留原始 ID。全部引用仍为开发占位 `PLACEHOLDER_WC3`。

## 从工人到三本

以下按魔兽规则计数。建筑升级单列，训练统计同族可直接训练的不同种类，包含工人和四名英雄，基地升本后重复的工人只计一次。训练替换、单位变形、法术召唤、中立招募、特殊采集设施另列。每组多级科技按实际可研究级数计。

| 种族 | 工人建造 | 建筑升级 | 可直接训练 | 研究组 | 研究级数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 联盟人族 | 11 | 5 | 16 | 21 | 34 |
| 兽人 | 10 | 2 | 16 | 19 | 29 |
| 暗夜精灵 | 10 | 2 | 15 | 21 | 31 |
| 亡灵 | 11 | 4 | 14 | 17 | 27 |
| 合计 | 42 | 13 | 61 | 78 | 121 |

魔兽规则下，三本要求本族祭坛。高级基地仍满足低级基地的依赖。星际规则移除四座祭坛和英雄，免去相应三本前置。四族各加一项补偿研究，依次为 `insight`、`devotion`、`moon_blessing`、`march`。兽族的加强型防御 `Rorb` 仅改魔兽护甲类别，星际规则下不显示且不可执行。星际规则合计 38 个工人建造项、13 个升级、45 种直接训练和 124 级研究。

### 联盟人族

农夫 `hpea` 的两页建筑依次为 `htow hhou hbar hbla hwtw halt harm` 和 `hars hlum hgra hvlt`。

| 建筑 | 初始训练 | 研究 |
| --- | --- | --- |
| 议政厅 → 要塞 → 城堡 | hpea | Rhpm |
| 列王祭坛 halt | Hamg Hmkg Hpal Hblm | — |
| 兵营 hbar | hfoo hrif hkni | Rhde Rhan Rhri |
| 铁匠铺 hbla | — | Rhme Rhar Rhla Rhra |
| 车间 harm | hgyr hmtm hmtt | Rhgb Rhfl Rhrt Rhfc Rhfs |
| 奥秘圣殿 hars | hmpr hsor hspt | Rhpt Rhst Rhse Rhss |
| 狮鹫巢 hgra | hgry hdhw | Rhhb Rhcd |
| 伐木场 hlum | — | Rhac Rhlh |

- 车间需要塞和铁匠铺。城堡后研究火箭弹幕 `Rhrt`，攻城坦克 `hmtt` 的生产位切换成 `hrtt`，保留快捷键、195 金、60 木、4 人口、55 秒。
- 魔法岗哨 `Rhse` 为哨塔及三种升级塔开启反隐。在本项目坐标中，反隐半径 337.5。塔的本身视野独立计算。
- 铁匠铺的铸剑三级依次为钢铁、精钢、秘银。先完成前一级，再满足要塞、城堡前置。骑士裂甲之刃使用随身能力，当前原表没有给标准建筑配置独立的 `Rhsb` 研究。

### 兽人

苦工 `opeo` 的两页建筑依次为 `ogre otrb obar ofor oalt obea osld` 和 `otto owtw ovln`。旧引用 `orbr` 在本版本没有独立单位行，统一归到地洞 `otrb`，与兵营 `obar` 分开。

| 建筑 | 初始训练 | 研究 |
| --- | --- | --- |
| 大厅 → 据点 → 堡垒 | opeo | Ropg Ropm |
| 风暴祭坛 oalt | Obla Ofar Otch Oshd | — |
| 兵营 obar | ogru ohun ocat | Robs Rotr Robk Robf |
| 战争磨坊 ofor | — | Rome Roar Rora Rosp Rorb |
| 兽栏 obea | orai okod owyv otbr | Roen Rovs Rwdm Rolf |
| 灵魂小屋 osld | oshm odoc | Rowd Rost |
| 牛头人图腾 otto | otau ospm | Rows Rowt |

- 堡垒和战争磨坊就绪后，兵营可研究 `Robk`。猎头者 `ohun` 的原位切换成狂战士 `otbk`，140 金、20 木、2 人口、22 秒。两种训练替换均兼容旧种类下发的指令，研究前不能直接下发升级种类。
- 牛头人图腾训练灵魂行者的虚无形态 `ospm`。实体形态 `ospw` 由技能切换。两者共用骨架，虚无形态使用独立半透明材质。
- 尖刺障碍 `Rosp` 在本数据版本为两级，第三条文案不生成额外研究。

### 暗夜精灵

小精灵 `ewsp` 的两页建筑依次为 `etol emow edos eaom eate eaow eaoe` 和 `edob etrp eden`。两页均使用[小精灵入地建造](../units/wc3_ewsp/README.md)流程。

| 建筑 | 初始训练 | 研究 |
| --- | --- | --- |
| 生命之树 → 纪元之树 → 永恒之树 | ewsp | Renb Repm |
| 长者祭坛 eate | Edem Ekee Emoo Ewar | — |
| 战争古树 eaom | earc esen ebal | Reib Remk Resc Remg Repb |
| 风之古树 eaow | ehip edot efdr | Redt Reec |
| 知识古树 eaoe | edry edoc emtg | Resi Redc Rers Rehs Reeb |
| 猎手大厅 edob | — | Resm Rema Resw Rerh Reuv Rews |
| 奇美拉栖木 edos | echm | Recb |

- 利爪之印 `Reeb` 要求利爪德鲁伊训练二级 `Redc_2`。猛禽之印 `Reec` 和风暴之鸦 `Arav` 要求 `Redt`，飓风 `Acyc` 要求 `Redt_2`。
- 被缠绕的金矿 `egol` 由生命之树缠绕矿洞形成。角鹰兽骑士 `ehpr` 由弓箭手与角鹰兽合体。当前原表没有给生产建筑配置 `Reht` 按钮。

### 亡灵

侍僧 `uaco` 的两页建筑依次为 `unpl uzig usep ugrv uaod utod uslh` 和 `ubon usap ugol utom`。

| 建筑 | 初始训练 | 研究 |
| --- | --- | --- |
| 浮空城 → 亡者大厅 → 黑色城堡 | uaco | Rupm |
| 黑暗祭坛 uaod | Udea Ulic Udre Ucrl | — |
| 地穴 usep | ugho ucry ugar | Ruwb Rugf Rusf Rubu Ruac |
| 坟场 ugrv | — | Rume Ruar Rura Rucr |
| 屠宰场 uslh | umtw uabo uobs | Rupc Rusp Ruex |
| 诅咒神殿 utod | unec uban | Rune Ruba Rusm |
| 埋骨地 ubon | ufro | Rufb |

屠宰场和诅咒神殿均需亡者大厅与坟场。埋骨地需黑色城堡。影魔 `ushd` 来自献祭侍僧，毁灭者来自黑曜石雕像变形。原表未将 `Rusl` 分配给任何标准研究建筑。

## 升级实际支付

原始建筑价格含已建阶段，升级时仅扣两阶段差额，时间使用目标建筑的建造秒数。表内依次为金、木、秒。星际规则下升级时间按现有跨界规则乘 0.7。

| 升级 | 支付与时间 |
| --- | --- |
| htow → hkee → hcas | 两次均 320 / 210 / 140 |
| hwtw → hgtw 或 hatw | 70 / 50 / 50 |
| hwtw → hctw | 120 / 100 / 65 |
| ogre → ostr → ofrt | 315 / 190 / 140，325 / 190 / 140 |
| etol → etoa → etoe | 320 / 180 / 140，330 / 200 / 140 |
| unpl → unp1 → unp2 | 320 / 210 / 140，325 / 230 / 140 |
| uzig → uzg1 或 uzg2 | 145 / 40 / 35，100 / 20 / 30 |

## 数据与验证边界

[编译脚本](../../scripts/wc3-catalog.py)以 `catalog.json`、能力、物品与研究表为基础，用本地原始 `unitbalance.slk`、`unitweapons.slk`、`unitdata.slk`、各族功能表及中文研究名补全字段。数据更新后运行 `python3 -B scripts/wc3-catalog.py`。模型与语音另见[适配说明](../../src/presentation/models/wc3/README.md)。

- 238 个单位、变体和中立记录含 218 个武器槽，181 个初始生效。禁用槽保留原始目标、出手时间、投射物速度、溅射、弹射和穿透数据。距离和速度统一乘 0.375，时间保留秒。
- 维修使用独立的金、木、时间基数。例如城堡修理表为 1065 / 625 / 120。四族背包的科技要求出自 `neutralabilityfunc.txt`。中立建筑可售的 15 个招募项保留初始库存、上限、开售和补货时间。飞艇按 `Sch3` 提供 8 格，地洞使用 4 名苦工的专用限制。
- 运行 `node --experimental-strip-types --test tests/crosscraft-tech.test.mjs`。本次 14 项通过。用两种规则、两套键位，从主基地开始解依赖，随后把可达建筑放入模拟世界，检查建造菜单、训练指令和逐级研究直至完成。另测两组生产替换的原价与队列耗时、建筑升级差额、飞艇满载和卸载、典型模型选轨。
- 这组检查未逐地块施工，未实机逐个点击菜单或观看所有动画。各研究具体战斗效果、英雄技能、整局平衡和联机验收另计。
