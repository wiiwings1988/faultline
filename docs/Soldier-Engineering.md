# 断层前线 · 3D 兵种开发规范

工作版 2.0 · 2026-12-17 · 对应根工程 Three.js 三维整局

[制作顺序](Soldier-Production.md) · [制作卡](units/template/Template.md) · [整局架构](Training-Architecture.md) · [资产目录](../assets/README.md) · [火蝠样本](units/firebat/README.md)

**一份单位设定集，一个稳定 ID，一个整局入口。** 设计期在 `docs/units/<id>/README.md` 及同目录维护信息、属性、多视图和部件图。按[制作流程](Soldier-Production.md)核对制作人确认的范围、版本和图号。指定单做的部件先看转面和装配，再组装整身。当前主工程使用 20 Hz 模拟、独立 Worker 和玩家可见快照。早期 V19 演练的脚本、坐标和独立网页仅用于追溯。

## 1　职责边界

| 负责什么 | 正式位置 | 谁可以修改状态 |
| --- | --- | --- |
| 类型、通用属性、快照结构 | [shared.ts](../src/domain/shared.ts) 的 `Kind`、`D`、`Entity`、`Action` 和命令类型 | 只读定义。类型 ID、实体 ID 和队伍 ID 分开 |
| 兵种特有行为 | `src/units/<id>.ts`，示例 [firebat.ts](../src/units/firebat.ts) | 纯规则函数。方向、几何与状态转移显式传参。优先复用现有普攻 |
| 实例、订单、经济与交战 | `src/domain/` 的 `actor.ts`、`orders.ts`、`economy.ts`、`combat.ts`、`movement.ts`、`sim.ts` | `Actor` 按需组合能力。世界层裁决目标、通行、资源、同一步伤害和胜负 |
| 选择、编队、快捷键与瞄准 | `src/application/` 的 `actions.ts`、`selection.ts`、`session.ts`、`production.ts`、`contracts.ts` | 应用层持有交互状态，只经端口发命令。HUD 和键盘共用同一动作 |
| 可见性与通信 | `src/domain/observer.ts`、`src/platform/match.ts`、`worker.ts` | 只跨线程传值。使用既有指令与帧通道，模型、音频和 DOM 留在主线程 |
| 造型、动作与反馈 | `src/presentation/models/<id>/`、`stage/`、`effects/`、`hud/`、`voice/` | 从可见状态和事件派生画面与声音。表现层不能改命中、资源和冷却 |
| 版本与重建 | `tools/art/<id>/<两位版本>/`、`assets/units/<id>/<两位版本>/`、`src/units/<id>.spec.json` | 工具保留可重建源，资产目录放版本化资源，清单描述接口与预算 |

**组件怎么拆。** 一个实例一份状态，一个工厂持有一份可共享资源。以 [FirebatCycle](../src/domain/firebat-cycle.ts) 为例，外部只调用启动、停止、步进、覆盖查询和快照，不直接写热量。简单兵种复用通用能力，有独立状态变化再拆组件。避免多级继承、为一个兵种复制整场战斗、在每帧内重建资源。

**依赖怎么加。** 严格 TypeScript 写规则，ES 模块维护模型与渲染。模拟不读取浏览器、系统时间、音频、帧率或无种子随机。公共数据、应用或表现需要读取新兵种查询时，按 [架构检查](../scripts/check-architecture.mjs) 的 `queries` 逐个允许只读导出，保留写操作的边界。普通新增兵种无需修改 HTML。确需组合时只动所属工厂、模块入口或 `src/main.ts` 的必要接线，动手前重读共享文件。

## 2　从出兵到退场逐项接通

按制作卡挑适用项。只在数据表加一个名字不会自动接通下列模块。

| 环节 | 接入点与容易遗漏的行为 |
| --- | --- |
| 经济 | `D` 记录半径、生命、人口、费用、生产时间、速度和视野等。`stat` 当前按速度判断建筑。`Economy.enqueue` 校验生产者、解锁、队列、余额和人口。检查取消、返还、队列占用、出口堵塞与集结，出生不叠到站定者身上 |
| 手动与自动生产 | 手动按钮见 `application/actions.ts`、`application/production.ts`、`hud/production.ts` 和 `hud/controls.ts`。自动补员另查 `domain/production-plan.ts`、`presentation/production-settings.ts`、`hud/dispatch.ts`。新增可补员单位时补齐目标、优先级、保存、重开和旧预设缺项兼容。计划也走普通训练命令 |
| 初始与电脑编制 | 对照 `sim.ts`、地图开局模块和 `opponent.ts`。可生产、开局配发、自动补员、电脑会造是四个决定。保留未授权改动的经典阵容和回放 |
| 操作 | 写明单选、同类多选、混编、无可用成员、重复按键、右键、Esc、切换选择和暂停。当前铸造厂 Q/W/E 为铁卫、游隼、火蝠，R 为集结点。混编有火蝠时 Q 优先平推。分配新键前先解决冲突 |
| 指令与状态 | `Orders` 复查存活、归属、目标可见性、合法方向和当前状态。分开定义移动、攻击移动、停步、坚守与停止技能。暂停面板拦截战场发令。`Actor`、`Observer` 导出必要状态的值拷贝，HUD 看不到隐藏目标 |
| 交战 | 用秒、世界单位和弧度。持续伤害按本步有效时间结算，覆盖边界考虑目标半径。瞄准、范围提示与命中复用纯查询。多束视觉效果不能意外重复扣血。不同施法者分开算，同步结算阵亡。演出阈值与技能结束条件分开 |
| 移动 | 明确移动能否打断普攻或技能，是否保留锁向。站定者不让位，移动者绕行。检查急停、反向、窄口、坡地与出口。镜头和网格尺寸不能反推碰撞范围 |
| HUD 与声音 | `hud/icons.ts`、`glyphs.ts`、`inspector.ts` 登记图标、状态、头像及混编显示。`stage/vitals.mjs` 按本帧头部与肩背投影定位血条，核对新骨骼名。技能语音在 `voice/skills.ts` 按状态变化触发，录音按[语音表](../src/presentation/voice/README.md)登记，素材空缺保持静音 |
| 受击与退场 | 在 [responses.mjs](../src/presentation/effects/responses.mjs) 登记表面与可见高度，后者还影响点选。按[反馈矩阵](Combat-Feedback.md)接入 `hit`、`blast`、`subject` 和 `cause`。`blast` 代表确认阵亡，是否爆炸由矩阵决定。先移交阵亡实例，再同步活体。GM 走已有调试消息，禁止混入玩家订单 |

## 3　造型、姿态和地面

1. **坐标。** 模拟 `(x,y)` 对应场景 `(x,地高,y)`。移动角色的 Y 轴旋转为 `π/2 − angle`。GLB 单位为米，+Y 向上，+Z 向前，脚底贴地，左右以角色自身为准。记录每个模型的尺度和量取起点。火蝠每米 13 战场单位，程序化载具直接使用战场单位。
2. **资源。** 建模源与图标源分目录。先提交高低模、绑定数据与实际规则，再登记[清单](../src/units/firebat.spec.json)。检查脚本会扫描全部 `*.spec.json`，不用空文件占位。无主动能力可用空 `abilities`。清单只声明接口与预算，游戏属性仍从公共数据和规则读取。
3. **现有 GLB 格式。** 单根节点的 `extras` 记录档位、单位、轴向及队色通道。保留索引三角形、紧密排列的 `POSITION`、`NORMAL`、`COLOR_0`、`TEXCOORD_0`。嵌入底色、金属度与粗糙度、法线三张 PNG。底色按 sRGB 转换一次，数据贴图按线性处理。挂点名称唯一，`extras.fxDirection` 非零。两档保留节点、动作、材质、队色、贴图与挂点的一致性。不同绑定格式另立契约与用例。
4. **预算。** 各自记录高低模面数上限、实际面数、网格、材质、贴图尺寸、动作秒数、绑定包围盒和容差。火蝠两档上限 150,000 / 16,000 面仅作样例。普通整局构建只引入低模，`build.mjs` 拦截高模 GLB，检查火蝠与机枪兵低模依赖。新增兵种时同步登记。制作人 2026-12-18 指定在局内看机枪兵完整高模，[单独的看样构建](../tools/art/marine/11/README.md#完整高模局内看样)仅允许机枪兵 11 的指定高模，仍保留低模依赖和正式清单预算。
5. **视图。** 在 [ActorLayer](../src/presentation/stage/actors.mjs) 接入工厂的加载、创建与释放，避免新类型落到默认工业模型。`create(kind,team)` 返回 `root`、`update(entity,timeSeconds,windAt)`、`dispose()`，按需提供 `fall(event,start)` 和 `contactDecal = false`。工厂共享网格、图集和同色材质。每人独立骨架、动作时钟与特效，阵亡只改本实例。
6. **落地。** 舞台管理位置、坡度、投影与选圈。用 `stage/foot-contacts.mjs` 取当前姿态的鞋跟与鞋尖，或定义底盘。核对 `stage/environment/terrain/snow-contact.ts` 的 `soles`、移动朝向和 `snow-state.ts` 的步距、步宽或履带。地表只接收数值。脚印、碰撞、圆形阴影贴片和选中圈互相独立。
7. **时间。** 对局暂停时冻结动画和离体余效。持续特效从挂点脱离后在世界坐标中运动，按需读取舞台风场。中断和强制退出要清理绑定、循环声及残留。失去视野不能当成阵亡。重开时清理单位实例、残骸和瞬态效果，销毁舞台时由工厂释放共享资源。

## 4　交付与测试

日常维护先写用例，按[制作人发起测试的约定](../AGENTS.md)决定何时执行。每项新能力至少准备一条正常路径和一条拒绝或退出路径。交接分别写明构建结果、实际运行的测试、实机反馈与未验证项。

| 任务 | 处理方式 |
| --- | --- |
| 改卡或画方向图 | 只更新设计材料。源码包保留正式文档与卡片，方向图不进入运行时 |
| 更新试玩 | 根目录 `npm run build`。统一 [StarCraft3.html](../StarCraft3.html) 启动 `out/runtime/`。不复制 HTML，不改生成文件，不建立测试页 |
| 专项 | 按制作人指定范围执行。[兵种清单检查](../scripts/check-soldier.mjs)可接受单个清单路径。`npm run assets:firebat` 还会导出资产、烘焙和校验，普通构建不运行它 |
| 统一回归 | 接到指令的会话依次运行 `npm run smoke` 和 `npm run verify`。现有 CI 保持原触发。源码交接另用 `npm run pack:source` |
| 出现差异 | 留下复现步骤、日志、旧记录和预期变化。核对是否为本次需求造成，基线单独审查，禁止删用例、降阈值或吞掉错误 |

可复用的用例见 `tests/` 下的 `firebat.test.mjs`、`domain-firebat.test.mjs`、`standing-units.test.mjs`、`production-plan.test.mjs`、`hud-production.test.mjs`、`soldier-gates.test.mjs`、`vitals.test.mjs`、`unit-voice.test.mjs`、`gm-death.test.mjs`、`damage-feedback.test.mjs` 和 `environment-snow-geometry.test.mjs`。动作与整局操作分别参考 `tests/visual/` 和 `tests/*.browser.mjs`。这些文件提供示例，不会自动覆盖新兵种。

<a id="data-driven"></a>

## 5　原数据驱动管线与 `DeathType` 工程契约

除自研状态机兵种（如 [firebat.ts](../src/units/firebat.ts)）外，标准作战兵种走统一的**离线数据编译 + 20 Hz 确定性数据运行时 + Actor 声画驱动**管线：

| 层级 | 模块位置 | 工程契约 |
| --- | --- | --- |
| 离线数据编译 | [compile_sc2_gamedata.py](../tools/sc2/compile_sc2_gamedata.py) → [sc2-gamedata.generated.ts](../src/units/sc2-gamedata.generated.ts) | 解析 `Unit / Weapon / Effect / Abil / Behavior / Validator / Requirement / Upgrade / Actor / AttackActor` 闭包；`check-architecture.mjs` 的 `queries` 仅白名单开放只读查询函数 |
| 离线资产打包 | [build_actor_vfx_packs.py](../tools/sc2/build_actor_vfx_packs.py) → `src/presentation/sc2/packs/` | 转换主模型、各死因独立 `.glb`（含多模型变体 `_alt` 与 STC 动画帧裁剪）、CASC 粒子贴图图集、多变体 `.mp3` 音效池与中英双语台词/惨叫包，按需懒加载 |
| 20 Hz 数据内核 | [src/domain/sc2-data/](../src/domain/sc2-data/index.ts)（`state` / `team-catalog` / `physics` / `weapons` / `effects`） | 固定步长 `DT_REAL = 0.05s`、`SC2_FASTER = 1.4`（`DT_GAME = 0.07` 游戏秒）、`SC2_GRID_SCALE = 32`；严禁 `Math.random`，统一用 `deterministicUnitFloat(tick, actorId, seq)`；无循环依赖 |
| 混编子组排序 | [selection.ts](../src/application/selection.ts) 与 [actions.ts](../src/application/actions.ts) | 按 `CUnit.subgroupPriority` 稳定降序排列混编队伍（施法兵种 > 主力战斗兵 > 工程兵），防止混入农民时劫持指令卡，同时合并混编可用主动技能 |
| 表现与粒子运行时 | [models/sc2/index.mjs](../src/presentation/models/sc2/index.mjs) 与 [vfx-runtime.mjs](../src/presentation/sc2/vfx-runtime.mjs) | 驱动 `WalkAnimMoveSpeed` 步频、55ms 走射切换混合、待机错峰与 `Fidget`、`Stand Ready`、`Attack Superior`、`Cover` 子网格权重、`Ref_Weapon` 枪口模型/曳光/抛壳、兴奋剂起止特效及独立死亡模型替换 |

### `DeathType` 全链路裁决契约

1. **枚举定义**：[shared.ts](../src/domain/shared.ts) 统一定义 13 类 `DeathType`：
   - **战斗致死（9 类）**：`'normal' | 'blast' | 'fire' | 'disintegrate' | 'eviscerate' | 'silentkill' | 'electrocute' | 'eat' | 'squish'`。
   - **系统与生命周期退场（4 类）**：`'timeout' | 'under_construction' | 'salvage' | 'remove'`。
2. **致死跨阈锁定**：`Actor.accumulateDamage(amount, cause, deathType?)` 在同一模拟步汇总伤害时，于**首次跨过致死线（`previous < hp && damage >= hp`）**锁定 `fatalCause` 与 `fatalDeathType`，同帧后续溢出伤害不覆盖致死原因。
3. **计分与退场隔离（[sim.ts](../src/domain/sim.ts) `resolve()`）**：
   - 限时召唤物到期（矿骡、自动机炮台 `timedLifeTicks <= 0`）标记 `noKillCredit = true` 与 `'timeout'`：**严禁给敌方增加击杀数（`w.kills`）**，严禁播放爆炸火球与士兵惨叫。
   - 建筑回收（地堡 `salvage_bunker`）发送 `'salvage'` 拆解退场，**不计敌方击杀**；取消建造（`scrap` / `'remove'`）静默移除，不产残骸、不计击杀。
   - 未完工建筑被击毁（`!e.ready && e.build < 1`）自动归类为 `'under_construction'`，冻结在当前 `Build A–D` 脚手架进度原地下沉坍塌，严禁跳变为完整建筑再爆炸。
4. **声画与生前状态继承**：
   - `'silentkill'`（如幽灵 `snipe` 狙杀）优先播放死亡模型内的 `'Death Silentkill'` 动作与消音闷响，并在 [UnitVoices](../src/presentation/voice/index.ts) 中**强制抑制阵亡惨叫**。
   - 独立死亡模型实例化时，必须通过快照 `event.subject.shielded` 继承生前 `Cover` 升级状态（未研发防弹盾牌前隐藏尸体盾牌，研发后尸体同步保留盾牌）与队伍颜色。
