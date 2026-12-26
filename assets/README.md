# 资产入库与版本

从[单位设定集与制作卡](../docs/units/template/Template.md)追溯设计版本。多视图、部件图与审阅材料放在 `docs/units/<id>/`，随源码包交接。原始外部参考单独留档。制作人确认结构后默认直接制作战场低模，高模只按单独通知制作，具体格式见[兵种开发规范](../docs/Soldier-Engineering.md)。战场只加载正式运行资源。

模型和图集按 `assets/units/<id>/<两位版本号>/` 放置，源文件在 `tools/art/<id>/<两位版本号>/`。一件资产只有一个正式资源目录。复审改版另开版本，检查清单和运行时导入必须指向同一版本。不要加载个人路径、符号链接、网络地址或旧演练页。版本化 GLB 与图集随源码保存。

死神 01N 动作基于 [01M 单档战场资产](units/sc2_reaper/01/Reaper-01M-Field.glb)，默认外观由[制作清单](../src/units/reaper.spec.json)和[表现工厂](../src/presentation/models/reaper/index.mjs)对应。展示台保留完整试装模型，局内 GM 另用[空中动作压缩包](units/sc2_reaper/01/Reaper-01M-Air.bin)，仅用于调试。地面原轨标为 `PLACEHOLDER_SC2`。见[制作卡](../docs/units/sc2_reaper/README.md)和[重建说明](../tools/art/sc2_reaper/01/README.md#motion-01n)。

地表及环境运行资源放在 `assets/environment/<id>/<两位版本号>/`，重建脚本与源文件放在 `tools/art/environment/`。随版本记录来源、尺度、贴图用途和重建命令。地表组件不直接引用兵种资产。接入方式见[工程规范第 3.1 节](../docs/Training-Architecture.md#environment)。

三族共用[天气提示音](environment/weather-alert/01/README.md)。[原天气副官录音](weather-advisor/01/README.md)保留供追溯，已停播。

兵种录音按 `units/<id>/<两位版本号>/voice/zh-CN/` 存放，每句一个文件。事件、触发时机和导入示例见[兵种语音接入](../src/presentation/voice/README.md)。

人族步兵、机械和建筑的色卡、材质参数、遮蔽和队色接入方式见[人族工业材质标准](../docs/units/Human-Materials.md)，以火蝠 07 战场低模为参照。

## 人族阵营标志

[共用配置](../src/presentation/human-crest.mjs)的 `activeId` 同时控制 HUD 标题、火蝠胸徽和机枪兵 12 B2 左肩徽的导出。只登记原版 `classic`，平面草案保留在设计卡。兵种肩章、编号和队色独立维护。

定稿后在 `profiles` 登记两种画法。`hud` 为 24×24 的 SVG 路径，`plates` 为以挂点为原点、Y 轴向上的实心多边形列表，镂空用分片留出。模型负责比例、角度、厚度和贴合。

在已登记版本之间切换只改 `activeId`。胸徽已合入模型，切换后依次执行 `npm run assets:firebat` 和 `npm run build`，让模型、图集和 HUD 同步更新。机枪兵肩徽按下节顺序重建并更新两个入口。普通构建不重写已入库模型。

当前[人族装甲分色](../docs/units/Human-Materials.md#role-paint)以各自版本原有的材质分区为准。火蝠 07 仅换右肩、背罐骨白面，单独更新现有高低模运行 `node tools/art/firebat/07/model/paint.mjs --write`。全量导出在减面后应用同一方案，避免影响减面选点。刷新火蝠头像、图集和技能图标用 `node tools/art/firebat/07/icons/render.mjs`。使用本机安装的 Chrome 时可加环境变量 `FIREBAT_ICON_BROWSER=chrome`。四个单位同框图通过 `blender --factory-startup --background --python-exit-code 1 --python tools/art/human/lineup.py` 重建。

## 医疗兵 01C · 单档战场低模

[战场低模](units/medic/01/Medic-01C-Low.glb)、[退场数据](units/medic/01/Medic-01C-Death.json)和 [HUD 头像](units/medic/01/portrait.png)由[同一份模型源](../tools/art/medic/01/README.md)导出。按[单档清单](../src/units/medic.spec.json)执行几何、材质和动作检查。早期 Base 仅留作试装历史。两入口使用同一低模，动作参考标注 `PLACEHOLDER_SC2`。来源和替换范围见[制作卡](../docs/units/medic/README.md)。

## 机枪兵 12 B2 · 主工程默认

[整局与大厅](../StarCraft3.html)的自有机枪兵使用 [B2 网格](units/marine/12/Marine-12-B2.glb)和 [SC2 身体动作](units/marine/12/Marine-12-B2-Motion.json)，随普通 `npm run build` 打包。模型和动作数据由[运行清单](../src/units/marine.spec.json)的 `runtime` 标明。现阶段为单档基础模型。动作仍标注 `PLACEHOLDER_SC2`，参考库仅在重新导出动作或模型时使用，见[重建说明](../tools/art/marine/12/README.md#地图看样)。

## 机枪兵 11 · S01 装配与队色

[整身高模](units/marine/11/Marine-11-High.glb)保留三个左臂分件，并提供[原位总成](units/marine/11/Marine-11-Arm.glb)以及 [L1](units/marine/11/Marine-11-L1.glb)、[L2](units/marine/11/Marine-11-L2.glb)、[L3](units/marine/11/Marine-11-L3.glb) 单件。使用 `npm run assets:marine11` 导出，再以 `npm run build:showcase` 更新[展示台](../UnitShowcase.html?part=split#marine11)。详见[建模说明](../tools/art/marine/11/README.md)。

历史 [11 战场低模](units/marine/11/Marine-11-Field-Low.glb)及[战场高模](units/marine/11/Marine-11-Field-High.glb)仍可在整身高模导出后用 `npm run assets:marine11:field` 生成。原有双档校验仍保留，主工程不加载这两份 GLB。

## 机枪兵 10 · 静态造型

[Marine-10-High.glb](units/marine/10/Marine-10-High.glb) 仅用于[同屏看样](../UnitShowcase.html?art=10#marine10)。执行 `npm run assets:marine10` 从 Python 曲面源导出，再用 `npm run build:showcase` 刷新展示。单一高模不进入整局。依赖与离线出图见[制作说明](../tools/art/marine/10/README.md)。

## 机枪兵 09 · 展示样兵

[高模](units/marine/09/Marine-09-High.glb)与[低模](units/marine/09/Marine-09-Low.glb)均为带标准蒙皮和内嵌动画的独立 GLB。重建、关节权重和动作来源见[建模说明](../tools/art/marine/09/README.md)。当前只接入[单位展示](../UnitShowcase.html#marine09)，整局资产和预算见 11。

## 机枪兵 08

[制作卡](../docs/units/marine/README.md)保留 08 的历史接入记录。从根目录执行 `npm run assets:marine` 由同一套模型源生成高低模和两队 HUD 头像。导出器将独立关节的颜色、表面参数与三张贴图装入 GLB。08 两档供旧版展示使用，旧训练场的通讯头像沿用 08，自研机枪兵小图使用 12 B2。玻璃与实心装甲分开渲染，面罩、肩甲、盾板和背包共同变色。

用 `node tools/art/marine/08/studio/field.mjs` 输出低模待机图，追加 `--aim` 输出举枪俯视图。两张静帧留在制作卡目录。普通构建使用已经导出的资产。

## SCV 01B 履带式维修机

模型版本目录为 [units/sc2_scv/01](units/sc2_scv/01)。[清单](../src/units/scv.spec.json)登记模型短名 `scv` 和原有单位 `sc2_scv` 的对应关系。普通构建使用战场低模、独立飞散数据与 76 × 76 彩色小图，训练场状态图另保留 384 × 384 透明头像。展示台还包含高模及装配方向图。源工程、临时动作引用与替换方法见[重建说明](../tools/art/sc2_scv/01/README.md)。

| 文件 | 角色 |
| --- | --- |
| `SCV-01-High.glb` | 展示用，132,593 个三角面 |
| `SCV-01-Low.glb` | 整局用，18,711 个三角面，十个重定向片段和独立双履带运动 |
| `SCV-01-Blast.json` | 从本地 `PLACEHOLDER_SC2` 的 `scv_death.glb` 提取的三组分件轨迹 |
| `SCV-01B-Icon-Full-02-76.png` | 履带式 SCV 的生产、编组等彩色图标 |
| `SCV-01B-Wire-96.png` | 对战单选、多选和堆叠卡的灰度线框，由[战场模型离线绘制](../tools/art/sc2_scv/01/wire.mjs) |
| `portrait.png` | 旧训练场状态图 |

## 火蝠 07 与工业单位

| 路径 | 用途 |
| --- | --- |
| `units/firebat/07/Firebat-07-High.glb` | 造型与动作审阅，140,195 个三角面，不随网页加载 |
| `units/firebat/07/Firebat-07-Low.glb` | 战场版，15,821 个三角面，四段动画，四个挂点 |
| `units/firebat/07/Firebat-07-Motion.json` | 整局和展示台共用的临时 `PLACEHOLDER_SC2` 火蝠骨架、绑定矩阵和 Stand、Walk、Attack、Death、Death Silentkill 原轨道，另含 07 两套接地数据及 SC2 酸蚀动作的手臂方向 |
| `units/firebat/07/Firebat-07-Blast.json` | 火蝠三段爆炸轨迹及 07 的 13 组装甲分件归属，按战场低模顶点顺序索引 |
| `units/firebat/07/Firebat-07-Sever.json` | 掠夺者的劈斩分离动作、07 的部件和断管连接 |
| `units/firebat/07/leg-parts.json` | 按低模顶点顺序记录骨盆和左右腿甲所属的刚性部件，供运行时骨骼绑定 |
| `units/firebat/07/portrait.webp` | 204 帧头像，三种队色，每色 68 帧，当前整局使用蓝、红队 |
| `units/firebat/07/portrait.png`、`push.png` | 方形肖像和技能图标 |
| `../src/units/firebat.spec.json` | 坐标、预算、动作、挂点、队色与规则导出的检查依据 |
| `../src/presentation/models/firebat/` | GLB 合批、骨架、普通行走与实时前掌、技能定向步态、体积效果和资源释放 |
| `../src/presentation/models/industrial/` | 采掘车、铁卫、游隼、中枢、铸造厂、供能塔、哨戒塔和矿石的程序化几何与材质。当前八类直接在浏览器创建，无单独 GLB |

`npm run assets:firebat` 由模型源工程导出高低模，在 Chromium 烘焙头像和技能图标，最后运行清单校验。导出低模时一并重建 `leg-parts.json`。若仅需从已入库的低模和原始腿甲部件重新生成映射，在根目录执行 `node tools/art/firebat/07/model/leg-parts.mjs`。普通构建只读入库资源。批量改造前先保留旧版。在相同镜头、队色、部队密度和动作帧下比较轮廓、磨损、反光和技能遮挡。碰撞半径与地图坐标只取模拟数据，禁止由网格包围盒反推。

当前火蝠使用项目定稿的居中焰翼肩章与双臂重甲版本。模型和贴图来自项目自有建模代码与纹理生成工具。动作来源为工作区的 `assets/placeholder-sc2/terran/models/`。临时数据统一标注 `PLACEHOLDER_SC2`，只导出轨道与适配数据。更换战场低模、绑定或动作源后，从根目录重建下列三份数据，再运行 `npm run build`。普通构建只读已入库数据。详见[火蝠制作卡](../docs/units/firebat/README.md#death-coverage)。

- `node tools/art/firebat/08/field-motion.mjs --write` 从 `firebat.glb` 提取本体动作并计算 07 触地与喷具避让，从 `marine_death_acid.glb` 提取酸蚀上肢反应。
- `node tools/art/firebat/08/blast-motion.mjs --write` 从 `firebat_death.glb` 提取三组爆炸分件轨迹。
- `node tools/art/firebat/08/sever-motion.mjs --write` 从 `marauder_death_eviscerate.glb` 映射劈斩后的装甲运动。

Three.js 许可见同目录 `THREE-LICENSE.txt`。新增外部资源时一并保存可追溯来源和许可。

## 人族全身缩略图 02

2026-12-24，制作人确认 76 × 76 透明 PNG。[HUD](../src/presentation/hud/icons.ts)统一读取 `assets/units/<id>/<版本>/*-Icon-Full-02-76.png`。自研外观在生产、队列、载员、编组和结算显示彩色全身图。对战单选、多选和堆叠卡使用[独立灰度线框](../tools/art/hud/portraits/README.md#life-wires)并按生命比例着色。原版外观保留原图标和线框。三维通讯头像不变。

自研编制固定使用啄木鸟 04A 和幽灵 01A。原版编制配自研外观使用劫掠者 02D 和幽灵 01A。铁卫 03 只对应历史装备，原版编制配原版外观使用原有二代按钮。其余兵种跟随实际外观。执行 `node tools/art/hud/portraits/icons-76.mjs --extras` 可从运行资产和本地参考库导出离线对照。

## 人族 HUD 19 与前厅铸铁界面

`hud/19/plate.png` 是 v19 的金属面板图集，`captain.jpg` 与 `clips.json` 提供通讯员动作帧和分段，`icons/` 提供指令和兵种图标。火蝠头像和技能图继续取自 `units/firebat/07/`。主工程 `src/presentation/hud/` 内的铸件、侧壁、扫描显示与通讯模块，以及 `src/presentation/ui/` 的局外前厅、战役舱、对战大厅和战后 CRT 战绩结算终端共同复用 `hud/19/plate.png` 冲压模具；`ui/v19/` 存放配套的原创断层机库远景（`hangar-backdrop.webp`）、三部曲暗调舱内立绘与铸铁浮雕徽章。`npm run build` 将它们内嵌进整局离线页。原型和早期对照图仅供审阅。

## 环境资源

主工程地表、菌毯材质和离线源工程已按[环境目录说明](environment/README.md)入库。运行时由统一Three.js舞台装配，不读取旧HTML或实验目录，不变更单位资产版本。

## 高清特效序列帧 01 / 02 与三维锐利战斗微特效

- `vfx/flipbooks/01/` 存放全量重制的 **70 张**自有原创高清特效序列帧（单格基准 `256 × 256` 像素，`VP8L -exact` 无宏块 `.webp`），覆盖爆炸浓烟、星灵/高能等离子与电弧、烈焰火星余烬、生物血液与异虫强酸、以及三族三维实体 PBR 装甲/晶矿/虫壳残片五大类。清单与重建命令见[序列帧烘焙说明 01](../tools/art/vfx/01/README.md)。
- `vfx/flipbooks/02/` 存放由 `Blender 5.2 Mantaflow` 真实 Navier-Stokes 气体燃烧流体 + `176³` OpenVDB 小波湍流解算烘焙的 **4 张 `512 × 512/格`**（`8×4` 共 32 帧，`4096 × 2048` `.webp`，原生 60Hz 零双帧叠影）大尺度主爆轰母板（`explosiona1_orange`、`fireboom1`、`blueboom1`、`plasmaburn_blue_orange1`），经 `src/presentation/effects/packs/flipbooks-*-01.ts` 懒加载分包接入整局，并与 `crisp-combat-vfx.mjs`（三维地形二段跳 HDR 火星 + `fwidth` 1.5px 刀锋马赫激波环）及 `battle-lights.mjs`（8 槽位零重编译实时战场动态点光源池）协同驱动默认训练场与三族战场。详见[流体爆轰与微特效说明 02](../tools/art/vfx/02/README.md)。
