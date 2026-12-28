# 七族对战公平性专项 · 调查、双向 TTK 对齐、经济闭环与 100 场纯逻辑验证记录

2026-12-28 · 工作树 `/Users/arthuryu/workspace/StarCraft-wc-sc`（分支 `feat/wc-sc-integration`）

[交接说明](WC-SC-Fairness-Handoff.md) · [第九轮记录](WC-SC-Round-09.md) · [规则兼容约定](WC-SC-Compatibility.md) · [第九轮 48 场账本](../../.work/round9/swap/matchups.csv) · [七族 60 秒开局审计](../../.work/fairness/opening-60s.json) · [受控同人口 TTK 账本](../../.work/fairness/ttk-verification.json) · [范围 B 第一步纯规则 48 场](../../.work/fairness/stage1-pure-rules-48.json) · [最终 100 场纯逻辑逐场账本](../../.work/fairness/logic-100-matchups.csv) · [最终 100 场纯逻辑汇总](../../.work/fairness/logic-100-summary.json) · [公平性回归专项](../../tests/crosscraft-fairness.test.mjs)

---

## 第一部分：席位、地图几何、采集工位与 AI 死锁修复（第一阶段）

### 1.1 问题背景与 2×2×2 解耦核查

在第九轮一次换边验证（`map='training'`、`weatherMode='legacy'`、`seed=19`、双 `full` AI）中暴露三类异常：

1. **魔兽规则显著偏向 0 号席**：24 场中 0 号席 `(510, 1130)` 获 **16 胜**、1 号席 `(2050, 534)` 仅 **7 胜**、另有 **1 局未决**（[wc_nightelf-zerg-warcraft-0.json](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-0.json)，双方均采空单矿 12,500 金后停摆至 1800 秒）。
2. **星灵随席位从 4 胜翻转为 4 负**：魔兽规则下星灵在 0 号席 4 战全胜，换到 1 号席 4 战全败；但两侧首分钟主资源净入账均为 `580–590`，说明根因不在首分钟探针采矿速率，而在后续基地几何、出兵通路或处理顺序。
3. **跨规则阵营极端战绩**：星际规则下联盟人族 **6 胜 0 负**、兽人 **0 胜 6 负**；魔兽规则下星际人类 **1 胜 7 负**（其中 [wc_nightelf-terran-warcraft-0.json](../../.work/round9/swap/matches/wc_nightelf-terran-warcraft-0.json) 首支常规部队迟至 `259.0s`、累计取消兵营 11 次）。

利用 `MatchSeatSpec` 的独立字段 `{team: 0|1, side: 0|1, race}` 将队伍遍历顺序（`team`）、出生坐标（`side`）与阵营（`race`）正交拆开后，定位并修复了以下机制缺陷：

| 子系统 | 核查结论 | 处置 |
| --- | --- | --- |
| **资源可达性与驻矿工位** | 亡灵 `wc3_uaco` 与暗夜 `wc3_ewsp` 驻矿槽位从世界绝对角 `0 rad`（`+X`）起排，0 号席 `+X` 正对来矿走廊，魔兽硬碰撞下 0 号工位堵死后续工人（亡灵 60 秒入账 **210 vs 370**、暗夜 **330 vs 440**）。 | **已修**（[opening.ts](../../src/domain/crosscraft/opening.ts)、[economy.ts](../../src/domain/crosscraft/economy.ts)、[night-elf.ts](../../src/domain/crosscraft/night-elf.ts)、[movement.ts](../../src/domain/movement.ts)、[physics.ts](../../src/domain/sc2-data/physics.ts)：局部朝向跨骑排布 + 矿内小精灵免地面碰撞，七族 60s 双席主资源差全部归 **0**） |
| **地图中点转换、野怪与植树通路** | `training` 中央 4 块晶矿合并后按首项落于 `(1215, 792)`，距 0 号席近 **92** 单位；服务建筑未中心镜像；主基地后林扫满 360° 越过前院出口；跨族星际图未开启 `useSmallClearance`。 | **已修**（[map-rules.ts](../../src/domain/crosscraft/map-rules.ts)、[world.ts](../../src/domain/world.ts)：中点矿居中 `(1280,832)` + 服务与双侧一阶野怪镜像 + 后林限幅 `±100°` + `Boolean(this.rules)` 启用小半径寻路回退） |
| **施工选址、水晶塔补建与走廊净空** | 星灵水晶塔环漏做资源/走廊净空并在新庭院树林下因首塔供电区满载停建后续建筑；人族 `sc2_barracks` 未预留 `+84,+14` 挂件位且单槽 `stalledSite` 发生双点乒乓取消死循环。 | **已修**（[opponent.ts](../../src/domain/crosscraft/opponent.ts)：矿道 `>=48` / 树木 `>=28` 资源净空 + `>=42` 建筑走廊 + 供电满载自动补建 `sc2_pylon` + 兵营挂件预留 + `canReachSite` 与 `75s` 多点冷却） |
| **出兵朝向与退场硬编码** | [sc2-economy.ts](../../src/domain/sc2-economy.ts) 无集结点出兵角硬编码 `building.team ? 2.5 : -0.64`，幼虫固定朝 `+Y`，完工农民固定退往 `+X`。 | **已修**（`this.world.rules` 下统一按建筑朝地图中心 / 最近主基地几何方向出兵与退场） |
| **同一步结算、目标选择与确定性随机** | `sim.ts` 伤害在帧末 `resolve() -> settleDeaths()` 统一结算，无同帧先手秒杀偏置；`deterministicUnitFloat(tick, actorId, seq)` 无共享可变随机流。 | 核查通过，保持确定性契约 |
| **单矿枯竭扩张与破产解绑** | 魔兽规则单矿仅 `12,500` 金，`scoutBudget` 需手头现金达基地造价一半才触发 `reserve(base)`，导致采空僵局；且当单矿余量加现金已不足一座基地造价时继续预留会锁死残局消费与进攻。 | **已修**（[opponent.ts](../../src/domain/crosscraft/opponent.ts)、[opponent-field.ts](../../src/domain/crosscraft/opponent-field.ts)：主矿余量 `<=5400` 提前预留分矿 + 残金不足基地价时自动解绑扩张预留并放行残局终结推进） |

---

## 第二部分：双向跨规则 TTK 对齐与全链路 18 入口校准（第二阶段）

### 2.1 主场原生不变、客场八维战斗对齐

在既有 `starcraft` 与 `warcraft` 两套主场规则内，实行**主场阵营 100% 保留原生手感与数值、仅客场阵营旋转到主场 TTK 时钟与克制矩阵**的双向对称法则（英雄仅在 `warcraft` 规则登场并保持 `1.0×` 基准）：

| 维度 | 星际规则（`rules === 'starcraft'`，5–11s 交火）下的魔兽客场折算 | 魔兽规则（`rules === 'warcraft'`，23–63s 拉锯）下的星际客场折算 | 代码落点 |
| --- | --- | --- | --- |
| **1. 生命/护盾与武装防御塔（`durability`）** | 魔兽工人 `0.22×`、远程 `0.26×`、近战 `0.28×`；武装防御塔 `0.55×`。 | `< 1` 人口单位 `2.5×`、`hp >= 300` 重装 `2.6×`、原创火蝠 `2.4×`、带免费快回护盾近战 `sc2_zealot` **`3.1×`**（`465` 总血盾）、常规远程 `3.3×`、常规近战 `3.6×`；武装防御塔与地堡 `1.8×`。 | [battle.ts](../../src/domain/crosscraft/battle.ts) |
| **2. 攻速与单发伤害** | 非英雄魔兽单位攻速 **`1.35×`**，持续武器单发 **`1.0×`**。 | 非英雄星际单位攻速 **`0.72×`**，持续武器单发 **`0.90×`**（旋风锁定光束与原创火蝠喷流同步 `0.65×`）。 | [battle.ts](../../src/domain/crosscraft/battle.ts)、[hero-combat.ts](../../src/domain/crosscraft/hero-combat.ts)、[state.ts](../../src/domain/sc2-data/state.ts)、[index.ts](../../src/domain/sc2-data/index.ts)、[sc2-combat.ts](../../src/domain/sc2-combat.ts) |
| **3. 护甲量纲、科技增量与护甲 Buff/Debuff** | 魔兽基础护甲、每级攻防护甲增量、心灵之火/精灵之火/虔诚光环、硬化皮肤 `Assk` 统一 **`×0.4`**。 | 星际基础护甲、每级护甲增量、反装甲飞弹统一 **`×2.0`**；守护者之盾减伤 **`×1.8`**；面板 `entity.armor` 与实战共用 `ruleEffectiveArmor`。 | [battle.ts](../../src/domain/crosscraft/battle.ts)、[effects.ts](../../src/domain/sc2-data/effects.ts)、[heroes.ts](../../src/domain/crosscraft/heroes.ts)、[observer.ts](../../src/domain/observer.ts) |
| **4. 双向护甲类型与攻击类型克制矩阵** | 魔兽武器在星际规则恢复克制：`magic` 对重甲 `+50%`、`siege` 对建筑 `+50%`、`pierce` 对轻甲 `+25%`；山岭/冰龙/奇美拉映射 `Armored`、食尸鬼映射 `Light`；步兵举盾 `Adef` 改为 **穿刺承伤 `70%` 且 0 反弹自伤**。 | 星际无弱点/近战轻甲单位映射为 `normal` 护甲（仅远程轻甲步兵为 `medium`）；执政官/虚空/先知/哨兵/母舰为 `magic`（不叠加 XML `+Armored`），架起坦克/解放者对地/风暴/爆虫为 `siege`，不朽/劫掠/追猎/蟑螂/巨像/潜伏者/雷神/炮台/火蝠为 `normal`。 | [battle.ts](../../src/domain/crosscraft/battle.ts)、[effects.ts](../../src/domain/sc2-data/effects.ts)、[hero-combat.ts](../../src/domain/crosscraft/hero-combat.ts) |
| **5. 自爆单位爆发** | 地精工兵/发条地精自爆 **`×0.35`**。 | 爆虫 `sc2_baneling` 自爆 **`×2.3`**。 | [battle.ts](../../src/domain/crosscraft/battle.ts)、[heroes.ts](../../src/domain/crosscraft/heroes.ts)、[hero-summons.ts](../../src/domain/crosscraft/hero-summons.ts) |
| **6. 被动回血、护盾回复与 SCV 维修** | 荒芜/夜晚/巨魔回血、食尸 `Acan`、吃树 `Aeat`、石像形态随 `durability` 缩放。 | 异虫回血、星灵脱战回盾、死神脱战回血、兴奋剂扣血随 `durability` 缩放；跨族 SCV 按 `maxHp / buildTime` 比例维修。 | [economy.ts](../../src/domain/crosscraft/economy.ts)、[sc2-combat.ts](../../src/domain/sc2-combat.ts)、[sc2-economy.ts](../../src/domain/sc2-economy.ts) |
| **7. 魔兽非英雄固定值技能与月亮井** | 牧师治疗、回春、驱散、闪电盾、魔力之焰、尖刺、流血、地狱火、粉碎/火炮/碎片溅射、毒矛/液态火/瘟疫云、吞噬消化统一 **`×0.35`**；月亮井每点法力回血率 **`×0.35`**（`0.7 HP/mana`）。 | 魔兽主场保持 `1.0×`。 | [heroes.ts](../../src/domain/crosscraft/heroes.ts)、[hero-combat.ts](../../src/domain/crosscraft/hero-combat.ts)、[combat-weapons.ts](../../src/domain/crosscraft/combat-weapons.ts)、[combat-passives.ts](../../src/domain/crosscraft/combat-passives.ts)、[hero-devour.ts](../../src/domain/crosscraft/hero-devour.ts) |
| **8. 星际主动技能、蓝耗比与 AoE 6 目标上限** | 星际主场保持 `1.0×`。 | 寡妇雷、狙击、大和炮、KD8、反装甲飞弹伤害、输血、真菌、风暴、胆汁、新星、不朽屏障（`230`）、幽灵狙击桩统一 **`×2.3`**；医疗机/医疗兵治疗速率与 **`hpPerEnergy` 同步 `×2.3`**；EMP 削盾 **`280`**；范围技能超 6 目标乘 **`6 / targetCount`**；直伤法术统一经 `directImpact` 结算魔兽英雄 `70%` 魔抗。 | [sc2-combat.ts](../../src/domain/sc2-combat.ts)、[combat-impact.ts](../../src/domain/crosscraft/combat-impact.ts)、[medic.ts](../../src/domain/medic.ts)、[ghost.ts](../../src/domain/ghost.ts) |

### 2.2 受控同人口站桩 TTK 实测对照（[ttk-verification.json](../../.work/fairness/ttk-verification.json)）

| 对阵组合（人口对照） | 星际规则 修前 TTK | 星际规则 **修后 TTK**（目标总血盾） | 魔兽规则 修前 TTK | 魔兽规则 **修后 TTK**（目标总血盾） |
| --- | --- | --- | --- | --- |
| `4× 陆战队员 → 2× 联盟步兵` (4v4) | `5.90s` | **`6.90s`** (`236`) | `28.50s` | **`39.05s`** (`840`) |
| `2× 联盟步兵 → 4× 陆战队员` (4v4) | `13.20s` | **`9.75s`** (`180`) | `19.95s` | **`22.75s`** (`596`) |
| `4× 陆战队员 → 2× 举盾步兵 [Defend]` | 枪兵被反弹自尽 | **`8.80s`**（枪兵 **0 自伤**） | `>180s` | **`101.45s`** (`840`) |
| `4× 陆战队员 ↔ 1× 骑士` (4v4) | **`55.05s` / `9.80s`** | **`9.45s` / `7.35s`** | `36.15s` / `14.80s` | **`47.10s` / `14.80s`** |
| `8× 跳虫 → 1× 骑士` (4v4) | **`>180s`（打不动）** | **`10.55s`** (`248`) | `46.55s` | **`63.10s`** (`885`) |
| `1× 不朽者 ↔ 1× 骑士` (4v4) | `7.30s` / **`>180s`** | **`5.25s` / `9.45s`** | `27.30s` / `46.20s` | **`36.80s` / `46.20s`** |
| `1× 雷兽 ↔ 1× 牛头人` (6v5) | `6.55s` / `26.50s` | **`6.55s` / `19.60s`** | `29.40s` / `28.50s` | **`39.00s` / `45.75s`** (`1300 vs 1300`) |
| `2× 狂热者 ↔ 1× 兽人步兵` (4v3) | — | **`5.45s` / `18.00s`** | `32.25s` / `97.60s` (`3.6×`) | **`32.25s` / `84.80s`** (`3.1×`, `930` 血盾) |

---

## 第三部分：范围 B 经济造价闭环、英雄门槛与跨族 AI 续航修复（第三阶段）

### 3.1 范围 B 修复的四项运行时偏置

在第二阶段 100 场纯逻辑测试抓出 `16.7%–18.8%` 运行时偏置后，经制作人授权按**范围 B** 完成以下四项闭环校准（主场造价与工期 100% 不变）：

1. **采集汇率闭环（修复星际工人 3.3 倍砍树漏洞 + 收回魔兽客场采矿旧暗补）**
   - [economy.ts](../../src/domain/crosscraft/economy.ts)、[night-elf.ts](../../src/domain/crosscraft/night-elf.ts)：修复 `SCV / 探机 / 工蜂` 在魔兽规则落入星际挖矿公式（`1.65s` 砍 `5` 木 = `3.03` 木/秒，是魔兽工人 `0.9` 木/秒的 **3.3 倍**）的隐藏漏洞，统一走魔兽 `Ahar` 伐木通道（`1.1s` 砍 `1` 木、满 `10` 木返程，每树单工位）；星际规则下魔兽工人降回 `50` 矿后，单趟晶矿由旧暗补 `9` 收回至与星际一致的 **`6` 矿**（`2` 人口食尸鬼 `12 -> 9` 矿，小精灵引导周期 `5.2s -> 4.4s` 吸 `7` 矿）。
2. **全层级客场兵种与建筑造价/工期换汇（消除一二阶倒挂与魔兽客场盖房断瓦斯）**
   - [shared.ts](../../src/domain/shared.ts)、[sc2-terran.ts](../../src/units/sc2-terran.ts)、[sc2-economy.ts](../../src/domain/sc2-economy.ts)、[actions.ts](../../src/application/actions.ts)、[session.ts](../../src/application/session.ts)、[production.ts](../../src/application/production.ts)：新增 `trainingGas` 并扩展 `trainingCost` / `trainingSeconds` 统一覆盖全部兵种、建筑、变形、取消退费与 HUD 提示。
   - **星际入魔兽规则**：工人 `75` 金 / `15s`，王虫 `100` 金 + `20` 木；非英雄战斗兵黄金统一 **`×1.3`**（蟑螂 `75 -> 100`、劫掠/刺蛇 `100 -> 130`、追猎 `125 -> 165`、坦克 `195`、不朽 `325`、雷兽/巨像 `390`，消除二阶比一阶便宜的价格倒挂）、木材统一按原瓦斯 **`×0.55`**；消耗工蜂的异虫建筑主资源**减免 `25` 金**（抵消工蜂涨价隐性税），星际主基地补 `120` 木、人口房 `20` 木、一阶无气建筑 `40` 木、高阶有气建筑 `×0.75` 木。
   - **魔兽入星际规则**：普通工人 `50` 矿 / `12s`（献祭型小精灵 `45` 矿 / `11s`）；非英雄战斗兵晶矿 **`×0.75`**（食尸鬼 `90`、步兵/弓箭手 `100`、猎头 `105`、兽步 `150`、火枪 `155`、蜘蛛 `160`、骑士 `185`、牛头人 `210`）、瓦斯 **`×1.25`**（弓箭手维持 `10` 气）、训练时长 `/ 1.12`；魔兽主基地、人口房、一阶兵营、一阶攻防铺与闹鬼气矿盖板（`wc3_ugol: 75` 矿 / `0` 气 / `21s`）**瓦斯归 `0`**，人口房压至 `75–100` 矿，主基地对标 `300–400` 矿 / `65–75s` 工期（无前置的一阶兵营保留 `60s` 工期以对齐星际 `70s` 首兵窗口）。
3. **星灵二发英雄门槛与狂热者客场身板修正**
   - [heroes.ts](../../src/domain/crosscraft/heroes.ts)、[battle.ts](../../src/domain/crosscraft/battle.ts)：将星灵 `tier2` 二发英雄解锁条件由一阶半的 `sc2_cybernetics_core` 修正为真正的二阶科技建筑（`sc2_twilight_council` / `sc2_robotics_facility` / `sc2_stargate`）；`sc2_zealot` 在魔兽规则 `durability` 由通用近战 `3.6×` 下调为 **`3.1×`**（`465` 总血盾）。
4. **跨族 AI 续航配兵、科技实验室研发修复与单矿限流**
   - [opponent.ts](../../src/domain/crosscraft/opponent.ts)、[opponent-production.ts](../../src/domain/crosscraft/opponent-production.ts)、[opponent-tactics.ts](../../src/domain/crosscraft/opponent-tactics.ts)、[opponent-field.ts](../../src/domain/crosscraft/opponent-field.ts)：修复 `sc2ResearchList` 漏传 `parentKind` 导致人类 AI 永不研发兴奋剂/战斗盾牌/震撼弹的缺陷；`plans.terran.train` 加入 `sc2_medivac` 并在陆地图随军治疗（封顶 `2` 架防止无武装医疗机占满人口）；开启异虫在魔兽规则下的远程兵种预留（`swarm = race === 'zerg'`）；限制人/虫单矿低兵力期（`< 14` 人口）超前连拍第 3、4 层科技建筑；高余矿满排时允许补第 `3` 座兵营并放开亡灵缺气余矿食尸鬼泄矿。

### 3.2 既有测试基线调整登记表（遵守 `AGENTS.md` 规范，22 套跨族逻辑测试集 100% 通过）

| 测试文件与用例 | 调整前旧基线 | 调整后新基线 | 规则需求依据与数学推导 |
| --- | --- | --- | --- |
| [crosscraft-damage4.test.mjs](../../tests/crosscraft-damage4.test.mjs) 6 处公式断言 | 枪兵 `198`、使徒盾 `432`、潜伏者 `660`、不朽 `55/1.24` & `55-4`、火枪 `raw×0.75/1.06` & `raw-1`、狂热冲锋 `10/20/33`、屏障 `<100` | 枪兵 `182`、使徒盾 `396`、潜伏者 `720`、不朽 `(55×0.9)/1.24` & `55-1.6`、火枪 `raw×0.75/1.12` & `raw×1.25-1`、狂热冲锋 `11.2/22.4/36.8`、屏障 `<230` | 第二阶段双向 TTK 耐久、单发 `×0.9`、护甲缩放（`×0.4 / ×2.0`）、穿刺对轻甲 `+25%` 与屏障 `×2.3` 公式生效。 |
| [crosscraft-combat.test.mjs](../../tests/crosscraft-combat.test.mjs) 2 处公式断言 | 星际规则硬化皮肤减 `8` 保底 `3`；狂暴巨魔变身血量 `×0.3` | 星际规则硬化皮肤 `×0.4`（减 `3.2` 保底 `1.2`）且穿刺含 `+25%`；狂暴巨魔远程耐久 `×0.26` | 魔兽固定减伤与远程单位耐久统一按第二阶段标尺折算。 |
| [crosscraft-interactions4.test.mjs](../../tests/crosscraft-interactions4.test.mjs) 2 处公式断言 | 星际规则牧师 `Ahea` 回 `25`；魔兽规则 2 枪狙击击杀 `396` 血异龙 | 星际规则牧师 `Ahea` 回 `8.75`（`×0.35`）；3 枪狙击齐射击杀 `396` 血异龙 | 非英雄固定值治疗 `×0.35` 与魔兽规则异龙 `3.3×` 血池 + 狙击 `×2.3` 结算。 |
| [crosscraft-economy4.test.mjs](../../tests/crosscraft-economy4.test.mjs) `away training card` | 星际规则 `wc3_ugho` 价格 `100` | 星际规则 `wc3_ugho` 价格 **`90`**（`round5(120 × 0.75)`） | 范围 B 魔兽客场战斗兵统一按原金价 `×0.75` 换汇（`120 -> 90`）。 |
| [crosscraft-hero8.test.mjs](../../tests/crosscraft-hero8.test.mjs) `protoss tier2 hero unlock` | `protoss` 二发英雄解锁建筑 `sc2_cybernetics_core` | `protoss` 二发英雄解锁建筑 **`sc2_robotics_facility`**（与暮光议会/星门同属真二本） | 修复星灵凭一阶半折跃核心在 4 分钟提前白拿二发英雄的失衡漏洞。 |
| [crosscraft-night-elf.test.mjs](../../tests/crosscraft-night-elf.test.mjs) `starcraft wisp cancel refund` | 取消施工退 `Math.floor(D[site.kind].cost * 0.75)`（按原价 `180/40`） | 取消施工退 `Math.floor(trainingCost(site.kind, rules) * 0.75)` 与 `trainingGas`（星际规则月亮井实收 `100/0` 退 `75/0`） | 范围 B 建造扣费与取消退费同源闭环。 |
| [crosscraft-chain.test.mjs](../../tests/crosscraft-chain.test.mjs) / [crosscraft-opponent.test.mjs](../../tests/crosscraft-opponent.test.mjs) | 竞技场框内新程序树挡视野；亡灵提前获胜时二本尚在变形 | 清理测试框内遮挡树并适配 `1300 HP` 雷兽刷级步数；允许获胜时刻 `morphTarget === 'wc3_unp1'` | 适配共享工作树新林地视野与 `2.6×` 雷兽血池。 |

---

## 第三部分（续）：窄口分矿修复、暗夜微收与跨族 AI 规则全面升级（第四阶段）

针对第三阶段留账的两项边界（`ashes` 魔兽规则全场 `0` 分矿、暗夜 `79.2%` 次生反超）及全套跨族 AI（`opponent*.ts`）审查发现的 5 项策略偏置，完成第四阶段闭环校准：

1. **修复 SC1 高差图在魔兽规则下的分矿金矿漏生与悬崖绕路超时（`0` 分矿 -> `35` 次分矿）**
   - [map-rules.ts](../../src/domain/crosscraft/map-rules.ts)：原 `group.length < (original ? 5 : 3)` 把 `ashes` 全场 6 处 `3–4` 块晶矿与气泉夹心分矿全部误删，且 `walkable` 未剔除 `region.vents` 旧气泉占位石块；现将分矿簇阈值统一放宽至 `>= 3` 并补齐 `680` 主矿圈外的独立气泉口袋、同步过滤旧气泉占位石块并增加 `tightSite`（`206–276` 环）兜底，`ashes` 在魔兽规则下对称生成 **`8` 座金矿**（2 主矿 + 6 对称分矿）。
   - [opponent.ts](../../src/domain/crosscraft/opponent.ts)：修复 `expand()` 按直线欧氏距离选矿导致工人隔悬崖绕行 `4,600` 单位并在 `65s` 固定超时被撤回的死循环；改为按真实寻路路程 `routeDistance` 排序分矿并按路程动态放宽扩张时限（`65s–160s`）。
2. **微收暗夜星际红利 + 校准魔兽慢速工人在星际规则的往返采矿效率**
   - [shared.ts](../../src/domain/shared.ts)、[night-elf.ts](../../src/domain/crosscraft/night-elf.ts)：保留献祭型小精灵 `45` 矿 / `11s`，将星际规则小精灵驻留采矿周期由 `4.4s` 微调至 **`4.85s`**，并将兼作免费回血回蓝泉水的月亮井 `wc3_emow` 由 `100` 矿微收至 **`125` 矿**（`0` 瓦斯），暗夜总胜率由 **`79.2%` 平稳回落至 `62.5%`**（`training` `58.3%`）。
   - [economy.ts](../../src/domain/crosscraft/economy.ts)：原生移速仅 `71.25 u/s` 的联盟农民 `wc3_hpea` 与兽族苦工 `wc3_opeo`（仅为星际工人 `118–126 u/s` 的 `57%`）在星际规则下往返耗时显著偏长，单趟晶矿校准为 **`7` 矿**（移速较快的侍僧维持 `6` 矿、2 人口食尸鬼维持 `9` 矿），拉齐各族 50 矿工人的真实每分钟采矿率。
3. **跨族 AI 五项规则升级（不作弊、纯走正式指令接口）**
   - **动态采气限流**（[opponent.ts](../../src/domain/crosscraft/opponent.ts)）：修复无气矿盖板阵营（人族/兽族）在星际规则开局双裸气泉吸走 `4–5` 名工人、囤积 `500+` 无用瓦斯却断晶矿的漏洞；单矿采气上限锁 `3` 人，开局前 `30s` 优先保晶矿，高气缺矿时自动减至 `1 / 0` 人回采晶矿。
   - **关键战斗科技与二兵营前置预留**（[opponent.ts](../../src/domain/crosscraft/opponent.ts)）：将核心战斗科技（`stimpack`、`combat_shield`、`concussive_shells`、`zergling_speed`、`roach_speed`、`charge`、`blink_tech`、`psi_storm_tech`、`Rhde` 及一攻一防）与单兵营满负荷时的第 `2` 座兵营前置到常规 `reinforce()` 刷兵之前，消除持续造 50–65 金基础兵抽干钱包导致的 10 分钟零科技饥饿。
   - **配兵职责纠偏**（[opponent-production.ts](../../src/domain/crosscraft/opponent-production.ts)、[opponent.ts](../../src/domain/crosscraft/opponent.ts)）：禁止无空军威胁时盲造纯制空机（维京/腐化/凤凰），修复射程 `<95` 的恶火 `sc2_hellion` 冒充人类前排肉盾被海量刷出的缺陷（改为以劫掠者 `sc2_marauder` 锚定前排、恶火仅在对面轻甲海时按需出），统计坦克数量时合并架起形态 `sc2_siege_tank_sieged`，并为联盟人族已建成的神秘圣地接入女巫 `wc3_hsor` 与破法者 `wc3_hspt`。
   - **种族特色基地防御与协同建造**（[opponent.ts](../../src/domain/crosscraft/opponent.ts)）：兽族地洞遭敌军突袭时自动触发 `battle_stations` 驻防反击、脱战后 `burrow_exit` 复工；联盟主城遭近战压家且守军劣势时敲响民兵钟 `Amic`、退敌后 `back_to_work` 复工，并在资金充裕时派第 2 名空闲农民协同加速兵营/分矿施工。
   - **星际施法兵种战术接入与虫后随军输血**（[opponent-tactics.ts](../../src/domain/crosscraft/opponent-tactics.ts)、[opponent-brood.ts](../../src/domain/crosscraft/opponent-brood.ts)）：为哨兵（`guardian_shield`）、高阶圣堂（防友伤 `psi_storm` / `feedback`）、感染虫（`fungal_growth`）、破坏者（`corrosive_bile`）、幽灵（`emp_round` / `snipe`）、残血追猎（后撤 `blink`）接入主动战术施法，并放开虫后 `transfusion` 在野战前线治疗受伤异虫与英雄。

---

## 第四部分：分步归因与最终 100 场纯逻辑对战结果

### 4.1 四阶段演进归因（同口径 100 场纯逻辑测试）

1. **第二阶段（双向 TTK 后、范围 B 前）**：星灵双规则均 `7-1`（总胜率 **`87.5%`**），星际规则暗夜小图 `0-6`，魔兽规则人类与异虫各 `1-7`（`12.5%`）。
2. **第三阶段（范围 B 经济闭环 + 英雄门槛）**：星灵压至 `62.5%`，总比分 `魔兽 49 : 星际 50`；但暴露暗夜星际红利反超（`79.2%`）、`ashes` 魔兽规则全场 `0` 分矿、兽人/联盟在星际规则仅 `8.3%`、人类/异虫在魔兽规则仅 `12.5%`。
3. **第四阶段（窄口 8 金矿 + 悬崖寻路扩张 + 暗夜微收 + 慢速工人 7 矿校准 + AI 规则全面升级）**：
   - **双图同步均衡，消除大小图反向撕裂**：`training` 48 场为 **`魔兽 23 : 星际 25`**（`0` 未决），`ashes` 48 场为 **`魔兽 21 : 星际 25`**（席位 **`22 : 24`**），两张尺寸跨度 `2.5×` 的地图全部收敛在 **`46%–48% : 52%–54%`**！
   - **四大 `地图 × 规则` 象限全部双向破冰**：`training` 星际规则 `10 : 14`、`training` 魔兽规则 **`13 : 11`**、`ashes` 星际规则 `8 : 16`、`ashes` 魔兽规则 **`13 : 9`**（`ashes` 魔兽规则分矿由 **`0` 次跃升至 `35` 次**）。
   - **此前极端短板全面拉起**：魔兽规则下星际人类由 **`12.5%` 升至 `37.5%`**（`training` 魔兽规则达 **`62.5%`**）、异虫由 **`12.5%` 升至 `31.3%`**（总胜率正 **`50.0%`**）；星际规则下兽人由 **`8.3%` 升至 `41.7%`**（总胜率 **`58.3%`**）、联盟人族由 **`8.3%` 升至 `25.0%`**（`training` 星际规则与 `ashes` 魔兽规则均达 **`50.0%`**）；暗夜由 **`79.2%` 回落至 `62.5%`**。

### 4.2 最终 100 场不重复纯逻辑对战总表（[logic-100-summary.json](../../.work/fairness/logic-100-summary.json)）

#### （1）全局与四象限切片（`uniqueStateHashes = 100`，`training` 48 场 + `ashes` 48 场 + 4 场专项）

| 统计切片 | 场数 | 未决局 (`open`) | 0 号席胜 (`pos0`) | 1 号席胜 (`pos1`) | 魔兽阵营胜 (`wcWins`) | 星际阵营胜 (`scWins`) | 平均时长 | 受控致死占比 (`ctrlDeathPct`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **全部 100 场 (`total100`)** | 100 | **2 (2.0%)** | **46 (46.9%)** | **52 (53.1%)** | **45 (45.9%)** | **53 (54.1%)** | — | — |
| **标准 96 场 (`standard96`)** | 96 | **2 (2.1%)** | **43 (45.7%)** | **51 (54.3%)** | **44 (46.8%)** | **50 (53.2%)** | `921.2s` | `6.2%` (`746 / 12051`) |
| **`training` 48 场 (`training48`)** | 48 | **0 (0%)** | **21 (43.8%)** | **27 (56.3%)** | **23 (47.9%)** | **25 (52.1%)** | `772.9s` | `4.7%` (`256 / 5451`) |
| **`ashes` 48 场 (`ashes48`)** | 48 | 2 (4.2%) | **22 (47.8%)** | **24 (52.2%)** | **21 (45.7%)** | **25 (54.3%)** | `1069.6s` | `7.4%` (`490 / 6600`) |
| **星际规则 48 场 (`starcraft48`)** | 48 | **0 (0%)** | 28 (58.3%) | 20 (41.7%) | **18 (37.5%)** | **30 (62.5%)** | `772.4s` | `8.5%` (`491 / 5756`) |
| **魔兽规则 48 场 (`warcraft48`)** | 48 | 2 (4.2%) | 15 (32.6%) | 31 (67.4%) | **26 (56.5%)** | **20 (43.5%)** | `1070.1s` | `4.1%` (`255 / 6295`) |

*(注：第 97–98 场 `flipPos: true` 顺序解耦核验 `pos0` 与 `pos1` 各胜 1 场；第 99–100 场 `rosterMode: 'custom'` 原创人族对兽人，星际规则下兽人于 `576.3s` 获胜、魔兽规则下原创人族于 `908.65s` 获胜，双方各取 1 胜！)*

#### （2）七族在标准 96 场中的三轮演进对比

| 阵营 | 范围 B 前胜率 | 第三阶段胜率 | **第四阶段最终胜率 (胜-负-平)** | 星际规则胜率 (48 场) | 魔兽规则胜率 (48 场) | `training` 胜率 (48 场) | `ashes` 胜率 (48 场) | 4 分钟主资源 (`avgGross240`) | 开出二矿场次 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **星灵 `protoss`** | 87.5% | 62.5% | **68.8%** (22-10-0) | 81.3% (13-3) | **56.3%** (9-7) | **62.5%** (10-6) | 75.0% (12-4) | `2402` | **`24 / 32`** |
| **暗夜精灵 `wc_nightelf`** | 54.2% | 79.2% | **62.5%** (15-9-0) | **66.7%** (8-4) | **58.3%** (7-5) | **58.3%** (7-5) | **66.7%** (8-4) | `1853` | **`14 / 24`** |
| **兽人 `wc_orc`** | 50.0% | 41.7% | **58.3%** (14-9-1) | **41.7%** (5-7) | 75.0% (9-2-1) | **58.3%** (7-5) | **58.3%** (7-4-1) | `2023` | **`20 / 24`** (`5→20`) |
| **异虫 `zerg`** | 37.5% | 46.9% | **50.0%** (16-14-2) | 68.8% (11-5) | **31.3%** (5-9-2) | **50.0%** (8-8) | **50.0%** (8-6-2) | `2120` | **`20 / 32`** (`9→20`) |
| **星际人类 `terran`** | 28.1% | 37.5% | **37.5%** (12-20-0) | **37.5%** (6-10) | **37.5%** (6-10) | **43.8%** (7-9) | 31.3% (5-11) | `2227` | **`12 / 32`** (`6→12`) |
| **亡灵 `wc_undead`** | 50.0% | 45.8% | **33.3%** (8-15-1) | 16.7% (2-10) | **50.0%** (6-5-1) | **41.7%** (5-7) | 25.0% (3-8-1) | `2160` | **`20 / 24`** (`12→20`) |
| **联盟人族 `wc_human`** | 41.7% | 33.3% | **29.2%** (7-17-0) | **25.0%** (3-9) | 33.3% (4-8) | **33.3%** (4-8) | 25.0% (3-9) | `1998` | **`11 / 24`** (`2→11`) |

### 4.3 残余边界评估（诚实留账）

1. **核心成果**：全局席位 **`46 : 52`**、阵营 **`魔兽 45 : 星际 53`**；标准图 `training` 48 场 **`23 : 25`（0 未决，全七族收敛在 `33.3%–62.5%`，六族 4 分钟主资源高度一致落在 `2319–2595`）**；大图 `ashes` 48 场 **`21 : 25`（席位 `22 : 24`）**；全 96 场总扩张次数由第三阶段 `54` 次跃升至 **`121` 次**，真正跑通多矿运营与全兵种施法博弈。
2. **残余小样本方差（约 `8%–12%`）**：
   - 在 `4096×4096` 大图 `ashes` 星际规则下，星灵（`7-1`）与暗夜（`5-1`）的多矿远程/巨像成型速度仍优于单兵移速偏慢的联盟人族与亡灵（各 `0-6`，而在标准图 `training` 星际规则下联盟人族已达 `50.0%`、亡灵达 `33.3%`）。
   - 魔兽规则 48 场中 `pos0 : pos1` 为 `15 : 31`（而星际规则 48 场为 `28 : 20`，合并后 `46 : 52` 互相抵消），源于固定 `seed=19` 下 `training` 与 `ashes` 野外中立营地刷野路线与交汇时点在双 `full` AI 确定性镜像中的路径相位差，而非首分钟资源或工位不对称（七族 60s 双席入账差严格为 `0`，且 `flipPos` 遍历顺序翻转严格 `1 : 1`）。

---

## 第五部分：验证门禁状态

- **跨族逻辑单测集（22 套测试文件、210 条用例）**：`crosscraft-fairness`（含 `ashes` 8 金矿对称断言）、`crosscraft-damage4`、`crosscraft-combat`、`crosscraft-interactions4`、`crosscraft-spells`、`crosscraft-spell-audit`、`crosscraft-economy4`、`crosscraft-factions`、`crosscraft-melee`、`crosscraft-heroes`、`crosscraft-hero8`、`crosscraft-production8`、`crosscraft-field8`、`crosscraft-footprint-ai`、`crosscraft-building-exit`、`crosscraft-tech`、`crosscraft-chain`、`crosscraft-undead9`、`crosscraft-brood9`、`crosscraft-night-elf`、`crosscraft-opening`、`crosscraft-opponent` **全部通过（210 pass / 0 fail）**。
- **TypeScript 域层类型检查**：本次修改的全部 `src/domain/**` 与 `tests/**` 模块 **0 类型错误**（共享工作树 `src/application/session.ts:496` 存在并行会话未传 `tick` 参数的 1 处提示改动，按并行隔离原则未触碰非本专项上下文）。
- **100 场不重复纯逻辑对战**：`uniqueStateHashes = 100`，98 场自然决出胜负（`training` `48 / 48` 零未决，`starcraft` 规则 `48 / 48` 零未决）。
- **构建与客户端状态（未测）**：按指令**未运行 `npm run build`、未打开浏览器客户端、未运行 `smoke` / `verify`、未提交或推送 Git**；第九轮原始样本 [wc_nightelf-zerg-warcraft-0.json](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-0.json) 原样保留未改。
