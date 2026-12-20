# 断层前线 · 三维训练场 01

桌面 WebGL 2 单机即时战略。白盒使用 2560 × 1664 战场坐标，保留原版矿区布局、阻挡半径、采集距离与电脑进攻路线。目标是保护至少一座己方指挥中枢，摧毁敌方全部中枢。

**统一试玩入口**　用桌面浏览器打开项目根目录的 [StarCraft3.html](StarCraft3.html)。首次从源码运行或更新代码后，先执行 `npm run build`。根目录链接始终指向正式构建产物 `out/Faultline-Training-01.html`。正常打开默认进入开始画面（前厅）：可查看战役章节档案（当前剧情暂未开放）、进入自定义对战大厅选择种族（人类已开放，异虫与星灵暂未开放）与战场地图（内置三图或导入本地 `.scm/.scx/.json` 地图），或直接点击前厅 **快速测试** 一键进入默认训练矿区；进入单局后直接启动时钟开局。局内按 `H` 查看手册，按 `P` 或 `Esc` 打开战术暂停菜单（支持返回、重开、切换编制、投降结算及退回对战大厅或主菜单）；胜负决出或投降后进入战绩结算画面。带 `?direct=1` 或地图/环境查询参数可直达战场。旧版二维客户端已停用，根构建无二维回退。

**[单位展示](UnitShowcase.html)**　用 `npm run build:showcase` 构建。[12 B2 原画与模型](UnitShowcase.html?variant=b2&art=12#marine12)支持新旧小腿甲切换。[历史机枪兵 11](UnitShowcase.html?art=11#marine11) 可对照 S01 原画、切换[红蓝队色](UnitShowcase.html?team=red#marine11)，按 C [试放本地 SC2 动作](UnitShowcase.html#marine11-motion)，查看[左前侧](UnitShowcase.html?view=left#marine11)或[拆解左臂](UnitShowcase.html?part=split#marine11)。展示台保留 08、09、10、火蝠、铁卫·砧式与冕镰虫。[操作与接入](tools/showcase/README.md)

**[图生 3D 候选件](tools/art/generation/README.md)**　用 `npm run model:3d -- prepare` 离线准备送样图与参数。机枪兵 09 展示页可选择多个本地 GLB 对照。未配置凭据也能使用这两项功能。

**[机枪兵 12 B2](docs/units/marine/README.md)**　主工程的自有机枪兵随普通 `npm run build` 加载 B2 和四段 SC2 原版动作（`PLACEHOLDER_SC2`）。[风暴矿脊人族开局](StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&roster=custom&skin=custom)无需机枪兵专用参数。选「新做兵种优先」可从兵营训练或在 GM 投放。仍可手动切换全原版外观。历史装配请到[单位展示台](UnitShowcase.html?variant=b2&clip=walk#marine12-motion)对照。

## 地表与天气

在[断潮矿湾雪景](StarCraft3.html?map=coastal&scene=terrain&weather=snow&fog=0)点击“开始演练”，观察裸地逐渐积雪。在 GM 面板调 **雨雪沙量** 控制降雪速度与足迹回填，调到 0% 观察融雪。**积雪厚度** 设置厚度上限，默认 100%，范围 0%–150%。

[本地地图收藏](map/README.md) 中的 [Lost-Temple.scm](map/Lost-Temple.scm) 是旧工程所用的四起点原件副本。更多地图可按尺寸、起点数和解析状态筛选[地图索引](map/地图索引.csv)。

[打开地图演练](StarCraft3.html?map=storm&maps=1&weather=rain&fog=0)，点 **选择本地地图…**，直接选择 SCM、SCX 或项目 JSON。核对尺寸、出生点和资源数量后，点 **进入所选地图（新局）**。宽高各支持 64–256 格，2–8 个出生点由两队合控。文件只在本机读取，刷新页面后需要重新选择。格式和限制见[布局说明](docs/Training-Architecture.md#local-layout)。

从 **GM → 地图演练 → 风暴矿脊 · 四高台 → 进入所选地图（新局）** 进入新图。也可直接看[主矿雨景](StarCraft3.html?map=storm&scene=terrain&weather=rain&fog=0)或[全图](StarCraft3.html?map=storm&overview=1)。按 Enter 开局后，水流、风中旗帜与降水随对局时间推进。地图演练中的主矿、坡口、河湾、中路可切换观察位置。

根入口默认是训练白盒，右上只显示收起的 **GM** 按钮。打开后可在白盒/矿区风貌间切换，选择晴、雨、雪、沙尘与阵风，调整全局风力/风向、雨雪沙量和独立雷暴，分别显示天气特效、植被破旗及菌毯。点击关闭或按 Esc 收起，保留当前设置；切换不重开对局，暂停时也可使用。

白盒保持坐标参照；切到矿区可查看环境效果。天气显隐仅控制降水、沙尘与闪电，保留当前地表湿润/积雪状态。也可从同一个根入口直接打开[矿区雪地与菌毯](StarCraft3.html?scene=terrain&weather=snow&creep=1)。

同一个Three.js舞台负责相机、光照、阴影、探索历史及深度；表层配置只影响表现。可行走面保持Y=0，阻挡岩组服从原半径。实现、资源和验证入口见[环境组件说明](src/presentation/stage/environment/README.md)。整体美术与复杂交火的可读性仍待制作人验收。

海岸地图首版从同一入口的 GM → 展开地图演练 → **断潮矿湾** → **进入所选地图（新局）** 打开；也可直接打开[海岸总览](StarCraft3.html?map=coastal&overview=1)。四个基地位置沿用两队合控与原生产经济；海湾禁行、北路/主桥/南堤可走，巨兽/营地/泵站暂为场景标记。雨雪和常驻风共用现有环境组件，底图不预铺菌毯。首轮美术被否定后，已复用Environment-03.3原地貌/完整材质/水面/草旗及合成方法重做；可从同一根入口看[正常镜头雨景](StarCraft3.html?map=coastal&weather=rain&fog=0)。完整回归、冒烟及正常镜头晴雨雪沙复核通过；重做结果及真实限制见[地图记录](docs/maps/coastal-2v2-v01/README.md)，美术接受仍待制作人看样。

## 第一局

选中目标后，在右上角 **GM → 单位调试** 选择九种战斗死因或两项额外碎片演示。选用「新做兵种优先」，镜头对准己方可见空地，点「投放己方火蝠」可补一名[火蝠 07](docs/units/firebat/README.md#death-coverage)。多选会使整组选中目标在本局阵亡。初始待命时点击会直接开局。详见[死亡调试说明](docs/Combat-Feedback.md#gm)。

火蝠普通阵亡会先屈膝再倒地。用火蝠击杀敌人时，目标立即变成焦炭。单选一名士兵点「人体爆裂」，再选另一名点「虫壳崩解」，可以对比肢体、武器碎块与虫爪、甲片的落地表现。兵种接入和未实装项见[受击与阵亡表现矩阵](docs/Combat-Feedback.md)。

1. 默认已选三名火蝠。只选第一名，右键点到另外两人身后，可以观察绕行和站位。进入射程后会站定用左臂持续普攻，右键移向空地立即停火。按 Q 看各人喷射范围和编队缺口，左键点空地锁定平推方向。平推时可右键横移或后撤，S 停步，Q 提前收火。
2. F3 选采掘车，Q 后左键点中枢右下方的空地建供能塔。F4 选铸造厂，Q 生产铁卫，W 生产游隼，E 生产火蝠。游隼需要供能塔。右键设置集结点，X 撤销队列末项。
3. F2 选全部作战单位，A 后左键攻击移动。V 查看敌营出生点，空格返回中枢，J 定位最近受到袭击的位置。首波敌人接近基地约需 80 秒，Tab 可切换倍速。

| 操作 | 功能 |
| --- | --- |
| 单击、双击、框选 | 单个、同屏同类、区域选取。Shift 增选或追加命令，Alt 框选保留采掘车 |
| Ctrl 或 Command + 数字、数字、双按数字 | 存编队、选编队、定位编队 |
| F1 / F2 / F3 / F4 | 火蝠 / 全军 / 采掘车 / 铸造厂 |
| 采掘车 Q / W / E / R / G | 供能塔 / 铸造厂 / 哨戒塔 / 新中枢 / 指定辉晶矿 |
| A / M / S / D | 攻击移动 / 直接移动 / 停脚 / 坚守 |
| 滚轮、中键拖动、方向键、小地图 | 指针中心缩放、平移、跳转。小地图右键可以下令 |
| P / H / Esc | 暂停或继续 / 手册 / 取消目标或打开暂停 |

## 人族指挥台与生产调度

头顶分格血条和下方编队栏共用血量颜色。生命值高于三分之二时为绿色，降至三分之二时变黄，降至三分之一时变红。敌军血条两端另有红色标记。火蝠热量、建造和生产进度显示在血条下方。多条血条重叠时优先显示选中单位，再优先显示伤势较重的单位。

轻按 **B** 打开右侧调度面板，按 **1 / 2 / 3 / 4** 切换铸造厂、指挥中枢、供能塔和哨戒塔。点击兵种头像或按图标上的键可手动加造一名。按 **Esc** 或 **B** 收起，保留原部队。也可以按住 **B**，按 **1、E** 快速加造火蝠，松开 **B** 即可返回。选中具体建筑和指定建造位置会主动切换选择。

**第一次试自动补员**　训练开局按 B，把火蝠的目标从 3 加到 4，点亮右侧双箭头，再点「开启自动生产」。按 Esc 回战场，铸造厂仍会生产。F1 选全体火蝠，并在下方查看状态。标准开局没有初始火蝠，目标从 0 开始。

- 新局默认手动，目标取开局己方数量。调整目标不会开局，开启自动生产会开始对局。手动订单不改目标，也不受辉晶预留限制。点按 ± 每次调一名，按住连续调节，Shift 每次调五名。辉晶预留按 50 或 250 调节。
- 现役和全部队列都计入目标。自动补员只占空闲且完工的生产建筑，按原价扣费并占用人口，游隼仍需供能塔。双箭头标记优先项，同级轮流下单。暂停自动生产、降低目标和切换方案均保留已下订单。需要停产并退款时，先暂停自动生产，再用 X 撤销本页首座有订单建筑的末项。
- 「均衡编队」和「机械推进」是本版试用配比。切换后 7 个对局秒内可以撤回。保存会记录所有页的目标、优先项及预留，覆盖已有自定方案前需要确认。浏览器限制本地存储时仅在当前页面保留。重开会关闭自动生产，保留已保存的自定方案。
- 这里只调度已接入的铁卫、游隼、火蝠和采掘车。采掘车按全军总量管理。演练页中的分矿配额、气体、升本、空港及未上线兵种不参与本局。

## 地表接入

先读 [AGENTS.md](AGENTS.md)、[工程规范第 3.1 节](docs/Training-Architecture.md#environment) 和[地形与天气要求](docs/Faultline-Terrain-Weather.md)。环境组件放在 `src/presentation/stage/environment/`。保留坐标白盒，地表切换与开局编制独立。源码包带有 [Weather-02 说明](tmp/hud-sketch/operations2/README.md)，其中引用的历史网页、源码和审片材料在完整工作区内查阅。

保留[草地与裸土过渡放大样片](out/Grass-Soil-01.html)及[源码和参考](experiments/grass-soil-study/README.md)。风暴矿脊沿用了短叶造型和草土过渡方向，重新按主地图地貌分布植被。

## 开发和验证

[兵种语音](docs/Soldier-Production.md#voice-workflow)与动画、全死因适配同为必交项。`npm run build` 在更新主工程前按[语音契约](docs/Soldier-Engineering.md#voice-contract)核对中英文配音。漏报、引用失效或声明矛盾会阻止构建。确实缺少录音或不适用时，必须登记具体原因。事件与播放规则见[语音接入说明](src/presentation/voice/README.md)，实机试听由制作人发起。 构建后查看[语音交付报告](out/Voice-Coverage.md)，可按兵种定位双语声组、复用来源和缺口原因。

使用 Node.js 24。在干净副本内执行以下命令，首次获取依赖需要联网。整局可双击离线运行。移动工程时请一并保留根目录入口链接、`out/Faultline-Training-01.html` 和 `out/runtime/`。单独复制 HTML 无法启动。

```sh
npm ci
npm run build
```

日常修改、合入和交付按需构建，默认不自测、不开页验收、不录验收视频。交付时说明是否已测试。按[项目规则](AGENTS.md#测试由制作人发起)，制作人指定专项时只跑该项，明确发起统一测试时再运行以下命令。首次安装 Chromium 需要联网。

```sh
npx playwright install chromium
npm run smoke
npm run verify
```

- `npm run smoke` 的目标耗时是 30 秒内。它单独构建离线页，检查正常开局计时和战场画面，再用真实键鼠在默认白盒点选、移动、施放、生产、暂停、继续和重开。测试探针只读玩家视图、查询投影与推进原 Worker 时钟。
- 每次运行的步骤、耗时和画面保存在 `.work/smoke/run-*/`，不覆盖 `out/`。页面报错、资源失败、外部请求或断言失败都会返回非零退出码。先看 `smoke.log` 中的失败步骤，页面仍可用时查看 `failure.png`。构建或浏览器启动失败时只有日志。
- `npm run verify` 执行完整回归。GitHub Actions 在推送、合并请求和人工触发时先跑冒烟，再跑完整回归，并在 `training-checks` 中保留冒烟日志与截图。冒烟中的亮度和对比度只能发现黑屏、纯色等异常，视觉品质另验。
- `npm run check` 检查严格 TypeScript、跨层引用、循环、模拟环境依赖和两档资产。`npm test` 运行逻辑、旧版行为、应用与门禁的无界面测试。
- `npm run build` 根据导入关系生成独立 JS、样式和模拟 Worker，只写入改变的文件。分工和接线见[并行与离线构建](docs/Training-Architecture.md#offline)。`npm run browser` 运行原页面键鼠回归，`npm run browser:environment`检查双开局场景/天气切换、雪迹、暂停、资源复用与加载失败回退。`npm run check:rig` 验证几何共享、步态、四段动作和挂点。
- `npm run browser:coastal`从根目录验证海岸新局、真实三路行军、拒水建造、原生产/采矿、环境切换和返回训练场。验收记录保存在 `.work/coastal-01/`。
- `npm run browser:gm`从根目录入口验证默认白盒与收起面板、GM开关/Esc、风向与真实组显隐、同局/暂停/键盘隔离以及受保护源码；已纳入统一`verify`。
- `npm run browser:hud` 在构建后验证战斗与生产面板、五档窗口、快捷键、手动下单、预设、自动补员和重开，截图保存在 `.work/hud19/`。该项已包含在 `npm run verify`。
- `npm run assets:firebat` 从模型和图标源文件重新生成两档 GLB 与头像、技能图标，会更新对应版本目录。日常构建不需重烘。换标见[人族阵营标志](assets/README.md#人族阵营标志)。
- `node scripts/hud-film.mjs` 通过实际按键和鼠标在构建好的页面上录制人族调度操作，输出 `out/Faultline-Training-HUD-19.mp4`。需要 FFmpeg。无声，生产段以两倍对局步速播放。
- `node scripts/film.mjs` 需要 FFmpeg，录制 12.95 秒无声的操作剪辑，含采集、建造、加速生产、跳至电脑进攻和锁向移动。只驱动按键、鼠标和模拟时钟。
- `npm run pack:source` 需要 Git 和 zip，在临时目录建立无远程仓库的可移植快照，核对工程、兵种、设计卡与地形资料。不会提交当前工作目录或把本机依赖、个人配置、旧实验打包。CI 在 `npm run verify` 后执行此检查。

## 新增兵种

人族设计先读[第四文明与高维接触](docs/Faultline-Civ04-03.md)、[人族篇 04 · 谁还有资格出港](docs/Faultline-Human-04.md)和[人族兵种大盘 04](docs/Human-Roster-04.md)。[一页总览](docs/Human-Roster-04.png)分列出厂配置、科技换装和志愿接入。大盘是评议稿，具体生产与技能仍以当前工程为准。

[死神 01X 多形态制作卡样板](docs/units/sc2_reaper/README.md#field-card)展示了如何把[四层动画](docs/Soldier-Production.md#animation-principles)和[五项制作要求](docs/Soldier-Production.md#dynamic-workflow)落到同一张卡，区分已确认设计、试装规则和实机结论。

从[单位制作流程](docs/Soldier-Production.md)和[设定集模板](docs/units/template/Template.md)开始。每个单位先定信息、属性、多视图和关键部件关系，确认后按需分件制作、试装，默认直接做战场低模。完整高模仅在制作人针对该单位另行通知时制作。接入时看[兵种开发规范](docs/Soldier-Engineering.md)、[训练场架构](docs/Training-Architecture.md)和[资产入库](assets/README.md)。

[机枪兵设定集草案](docs/units/marine/README.md)示范建模前资料与退回问题的记录。整局机枪兵仍为 GM 样兵，尚未加入可生产阵容。[火蝠 07](docs/units/firebat/README.md)保留为工程接入样本。人族步兵、机械和建筑的配色、旧化、贴图及审阅见[人族工业材质标准](docs/units/Human-Materials.md)。

## 已验范围

标准开局仅有原始部队，训练开局额外提供三名火蝠。当前挂机败局 3,035 步、经营胜局 2,798 步，已固化为两个公开帧摘要。火蝠每名 100 辉晶、8 秒、2 人口是起测参数。白盒中的机械单位与建筑是首轮集成模型，火蝠使用已交付低模。地表、天气、植被和菌毯已接为独立表现组件，不改变单位属性；英雄与联机未接入。大兵力性能、浏览器矩阵和正式数值平衡仍需实测。

## 许可与二创协议

本项目奉行 **「禁止任何商业用途、欢迎非商业二创、必须标记出处」** 的分层授权规则，完整权利边界与二创署名模板见 [NOTICE](NOTICE)：

- **自研引擎、模拟逻辑与工具源码**（`src/`、`scripts/`、`tools/`、`tests/`、[build.mjs](build.mjs)，不含占位数据包）：采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**。允许个人研究与非商业修改、分发二创版本，须保留 [NOTICE](NOTICE) 中的 `Required Notice:` 原项目出处，严禁任何形式商用。
- **自有原创美术、三维模型、地形天气与世界观文档**（`assets/` 自有目录与 `docs/`）：采用 **[CC BY-NC-SA 4.0](LICENSE-ASSETS.md)**（署名-非商业性使用-相同方式共享 4.0 国际许可协议）。二创请显著标明原作者 `wiiwings1988` 与原仓库地址 `https://github.com/wiiwings1988/faultline`，并说明修改情况，不得冒充官方发布或用于商业变现。
- **开发期临时占位与第三方组件隔离**：仓库内标记 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2` 的早期开发临时占位目录（`assets/placeholder-sc1/`、`assets/placeholder-sc2/`、`src/presentation/sc2/packs/`）**排除在开源与二创授权之外**，相关经典商标与原始参考资产权利归 Blizzard Entertainment, Inc. 所有，仅作非商业开发期兼容对照并将按计划全量替换为自有原创资产；运行时依赖 Three.js 遵循 [MIT 协议](assets/THREE-LICENSE.txt)。

<!-- LOCAL REFERENCES -->

[一、二代参考与临时占位资产手册](docs/Classic-Reference-Assets.md)　本机 [`参考/`](参考/README.md) 归档 1 代（1.16.1）与 2 代（3.1.4）全量单位数值总表 `catalog.json`、透明 PNG 图标/序列帧、中英语音音效及 CASC 按需提取工具，仅作开发对照与临时 Placeholder。

[火蝠动作和射程实录](out/Firebat-Weight.mp4)　同一白盒路线对照着地、停步、单臂普攻和双臂平推，片中单列半速回看。

## 地形、材质与天气开发入口

当前要求、已确认决定、技术栈、品质基线与验证状态见 [地形与天气要求](docs/Faultline-Terrain-Weather.md)，后续相关工作先读 [AGENTS.md](AGENTS.md)。实时效果以 [Weather-02](out/Faultline-Weather-02.html) 及其 [源码说明](tmp/hud-sketch/operations2/README.md) 为基线；旧二维原型只在本机归档。三维训练场与天气演练有独立验收边界。

本轮候选效果可直接看 [Environment-03.5 单兵试爆网页](out/Faultline-Environment-03.html) 或 [18 秒雨雪试爆短片](out/Faultline-Soldier-Gust-01.mp4)；[03.3 的 60 秒天气总览](out/Faultline-Environment-03.mp4)保留。复现与验收边界见 [实现说明](experiments/environment-03/README.md)。完整战场包含主沙墙、暴风雨雪、独立雷暴、全局风与有限爆炸气流；单兵观察是视觉布置，机动及正式死亡规则尚未接入。

## 独立样本与历史审阅入口

[火蝠 07 三维战斗试玩](out/Firebat-07-Play.html) · [12.8 秒实机画面剪辑](out/Firebat-07-Play.mp4) · [模型与源码包](out/Firebat-07-Kit.zip)

三人小队守三波虫群。Q 后左键锁定共同朝向，右键移动，再按 Q 提前收火。空格开始或暂停。此入口使用独立的三维遭遇战，未接入基地生产或联机。

旧样本的[复现步骤](experiments/firebat-play/README.md)只适用于该版本。当前规则与工程以文首训练场为准。

## 人族单位造型

[医疗兵 01C](docs/units/medic/README.md)是单档战场低模样例。[主工程自定义人族](StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&medic=1)首次开局尝试投放一名，常规对局由兵营按 Y 训练。右键友军指定治疗，[展示台](UnitShowcase.html?clip=spell#medic)可看队色、动作和九类阵亡。

[SCV 01B 履带式维修机](docs/units/sc2_scv/README.md)已接入人族「新做兵种优先」的[主工程](StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom)。右臂矿钻、左钳抱矿、背部低工具箱。可从[展示台](UnitShowcase.html?level=low&clip=mineral#scv)查看高低模、动作和队色。保留原版 SC2 外观与旧训练场的采掘车。

[火蝠 07 肩徽居中版](out/Firebat-Field-v2.html) 沿用上一版的机位与队形。可对照[肩徽调整前后](out/Firebat-Field-v2-Placement.jpg)，查看[战场短片](out/Firebat-Field-v2.mp4)，或取用[两档模型与源码](out/Firebat-Field-v2-Kit.zip)。

[火蝠 07 战场高低模对照](out/Firebat-Field.html) 可按 A / B 同帧切换，也可直接看[实战与近景](out/Firebat-Field-Compare.jpg)、[新肩徽](out/Firebat-Field-Emblem.jpg)或 [12 秒视频](out/Firebat-Field.mp4)。沿用环境 03.2 的三维演练，建模、测量与复现入口见[独立说明](experiments/firebat-field/README.md)。

[火蝠 07 V3 交互版](out/Firebat-07-v3.html) 与 [同机位对比](out/Firebat-07-v3-Compare.jpg) 用于查看左肩铸铁浮雕、材质和阴影。按 6 看肩甲，按 C 切换轮廓。独立模型、特效和重建方法见 [源码说明](experiments/firebat07-v3/README.md)，未替换对局或天气演练里的单位。


## 单一底表材质看样

[海岸裸土·大幅独立预览](out/Coastal-Soil-01.html)：单一母材质，整幅唯一分布与浅凹凸，可切全幅/近看、斜光/柔光并调凹凸。当前仅构建，未测；不接主工程。[实现说明](experiments/coastal-soil-study/README.md)。
