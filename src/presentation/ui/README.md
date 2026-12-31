# `src/presentation/ui/` — UIManager 与 V19 铸铁分页面 UI 框架

统一试玩入口仍为根目录 `StarCraft3.html`（`src/index.html` → `src/main.ts`），所有局外与局内页面由 **`UIManager`** 统一注册、按需加载与调度生命周期，兼容无服务器 `file://` 双击离线直开。

## 目录结构

```text
src/presentation/ui/
├── index.ts                        # UI 系统公开导出
├── types.ts                        # UIPage / UIPageDescriptor / UIPageContext / UIServices 类型契约
├── registry.ts                     # 页面注册表（main-menu / campaign / versus / battle）
├── ui-manager.ts                   # UIManager 核心（按需加载页面 JS + 独立 CSS、挂载/卸载互斥、全局导航与弹窗）
├── shared/                         # 跨页面复用 V19 重工铸铁模具与公共原语
│   ├── cursors.ts                  # 三族与大厅专属 1x/2x 高清硬件光标（普通指针/按下点击指针、可点击种族手爪/按下握拳、八向滚屏箭头，由 `tools/ui/build_hd_cursors.py` 烘焙至 `assets/ui/v19/cursors-hd-atlas.png`）
│   ├── v19-foundry.ts              # 按需载入 `terran-plate.ts` 实时冲压铸铁框、按键与警示斜纹，并在首屏揭示后异步挂载与同步种族高清战术光标
│   ├── v19-menu-art.ts             # 主菜单首屏轻量专属立绘子集（Logo + 4 张模式卡，约 135 KB WebP），与大厅/战役/加载巨幅底板解耦
│   ├── v19-art.ts                  # 原创 V19 机库远景、战役立绘、加载底图与阵营/胜利铸铁浮雕徽章（`assets/ui/v19/`）
│   ├── chrome.css                  # V19 铸铁九宫格机壳、Die-3 冲压机械键、八角磷光绿 CRT 屏与顶部液压导轨样式
│   ├── top-bar.ts                  # 战役与对战子页面共用顶部导航导轨（主页 / 战役 / 对战）与图形
│   └── guide-modal.ts              # 战地指挥手册铸铁 CRT 全局弹窗
└── pages/                          # 每个页面独立一套文件（控制器 + 视图 + 专属 CSS + 专属子模块）
    ├── main-menu/                  # 主菜单页（左上角水平中心对齐 Logo 与统一主菜单 + 右侧半透融合 2D 角色大卡按钮 + 全幅三维半岛交火）
    │   ├── index.ts                # MainMenuPage 控制器
    │   ├── view.ts                 # 主菜单 DOM 视图
    │   ├── style.css               # 主菜单专属样式
    │   └── scene/                  # 主菜单专属两军对垒背景场景（与局内 Stage 完全解耦）
    │       ├── scene-host.ts       # MainMenuSceneHost 双画布宿主与完整预载一次性揭示（幕后一次备齐地形、主基地、7 处晶矿、4 台采矿工程车、2 座侧翼地堡及全部参战兵种模型与高清贴图后同帧揭示，杜绝逐件蹦出；揭示首帧 T=0 无战斗部队，虫族先从右坡冲下 1 秒后人族从基地紧急出兵并在移动中迎头接战）
    │       └── packs/
    │           └── faultline-03-diorama.js  # Environment-03.3（`Faultline-Environment-03.html` 03.3 暴风与沙墙基线）半岛地形/暴风级五态天气（疾雨幕与分叉闪电、暴雪与三维悬浮雪粉带、狂风猎旗压草、横贯世界空间主沙墙及爆震扬尘壳，统一逆峡谷 164° 强风联动火蝠双肩 `Plume + VentTrail` 散热蒸汽）/立体菌毯（`land-source.webp` + 四象限全亮度 `bio-luma4.webp` 紧凑包）+ 展示主基地 `makeBase` + 右侧上坡入口 + 单上下文线性 HDR 与底表像素深度 2048² 实时平行光阴影桥接包（由 tools/ui/build_main_menu_scene.mjs 生成，配合后台 Web Worker 20 Hz 真实领域模拟 src/domain/menu-defense.ts、轻量特效微包 vfx-menu-battle、三路主菜单战场音效/统一英文人声总线 src/platform/menu-battle-audio.ts 与 presentation/stage/main-menu-defense.js，在 1.0× 正常战场尺度下呈现完整采矿基地开局→虫族先攻 1 秒→人族紧急出兵迎头推进至中央三排阵线持续交火）
    ├── campaign/                   # 战役选择 02，三族舱门、实时近景和任务简报
    │   ├── index.ts
    │   ├── controller.mjs          # 输入、选族、纯画面、简报与页面时钟
    │   ├── scene/                  # 舱门、三维近景、飞船编队与环境动效
    │   ├── sound.mjs              # 开合音效，服从全局静音
    │   ├── view.ts
    │   ├── data.ts
    │   └── style.css
    ├── versus-lobby/               # 05 三族指挥空间、常驻地图与右侧席位
    │   ├── index.ts
    │   ├── view.ts
    │   ├── map-presets.ts
    │   ├── map-browser.ts          # 地图档案库与地图包
    │   ├── map-console.mjs         # 常驻雷达、放大预览与拖动
    │   ├── tactical.mjs            # 地形等高线、资源与起点预排
    │   ├── lineup.ts, seats.ts     # 本地名单和席位编辑
    │   ├── hangar-view.ts          # 局外视口与旋转
    │   ├── foundry.mjs             # 大厅局部三族铸件
    │   └── style.css
    └── battle-hud/                 # 局内战斗 HUD 页（托管 #hud 显隐与 V19 铸铁暂停/CRT 分格磷光战绩结算终端）
        ├── index.ts
        └── style.css
```

## 战役选择 02

从根入口主菜单进入「战役模式」，顶栏保持「主页、战役、对战」统一导航。点击舱门、左右箭头键或横滑切换三族。H 收起界面，点击画面或再按 H 返回。Esc 依次退出纯画面、简报和战役页。选择写入 `campaignRace`，不改变对战阵营。「开始战役」目前只进入任务简报。任务取材于灰潮大桥的三方故事，未接入关卡或存档。

页面复用 V19 图集、徽记、顶栏样式和 UIManager 的帧循环。三张背景绘景在 `assets/ui/campaign/02/`。战役保留机枪兵、刺蛇和高阶圣堂武士三套近景骨骼及原有动作。以 `presentation/sc2/packs/portrait-*.js` 按需载入[材质包](../../../assets/placeholder-sc2/campaign-surfaces/)，五架运输机共用一套带高清机身贴图的模型。这四套模型均为制作人指定的本地开发占位素材，标记为 `PLACEHOLDER_SC2`，公开发行前需替换。退出时取消页面监听并释放三维场景。载入三维资源失败时显示提示并退回项目立绘。

[近景材质](pages/campaign/scene/portrait-pbr.mjs)与大厅共用[环境贴图读取逻辑](../models/portrait-optics.mjs)，采用同样的高光映射与冷暖分色。人族和神族沿用装甲细纹，分别使用日落和圣城的环境反射。人族分开处理皮肤、眼睛和装甲，神族只让原有发光纹路脉动。[刺蛇](pages/campaign/scene/hydra-skin.mjs)保留日食背景，使用[大厅母巢的环境反射](../../../tools/art/lobby-optics/README.md)，区分甲壳、牙齿和软组织的湿润程度。角色在透明画布内完成调色，保持原有前后景遮挡。重建见[贴图和角色包](../../../tools/art/campaign-surfaces/README.md)、[近场遮蔽](../../../tools/art/campaign-light/README.md)及[环境反射](../../../tools/art/campaign-optics/README.md)。

2026-12-22 制作人认可独立样片后接入，并依据截图将机枪兵在画面中的尺寸缩至约 75%，移向右下，朝画面左侧多转约 28°。刺蛇参考高阶圣堂武士的构图，等比放大约 36% 并移向右下，突出眼睛和口器。宽屏裁切为下颚张开留出空间。高阶圣堂武士沿用样片构图。前台随浏览器帧循环刷新，隐藏时暂停。转场按原像素密度缓存分段门叶和光边，旧画面留帧，单次只实时绘制一个种族。空闲时分帧准备其余角色的贴图和材质。

## 对战大厅 05

制作人选定 05 样片。根入口进入「对战」后，左侧选择自己的种族，中间查看地图，右侧选择 1V1 至 4V4。顶栏可切换主页、战役、对战、联机或打开设置。「双单位机库」可以查看原来的六个驻场单位。按 1、2、3 换族，H 进入纯画面，G 打开地图库，M 切换声音，F 全屏。Esc 优先退出当前编辑、预演或大图。

「新增玩家」在本机填写名称、选择种族。优先使用空位或预留席，必要时扩至下一档人数，每方最多四席。切回小队时暂存额外席位。各档分别记录地图，点位不足时优先从已就绪的布局里匹配。手工导入的文件由玩家决定是否替换。点击地图可放大、缩放及拖动。档案库保留分类、搜索、点位筛选、扩展包下载与 SCM、SCX、JSON 导入。

**人族编制。** 选中人类后，在左侧种族栏上方选择「SC2 经典人族」或「原创新人类」。右侧点「自己」也能选，两处同步。默认使用原创新人类，浏览器允许存储时记住本人的选择。点任一电脑席位的文字可单独设置，首位敌方电脑的种族图标仍可快速换族。随机种族可以预选抽到人类时采用的编制。批量设置默认保留各自选择。

**单机开局。** 1V1 至 4V4 可与电脑开战，双方均可混用两种编制。具名玩家只用于本地排阵和出战预演，名称不会发出邀请。预演难度和起点编号不会写入模拟。单机「重开本局」和「再战一局」沿用上次开战的席位与编制。

**多人联机。** 从顶栏「联机」或对战页「联机大厅」进入房间。自己的席位设置和个人快捷选择同步，房主另外可以设置电脑。其他真人各自决定自己的种族和编制。见[联机说明](../../../docs/Multiplayer-Guide.md)。

[三族指挥空间](../stage/command-room/index.mjs)沿用机库与战场交接的渲染器，按实际展示区域计算投影。展示角色使用 SC2 剧情版吉姆·雷诺 `sm_raynormarine`、刀锋女王凯瑞甘 `smx1_kerrigan` 和大主教阿塔尼斯 `smx2_artanis`，背景见[大厅绘景](../../../assets/ui/versus/05/)。人族整备舱向外敞开，能看到远处的炮击、拦截火线和烟柱。临时模型与动作沿用 `PLACEHOLDER_SC2` 标记。大厅展示与实际参战编制、战役头像和双单位机库独立。

2026-12-29 人族出战页采用制作人确认的[雷诺军械库坐姿](../../../tools/art/lobby-raynor/README.md)。按制作人截图设置默认侧向取景，雷诺稍转头看向玩家，右腿屈膝收回，小腿接近竖直，右脚平踩矮箱，步枪横在膝前。[香烟与烟雾](../stage/command-room/raynor-smoke.mjs)跟随嘴角和呼吸，吸气时烟头变亮。烟头冒出一缕缓慢升起的细烟。2026-12-30 增加舱外交火与动力甲六处间歇漏电，雷诺的吸烟节奏不变。选族和 H 纯画面中，拖动可绕雷诺环视整座基地，远近箱组、甲板和舱外炮火都随观察角度变化。保留[旧大厅火蝠](../../../tools/art/lobby-firebat/README.md)和战场火蝠。主线构建通过，未做实机及性能验收。

2026-12-22 三族直接显示待机姿势。换族仅保留 180 毫秒画面淡化和短提示音，移除出生动作、重播按钮和快捷键。点选当前种族可以复位拖动。人族使用机库景深并按空间位置压暗远景、地台和两侧装置，地图和席位保持原亮度。

2026-12-29 制作人指定虫族出战展示改用[凯瑞甘](../stage/command-room/kerrigan.mjs)，以高清全图和表情手部特写对齐。05 重做[面部与唇齿](../stage/command-room/kerrigan-face.mjs)，左右拖动时相机绕整个场景移动，松手回正。近处的[前伸骨刺和黏液](../stage/command-room/kerrigan-talons.mjs)跟随骨翼，后方[虫群](../stage/command-room/kerrigan-swarm.mjs)使用战场跳虫、刺蛇和飞龙模型与待机动作。仅远方云天和火光使用天空绘景。按 H 查看完整构图。重建、历史稿和 Chrome 画面对照见[大厅凯瑞甘](../../../tools/art/lobby-kerrigan/README.md)。双单位机库仍显示刺蛇与蟑螂。下方 12 月 22 日采样对应换角前版本。

2026-12-29 制作人选定[阿塔尼斯看样 01](../../../tools/art/lobby-artanis/README.md)作为星灵出战画面依据。[实时角色](../stage/command-room/artanis.mjs)保持低机位和单膝撑地姿势，胸肩呼吸、发辫和左臂刃随骨骼运动。[艾尔战场](../stage/command-room/aiur.mjs)保留分层流云、放电、尘雾与余烬，另接入[三层实体景物](../stage/command-room/aiur-ruins.mjs)，包括断裂雕像、发光水晶、倒塌石柱、残旗、航母残骸和凤凰战机编队。拖动时围绕阿塔尼斯旋转查看整片战场，松手回正。按 H 查看完整构图。原狂热者仍保留在双单位机库和战场。

大厅使用[预制的三族控件](../../../tools/art/lobby-skins/README.md)和[预制地板贴图](../../../tools/art/lobby-deck/README.md)，保留等比边框与固定底纹。进入后按实际灯光、投影与材质设置[分帧准备程序和大贴图](../stage/command-room/prewarm.mjs)。五秒内连续换族复用一张转场画面，尺寸变化或离开页面时释放。对战页仍预取对局资源包，重型战场装配和 HUD 制作留给主菜单和正式开局加载。

2026-12-22 制作人授权在根入口专项复测这两页。M4 Pro 本机 Chrome 的 1080p 和 1440×900 双倍像素采样中，两页静置绘制均约 60 帧。首次进入仍需加载，测试未覆盖开局等待、实战或其他设备。

## 主菜单、暂停面板与 GM 的画质选项

三个入口共用 [quality.ts](../quality.ts) 的 `GRAPHICS_PRESETS` 和 `QUALITY_PROFILES`。根入口支持 `?quality=auto`、`low`、`medium`、`high`、`ultra`、`cinematic`。有效的启动参数只覆盖本次启动的预设和微调。玩家主动选档时保存选择并清空原微调，自动切档保留微调且不改存储。主菜单与暂停面板沿用超出设备推荐档位时的确认及超时回退。

自动模式优先使用实际战场渲染器报告的 GPU。主菜单的 WebGL 探测不能锁定战场后端。按实时帧间隔每秒统计平均耗时与超过 23 毫秒的帧占比，目标 60 FPS。连续四个窗口承压才降低一档，降档后冷却 15 秒。战场稳定十个窗口可逐级恢复，支持的高性能设备可从高试升极高。试升失败时收紧上限。菜单样本不用于升档，电影仅手动启用。实现参数及模拟帧序列用例见[画质专项](../../../tests/graphics-quality.test.mjs)，实际机型性能由主入口专项另验。

## 视觉母体与按需加载规则

1. **V19 重工铸铁母体统一**：局外主菜单、战役、对战大厅与局内暂停/战绩结算终端全部与局内指挥台共用 `assets/hud/19/plate.png` 六套铸铁模具、黑黄警示条与八角磷光绿 CRT 玻璃罩（零 `PLACEHOLDER_SC2` 临时 UI 贴图依赖）。
2. **按需加载与样式隔离**：`build.mjs` 自动扫描 `src/presentation/ui/pages/*/index.ts` 与 `src/presentation/ui/**/*.css` 生成按需模块清单（`LAZY`）；`UIManager` 切换页面时自动禁用非当前页面的样式表。
3. **三维背景与机库高模驻场**：主菜单半岛交火场景仅在 `main-menu` 挂载时运行；对战大厅中可切换的原版 3D 双英雄机库舞台（`src/presentation/stage/lobby-hangar.mjs` + `src/presentation/stage/lobby-hangar-deck.mjs`）共享 `Stage.renderer`，将《星际争霸 II》六套剧情高模（`sm_armoryviking` 维京双足陆战机甲 + `smx3_nova` 幽灵特工诺娃、`smx1_hydralisk` + `smx1_roach`、`smx2_zealot` + `smx2_fenix`，均标注 `PLACEHOLDER_SC2`，由 `tools/sc2/build_storymode_ui_packs.py` 离线转换并校准为项目重工旧化 PBR 材质与原厂待机动作循环）置于实体三维穿孔钢格栅旋转检修转盘与铸铁围栏甲板上，采用与远景峡谷龙门吊探照灯及熔炉方向一致的后上方逆光照明（向前投射软阴影）+ 体积峡谷烟雾，并通过与局内 `EnvironmentComposite` 同源的 `Environment-03.3 filmFrag` 深度合成管线（12-tap 线性深度 SSAO、潮湿拉丝钢甲板反射、克制高光泛光、金属接缝微反差与冷灰暗部抬升）统一影调；两侧铸铁操控柱对称收边，中央走廊零 UI 遮挡。
4. **主菜单默认暴风雨雪与手动换天配乐**：每次打开或从战局返回 `main-menu` 时，默认仅在暴风级 `rain`（雷雨）与 `snow`（降雪）两档重天象间自动轮换（`wind` 阵风、`sand` 沙尘与 `clear` 晴天不自动出现，仅在主菜单面板手动点击切换，亦可通过 `?menuWeather=clear|rain|snow|wind|sand` 锁定调试），由 `src/platform/bgm.ts` 按需加载与当前天气一一对应的单曲懒加载包（`bgm-clear`《拓荒星穹》、`bgm-rain`《雷霆战云》、`bgm-snow`《凛冬孤军》、`bgm-wind`《疾风铁骑》、`bgm-sand`《荒漠游骑》，标注 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2`）；手动切换天气或点击顶部磷光 CRT 的 `♪` 曲目键换曲时自动平滑交叉淡化，进入对局（`battle`）时平滑淡出停播。
