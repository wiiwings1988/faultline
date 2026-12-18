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
│   ├── v19-foundry.ts              # 复用 `assets/hud/19/plate.png` 六套模具实时冲压铸铁框、按键、警示斜纹与战术光标
│   ├── v19-art.ts                  # 原创 V19 机库远景、战役立绘与阵营/胜利铸铁浮雕徽章（`assets/ui/v19/`）
│   ├── chrome.css                  # V19 铸铁九宫格机壳、Die-3 冲压机械键、八角磷光绿 CRT 屏与顶部液压导轨样式
│   ├── top-bar.ts                  # V19 顶部铸铁子页面导航栏组件（用于战役与对战大厅返回主页及切换）
│   └── guide-modal.ts              # 战地指挥手册铸铁 CRT 全局弹窗
└── pages/                          # 每个页面独立一套文件（控制器 + 视图 + 专属 CSS + 专属子模块）
    ├── main-menu/                  # 主菜单页（左上角水平中心对齐 Logo 与统一主菜单 + 右侧半透融合 2D 角色大卡按钮 + 全幅三维半岛交火）
    │   ├── index.ts                # MainMenuPage 控制器
    │   ├── view.ts                 # 主菜单 DOM 视图
    │   ├── style.css               # 主菜单专属样式
    │   └── scene/                  # 主菜单专属两军对垒背景场景（与局内 Stage 完全解耦）
    │       ├── scene-host.ts       # MainMenuSceneHost 双画布宿主与生命周期控制
    │       └── packs/
    │           └── faultline-03-diorama.js  # 原版 Firebat-Field-v2 / Environment-03 原生 WebGL2+2D FX 按需包
    ├── campaign/                   # 战役选择页（三座立式铸铁装甲舱 + 内嵌绿光 CRT 锁定屏）
    │   ├── index.ts
    │   ├── view.ts
    │   ├── data.ts
    │   └── style.css
    ├── versus-lobby/               # 对战选族与地图大厅页（中央无遮挡 3D 高模双英雄机库驻场 + 左侧阵营/启动柱 + 右侧八角磷光雷达台）
    │   ├── index.ts
    │   ├── view.ts
    │   ├── map-presets.ts
    │   ├── map-preview.ts          # 军用橄榄绿 CRT 磷光等高线雷达预览
    │   └── style.css
    └── battle-hud/                 # 局内战斗 HUD 页（托管 #hud 显隐与 V19 铸铁暂停/CRT 分格磷光战绩结算终端）
        ├── index.ts
        └── style.css
```

## 视觉母体与按需加载规则

1. **V19 重工铸铁母体统一**：局外主菜单、战役、对战大厅与局内暂停/战绩结算终端全部与局内指挥台共用 `assets/hud/19/plate.png` 六套铸铁模具、黑黄警示条与八角磷光绿 CRT 玻璃罩（零 `PLACEHOLDER_SC2` 临时 UI 贴图依赖）。
2. **按需加载与样式隔离**：`build.mjs` 自动扫描 `src/presentation/ui/pages/*/index.ts` 与 `src/presentation/ui/**/*.css` 生成按需模块清单（`LAZY`）；`UIManager` 切换页面时自动禁用非当前页面的样式表。
3. **三维背景与机库高模驻场**：主菜单半岛交火场景仅在 `main-menu` 挂载时运行；对战大厅的实时 3D 双英雄机库舞台（`src/presentation/stage/lobby-hangar.mjs` + `src/presentation/stage/lobby-hangar-deck.mjs`）共享 `Stage.renderer`，将《星际争霸 II》六套剧情高模（`sm_armoryviking` 维京双足陆战机甲 + `smx3_nova` 幽灵特工诺娃、`smx1_hydralisk` + `smx1_roach`、`smx2_zealot` + `smx2_fenix`，均标注 `PLACEHOLDER_SC2`，由 `tools/sc2/build_storymode_ui_packs.py` 离线转换并校准为项目重工旧化 PBR 材质与原厂待机动作循环）置于实体三维穿孔钢格栅旋转检修转盘与铸铁围栏甲板上，采用与远景峡谷龙门吊探照灯及熔炉方向一致的后上方逆光照明（向前投射软阴影）+ 体积峡谷烟雾，并通过与局内 `EnvironmentComposite` 同源的 `Environment-03.3 filmFrag` 深度合成管线（12-tap 线性深度 SSAO、潮湿拉丝钢甲板反射、克制高光泛光、金属接缝微反差与冷灰暗部抬升）统一影调；两侧铸铁操控柱对称收边，中央走廊零 UI 遮挡。
4. **主菜单随机天气与联动配乐**：每次打开或从战局返回 `main-menu` 时自动随机切换五种战场天气（可通过 `?menuWeather=clear|rain|snow|wind|sand` 锁定调试），由 `src/platform/bgm.ts` 按需加载与当前天气一一对应的单曲懒加载包（`bgm-clear`《拓荒星穹》、`bgm-rain`《雷霆战云》、`bgm-snow`《凛冬孤军》、`bgm-wind`《疾风铁骑》、`bgm-sand`《荒漠游骑》，标注 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2`）；手动切换天气或点击顶部磷光 CRT 的 `♪` 曲目键随机换天时自动平滑交叉淡化，进入对局（`battle`）时平滑淡出停播。
