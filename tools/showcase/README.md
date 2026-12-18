# 单位展示

从仓库根目录运行 `npm run build:showcase`，双击 [UnitShowcase.html](../../UnitShowcase.html)。默认展示 A3 机枪兵。可在地址尾部加 `#marine`、`#anvil`、`#crown` 或 `#firebat` 直接定位。整局由 `npm run build` 独立构建，仍使用 [StarCraft3.html](../../StarCraft3.html)。

- 顶部选单位和高模、战场低模或 12 人编队。切换精度时沿用当前镜头和动作进度。机枪兵和火蝠可在左侧切队色。机枪兵的原画对照展示 08 右侧持盾版，关闭用 Esc。
- 拖动旋转，滚轮或双指缩放，双击复位。V 切到 40° 俯视，R 自动环绕，G 切换编队，L 切换精度。
- 数字键选动作，空格暂停，拖动进度条看单帧，F 停在攻击关键帧。E 开关特效，T 轮播，C 切换冕镰虫的两版挥镰。动作按展示时钟回放，未模拟目标受伤、生产和研究。
- 展示灯光、镜头、队列间距由展示台控制。战场低模使用实际 GLB。火蝠与机枪兵需 WebGL 2。原有冕镰虫与铁卫保留各自的材质、特效和软件绘制路径。

- [机枪兵通讯头像](../../UnitShowcase.html#marine-comms)也可从机枪兵展示页按 H 进入，空格暂停或继续，拖动进度可停在单帧，Esc 返回。头像为独立展示，离线搬运还需保留 `assets/units/marine/08/comms.webp`。素材与编译步骤见[制作卡](../../docs/units/marine/README.md)。

## 接入

1. 在 [catalog.mjs](catalog.mjs) 登记稳定 ID、名称、两档模型路径、动作和默认镜头。GLB 沿用正式资产路径。铁卫和冕镰虫源自本项目早期的 Anvil-3D 与 Crown-3D-v2，原模型移入 `assets/showcase/`，渲染与特效源码放在 `classic/`，旧单文件成品仅供追溯。
2. 在 `units/` 实现展示适配器，在 [studio.mjs](studio.mjs) 注册。构造器接已加载的 GLTF，`create(team, index)` 返回以米为单位、Y 向上、+Z 向前的 `root`、按秒采样的 `sample(clip, seconds, effects)` 和 `dispose()`。适配器负责释放共享资源，优先复用正式动画、材质与特效。不要引入对局或复制伤害判定。
3. 正式兵种改造型后先重新生成资产，机枪兵用 `npm run assets:marine`。执行展示构建更新 `out/showcase/`。桌面离线加载器按版本读独立脚本，按需读取当前模型的一档数据。新单位无需改 HTML。离线搬运须保留入口、`tools/showcase/start.js`、`tools/showcase/style.css`、`out/showcase/`、`docs/units/marine/Marine-08.png` 的相对位置。
