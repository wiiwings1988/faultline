# 断层前线 · 3D 兵种开发规范

工作版 2.5 · 2026-12-24 · 对应根工程 Three.js 三维整局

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
| HUD 与声音 | 按[单位图标与生命线框](#hud-wireframes)登记生产图、选中状态、通讯头像与混编显示。`stage/vitals.mjs` 按本帧头部与肩背投影定位血条，核对新骨骼名。技能语音在 `voice/skills.ts` 按状态变化触发，录音按[语音交付契约](#voice-contract)登记，缺口必须写明原因 |
| 受击与退场 | 在 [responses.mjs](../src/presentation/effects/responses.mjs) 登记表面与可见高度，后者还影响点选。按[全死因契约](#death-routing)接入事件、模型、声画、计分和释放。GM 走已有调试消息，禁止混入玩家订单 |

<a id="voice-contract"></a>
### 2.1　兵种语音交付与构建检查

语音与动画、全死因适配同为必交项。按[制作流程](Soldier-Production.md#voice-workflow)整理双语来源和适用场景，在 `src/units/<id>.spec.json` 顶层登记 `voice`。制作卡记录听感和决策，清单记录构建可以核对的事实。参考[护士](../src/units/medic.spec.json)、[火蝠](../src/units/firebat.spec.json)和[SCV](../src/units/scv.spec.json)。

| 字段 | 填写方式 |
| --- | --- |
| `kinds` | 所有共用这份声明的实际运行 ID，含形态和别名。须包含 `runtime.kind` 或缺省的 `id`。例如工程车使用 `sc2_scv` |
| `key`、`source` | 与 `sc2VoiceKeyForKind` 及双语包清单一致。来源使用 `original`、`PLACEHOLDER_SC1` 或 `PLACEHOLDER_SC2`，占位资源单独标明替换范围 |
| `locales` | 同时登记 `zh`、`en` 的实际语种，例如 `zhTW`、`enUS`。某语种整包缺失时仅在该语言填 `{"missing":"核对过的来源与具体原因"}`，另一语种照常检查 |
| `events` | 完整覆盖[共用语音事件](../src/presentation/voice/events.ts)。两种语言一致时合写，存在差异时使用 `{"zh": 2, "en": 1}` 等分语言声明 |

**每个事件只用一种声明方式。**

| 写法 | 语义与检查 |
| --- | --- |
| 正整数 | 最少需要多少条不同路径的录音，实际组不得为空 |
| `{"reuse":"select"}` | 包内显式引用另一声组的全部或部分录音，逐条核对实际路径 |
| `{"fallback":"death"}` | 当前事件没有独立声组，由共用播放逻辑回退到已存在的声组。例如护士的烧死与爆炸人声回退到普通阵亡 |
| `{"missing":"…"}` | 玩法适用，查过的版本缺录音或尚未接入。写明单位、缺哪种事件、来源和实际原因，登记后会在报告中列出 |
| `{"notApplicable":"…"}` | 玩法没有该行为或角色无需说话，写明原因。狙杀及四类生命周期退场由共用禁播规则另行约束 |

确实整兵无录音时，保留 `voice.kinds` 并在 `voice` 对象中与 `kinds` 并列填写 `missing` 或 `notApplicable` 的具体原因。已注册的语音包不能用整兵例外跳过。禁止用空串、空数组、TODO 或只写「无」代替说明。上线前须替换开发期占位录音。

**接入时核对实际播放路径。** [语音模块](../src/presentation/voice/README.md)按全局配音和运行单位选择声组。两语种按需包由 [manifest.ts](../src/presentation/sc2/manifest.ts) 注册为 `presentation/sc2/packs/voice-<lang>-<key>.js`，源码为对应的 TS 模块。采用静态音频导入和声组数组。若 [voiceBank](../src/presentation/voice/bank.ts) 给某运行 ID 提供了自有录音，须按有效的中文覆盖组完整登记。技能台词依实际生效、消耗和退出条件挂到 [skills.ts](../src/presentation/voice/skills.ts)，音效不能抵作人物台词。

**构建与试听分开。** `npm run build` 在写入整局前检查[语音声明与阵容](../scripts/check-voices.mjs)、[音频引用和构建产物](../scripts/voice-pack.mjs)。缺兵种、缺事件、语种错配、无说明、无效回退、音频缺失或未打入对应运行模块都会阻止本次更新。已有完整说明的缺口可通过，仍须保留在报告。输出目录的 [Voice-Coverage.md](../out/Voice-Coverage.md) 与同次构建摘要对应，失败时之前的报告仅代表上一次成功构建。检查覆盖 `D` 中非建筑、非资源的单位与形态，按 [历史阵容登记](../src/units/voice-legacy.json) 逐项核对尚无独立清单的旧单位。新制或改型时迁回独立清单，同一运行 ID 只登记一处。

构建只核对静态关系和录音文件，不判断台词内容、响度或播放时机。制作人发起试听后，在[制作卡](units/template/Template.md#voice-coverage)记录中英文切换、混编单人应答、首次加载、暂停与静音、技能限频及死亡打断。未试听须明确标为未验。

<a id="dynamic-integration"></a>
### 2.2　逐形态接入动作与交互

沿用[五项制作要求](Soldier-Production.md#dynamic-workflow)和[四层动画原则](Soldier-Production.md#animation-principles)。从[制作卡的交互矩阵](units/template/Template.md#form-matrix)选一行，沿下表追到实装。具体示范见[死神 01X](units/sc2_reaper/README.md#field-card)。

| 查哪里 | 接入时应留下的依据 |
| --- | --- |
| 规则与命令 | 由模拟决定切换生效步、目标资格、路径、命中、资源和冷却。列出哪些状态继承、清除或推迟，覆盖正常生产、已有单位、在舱或排队者。区分实际切层和外观位移 |
| 相关单位与操作入口 | 从施加者和接受者两端复查攻击、治疗、装载及其例外。手动、自动、AI、指挥卡和目标提示采用一致的资格条件；各有差异时记录原因。若改了目标类别，检查混编和反向指令 |
| 玩家快照与动作 | 只读取允许玩家看到的状态和事件。逐动作注明来源、播放部位和驱动顺序。局部瞄准或短停缓冲不得更改武器结算。记录重采样、暂停、变速、改令、切形态和退场时如何恢复姿势及释放部件 |
| 挂点与特效 | 标明坐标系、真实发出端和命中端、每一形态的高度、接触面与离体方向。对照规则事件次数与演出次数。治疗光束、光环、投影、血条、选圈各自跟随正确对象 |
| 选中状态 | 按[制作卡](units/template/Template.md#hud-wireframes)列明切换前后使用的生命线框、触发字段及复用条件。保持选中时也要能跟随升级或变形换图 |
| 交付 | 列出正常操作与拒绝或中断用例。按[记录表](units/template/Template.md#dynamic-review)区分源码、构建、专项调试与正常对局，制作人发起后再执行测试。发生规则变化时同步相关单位制作卡及适用的回归用例 |

<a id="hud-wireframes"></a>
### 2.3　单位图标与生命线框

按[制作流程 §1.9](Soldier-Production.md#hud-wireframes)出图。自研彩色图和灰度线框分别存入 `assets/units/<id>/<版本>/`，文件名标出造型版本、必要的形态后缀和原始尺寸。使用[离线工具](../tools/art/hud/portraits/README.md#life-wires)生成静态 PNG，运行时只取图和着色。

| 接入点 | 需要保持的行为 |
| --- | --- |
| [外观与资源映射](../src/presentation/hud/icons.ts) | 按模型键、编制和外观选择 `UnitArt`。彩色按钮取 `icon`，对战选中取 `wire`。原版沿用原图与 `wireframeKey` 的升级或变形线框。只登记生产图标不能覆盖选中窗 |
| [单选、多选、堆叠](../src/presentation/hud/inspector.ts) | `SelectionWireframe` 通过 `statusWireframe` 读取玩家可见的装备与形态。机枪兵按 `shielded` 或 `marine_shield`，死神按 `flying`，共用劫掠者编号的装备按 `podOpen` 是否存在及 `anvil` 区分。弹箱合拢时 `podOpen` 为 0，仍是啄木鸟 |
| [生命色](../src/presentation/health.ts)与[显示样式](../src/presentation/hud/style.css) | 生命比例大于 2/3 为绿，大于 1/3 且不高于 2/3 为黄，不高于 1/3 为红。多选逐个着色，同类堆叠取首名成员形态及合计生命占合计上限的比例。护盾另显，团队颜色不覆盖生命色 |
| [通讯窗](../src/presentation/hud/communications.ts) | 状态窗与通讯窗跟随同一主选对象。三维头像及应答沿用角色映射，旧训练场的专用图像与对战线框分开维护 |

## 3　造型、姿态和地面

人族步兵、机械和建筑的色卡、分区、贴图通道与战场材质处理见[人族工业材质标准](units/Human-Materials.md)。在制作卡分别记录源材质系数、顶点色含义和战场覆盖值，注明队色、遮蔽和自发光在哪一步生效。

1. **坐标。** 模拟 `(x,y)` 对应场景 `(x,地高,y)`。移动角色的 Y 轴旋转为 `π/2 − angle`。GLB 单位为米，+Y 向上，+Z 向前，脚底贴地，左右以角色自身为准。记录每个模型的尺度和量取起点。火蝠每米 13 战场单位，程序化载具直接使用战场单位。
2. **资源。** 建模源与图标源分目录。先提交战场低模、绑定数据与实际规则，再登记[清单](../src/units/firebat.spec.json)。检查脚本会扫描全部 `*.spec.json`，不用空文件占位。无主动能力可用空 `abilities`。清单只声明接口与预算，游戏属性仍从公共数据和规则读取。
3. **现有 GLB 格式。** 单根节点的 `extras` 记录档位、单位、轴向及队色通道。保留索引三角形、紧密排列的 `POSITION`、`NORMAL`、`COLOR_0`、`TEXCOORD_0`。嵌入底色、金属度与粗糙度、法线三张 PNG。底色按 sRGB 转换一次，数据贴图按线性处理。挂点名称唯一，`extras.fxDirection` 非零。默认按[医疗兵清单](../src/units/medic.spec.json)声明 `model.lodPolicy = "low-only"`，仅包含 `lods.Low`。制作人另行指定高模时登记完整双档，沿用双档契约。已有双档和未声明单档策略的清单继续校验两档，保留节点、动作、材质、队色、贴图与挂点的一致性。不同绑定格式另立契约与用例。
4. **预算。** 每个已交付档位记录面数上限、实际面数、网格、材质、贴图尺寸、动作秒数、绑定包围盒和容差。火蝠两档上限 150,000 / 16,000 面仅作样例。整局默认选择战场低模，`build.mjs` 继续拦截 `-High.glb` 并检查火蝠低模依赖。2026-12-18 制作人明确指定自有机枪兵使用 12 B2 单档基础模型与 SC2 原动作。普通构建按[机枪兵清单](../src/units/marine.spec.json)的 `runtime` 指向唯一自有 GLB 及原动作资产。旧 `model` 记录 11 版双档历史校验，B2 尚未完成减面和性能验收。
5. **视图。** 在 [ActorLayer](../src/presentation/stage/actors.mjs) 接入工厂的加载、创建与释放，避免新类型落到默认工业模型。`create(kind,team)` 返回 `root`、`update(entity,timeSeconds,windAt)`、`dispose()`，按需提供 `fall(event,start,style)` 和 `contactDecal = false`。工厂共享网格、图集和同色材质。每人独立骨架、动作时钟与特效，阵亡只改本实例。
6. **落地。** 舞台管理位置、坡度、投影与选圈。用 `stage/foot-contacts.mjs` 取当前姿态的鞋跟与鞋尖，或定义底盘。核对 `stage/environment/terrain/snow-contact.ts` 的 `soles`、移动朝向和 `snow-state.ts` 的步距、步宽或履带。地表只接收数值。脚印、碰撞、圆形阴影贴片和选中圈互相独立。
7. **时间。** 对局暂停时冻结动画和离体余效。持续特效从挂点脱离后在世界坐标中运动，按需读取舞台风场。中断和强制退出要清理绑定、循环声及残留。失去视野不能当成阵亡。重开时清理单位实例、残骸和瞬态效果，销毁舞台时由工厂释放共享资源。

**02D 外置动作与穿戴甲**　[劫掠者](../src/units/marauder.spec.json)以关节名适配活体、完整阵亡和撕裂骨架。保留劫掠者原轨全表校验，另对雷神 Walk 做同样的目标、时序和时长检查。自研步行使用雷神关节姿态，按原劫掠者骨长和实际行程重定向。甲壳检查覆盖索引范围、队色、双炮挂点、左右肩波纹和镜面分区。见[重建步骤](../tools/art/sc2_marauder/02/README.md)和[外置动作清单检查](../scripts/check-soldier.mjs)。

<a id="building-grounding"></a>
### 建筑摆放与地表接触过渡契约

制作人已确认，未来所有新建、高清化与迁移建筑均须遵守以下摆放与接地规则（美术分层详见[人族工业材质标准 · 建筑](units/Human-Materials.md#建筑)）：

1. **摆放朝向（Placement Facing）**
   - 建筑的碰撞/建造占地与三维模型摆放角解耦。建筑默认按 3/4 等轴斜角（如 `315°` 即绕 Y 轴 `-45°`，或按具体结构与接口定义的 `<Facing>`）摆放，同时展露入口主立面、侧墙与屋顶，禁止一律写死 `0°` 正对镜头。
   - 带附属挂件（如科技实验室、反应堆）或覆盖资源点（如气矿精炼厂/同化炉/萃取场）的建筑，其摆放角必须保证三维对接管与矿口烟囱严丝合缝；带独立炮塔的建筑（如行星要塞、防空塔）在旋转底座后须扣减底座朝向计算炮塔世界瞄准角。
   - 鼠标选址全息预览、未开工蓝图、施工脚手架、升降飞行态与独立死亡模型必须共用同一摆放角，切换状态时不得跳向。
2. **地表接触过渡（Ground-Contact Transition）**
   - **必须有轮廓匹配的接地过渡**：所有建筑与地表接触处必须提供贴合底座真实几何轮廓（起落支腿、坡道、八角/星形底座或生物基座）的接地过渡层；禁止直接硬切落地，禁止使用通用正圆黑饼（`contactDecal = false`），并须剔除模型内无贴图的折射/体积辅助圆盘。
   - **视觉与边界约束**：内圈做紧贴墙根/支腿的接触环境遮蔽（Contact AO），外圈做推进器灼痕、积尘或有机边缘的柔和羽化；贴图 UV 四边 Alpha 必须平滑衰减至 `0`，严禁在坐标白盒或自然地形上出现方形裁切边。
   - **起伏地形贴合与生命周期**：采用细分网格（如 `10×10`）配合 `depthWrite: false` 与 `polygonOffset`，在高低差地图（`storm`、`local`）通过 `fitGround` 逐顶点贴合 `groundHeightAt`；未开工蓝图隐藏，施工期随 `build` 进度渐显，建筑起飞（`flying`）时隐藏、降落时恢复，摧毁时随残骸周期淡出并在销毁时释放资源。参考实现见 [build_building_splats.py](../tools/sc2/build_building_splats.py) 与 [models/sc2/index.mjs](../src/presentation/models/sc2/index.mjs)。

### 实时扩展骨骼（可选试行）

采用[局部实时驱动](Soldier-Production.md#runtime-bones)时，在原动作采样和混合后计算子骨。保留父骨原变换、骨序、缩放与逆绑定，新增骨只影响声明的分件和过渡区。只读姿势与舞台提供的输入，沿用对局时钟，不能把表现修正写回移动、碰撞或命中规则。

同版角色可共享初始化得到的几何和权重，每个实例独立管理骨骼变换。明确暂停、拖帧、变速、动作中断、切到阵亡骨架和关闭扩展时的处理。足部改动另记地面参照、落点与脚印取点是否同步。普通构建保持同一套模型和原动作，使用同一帧的开关对照审阅。实现样例见[机枪兵前掌](../tools/art/marine/12/README.md#forefoot)。

## 4　交付与测试

日常维护先写用例，按[制作人发起测试的约定](../AGENTS.md)决定何时执行。每项新能力至少准备一条正常路径和一条拒绝或退出路径。交接分别写明构建结果、实际运行的测试、实机反馈与未验证项。

| 任务 | 处理方式 |
| --- | --- |
| 改卡或画方向图 | 只更新设计材料。源码包保留正式文档与卡片，方向图不进入运行时 |
| 更新试玩 | 根目录 `npm run build`。统一 [StarCraft3.html](../StarCraft3.html) 启动 `out/runtime/`。不复制 HTML，不改生成文件，不建立测试页 |
| 专项 | 按制作人指定范围执行。[兵种清单检查](../scripts/check-soldier.mjs)可接受单个清单路径。`npm run assets:firebat` 还会导出资产、烘焙和校验，普通构建不运行它 |
| 统一回归 | 接到指令的会话依次运行 `npm run smoke` 和 `npm run verify`。现有 CI 保持原触发。源码交接另用 `npm run pack:source` |
| 出现差异 | 留下复现步骤、日志、旧记录和预期变化。核对是否为本次需求造成，基线单独审查，禁止删用例、降阈值或吞掉错误 |

可复用的用例见 `tests/` 下的 `voice-delivery.test.mjs`、`unit-voice.test.mjs`、`medic-voice.test.mjs`、 `firebat.test.mjs`、`domain-firebat.test.mjs`、`standing-units.test.mjs`、`production-plan.test.mjs`、`hud-production.test.mjs`、`soldier-gates.test.mjs`、`vitals.test.mjs`、`unit-voice.test.mjs`、`gm-death.test.mjs`、`damage-feedback.test.mjs` 和 `environment-snow-geometry.test.mjs`。动作与整局操作分别参考 `tests/visual/` 和 `tests/*.browser.mjs`。这些文件提供示例，不会自动覆盖新兵种。

<a id="data-driven"></a>

## 5　原数据驱动管线与 `DeathType` 工程契约

除自研状态机兵种（如 [firebat.ts](../src/units/firebat.ts)）外，标准作战兵种走统一的**离线数据编译 + 20 Hz 确定性数据运行时 + Actor 声画驱动**管线：

| 层级 | 模块位置 | 工程契约 |
| --- | --- | --- |
| 离线数据编译 | [compile_sc2_gamedata.py](../tools/sc2/compile_sc2_gamedata.py) → [sc2-gamedata.generated.ts](../src/units/sc2-gamedata.generated.ts) | 解析 `Unit / Weapon / Effect / Abil / Behavior / Validator / Requirement / Upgrade / Actor / AttackActor` 闭包；`check-architecture.mjs` 的 `queries` 仅白名单开放只读查询函数 |
| 离线资产打包 | [build_actor_vfx_packs.py](../tools/sc2/build_actor_vfx_packs.py) → `src/presentation/sc2/packs/` | 转换主模型、各死因独立 `.glb`（含多模型变体 `_alt` 与 STC 动画帧裁剪）、CASC 粒子贴图图集、多变体 `.mp3` 音效池与中英双语台词/惨叫包，按需懒加载 |
| 20 Hz 数据内核 | [src/domain/sc2-data/](../src/domain/sc2-data/index.ts)（`state` / `team-catalog` / `physics` / `weapons` / `effects`） | 固定步长 `DT_REAL = 0.05s`、`SC2_FASTER = 1.4`（`DT_GAME = 0.07` 游戏秒）、`SC2_GRID_SCALE = 32`；严禁 `Math.random`，统一用 `deterministicUnitFloat(tick, actorId, seq)`；无循环依赖 |
| 混编子组排序 | [selection.ts](../src/application/selection.ts) 与 [actions.ts](../src/application/actions.ts) | 按 `CUnit.subgroupPriority` 稳定降序排列混编队伍（施法兵种 > 主力战斗兵 > 工程兵），防止混入农民时劫持指令卡，同时合并混编可用主动技能 |
| 表现与粒子运行时 | [models/sc2/index.mjs](../src/presentation/models/sc2/index.mjs) 与 [vfx-runtime.mjs](../src/presentation/sc2/vfx-runtime.mjs) | 此适配器使用 `WalkAnimMoveSpeed` 步频、55 ms 走射混合、待机错峰、`Fidget`、`Stand Ready`、`Attack Superior`、`Cover`、`Ref_Weapon`、兴奋剂起止特效和独立死亡模型。自有单位按各自的动作表确定时序与挂点 |

<a id="death-routing"></a>
### 5.1　`DeathType` 全链路裁决契约

自有模型、原数据模型和自研状态机都遵守本节。枚举及缺省映射以 [shared.ts](../src/domain/shared.ts) 为准。按[全死因制作流程](Soldier-Production.md#death-workflow)和[声画矩阵](Combat-Feedback.md#death-taxonomy)逐一登记 9 种战斗死亡与 4 种生命周期退场。模型可替换，模拟结论保持一致。

**从致死判定到画面**

1. 武器、技能和持续效果把伤害类别 `cause` 与具体 `deathType` 送入 [Actor.accumulateDamage](../src/domain/actor.ts)。扣除屏障吸收后，同一步累计伤害首次满足 `previous < hp + shields && damage >= hp + shields` 时锁定 `fatalCause` 和 `fatalDeathType`。后续过量伤害不改写。仅在未指定死因时按 `impact / fire / explosive` 映射到 `normal / fire / blast`。
2. [Sim.resolve](../src/domain/sim.ts) 处理计分、移除和建造状态。限时到期 `timeout` 和回收 `salvage` 不计敌方击杀，不发爆风。未完工建筑被击毁时按 `under_construction` 计击杀，从当时的施工阶段垮塌。取消建造等 `remove` 静默清理，不发阵亡事件、不留残骸。运输载员等联动损失独立核对，避免漏算或重复计分。
3. [World.emit](../src/domain/world.ts) 把裁决写入玩家可见事件。**`FX.type = blast` 表示确认损失，`FX.deathType = blast` 才指定爆炸死因。** 使用 `subject` 的编号、类型、朝向、装备及建造进度和事件队伍。目标离开视野、换外观或换模型时不触发死亡。
4. [ActorLayer](../src/presentation/stage/actors.mjs) 在同步活体前交接阵亡实例。同一目标同一步只播一次，阵亡优先于受击。以具体死因选动作，按[表面矩阵](../src/presentation/effects/responses.mjs)与外观决定残骸、特效和是否有爆风。GM 的人体爆裂和虫壳崩解只覆盖所选实例本次表现。

**资产、时间与回退**

- 分别查当前外观的本体轨道、独立模型及变体、分件绑定、粒子、音效与语音。开发期优先复用同源同死因片段与分件轨道，按实际结构区分倒地、断开和碎裂。自有外观的 `fire` 优先执行首帧焦化。沿用 `PLACEHOLDER_SC2` 时按[参考资产手册](Classic-Reference-Assets.md)记录来源、导出命令和替换范围。
- 先按模型、形态与死因筛选可用变体，再按单位编号等可复现条件选定本次播放项。变体包含独立文件和同文件内不同片段。按选中的变体记录起止、落点与音效时刻，不能把通用 `Normal` 回退当作命中了专属资源。未加载和不存在分别记录。
- 缺少专属资源时，依次考虑兼容的同源片段配合本作分件或局部驱动、共用材质与退场表现。写明具体替代、触发条件与仍缺的效果。缺片回退不可替代焦化、静默移除、禁播惨叫和计分语义。必需资源加载失败应报告具体资源，禁止静默改播普通倒地并标作专属已接入。
- [Casualty](../src/presentation/effects/casualty.mjs) 与模型约定谁持有主动作和附加效果。由受击时姿势交接，停止发射并处理在途余效，释放步行锁脚等约束。继承朝向、队色、建造进度和 `subject.shielded` 对应的 `Cover` 显隐，保留焦化等明确覆盖。按实际战场模型量触地点和撞地时间，换绑定、缩放或分件时重算。依对局时钟处理撞击、消隐、暂停及结算定格。
- 对齐音效与[角色语音](../src/presentation/voice/index.ts)。`silentkill` 优先用专属动作和消音闷响，禁止惨叫及爆风。生命周期退场不播人员惨叫，`remove` 全程静音。单个事件只触发一次对应声音，混编限制叠音。残骸不保留选圈、碰撞或视野，实例释放时清理独立材质、骨架、粒子及声音，避免污染存活同伴。

### 5.2　制作人发起退场验收时

按[制作卡](units/template/Template.md#death-coverage)记录实际构建、场景、单位外观、触发路径与证据。日常不自行执行。

| 范围 | 核对重点 |
| --- | --- |
| 规则与事件 | 屏障、护盾、同一步不同来源先后致死、持续伤害、未完工与取消、到期和回收。核对可见性、事件唯一性、击杀、人口、选择与胜负 |
| 主入口 GM | 逐项点可用按钮，核对单体与混编、暂停和非法目标，记录实际播放的变体与回退。无对应按钮时注明，材质预览单列 |
| 实际游戏 | 分别走武器或技能击杀、生命周期自然结束和主动操作。比较待机、移动、开火、施法中途、不同装备和外观，核对触地、阴影、断喷、声画、终局最后一击与重开释放 |
| 回归 | 对相关死因保留正常路径和拒绝、打断或清理路径。已有用例见第 4 节。改动触地或其他基线时记录前后差异和需求依据，单独审查 |

构建、静态证据、GM、实战、自动测试与制作人结论分栏记录。仅有调试路径的死因标明缺少实际来源，不能报作实战通过。
