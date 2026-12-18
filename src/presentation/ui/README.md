# `src/presentation/ui/` — UIManager 与分页面 UI 框架

统一试玩入口仍为根目录 `StarCraft3.html`（`src/index.html` → `src/main.ts`），所有局外与局内页面由 **`UIManager`** 统一注册、按需加载与调度生命周期，兼容无服务器 `file://` 双击离线直开。

## 目录结构

```text
src/presentation/ui/
├── index.ts                        # UI 系统公开导出
├── types.ts                        # UIPage / UIPageDescriptor / UIPageContext / UIServices 类型契约
├── registry.ts                     # 页面注册表（main-menu / campaign / versus / battle）
├── ui-manager.ts                   # UIManager 核心（按需加载页面 JS + 独立 CSS、挂载/卸载互斥、全局导航与弹窗）
├── shared/                         # 跨页面复用组件与公共皮肤原语
│   ├── chrome.css                  # Battle.net 九宫格面板、EndCap 多态切角按钮、顶部导航栏与手册弹窗样式
│   ├── top-bar.ts                  # 顶部主导航栏组件（支持各页面注入专属工具按钮槽）
│   └── guide-modal.ts              # 指挥手册全局弹窗
└── pages/                          # 每个页面独立一套文件（控制器 + 视图 + 专属 CSS + 专属子模块）
    ├── main-menu/                  # 主菜单页（独立承载并管理两军对垒背景场景）
    │   ├── index.ts                # MainMenuPage 控制器
    │   ├── view.ts                 # 主菜单 DOM 视图
    │   ├── style.css               # 主菜单专属样式
    │   └── scene/                  # 主菜单专属两军对垒背景场景（与局内 Stage 完全解耦）
    │       ├── scene-host.ts       # MainMenuSceneHost 双画布宿主与生命周期控制
    │       └── packs/
    │           └── faultline-03-diorama.js  # 原版 Firebat-Field-v2 / Environment-03 原生 WebGL2+2D FX 按需包
    ├── campaign/                   # 战役选择页
    │   ├── index.ts
    │   ├── view.ts
    │   ├── data.ts
    │   └── style.css
    ├── versus-lobby/               # 对战选族与地图大厅页
    │   ├── index.ts
    │   ├── view.ts
    │   ├── map-presets.ts
    │   ├── map-preview.ts
    │   └── style.css
    └── battle-hud/                 # 局内战斗 HUD 页（托管 #hud 显隐与暂停/双页签战绩结算样式）
        ├── index.ts
        └── style.css
```

## 页面生命周期与按需加载规则

1. **按需加载**：`build.mjs` 自动扫描 `src/presentation/ui/pages/*/index.ts` 与 `src/presentation/ui/**/*.css` 生成按需模块清单（`LAZY`），公共核心模块自动外部化复用、零重复打包。只有调用 `await uiManager.open(pageId)` 时才加载目标页面的 JS 与 CSS。
2. **样式隔离**：`UIManager` 记录各页面关联的 `<link rel="stylesheet">`，切换页面时自动禁用非当前页面的专属样式表，避免跨页样式污染。
3. **主菜单场景归口**：主菜单的两军对垒三维背景（代码、按需渲染核与二进制资产 `assets/ui/main-menu/scene/`）全部归口在 `pages/main-menu/scene/`，由 `MainMenuPage` 在 `mount` 时挂载、`tick` 时驱动、`unmount` 离开主菜单时立即暂停并隐藏（零后台 GPU 开销），局内 `Stage` 不再包含任何主菜单背景逻辑。
