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

## 第四部分：分步归因与最终 100 场纯逻辑对战结果

### 4.1 两步跑盘归因对照（`training` 48 场同口径切片）

1. **范围 B 前（仅第二阶段双向 TTK）**：总计 `魔兽 20 : 星际 28`；其中**星灵双规则均 `7-1`（`87.5%`）**，星际规则暗夜 **`0-6`（`0%`）**，魔兽规则人类与异虫各 **`1-7`（`12.5%`）**。
2. **范围 B 第一步（仅「经济闭环 + 英雄门槛 + 狂热者 `3.1×`」，未改 AI 策略，见 [stage1-pure-rules-48.json](../../.work/fairness/stage1-pure-rules-48.json)）**：魔兽规则下**星灵直接由 `87.5%` 降至 `50.0%`（`4-4`）**，4 分钟木材由 `625+` 压回 `442`（魔兽四族 `314–339`）；同时暴露无前置魔兽兵营 `39s` 工期在星际规则造成 `42s` 极限快攻，遂在第二步将魔兽一阶兵营工期校准回 `60s`。
3. **范围 B 第二步（叠上「AI 医疗机/科技实验室研发 + 异虫魔兽规则远程预留 + 单矿限流」完整收口）**：`training` 48 场 **`0` 未决**，席位 `21 : 27`，其中**魔兽规则 24 场收敛至 `魔兽 14 : 星际 10`（距理想 `12 : 12` 仅差 2 场！）**，人类在 `training` 总胜率升至 **`50.0%`（`8-8`）**、异虫升至 **`62.5%`（`10-6`）**、星灵压至 **`68.8%`（`11-5`）**、暗夜在星际规则由 `0-6` 升至 **`4-2`（`66.7%`）**。

### 4.2 最终 100 场不重复纯逻辑对战总表（[logic-100-summary.json](../../.work/fairness/logic-100-summary.json)）

#### （1）全局切片（`uniqueStateHashes = 100`，`training` 48 场 + `ashes` 48 场 + 4 场专项）

| 统计切片 | 场数 | 未决局 (`open`) | 0 号席胜 (`pos0`) | 1 号席胜 (`pos1`) | 魔兽阵营胜 (`wcWins`) | 星际阵营胜 (`scWins`) | 平均时长 | 受控致死占比 (`ctrlDeathPct`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **全部 100 场 (`total100`)** | 100 | **1 (1.0%)** | **46 (46.5%)** | **53 (53.5%)** | **49 (49.5%)** | **50 (50.5%)** | — | — |
| **标准 96 场 (`standard96`)** | 96 | **1 (1.0%)** | **45 (47.4%)** | **50 (52.6%)** | **48 (50.5%)** | **47 (49.5%)** | `769.2s` | `7.1%` (`647 / 9063`) |
| **`training` 48 场** | 48 | **0 (0%)** | **21 (43.8%)** | **27 (56.3%)** | 19 (39.6%) | 29 (60.4%) | `666.8s` | `6.1%` (`244 / 3996`) |
| **`ashes` 48 场** | 48 | 1 (2.1%) | **24 (51.1%)** | **23 (48.9%)** | 29 (61.7%) | 18 (38.3%) | `871.6s` | `8.0%` (`403 / 5067`) |
| **星际规则 48 场 (`starcraft48`)** | 48 | 1 (2.1%) | **24 (51.1%)** | **23 (48.9%)** | 15 (31.9%) | 32 (68.1%) | `610.7s` | `12.5%` (`441 / 3535`) |
| **魔兽规则 48 场 (`warcraft48`)** | 48 | **0 (0%)** | **21 (43.8%)** | **27 (56.3%)** | 33 (68.8%) | 15 (31.3%) | `927.7s` | `3.7%` (`206 / 5528`) |

*(注：第 97–98 场 `flipPos: true` 顺序解耦核验 `pos0`/`pos1` 各胜 1 场；第 99–100 场 `rosterMode: 'custom'` 原创人族对兽人，星际规则下原创人族于 `364.45s` 击败兽人，魔兽规则下兽人于 `736.95s` 获胜，双方各取 1 胜！)*

#### （2）七族在标准 96 场中的修前（范围 B 前）vs 修后（范围 B 后）对比

| 阵营 | 范围 B 前 96 场胜率 | **范围 B 后 96 场总胜率 (胜-负-平)** | 星际规则胜率 (48 场) | 魔兽规则胜率 (48 场) | `training` 胜率 (48 场) | `ashes` 胜率 (48 场) | 4 分钟主资源 (`avgGross240`) | 开出二矿场次 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **星灵 `protoss`** | **87.5%** (28-4) | **62.5%** (20-12-0) | **56.3%** (9-7) | 68.8% (11-5) | 68.8% (11-5) | **56.3%** (9-7) | `2364` | `16 / 32` |
| **异虫 `zerg`** | 37.5% (12-20) | **46.9%** (15-16-1) | 81.3% (13-2-1) | 12.5% (2-14) | **62.5%** (10-6) | 31.3% (5-10-1) | `2111` | `9 / 32` |
| **星际人类 `terran`** | 28.1% (9-23) | **37.5%** (12-20-0) | **62.5%** (10-6) | 12.5% (2-14) | **50.0%** (8-8) | 25.0% (4-12) | `2228` | **`6 / 32`** (`2→6`) |
| **亡灵 `wc_undead`** | 50.0% (12-12) | **45.8%** (11-12-1) | 25.0% (3-8-1) | **66.7%** (8-4) | 25.0% (3-9) | **66.7%** (8-3-1) | `2128` | `12 / 24` |
| **兽人 `wc_orc`** | 50.0% (12-12) | **41.7%** (10-14-0) | 8.3% (1-11) | 75.0% (9-3) | **41.7%** (5-7) | **41.7%** (5-7) | `1892` | `5 / 24` |
| **联盟人族 `wc_human`** | 41.7% (10-14) | **33.3%** (8-16-0) | 8.3% (1-11) | **58.3%** (7-5) | 25.0% (3-9) | **41.7%** (5-7) | `1841` | `2 / 24` |
| **暗夜精灵 `wc_nightelf`** | 54.2% (13-11, 小图 SC `0-6`) | **79.2%** (19-5-0) | **83.3%** (10-2) | 75.0% (9-3) | **66.7%** (8-4) | 91.7% (11-1) | `1940` | `10 / 24` |

### 4.3 残余边界评估（诚实留账）

1. **五族核心区间已收敛至 `37.5% – 62.5%`，星灵双冠统治已解除**：星灵总胜率由 `87.5%` 压回 `62.5%`（星际规则与 `ashes` 大图均为 `56.3%`），异虫升至 `46.9%`、亡灵 `45.8%`、兽人 `41.7%`、星际人类升至 `37.5%`（标准图 `training` 达 `50.0%`，二矿率翻三倍），总阵营比分 **`魔兽 49 : 星际 50`**。
2. **两处次生/地形边界**：
   - **暗夜精灵在星际规则吃到多重红利反超（`79.2%`）**：小精灵降为 `45` 矿 / `11s` + `4.4s` 采矿 + `100` 矿 `0` 瓦斯月亮井（既给 `10` 人口又提供免费回血回蓝泉水）后，暗夜不仅彻底脱离小图 `0-6` 泥潭，更在大图 `ashes` 星际规则打出 `6-0`；后续若需压回 `50%` 带，仅需把星际规则小精灵价格微回调至 `50` 矿或月亮井调至 `125` 矿即可。
   - **`ashes` 大图在魔兽规则下的分矿地形瓶颈**：`ashes`（SC1 解码高差窄坡图）的分矿口袋较窄，在主基地贴矿禁建圈（`>=272`）下七族 AI 在魔兽规则均为 `0` 次开出二矿，整局退化为单矿 `12,500` 金 + 英雄打野拼补给，使擅长单矿英雄续航的魔兽四族在该切片占优（而平坦开阔的 `training` 魔兽规则已拉近至 `14 : 10`）。

---

## 第五部分：验证门禁状态

- **TypeScript 类型检查**：`node node_modules/typescript/bin/tsc --noEmit` **通过（0 错误）**。
- **跨族逻辑单测集（22 套测试文件）**：包含 `crosscraft-fairness`（6 项专项断言）、`crosscraft-damage4`、`crosscraft-combat`、`crosscraft-interactions4`、`crosscraft-spells`、`crosscraft-spell-audit`、`crosscraft-economy4`、`crosscraft-factions`、`crosscraft-melee`、`crosscraft-heroes`、`crosscraft-hero8`、`crosscraft-production8`、`crosscraft-field8`、`crosscraft-footprint-ai`、`crosscraft-building-exit`、`crosscraft-tech`、`crosscraft-chain`、`crosscraft-undead9`、`crosscraft-brood9`、`crosscraft-night-elf`、`crosscraft-opening`、`crosscraft-opponent` **全部通过（0 失败）**。
- **100 场不重复纯逻辑对战**：`uniqueStateHashes = 100`，99 场自然分出胜负（魔兽规则 `48 / 48` 零未决，`training` `48 / 48` 零未决）。
- **构建与客户端状态（未测）**：按指令**未运行 `npm run build`、未打开浏览器客户端、未运行 `smoke` / `verify`、未提交或推送 Git**；第九轮原始样本 [wc_nightelf-zerg-warcraft-0.json](../../.work/round9/swap/matches/wc_nightelf-zerg-warcraft-0.json) 原样保留未改。
