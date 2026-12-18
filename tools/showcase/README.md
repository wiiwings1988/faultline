# 单位展示

从仓库根目录运行 `npm run build:showcase`，双击 [UnitShowcase.html](../../UnitShowcase.html)。默认展示 A3 机枪兵。可在地址尾部加 `#marine`、`#anvil`、`#crown` 或 `#firebat` 直接定位。整局由 `npm run build` 独立构建，仍使用 [StarCraft3.html](../../StarCraft3.html)。

- 顶部选单位和高模、战场低模或 12 人编队。切换精度时沿用当前镜头和动作进度。机枪兵和火蝠可在左侧切队色。机枪兵的原画对照展示 08 右侧持盾版，关闭用 Esc。
- 拖动旋转，滚轮或双指缩放，双击复位。V 切到 40° 俯视，R 自动环绕，G 切换编队，L 切换精度。
- 数字键选动作，空格暂停，拖动进度条看单帧，F 停在攻击关键帧。E 开关特效，T 轮播，C 切换冕镰虫的两版挥镰。动作按展示时钟回放，未模拟目标受伤、生产和研究。
- 展示灯光、镜头、队列间距由展示台控制。战场低模使用实际 GLB。火蝠与机枪兵需 WebGL 2。原有冕镰虫与铁卫保留各自的材质、特效和软件绘制路径。

- [机枪兵通讯头像](../../UnitShowcase.html#marine-comms)也可从机枪兵展示页按 H 进入，空格暂停或继续，拖动进度可停在单帧，Esc 返回。头像为独立展示，离线搬运还需保留 `assets/units/marine/08/comms.webp`。素材与编译步骤见[制作卡](../../docs/units/marine/README.md)。

## 机枪兵 11 · S01 装配与 SC2 动作试放

从 11 版模型页按 C 或点击「SC2 动画」。也可以直接进入[持枪跑动](../../UnitShowcase.html?clip=walk#marine11-motion)、[待机](../../UnitShowcase.html?clip=stand#marine11-motion)、[点射对照](../../UnitShowcase.html?clip=shot&view=pair#marine11-motion)或[中弹倒地](../../UnitShowcase.html?clip=fall#marine11-motion)。

- 静态页顶栏和动作页的机枪兵 11 标题旁可切换红蓝。直接进[红队模型](../../UnitShowcase.html?team=red#marine11)或[红队跑动](../../UnitShowcase.html?team=red&clip=walk#marine11-motion)。选择随 Esc 返回模型，只影响本作样兵。实例的 `setPlayerColor(0xRRGGBB)` 也可传入 `#RRGGBB` 字符串，传 `null` 恢复初始蓝色。材质标记见[导出说明](../art/marine/11/README.md)。
- 1–4 依次选待机、跑动、点射、倒地。默认 1× 单看，D 切到同步并排，S 切换带盾和卸盾，B 看关节，空格暂停，左右键逐帧，Esc 返回模型。11 的动画页只提供原版驱动。
- 依赖下方本地参考库的两份 GLB，沿用 `PLACEHOLDER_SC2` 集中登记。整身仍读取 11 高模。[分件绑定](units/marine11-rig.mjs)在当前实例建立临时骨架，[动作适配](units/marine11-motion.mjs)直接使用同一时刻的原版姿势，并按 11 版的臂展、握点和靴底调整。倒地截取前 1.8 秒，略去长时间停尸。肩甲通过[共用解算](../../src/presentation/models/marine/pauldron11.mjs)跟随上臂并为前臂、盾沿及头盔留位。参考动作和临时队色不写回 GLB。整局加载另行导出的 11 战场低模和自制动作。
- 静态装配与原画对照无需参考库。若缺本地参考，按下方说明准备文件并重新构建展示。动作页不降级到其他片段。

[整身与原画](../../UnitShowcase.html?art=11#marine11) · [左前侧](../../UnitShowcase.html?view=left#marine11) · [正左侧](../../UnitShowcase.html?view=profile#marine11) · [单看左臂](../../UnitShowcase.html?part=arm#marine11) · [拆解](../../UnitShowcase.html?part=split#marine11)

X 看左前侧，Shift + X 看正左侧。「整身」与「卸盾」保留当前机位。「左臂」保留手套，拆解时仅将前臂甲、盾座和盾板分开。切到「盾外」或「盾背」后可拖动查看侧缘。A 开关 S01-C 正面对照，0 复位，R 转动，V 俯视。静态装配查看只移动或隐藏分件。11 没有编队和低模。重建及独立分件见[制作说明](../art/marine/11/README.md)。

## 机枪兵 10

进入[原画同屏](../../UnitShowcase.html?art=10#marine10)或[单独展示](../../UnitShowcase.html#marine10)。左侧为 09 方向图的主视图，右侧为从零建模的 10 版 GLB。按 A 对照或收起，Esc 收起，拖动旋转、滚轮缩放，0 复位，V 俯视，R 环绕。主视角按画幅和地面基准对齐。仅供静态高模看样，不显示精度、编队、队色和动画控制。见[高模制作说明](../art/marine/10/README.md)。

## 机枪兵 09

在普通 09 展示中点「对照本地 GLB」，可多选[图生 3D 候选件](../art/generation/README.md)，用底栏箭头或方括号键切换，用 A 对照 09 原画。切换文件时保留视角。文件只在本机读取，按原始姿势展示，统一高度并将最低点对齐地面。静态对照不播放文件中的动作，关闭动画和编队控件。仅接受不超过 128 MiB、网格和贴图自含的 GLB 2.0，暂不支持 Draco、Meshopt、KTX2 或 GPU 实例。返回 09 解除文件选择。

按 A 或打开[09 原画与模型同屏](../../UnitShowcase.html?art=09#marine09)。左侧显示原方向图的主视图，右侧可旋转、播放或切换精度。Esc 或 A 收起。构建时从 `docs/units/marine/Marine-09-Study.png` 生成独立资源，首次对照才加载。

[高肩重甲 09](../../UnitShowcase.html#marine09)是独立看样版，保留 08。1–4 观看模型自带的待机、跑动、点射和倒地。W 依次查看三角网格、按实际非零影响骨数着色的蒙皮、正常材质。蓝灰为单骨，金色为双骨，橙色为三骨，切换时保持动作进度。L 切换高低模，G 查看编队。

按 C 或进入[09 点射对照](../../UnitShowcase.html?clip=shot#marine09-motion)，右侧默认在 09 上实时适配本地参考的跑动、点射和倒地。M 切换到 09 自制动作，D 隐藏或显示左侧参考，B 叠加骨架。1 待机仅播放模型自带片段。普通展示和独立 GLB 无需本地参考库，动作对照需下述两份文件。模型导出见[建模说明](../art/marine/09/README.md)。

## 机枪兵动作对照

直接看 A3 高模的[持枪跑动](../../UnitShowcase.html?rig=full#marine-motion)、[点射并排对照](../../UnitShowcase.html?rig=full&clip=shot&view=pair#marine-motion)或[中弹倒地](../../UnitShowcase.html?rig=full&clip=fall#marine-motion)，默认 1×。按 D 在独看与并排间切换。机枪兵普通展示页按 C 或点「动作对照」会以 A3 战场低模进入[并排展示](../../UnitShowcase.html#marine-motion)，默认 0.5× 同进度。Esc 返回模型。

- 按 2 看持枪跑动，3 看点射，4 看中弹倒地。M 在 08 原动作与所选试验动作之间切换。B 叠加关节，青色为角色左侧，金色为右侧，橙线指向 A3 枪口。拖动旋转，双击复位，V 切到战场角度。1 待机仍播放原有片段。
- 空格暂停或继续，左右方向键步进 1/30 秒，Home 归零。同进度按两段中较长的时长等比例采样。原速同秒按素材秒数采样，待机与行进各自循环，点射和倒地会等待较长的一侧结束。独看时沿用 A3 当前所选片段的时长。
- 「全身重绑」共用一套[新骨架与装甲绑定](units/marine-rig.mjs)。[动作适配器](units/marine-rebind.mjs)实时读取本地参考的 `Walk`、`Attack` 和 `MarineDeathEx1 / Death` 前 1.8 秒。点射按参考的 1 秒时长播放，枪口沿用武器挂点朝向，双脚按首帧锚定。两侧都关闭枪焰，便于观察持枪和后坐。只在展示实例中运行，退出即释放。未接入对局受击、死亡切换或布娃娃物理。
- [旧版局部映射](../../UnitShowcase.html?gait=original#marine-motion)只取行进的髋、踝和上身轨迹，保留 08 原有持枪动作。选「全身重绑」可切到本次方案。

**本地参考准备**　遵循[参考资产手册](../../docs/Classic-Reference-Assets.md)。`PLACEHOLDER_SC2` 的可选资源集中登记在 [sc2-reference.mjs](units/sc2-reference.mjs)。已有两个 GLB 时只需运行展示构建。若使用本机参考库从头恢复，可在仓库根目录执行以下命令。

```sh
python3 -B 参考/tools/m3_to_glb.py mods/liberty.sc2mod/base.sc2assets/assets/units/terran/marine/marine.m3 --skip-vfx -o 参考/sc2-placeholder/glb/Marine.glb
python3 -B 参考/tools/m3_to_glb.py mods/swarm.sc2mod/base.sc2assets/assets/units/terran/marinedeathex1/marinedeathex1.m3 --skip-vfx -o 参考/sc2-placeholder/glb/MarineDeathEx1.glb
npm run build:showcase
```

为支持离线双击，本地构建在这两个参考模型旁生成同名 `.glb.js` 缓存。展示清单只记录路径和版本，进入动作对照时才加载。参考库缺失时其余展示仍可构建、浏览。缓存不进 `out/`、整局和源码包。

## 接入

1. 在 [catalog.mjs](catalog.mjs) 登记稳定 ID、名称、两档模型路径、动作和默认镜头。GLB 沿用正式资产路径。铁卫和冕镰虫源自本项目早期的 Anvil-3D 与 Crown-3D-v2，原模型移入 `assets/showcase/`，渲染与特效源码放在 `classic/`，旧单文件成品仅供追溯。
2. 在 `units/` 实现展示适配器，在 [studio.mjs](studio.mjs) 注册。构造器接已加载的 GLTF，`create(team, index)` 返回以米为单位、Y 向上、+Z 向前的 `root`、按秒采样的 `sample(clip, seconds, effects)` 和 `dispose()`。适配器负责释放共享资源，优先复用正式动画、材质与特效。不要引入对局或复制伤害判定。
3. 正式兵种改造型后先重新生成资产。机枪兵 11 的静态整身用 `npm run assets:marine11`，战场版另见[重建说明](../art/marine/11/README.md)。08 历史资产与 HUD 用 `npm run assets:marine`。执行展示构建更新 `out/showcase/`。桌面离线加载器按版本读独立脚本，按需读取当前模型的一档数据。新单位无需改 HTML。离线搬运须保留入口、`tools/showcase/start.js`、`tools/showcase/style.css`、`out/showcase/`、`docs/units/marine/Marine-08.png` 的相对位置。
