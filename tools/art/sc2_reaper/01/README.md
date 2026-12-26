# 死神 01 · 结构测量

[制作卡](../../../../docs/units/sc2_reaper/README.md)记录设计提案和取舍。

<a id="motion-01p"></a>
## 01X 短时展翼与永久飞行

[实战投放](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1) · [GM 逐帧看起浮至收势](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1&reaperDebug=Walk)

主工程运行 `npm run build` 即可，展示台及 01M GLB 保持原样。[滑行动作](../../../../src/presentation/models/reaper/glide.mjs)以 01M 的 Stand 首帧校准关节，为自有骨架生成移动姿态，工厂只生成一次。实战加速播放首尾，名义起步约 0.17 秒，巡航循环 1.6 秒，停步延迟 0.11 秒后用约 0.14 秒收势。追击时保持悬浮，在胸、头、双臂和手腕混合射击曲线，开火事件驱动后坐。投弹、越崖和死亡直接打断。其余地面动作沿用 01N，原轨模式沿用 01M。

沿用 01S 的先起浮再前倾，巡航胸部前倾 31°，肩线略有高低，左膝前提，右腿舒展。最低靴底基础净空 0.320 模型米，上下浮动 0.013 米。转向取相邻可见位置的方向差，按对局时间平滑，肩、髋、腿同向侧倾，头盔和脚踝补偿倾角。原地 GM 播放直行动作，观察侧倾用实战投放。

[喷焰](../../../../src/presentation/models/reaper/thrusters.mjs)沿用 01Q 的尺寸。背焰基础长 0.80 米、半径 0.234 米，脚焰自由长度 0.46 米、半径 0.145 米。挂点取靴跟至前掌 36% 处。喷流沿角色贴坡坐标系的负 Y 轴冲地，法线方向不随脚踝转动。通过舞台传入的 surfaceHeightAt 分别采样两脚落点，焰尾在当地表面上方 0.045 模型米收束，受地面截短时最后 24% 渐淡。落点柔光和背焰共用一次实例化绘制。

[扬尘](../../../../src/presentation/models/reaper/jet-dust.mjs)从两脚正下方成对向外扩散，复用舞台噪声与风场。每人最多十二团，每团在世界空间独立运动 0.32 秒。实战和 GM 分别跟随各自时钟，阵亡前释放喷口与扬尘。

### 01X 研究前短时展翼

[实战越崖](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1) · [原地 GM 对照](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1&reaperDebug=vault)

- [地面寻路](../../../../src/domain/sc2-data/physics.ts)确定合法起落点。以两点水平距离为跨度，每个模拟步沿用单位当前速度和加速度，推进速度乘以步长得到可用路程。落地不清零速度。同一步在崖边剩余的路程可以进入短飞，落地后仅在同向且通行时续行。已起跳才失去全部移动能力时沿用最后动量完成跨越，避免停在岩壁中。
- [快照](../../../../src/domain/observer.ts)发送已行距离占比和两端高度，剩余步数仅供估算。[舞台](../../../../src/presentation/stage/index.mjs)按位置同相插值，补齐最后一步。[姿态](../../../../src/presentation/models/reaper/view.mjs)上崖先抬高、下崖先越过边缘再下降。出现强制位移或中断时释放短飞姿势。
- [展翼](../../../../src/presentation/models/reaper/flight.mjs)复用 lift、hover，按距离进度正放、巡航、反放，抵消原片自带抬升，涡轮和喷流继续使用对局时钟。短飞不改变受击层、视野、治疗和武器资格。研究中途完成时原地交接同一机体。GM 仅按 208 单位和基础移速给出固定跨度示例，不代表对局计时。原轨单段保留作对照。

### 01W 展翼联动

[翼面控制](../../../../src/presentation/models/reaper/wing-motion.mjs)由实战和 GM 共用。每次采样前恢复上一帧的原始关节姿态，采样后按各侧 A 铰点调整上翼升降与后掠。加减速由快慢两条平滑速度的差值调节，实际轨迹控制左右差动。上涡轮持续旋转，下翼只调整主羽，保留下环与浮游炮的原始离舱和回收轨道。停机时保留最终姿势，坠落由退场控制接管。

地面和展翼姿态分别使用 Live_Bone_Chest_Top 与 R001_Thorax 定位治疗光束。护士光环从胸甲世界位置转换到机体所在的父节点，跟随升空和越崖。运输机沿用现有空中射线。

### 01V 普通退场和越崖

2026-12-26，背包火焰网格标记 `userData.skipRemains`，随骨架运动，保留自己的体积材质和淡出时间。改动死亡外观时须保留该标记，避免残骸材质覆盖火焰。见[制作卡及主入口实测](../../../../docs/units/sc2_reaper/README.md#siege-20261226)。

[普通阵亡](../../../../src/presentation/models/reaper/power-loss.mjs)停止推进并从最后一帧交接姿势。[背包火焰](../../../../src/presentation/models/reaper/pack-fire.mjs)跟随胸背安装点，复用公共体积噪声，独立于爆炸和焦化。地面用 0.19 秒混入长倒地片段，重新取装甲支撑面。空中保留原展翼骨架，围绕机体重心翻落，按各刚性零件的包围盒处理触地，脱离的翼炮独立下坠。爆炸与其余死因仍走 [ReaperFall](../../../../src/presentation/models/reaper/fall.mjs)。

01V 开始支持单层干崖的明确起落点。原三段跳跃只留作对照，默认跨越方式见上方 01X。

### 01U 空中喷口

复用地面喷焰材质和尺度。展翼时通过 R001_Thorax、R007_Sole_R 与 R069_Sole_L 取得三处挂点，以展翼根节点的逆矩阵消去舞台高度、朝向和比例。背部向后，靴底抵消俯仰和侧倾后向下。升空用动作相位点火，实战前进用移动标志和速度平滑控制，停稳及阵亡时关闭。浮游炮进度不参与推力判定。GM 的前进喷气复用悬停骨架和原有飞行前倾量，无需新增动作资产。

### 01T 展翼飞行

[空中资产](../../../../src/presentation/models/reaper/air-rig.mjs)在工厂载入时解压一次。[飞行控制](../../../../src/presentation/models/reaper/flight.mjs)由可见快照的 flying、aimAir、combatReady 和开火事件驱动。首次展翼约 0.58 秒，切层由模拟即时决定。进出对空时共用一条可逆展开进度，双炮分别取两侧实际炮管节点，发射特效不追加伤害。GM 复用同一几何与五条动作，在独立实例上拖帧。更新空中模型后运行 `node tools/art/sc2_reaper/01/air-debug-01m.mjs`，再运行 `npm run build`。

<a id="motion-01n"></a>
## 01N 局内动作与 GM · 历史对照

[主工程连播](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1&reaperDebug=drill) · [动作修正](../../../../src/presentation/models/reaper/optimized.mjs) · [预览与时钟](../../../../src/presentation/models/reaper/desk.mjs) · [GM 控件](../../../../src/presentation/stage/gm-reaper.mjs)

地面继续使用 01M 的网格与原轨。主工程载入时，表现工厂按原片采样生成七段优化曲线，各实例共用。跑动按原片相位重算支撑腿、脚尖和手臂，周期变为 0.56 秒。持枪朝向使用腕骨局部枪口方向。实战射击以可见开火事件定位后坐，切换动作按上一显示姿态混合。GM 连播可倒拖，混合起点取上一片段的结束姿态。

空中调试资产由 [air-debug-01m.mjs](air-debug-01m.mjs) 提取原创五段，保留翼根和炮体独立关节。复用战场队色与贴图，41,347 面，压缩后约 1.24 MB。主构建随模块携带二进制，首次选空中动作时解压。控制器只对选中且仍在玩家快照里的己方死神创建预览副本，不向模拟层发命令。GM 关闭、换肤、选择变化或新局时清理。

从根目录执行以下命令。改动展示台空中模型时先重建 01M，修改地面表现代码不需要重新提取空中资产。最后一条生成同网格左右对照，左为 01M 原轨，右为 01N 优化版。

```sh
node tools/art/sc2_reaper/01/air-debug-01m.mjs
npm run build
blender -b -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/polish_01n.py -- Fire Stride Step Ready
```

<a id="field-01m"></a>
## 01M 地面试装

[整局投放](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&reaper=1) · [局内资产](../../../../assets/units/sc2_reaper/01/Reaper-01M-Field.glb) · [清单](../../../../src/units/reaper.spec.json) · [表现工厂](../../../../src/presentation/models/reaper/index.mjs)

使用下节的 01M 展示资产作为制作用输入。变更上游时依次重建 01L、01M 和地面档。整局运行不再读取展示台文件。下面第一条生成局内 GLB，第二条发布到本机离线整局目录，第三条只生成制作卡的三姿态返图。

```sh
node tools/art/sc2_reaper/01/field-01m.mjs
npm run build
blender -b -t 9 --python-exit-code 1 -P tools/art/sc2_reaper/01/field_plate_01m.py
```

- [地面导出](field-01m.mjs)保留地面 Live 与 Death 的不同关节层级，移除展示台显隐开关和空中五段。使用两侧手枪本地枪管末端作 Muzzle_R、Muzzle_L；靴跟与前掌按脚骨记录局部坐标。沿用火蝠三图和遮蔽算法，按关节减面，保护队色、徽记、镜片和爆破筒，不跨运动边界合并。
- [运行时](../../../../src/presentation/models/reaper/asset.mjs)只载入地面档。按原生关节合成一个刚性蒙皮批次，共享材质和网格，每个单位有自己的播放时钟、骨架和两组枪口。就地换回原版外观时由场景统一释放。普通死亡保留独立骨架的 Dummy01，切到对应同名关节，复用同一件甲壳。
- 三姿态的[取姿](field-plate-01m.mjs)和[灯光](field_plate_01m.py)只用于离线结构对照。实际队色与受光、移动手感、血条与地面接触均需在整局另验。原轨属于项目本地 PLACEHOLDER_SC2，正式发布前须统一替换。

<a id="01m"></a>
## 01M 原轨绑定与展示

[当前展示台](../../../../UnitShowcase.html?clip=walk#reaper)使用 [01M](../../../../assets/showcase/reaper/Reaper-01M.glb)。资产重建与界面构建分开。需要换外壳或修改原创空中动作时先按下节重建 01L，再从工程根目录运行以下命令。

```sh
node tools/art/sc2_reaper/01/native-01m.mjs
npm run build:showcase
blender -b -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/plate_01m.py
blender -b -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/plate_01m.py -- JumpPair RunPair
```

- 第四条命令在同一相机、尺度与照明下并列旧版 01L 和刚构建的 `out/showcase/assets/reaper-low.js`。越崖按总时钟 50/60 秒取姿，01M 先扣去 Jump Start 的 0.633 秒。跑动按 20/60 秒取姿。两图是离线返图，不能证明原有标签页的加载状态。
- [资产合成](native-01m.mjs)从 01L 取刚性护甲、材质、固定挂点和五段空中动作。地面读取[本地参考适配器](../../../showcase/units/sc2-reference.mjs)的 `REAPER_REFERENCE`。只使用 `PLACEHOLDER_SC2` 的节点和轨道，排除参考网格、纹理和材质。01M 供本地开发展示，正式发布前需替换这些临时参考。
- 用原 Stand 起始帧建立一次固定装配关系。原小腿长度约 0.294，整体乘 1.565 对应新腿 0.460 米。肩、头、背舱和腿根间插入静态安装节点，手套和枪共用手骨。保留同侧 Pod 下的两副翼及已锁住的炮筒。独立死亡保留自己的 Dummy01、原点和默认姿势。动作不通过 01L 的逐帧采样器。
- 三套节点引用同一份网格。默认显示存活骨架，飞行和普通阵亡在外层容器切换显隐。原关节通道保留原输入时间、输出值和插值，只重映射索引。01M 含 12 段本体原轨、1 段普通死亡和 5 段原创飞行；越崖和出舱分别组合为一个选择项，展示台共 15 项。
- [展示适配器](../../../showcase/units/reaper.mjs)按原片时长分配播放头，普通死亡只显示缩零前的身体。接地只调整展示容器的 Y 轴。第三条命令通过 [原轨取姿](plate-01m.mjs)从成品读取选定帧，输出同一接地方式的离线原画对照，未运行对局。

<a id="01l"></a>
## 01L 整身基础模型与原创飞行源

[旧版 GLB](../../../../assets/showcase/reaper/Reaper-01L.glb) · [可编辑场景](../../../../output/Reaper-01/Reaper-01L.blend) · [返图](../../../../docs/units/sc2_reaper/Reaper-01L-Modes.png)

从工程根目录用 Blender 5.2 与项目现有 Node 环境运行。需要工作区已有的本地开发参考及人族徽记。脚本不请求远程资源。

```sh
blender -b -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/studio_01l.py -- asset Stand Back Side Run Attack KD8 Jump Hover Rear Intercept Salvo Recall Dive Helmet Field Over
blender -b output/Reaper-01/Reaper-01L.blend -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/lineup_01l.py
```

- [总装](rig_01l.py)以腰部为根，左右肩、肘、握枪手、双枪、髋、膝和踝分开。沿用 01K 的翼环、错层羽轴、臂甲与枪体，[核心甲片](core_01l.py)和[腿部](legs_01l.py)另建。左右各一条背轨，左侧反向补偿徽记，KD8 仅在右髋。每侧上四片、下三片主羽。背向退距 162，侧移 120 后转平，炮心到达距中线 881 后前出。此处均以站直身高的千分之一计。
- [动作测量](motion_01l.mjs)读取本地 `PLACEHOLDER_SC2` 关节，取躯干与头、脚相对于待机的旋转、肢段方向及手到武器挂点方向。按 30 Hz 近似采样，各片段含两端，地面五段保留原总时长。越崖连接 Jump Start、Jump 和 Jump End，原始总长 2.531 秒，仅作审片。待机用新靴足底与双段腿求解，行走等动作按当前两靴最低点定位。没有重写源动作或用原网格覆盖造型。
- [烘焙](bake_01l.py)给刚性关节建立本地平移与四元数，统一 +Z 朝前，按段写入十个命名 glTF 动画。Blender 时间轴另按 30 fps 串联并以标记分段。空中五段由总装过程驱动。演示中的时长、升力高度、炮位与回收时机暂不影响战斗。
- [棚拍](studio_01l.py)与 01K 共用[材质和合批工具](finish_01.py)。省略 asset 只重画指定返图。GLB 不含棚拍专用程序化纹理与灯光。展示台只切换 `01K.team` 和 `01K.teamDark`。第二条命令从同一个 Blender 场景生成双形态、三人编队、约 80 像素标尺小图。俯视图统一取 40°，保留相机投影和身高标尺。所有 PNG 存在 `docs/units/sc2_reaper/`。
- [展示适配器](../../../showcase/units/reaper.mjs)通过目录以低档入口读取基础模型，面板显示“基础模型”。仅构建展示台时使用，不进整局。已保留 01K 独立部件的重建命令。

<a id="01k"></a>
## 01K 右侧部件试装

**输出**　[Blender 场景](../../../../output/Reaper-01/Reaper-01K-Right.blend) · [GLB](../../../../output/Reaper-01/Reaper-01K-Right.glb) · [机构动画](../../../../output/Reaper-01/Reaper-01K-Right.mp4) · [试装册](../../../../output/pdf/Reaper-01K.pdf)

从工程根目录执行。Blender 5.2、Node.js、FFmpeg 与带 ReportLab 的 Python 3。macOS 字体同 01J。全套图纸以角色右侧为准，命令只写本组离线源产物，不改游戏或展示台。

```sh
blender -b -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/studio_01k.py -- asset Fold Deploy Crest Stamp Outer Lift Reach Arc Spin Front Cannon Parked Side Inside Plate Top Below Seat Extending
blender -b output/Reaper-01/Reaper-01K-Right.blend -t 10 --python-exit-code 1 -P tools/art/sc2_reaper/01/reel_01k.py
python3 tools/art/sc2_reaper/01/book-01k.py
```

1. [wing_01k.py](wing_01k.py) 按 01J 的两段杆长解算内外铰点，给每片主羽分配独立羽轴层，读取 [human-crest.mjs](../../../../src/presentation/human-crest.mjs) 的当前六片式轮廓并沿安装面法线挤出。折叠时上羽轴后移到 0.306 H。下环姿态、叶轮筒位置和炮管开合共用一条编排曲线。转身段按背部局部坐标转换到总装坐标，未模拟独立跟踪或惯性。
2. [rotor_01k.py](rotor_01k.py) 生成上环、三组锁爪、上下转子和两级炮架。[right_arm_01k.py](right_arm_01k.py) 生成胸背局部、右肩到握枪手和爆破筒。右臂从原有开发参考取两组方向数值，沿用 [01J 投弹测量](../../../../docs/units/sc2_reaper/Reaper-01J-Guide.json)的坐标换轴。没有将原网格或动画片段打入 GLB。
3. [studio_01k.py](studio_01k.py) 为静态甲片、螺钉和浮雕按所属转轴合批。Blender 建模单位为 H/1000，X 向右、Y 向前、Z 向上，根节点缩放使 1 H 在场景里为 2 米。导出 GLB 时根节点额外绕 Z 转 180°，换轴后 +Z 向前。GLB 先导出基础 PBR 与动作，Blender 场景随后加上程序化表面细纹和摄影棚灯光。红色仅由 Front 返图切换。省略 asset 可单独重画指定视角。
4. [reel_01k.py](reel_01k.py) 按每秒 24 帧渲染同一模型的 288 帧。原始时间轴从悬停开始，第 17 帧解锁，第 34 帧出环，第 51 帧转平，第 76 帧展炮，第 86 帧撤收，第 133 帧入座，第 188 帧叠翼，第 206 与 210 帧抬枪，第 238 帧重新展开。短片按 188–288、1–187 排列，便于从收翼开始观看。局部重绘时可在第二条命令末尾加 `-- 起始帧 终止帧 工作目录`，按相同序号输出独立帧。
5. [book-01k.py](book-01k.py) 使用 `docs/units/sc2_reaper/Reaper-01K-*.png` 的直接返图排成七页图册。动画时长和网格量仅服务部件审阅，未进入整局。

<a id="01j"></a>
## 01J 双形态设定集

[审图册](../../../../output/pdf/Reaper-01J.pdf)由[原画与提示词](../../../../docs/units/sc2_reaper/Reaper-01J-Prompts.md)和下列图纸排成。原画使用项目保存的六幅 01J 成稿及 01H 第二稿；重排不调用图像生成服务。以下从工程根目录运行。制图沿用项目的 Three.js、@napi-rs/canvas 和 macOS 字体，排版使用 Python 3 与 ReportLab。

```sh
node tools/art/sc2_reaper/01/pose-guide-01j.mjs
node tools/art/sc2_reaper/01/ortho-01j.mjs
node tools/art/sc2_reaper/01/rotor-section-01j.mjs
python3 tools/art/sc2_reaper/01/book-01j.py
```

- `pose-guide-01j.mjs` 从主工程已有临时参考和机枪兵 B2 读取待机、投弹和单位比例，输出 `Reaper-01J-Guide.png` 及同名 JSON。只读本地数据。关节分组的凸包只能用来看体量和运动范围。
- `ortho-01j.mjs` 在同一套标尺上定位关节、翼环和羽尖，输出 Unrigged、Ground、Open、Hinge 与 Field。制图单位为站直盔顶至靴底的千分之一，画面采用正投影。内外折臂以两段定长杆解出端点姿态。姿势图表示装配关系，未求连续路径、完整蒙皮或流体受力。
- `rotor-section-01j.mjs` 输出 Section 和 Travel。统一右侧下环外径 210、炮筒收拢外径 140、环心距脊线 320、下翼尖 754.4、前出时炮心距脊线 860。空隙数值按本轮提议尺寸推算。
- 图纸输出到 `docs/units/sc2_reaper/`，`book-01j.py` 使用 macOS 华文黑体和 DIN 字体将原图与图纸排版到 `output/pdf/Reaper-01J.pdf`。使用本机 Codex Python 环境时，可把最后一行的 python3 替换为 `~/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3`。

## 01 原参考结构与动作

本目录从项目已有 `PLACEHOLDER_SC2` 参考模型读取骨骼、蒙皮顶点和动作，仅生成本地分析材料。无需下载外部素材。以下命令从工程根目录执行。

- `node tools/art/sc2_reaper/01/measure.mjs` 生成 `output/Reaper-01/dimensions.json`。骨长用逆绑定矩阵还原。外廓从对应帧变形后的顶点读取。截面在近端到远端的 25%、50%、75% 位置，沿骨段法平面与三角形相交。仅采两个以上顶点的主导骨同属该段的面，宽轴取局部法平面内投影的场景 X，深轴与其垂直。结果代表外形，不提供壁厚。
- `node tools/art/sc2_reaper/01/projections.mjs` 生成同目录 `Reaper-01-Structure.png` 和 `Reaper-01-Motion.png`。使用现有 Three.js 读取项目模型、画布绘制带网格的正投影。单位格边长 0.1，像素比例固定，后者逐帧平移到格内。手枪和手部按主导骨归为同一批。白圈只标骨轴和武器挂点。

- `node tools/art/sc2_reaper/01/projections.mjs --wings` 单独输出 `Reaper-01-Wings.png`。每行保持相同视角和时间，依次展示完整参考、隐藏外鳍、仅外鳍。白圈标出 `OutterFin_L/R` 轴心，横宽取背包分组顶点在模型 X 轴上的跨度。只供分件讨论，不模拟飞行或回收。

图中文字用系统中文字体。生成图只展示这个版本的空间数据，游戏不读取这些文件。

## 01D 猎鹰翼 · 涡轮分离与回收

`falcon-motion.mjs` 直接绘制环座、支架、扇盘、叶片、护盖、炮管和锁扣剖面。右侧涡轮与主翼分离，左侧持续挂载。脱离段先沿轴线外退，随后转平。回收段让环座在投影中移动，扇盘先追随，再沿法向就座。扇叶转速、运动曲线和时长作慢速示意，不读取图像、原模或对局状态。

- `node tools/art/sc2_reaper/01/falcon-motion.mjs --board` 用同一组姿态参数画八步分镜，保存到 `docs/units/sc2_reaper/Reaper-01D-Cycle.png`。
- `node tools/art/sc2_reaper/01/falcon-motion.mjs` 用本机 FFmpeg 输出 `output/Reaper-01/Reaper-01D-Cycle.mp4`。12 秒、30 帧/秒、无声。

两份均为概念阶段的机构示意，未做三维碰撞、运动学求解或游戏内表现验收。原模型的外鳍拆分图只说明旧 01C 方案的结构依据。

## 01E 四翼 · 右下涡轮变形

从项目根执行以下两条命令。共用上面的机构绘图程序，指定 `--01e` 选择四翼。省略该参数仍按 01D 重建历史双翼稿。

- `node tools/art/sc2_reaper/01/falcon-motion.mjs --01e --board` 生成 [01E 八步示意](../../../../docs/units/sc2_reaper/Reaper-01E-Cycle.png)。
- `node tools/art/sc2_reaper/01/falcon-motion.mjs --01e` 生成 [01E 动态示意](../../../../output/Reaper-01/Reaper-01E-Cycle.mp4)，12 秒、30 帧/秒、无声。

依据 [01E 造型](../../../../docs/units/sc2_reaper/Reaper-01E-Falcon.png)重绘四个独立翼臂、分层深蓝羽片、金色短副羽和八片弯叶涡轮。演示使用后视投影，角色右侧对应画面右侧，左右上翼与左下翼三台保持挂载。右下涡轮先沿轴向退出，绕到本侧翼梁后方，再转平展炮。回收时先合炮、立扇，再跟随移动中的右下环座对轴闭锁。每格右下角独立画出锁扣剖面。涡轮离体后在插图中放大，时间为慢速说明，不能读取为装备重量、飞行速度或实战冷却。该稿未作三维碰撞和局内验收。

## 01F 四翼 · 金属主甲与队色

复用 01E 的机构、四条翼臂、同一右下涡轮和收放时序。主羽、翼梁、固定环、活动环壳、铰链护盖、炮身与炮管固定为暖铸铁及银灰金属。原稿黄色的上下四组短副羽和四台涡轮的八片弯扇叶随队伍着色。涡轮飞出后，浮游炮仅在转动扇叶上延续队色，保留暗色扇隙、金属轮毂和小面积琥珀灯。

- `node tools/art/sc2_reaper/01/falcon-motion.mjs --01f --board` 生成 [01F 蓝队八步示意](../../../../docs/units/sc2_reaper/Reaper-01F-Cycle.png)。
- `node tools/art/sc2_reaper/01/falcon-motion.mjs --01f` 生成 [01F 蓝队动态示意](../../../../output/Reaper-01/Reaper-01F-Cycle.mp4)，12 秒、30 帧/秒、无声。
- 01F 两条命令可另加 `--red` 使用红队色，文件名追加 `-Red`。已同时导出[蓝队](../../../../output/Reaper-01/Reaper-01F-Cycle.mp4)与[红队](../../../../output/Reaper-01/Reaper-01F-Cycle-Red.mp4)的分镜和动态示意。01D 与 01E 的参数、配色和文件名继续保留。

橙色与青色的轨迹箭头、时间轴和剖面标记用于区分分离与回收，均属图纸说明。该稿为离线概念示意。
