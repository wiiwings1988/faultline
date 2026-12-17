# 断层前线 · 天气与菌毯 02

本文记录 Weather-02 的已有实现与复现方法。2026-12-16 起，当前地形/天气要求、制作人新决定、品质底线与后续实现状态统一维护在 [地形与天气要求](../../../docs/Faultline-Terrain-Weather.md)；施工前同时阅读项目根 [AGENTS.md](../../../AGENTS.md)。新讨论的连续厚菌毯、落雪逐渐化开及天气机动差异，不能自动视为本版已经实现。

直接打开项目 `out` 目录的 `Faultline-Weather-02.html`，推荐桌面浏览器、WebGL 2 和键鼠。单页包含原有三维模型、材质、菌毯图集和程序，无需联网。打开后步兵先自动行军一段。按 **1** 选步兵，在空地右键，按住 Shift 可连续安排转向。战场上方的天气和菌毯按钮在宽屏显示，键盘始终可以操作这两个功能。打开生产面板时先按 Esc 返回战场。

| 操作 | 观察要点 |
| --- | --- |
| L | 在雪地、雷雨、沙暴、阵风间轮换。离开雪地会清空旧压痕。 |
| N | 切断菌源，再按一次让菌丝从当前边缘回生。菌毯从右侧生长。 |
| I | 隐藏或恢复血条和选中标记。 |
| G | 把镜头移回初始位置。 |
| B | 切到兼容的二维地图或回到三维战场。天气与菌毯需三维模式。 |

## 本版范围

本页沿用 V19 的对战与操作演练，旧版保留。天气与菌毯先用于画面验证，对战规则没有加入移动速度、侦察、视野、伤害或生产加成。换天气和切断菌源只改变渲染，暂停时积雪、风和菌毯都停止。兵种展厅的新增兵种独立于这张演练地图。

- `air.js` 让细雪在世界空间下落，近处大雪团贴近镜头。雪量有两段叠加的周期。`tracks.js` 沿每条移动路径按固定距离取样，并对雪量做时间积分。爪痕、脚印、车辙和重型机甲足印的填平阈值依次增加。重复经过会在相同地面再次压出沟槽。
- `powder.js` 在 1152 × 512 高度纹理里计算沟底、两侧鼓包、压实程度和接触阴影。`powder.vert` 和 `powder.frag` 负责积雪表面位移与受光。
- `shore.js` 构建芦苇、穗头、旗杆与撕裂旗布。`shore.vert` 用同一阵风驱动草尖和旗尾，日光阴影随变形更新。河边草密、矿区干草稀。
- `sand.glsl` 处理贴地细沙。`sand-fog.frag` 根据深度重建视线，在 14 层三维尘雾里累计消光和透光，给单位轮廓保留对比。沙墙以同一方向反复扫过战场。
- `bio-field.mjs` 生成枝状菌丝网络，`bio-bake.mjs` 把生长顺序、脉络和表面细节写入行压缩图集。`bio.vert`、`bio.frag` 和 `bio-gpu.js` 负责贴合地形、脉动、光照与退化。菌丝只在高地可行走部分蔓延。
- `lib` 存放该演练需要的 V19 模拟、造型和坐标函数。渲染演练取用 V19 原有单位和键位。对战单位由演练脚本控制，镜头和起始队形可以与宣传图不同。

## 从源码重建单页

保留目录层级。构建入口在 `tmp/hud-sketch/operations2`，项目根目录的 `out` 下应有输入文件 `Faultline-Command-v19.html`。在构建入口执行以下命令。用 Node.js 24 测试。构建 HTML 只需要 Node.js。下列测试还需 npm 依赖。

```sh
node weather.mjs
npm install
npm test
```

`npm test` 检查内嵌资源、三种更新频率的足迹、沟槽横截面、不同积雪量下的回填、岸草和旗布网格、粒子时间一致性，以及菌毯生长边界。若只需试玩单页，无需执行任何构建和安装步骤。

## 可选的原生 OpenGL 检查与静帧输出

macOS 上需要 Xcode Command Line Tools 的 clang++、OpenGL 框架、Node.js 头文件，以及上面的 npm 依赖。若 Node.js 的安装前缀下没有 `include/node/node_api.h`，可设置 `NODE_INCLUDE_DIR` 指向头文件所在目录。字体使用系统自带的 Hiragino Sans GB 和 Avenir Next。

```sh
npm run native
npm run controls
node test/play.mjs 1440 900 1
npm run stills
```

- `native` 将本地 N-API 渲染适配层编译至 `work/gl.node`，把 WebGL 2 着色器语法映射为桌面 OpenGL 4.1，检查编译和链接。发行 HTML 不依赖这个模块。
- `controls` 在 Node 模拟页面中运行相机、编队、快捷键、生产与菌毯启停测试。此项跳过重复 GPU 绘制。`test/play.mjs` 故意模拟没有 WebGL 2 的浏览器来测试二维回退，控制台会报告缺少 WebGL 2。
- `stills` 重建 HTML，使用本机离屏渲染生成四张 1600 × 900 战斗帧、天气拼图与两组时序图。测试机使用 Apple 软件渲染器，出图可能需要数十分钟。静帧使用固定角度、近景取景和为展示编排的出场位置，抗锯齿与浏览器实际输出可能不同。离屏渲染结果不能用于推算浏览器帧率。
- 单独重绘可用 `node battle.mjs sand 1600 work/Sirocco.jpg`。四张静帧齐全后，`node contact.mjs` 输出天气拼图。`node snow-sequence.mjs` 单独渲染雪面恢复过程。`node bio-plate.mjs` 和 `node bio-layout.mjs` 依次输出菌毯对照图。

## 可选的 Chromium 实测

安装 Playwright 并准备它的 Chromium 浏览器后，可在本目录运行以下命令。若项目已有 Playwright，环境变量 `PLAYWRIGHT_MODULE` 可指定其 `index.mjs` 的绝对路径。测试使用独立的无界面 Chromium 进程和 SwiftShader，输出浏览器截图到 `work`，按 L 走完四种天气再返回雪地，按 N 断源和恢复，检查上下文、页面异常和 GL 错误。测试环境为 Playwright 1.64.1。

```sh
npm install --no-save playwright
npx playwright install chromium
node test/browser.mjs
```
