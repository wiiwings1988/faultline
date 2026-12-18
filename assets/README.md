# 资产入库与版本

从[单位设定集与制作卡](../docs/units/template/Template.md)追溯设计版本。多视图、部件图与审阅材料放在 `docs/units/<id>/`，随源码包交接。原始外部参考单独留档。制作人确认造型后再按图建立高低模，具体格式见[兵种开发规范](../docs/Soldier-Engineering.md)。战场只加载正式运行资源。

模型和图集按 `assets/units/<id>/<两位版本号>/` 放置，源文件在 `tools/art/<id>/<两位版本号>/`。一件资产只有一个正式资源目录。复审改版另开版本，检查清单和运行时导入必须指向同一版本。不要加载个人路径、符号链接、网络地址或旧演练页。版本化 GLB 与图集随源码保存。

地表及环境运行资源放在 `assets/environment/<id>/<两位版本号>/`，重建脚本与源文件放在 `tools/art/environment/`。随版本记录来源、尺度、贴图用途和重建命令。地表组件不直接引用兵种资产。接入方式见[工程规范第 3.1 节](../docs/Training-Architecture.md#environment)。

兵种录音按 `units/<id>/<两位版本号>/voice/zh-CN/` 存放，每句一个文件。事件、触发时机和导入示例见[兵种语音接入](../src/presentation/voice/README.md)。

## 人族阵营标志

[共用配置](../src/presentation/human-crest.mjs)的 `activeId` 同时控制 HUD 标题、火蝠胸徽和机枪兵 11 左肩徽的导出。只登记原版 `classic`，平面草案保留在设计卡。兵种肩章、编号和队色独立维护。

定稿后在 `profiles` 登记两种画法。`hud` 为 24×24 的 SVG 路径，`plates` 为以挂点为原点、Y 轴向上的实心多边形列表，镂空用分片留出。模型负责比例、角度、厚度和贴合。

在已登记版本之间切换只改 `activeId`。胸徽已合入模型，切换后依次执行 `npm run assets:firebat` 和 `npm run build`，让模型、图集和 HUD 同步更新。机枪兵肩徽按下节顺序重建并更新两个入口。普通构建不重写已入库模型。

## 机枪兵 11 · S01 装配与队色

[整身高模](units/marine/11/Marine-11-High.glb)保留三个左臂分件，并提供[原位总成](units/marine/11/Marine-11-Arm.glb)以及 [L1](units/marine/11/Marine-11-L1.glb)、[L2](units/marine/11/Marine-11-L2.glb)、[L3](units/marine/11/Marine-11-L3.glb) 单件。使用 `npm run assets:marine11` 导出，再以 `npm run build:showcase` 更新[展示台](../UnitShowcase.html?part=split#marine11)。详见[建模说明](../tools/art/marine/11/README.md)。

整局和前厅读取 [11 战场低模](units/marine/11/Marine-11-Field-Low.glb)。在整身高模导出后运行 `npm run assets:marine11:field`，生成同骨架、同贴图的[战场高模](units/marine/11/Marine-11-Field-High.glb)和低模。再运行 `npm run build`。见[当期预算](../src/units/marine.spec.json)。展示用原版动作不进入战场资产。

## 机枪兵 10 · 静态造型

[Marine-10-High.glb](units/marine/10/Marine-10-High.glb) 仅用于[同屏看样](../UnitShowcase.html?art=10#marine10)。执行 `npm run assets:marine10` 从 Python 曲面源导出，再用 `npm run build:showcase` 刷新展示。单一高模不进入整局。依赖与离线出图见[制作说明](../tools/art/marine/10/README.md)。

## 机枪兵 09 · 展示样兵

[高模](units/marine/09/Marine-09-High.glb)与[低模](units/marine/09/Marine-09-Low.glb)均为带标准蒙皮和内嵌动画的独立 GLB。重建、关节权重和动作来源见[建模说明](../tools/art/marine/09/README.md)。当前只接入[单位展示](../UnitShowcase.html#marine09)，整局资产和预算见 11。

## 机枪兵 08

[制作卡](../docs/units/marine/README.md)保留 08 的历史接入记录。从根目录执行 `npm run assets:marine` 由同一套模型源生成高低模和两队 HUD 头像。导出器将独立关节的颜色、表面参数与三张贴图装入 GLB。08 两档供旧版展示使用，HUD 图标和通讯头像仍沿用 08。玻璃与实心装甲分开渲染，面罩、肩甲、盾板和背包共同变色。

用 `node tools/art/marine/08/studio/field.mjs` 输出低模待机图，追加 `--aim` 输出举枪俯视图。两张静帧留在制作卡目录。普通构建使用已经导出的资产。

## 火蝠 07 与工业单位

| 路径 | 用途 |
| --- | --- |
| `units/firebat/07/Firebat-07-High.glb` | 造型与动作审阅，140,195 个三角面，不随网页加载 |
| `units/firebat/07/Firebat-07-Low.glb` | 战场版，15,821 个三角面，四段动画，四个挂点 |
| `units/firebat/07/leg-parts.json` | 按低模顶点顺序记录骨盆和左右腿甲所属的刚性部件，供运行时骨骼绑定 |
| `units/firebat/07/portrait.webp` | 204 帧头像，三种队色，每色 68 帧，当前整局使用蓝、红队 |
| `units/firebat/07/portrait.png`、`push.png` | 方形肖像和技能图标 |
| `../src/units/firebat.spec.json` | 坐标、预算、动作、挂点、队色与规则导出的检查依据 |
| `../src/presentation/models/firebat/` | GLB 合批、骨架、按位移行走、体积效果和资源释放 |
| `../src/presentation/models/industrial/` | 采掘车、铁卫、游隼、中枢、铸造厂、供能塔、哨戒塔和矿石的程序化几何与材质。当前八类直接在浏览器创建，无单独 GLB |

`npm run assets:firebat` 由模型源工程导出高低模，在 Chromium 烘焙头像和技能图标，最后运行清单校验。导出低模时一并重建 `leg-parts.json`。若仅需从已入库的低模和原始腿甲部件重新生成映射，在根目录执行 `node tools/art/firebat/07/model/leg-parts.mjs`。普通构建只读入库资源。批量改造前先保留旧版。在相同镜头、队色、部队密度和动作帧下比较轮廓、磨损、反光和技能遮挡。碰撞半径与地图坐标只取模拟数据，禁止由网格包围盒反推。

当前火蝠使用项目定稿的居中焰翼肩章与双臂重甲版本。资产来源为项目自有建模代码、几何和纹理生成工具。Three.js 许可见同目录 `THREE-LICENSE.txt`。新增外部资源时一并保存可追溯来源和许可。

## 人族 HUD 19

`hud/19/plate.png` 是 v19 的金属面板图集，`captain.jpg` 与 `clips.json` 提供通讯员动作帧和分段，`icons/` 提供指令和兵种图标。火蝠头像和技能图继续取自 `units/firebat/07/`。主工程 `src/presentation/hud/` 内的铸件、侧壁、扫描显示与通讯模块直接使用入库资源。`npm run build` 将它们内嵌进整局离线页。原型和早期对照图仅供审阅。

## 环境资源

主工程地表、菌毯材质和离线源工程已按[环境目录说明](environment/README.md)入库。运行时由统一Three.js舞台装配，不读取旧HTML或实验目录，不变更单位资产版本。
