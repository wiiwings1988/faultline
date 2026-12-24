# 幽灵 01A · 战场低模与动作

[整身制作卡](../../../../docs/units/sc2_ghost/README.md#field-01a) · [旧版八秒离线动作](../../../../docs/units/sc2_ghost/Ghost-01A-Full.mp4) · [战场模型](../../../../assets/units/sc2_ghost/01/Ghost-01A-Low.glb)

## 主工程与展示台共用半披风

[三维装配](../../../../src/presentation/models/ghost/cape.mjs)在模型加载时按 A1_Mantle 蒙皮索引移除原织物，保留其他原件与全部关节轨道。新网格分为前片、肩顶过渡和后片，合用[双面斜纹布材质](../../../../src/presentation/models/ghost/fabric.mjs)。前片贴胸，短边让开枪托。背扣固定上缘，后片为 21 × 21 节点，按布面经纬、对角及弯折距离约束做阻尼 Verlet 积分。速度影响后掠，步相和持续气流控制布角，收步后渐落。背甲与地面采用简化接触约束，未模拟布料自碰撞。暂停时停止积分，切换动作、回拖或大幅跳帧会重新初始化布形。

离线装配图用 [cape.py](cape.py) 采样既有骨骼，[cape-geometry.mjs](cape-geometry.mjs) 生成同一套披风顶点与色图，再由 Blender 工作室绘制。原始动捕依赖同下方跑步流程。离线分镜与实际展示台的光照和材质不同。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/cape.py
npm run build:showcase
```

<a id="run09"></a>
## 定稿跑动、站射与倒地

[大步跑](../../../../UnitShowcase.html?clip=match&camera=side#ghost) · [同速短步跑](../../../../UnitShowcase.html?clip=short&camera=side#ghost) · [动捕原速](../../../../UnitShowcase.html?clip=walk&camera=side#ghost) · [40° 斜俯视](../../../../UnitShowcase.html?clip=match&camera=field#ghost) · [站射](../../../../UnitShowcase.html?clip=attack#ghost) · [阵亡](../../../../UnitShowcase.html?death=normal#ghost) · [全程](../../../../UnitShowcase.html?clip=cycle#ghost)

[run.py](run.py) 读取下方动捕来源表中的 09_01。取连续两次右脚触地之间的 90 个采样间隔，在首尾各用 6 帧过渡。用实际行进方向建立坐标系，将大腿和小腿方向转到 01A 的骨长，按靴底支点反求踝与膝。髋部起伏、肩线和躯干倾角来自动捕。头盔和双手按持枪跑动重新安排，枪托与折叠脚架整体运动，披肩绕背缝旋转。

[Run09](../../../../assets/showcase/ghost/Run-09-01.json) 保留原速与同速短步跑两种播放时钟，复用同一套动作。[Run09Long](../../../../assets/units/sc2_ghost/01/Run-09-Long.json) 复用同一条真人动捕，将步幅扩大到每步 1.68 米。骨长不变，髋位稍降、身体略前倾，增加后蹬行程、回收时屈膝、前摆和小腿伸展，并让脚跟更早抬起。每个支撑点的后移量按地面推进位移解算。

| 看样 | 速度（米／秒） | 两步距离（米） | 周期（秒） | 步／分 |
| --- | ---: | ---: | ---: | ---: |
| 9 大步跑 | 4.48 | 3.360 | 0.7500 | 160 |
| X 同速短步跑 | 4.48 | 2.364 | 0.5277 | 约 227 |
| 2 动捕原速 | 3.152 | 2.364 | 0.7500 | 160 |

制作人将 01A 移速定为每秒 89.6 战场单位。每米 20 战场单位，每两步 3.36 米，沿用真人 0.75 秒周期。主工程只加载长步幅动作，按位移驱动。[展示组件](../../../showcase/units/ghost.mjs)从片段获取步幅与姿态。全程以大步跑前进六圈，起跑和收步各 0.4 秒。切换跑动片段时保留进度及地板位置。正式轨道由[动作模块](../../../../src/presentation/models/ghost/takes.mjs)加载，叠加到同一基础骨架。

[standing.py](standing.py) 按枪身和两处握点重算前臂、肘部和肩甲。左足前跨后承重，头盔贴镜，枪口短暂停稳。第 78 帧（0.65 秒）击发，枪身、肩、腰按不同时间回弹，退脚回到 Stand。主工程按武器事件同步击发，展示台读取 [StandingShot](../../../../assets/units/sc2_ghost/01/Standing.json) 的 shot 时点并复用项目枪口特效。

[collapse.py](collapse.py) 沿用下表 90_18 的骨盆和脊柱运动，重排接触时序，补双腿、手臂和头颈的受力动作。躯干先后仰，左手滑脱，右手握住枪柄随身体下落到髋旁再松开。长枪沿身体右侧落下，枪架和枪托共用落地轮廓。[Collapse](../../../../assets/units/sc2_ghost/01/Collapse.json) 提供松手、触地时点及手掌曲线。[共用退场](../../../../src/presentation/models/ghost/fall.mjs)复用表面消退、烧焦、酸蚀及吞食材质，狙杀加快失力，电击增加短促震颤，碾压下沉，撕裂分离下肢，爆炸保留既有分件轨迹。

从根目录重做时可单独生成修改过的片段，最后分别构建主工程和展示台。Blender 命令追加 `-- --plates` 可绘制离线装配姿势，站射脚本同时导出动作。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/run.py
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/run.py -- --long
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/standing.py
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/collapse.py
npm run build
npm run build:showcase
```

## 01A 基础 GLB

2026-12-24 制作人确认接回 01A。基础 GLB 保留短披肩与早期行进片段，运行时用前短后长的动态半披风和单独导出的定稿轨道替换。整局与展示台共享 [GhostAsset](../../../../src/presentation/models/ghost/asset.mjs)。下方旧离线分镜仅保留装配记录。

以带六片人族铸徽的 01A 造型为准。[lower.py](lower.py) 提供髋、双腿、膝、靴跟与前掌共 11 个独立关节。[field.py](field.py) 把它们与上半身的 18 个关节合并，使用同一组肩、肘、髋、膝支撑时序。源场景中的坐标 (x, y, z) 转成战场 (y, z, x)，以脚底为零，+Z 朝前。每米 20 战场单位，预计站高约 32.6 战场单位。

1. [field.py](field.py) 仅在本次导出进程中按部位精简躯干、手臂和内衬。保持铸徽、正面开孔、掌形和鞋底分件。输出为一个索引蒙皮网格、一个材质、三张内嵌的 128 方形 PBR 贴图。顶点的 `_COAT` 包含粗糙度、金属度、分色组与表面强度，蓝色组按队替换，琥珀组独立发光。
2. 绑定姿势为站立。九个片段包含站姿、行进、抬枪、单发、部署、卧姿、扇内转动、换撑、收架。左掌动作曲线在模型根节点记录，游戏和展示台由[同一组件](../../../../src/presentation/models/ghost/view.mjs)驱动。每个角色独立保留姿态、射击时刻和接触点，几何和材质共享。退场从当前姿态交接到[退场模块](../../../../src/presentation/models/ghost/fall.mjs)。
3. [plates.py](plates.py) 直接渲染原始装配，输出头像、线框和离线图。展示台用正式低模，游戏的视野、倒计时与警报只由对局和 HUD 处理。离线样片未复现实际地图、隐形、队伍和特效。

从根目录重建。前两项更新战场资产，随后两项可重绘离线图和分镜。最后两项分别构建主版本与展示台。导出同时回填独立清单的实际面数、片段和绑定边界，不会修改面数预算。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/field.py
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/plates.py -- --art
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/plates.py
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/plates.py -- --motion
npm run build
npm run build:showcase
```

## 早期上半身与枪架试装

[制作卡](../../../../docs/units/sc2_ghost/README.md#upper-01a) · [动作分镜](../../../../docs/units/sc2_ghost/Motion-01A.md) · [动捕对照](../../../../docs/units/sc2_ghost/Ghost-01A-CMU.png)

离线部件工程。按带六片人族铸徽的 01A 定稿制作。Blender 中 +X 为前，+Y 为角色左，+Z 为上，1 单位为 1 米。原型止于腰带。主体为独立刚性关节及左手掌形动画，未进行整身蒙皮、战场减面或运行时接入。

## 交付物与重建

在仓库根运行。当前使用 Blender 5.2、Node.js、FFmpeg。生成模型和普通样片直接使用随附的 [torso.json](torso.json)，不需要下载原片、打开客户端或访问网络。

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/studio.py -- --bake --width 1280 --samples 5
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/studio.py -- --width 1664 --samples 14 --still 116:front 108:profile 108:face 185:over --folder docs/units/sc2_ghost
blender -b --factory-startup --python-exit-code 1 --python tools/art/sc2_ghost/01/studio.py -- --reel --width 1280 --samples 5 --folder .work/ghost-01/frames
python3 -B tools/art/sc2_ghost/01/reel.py
```

- `output/Ghost-01A/Ghost-01A-Upper.blend` 保留材质、部件动作、灯光和镜头。第 108 帧打开，回到第 1 帧可从站姿播放。模型采用 18 个可编辑的部件变换，左手从握持到撑地有独立形态键。时间线标出两段动捕的入口和换撑点。
- 同目录 `Ghost-01A-Upper.glb` 输出为一条合并动画，包含变换和左手形态。仅保留模型，省去相机、灯光和地面。保留材质基础色及金属粗糙度，细节材质以 Blender 为准。外壳、臂甲、手套与支腿仍为试装分件，不当作最终战场预算。
- `docs/units/sc2_ghost/Ghost-01A-Upper.mp4` 为 24 fps、252 帧的离线无声片。局部重绘时可给 `--reel` 加 `--cuts 78-210` 指定闭区间。
- `blender -b output/Ghost-01A/Ghost-01A-Upper.blend --python-exit-code 1 --python tools/art/sc2_ghost/01/measure.py` 读取保存后每一帧的部件位置，用于编辑时量取平面间隙。输出见 `.work/ghost-01/fit_mm.csv`，距离为毫米。腕距是腕部标记相对持握目标的偏移，左手换撑时会主动离开。盔檐间隙是两个标记沿长轴的投影。两者均不能代表全部网格的碰撞关系。

## 动捕来源与对照版

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

使用 [CMU Graphics Lab](https://mocap.cs.cmu.edu/) 的四段公开普通人体运动。BVH 为 Bruce Hahne 的 MotionBuilder 转换版，见[出处与使用说明](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/READMEFIRST.txt#L169-L185)。本次只使用下列数据文件，不执行镜像仓库中的程序。

| 原片 | BVH 文件和窗口（从 0 计，首帧为校准姿态） | 曲线与使用范围 |
| --- | --- | --- |
| [09_01 Run](https://mocap.cs.cmu.edu/search.php?subjectnumber=9&trinum=1) | [09_01.bvh](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/09a07f54f3bbb58797325f009282d0b2048a2871/data/009/09_01.bvh)，41–131，120 Hz | 主工程大步跑和展示台对照使用，按实际骨长重定向，保留步频 |
| [90_18 RugPullFall](https://mocap.cs.cmu.edu/search.php?subjectnumber=90&trinum=18) | [90_18.bvh](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/09a07f54f3bbb58797325f009282d0b2048a2871/data/090/90_18.bvh)，65–190 | 用于主工程和展示台站姿倒地，按 60 Hz 输出，含接地与落稳段 |
| [133_02 Walk Crawl](https://mocap.cs.cmu.edu/search.php?subjectnumber=133) | [133_02.bvh](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/09a07f54f3bbb58797325f009282d0b2048a2871/data/133/133_02.bvh)，240–375，每 3 帧取样 | 肩高与髋高按 76% 和 24% 混合，保留躯干俯角变化和部分肩部侧倾。1.125 秒重排为 1.58 秒，片尾进入四点支撑 |
| [140_02 Get Up Face Down](https://mocap.cs.cmu.edu/search.php?subjectnumber=140) | [140_02.bvh](https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/09a07f54f3bbb58797325f009282d0b2048a2871/data/140/140_02.bvh)，150–660，每 6 帧取样 | 肩高与髋高按 81% 和 19% 混合，保留俯身、回落、再起及头胸时差，缩小肩部侧倾。4.25 秒重排为 2.14 秒 |

90_18 原始 BVH 放在 `.work/ghost-01/collapse/`，其他原始 BVH 放在 `.work/ghost-01/mocap/`，未随模型分发。在另一台机器上重建原始骨架对照前，按上表取同版文件放到该目录。对照图需要 Python 3、NumPy、rsvg-convert 和中文字体。运行顺序如下。

```sh
python3 -B -c "import sys,pathlib;sys.path.insert(0,'tools/art/sc2_ghost/01');import capture;capture.save_curves(pathlib.Path('.work/ghost-01/mocap'))"
python3 -B tools/art/sc2_ghost/01/compare.py
python3 -B tools/art/sc2_ghost/01/source_reel.py
python3 -B tools/art/sc2_ghost/01/reel.py --compare
```

[capture.py](capture.py) 按文件通道顺序做正向运动学，计算双肩中点高度、躯干相对竖直方向的倾角、肩线侧倾、头与骨盆的归一化高度。[motion.py](motion.py) 用这些曲线驱动躯干，再求两段式手臂、肩甲、头盔、手套和脚架。同步对照版左栏取相同进度的最近 BVH 帧绘制空手原始骨架，图中下肢仅属原片。侧栏在自制动作段改为权重或支点图，图示不带游戏指令或命中判定。

## 模块

[suit.py](suit.py) 负责头盔与腰以上本体，[limbs.py](limbs.py) 负责双臂、披肩以及从 [humanCrest.plates](../../../../src/presentation/human-crest.mjs) 读取的六片浅浮雕。[prop.py](prop.py) 负责道具外壳和脚架。[studio.py](studio.py) 负责离线镜头、材质、输出与烘焙。镜头朝向有切换，部件动作按同一时轴连续计算。所有时间均为本次试装取值。
