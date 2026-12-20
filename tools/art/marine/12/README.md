# 机枪兵 12 · 结构底图和原画

[制作卡](../../../../docs/units/marine/README.md) · [试行流程](../../../../docs/units/marine/HD-Pilot.md) · [原画与补图提示和输入次序](prompts.md)

**当前整局只用 12 B2 自有机枪兵和 SC2 原生动作。** 从项目根运行 `npm run build`，打开 [StarCraft3.html](../../../../StarCraft3.html)。无需指定机枪兵版本。要看动作定帧、旧版 B 或 B2 同帧换装，请用[单位展示台](../../../../UnitShowcase.html?variant=b2&clip=stand&view=pair#marine12-motion)。[地图操作](#地图看样)与下面的模型制作、离线返图各自独立。

**2026-12-19 · 主甲分色**　B2 单独覆盖 `armor` 主漆为 `#A9B8C4`，保留旧版 B 暖灰。重做检查点 5 的离线资料时，先运行 `node tools/art/marine/12/cp5-upper.mjs` 再运行 `node tools/art/marine/12/cp5-master.mjs`，让挂点记录与 GLB 版本相符。日常构建不使用这些离线记录。

<a id="forefoot"></a>
## B2 实时前掌 · 可选扩展骨骼

[脚部近景](../../../../UnitShowcase.html?variant=b2&toe=1&clip=walk&camera=feet#marine12-motion) · [主工程](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&toe=1) · [同帧对照](../../../../docs/units/marine/Marine-12-B2-Toes.png)

- [实时模块](../../../../src/presentation/models/marine/forefoot.mjs)使用 B2 动作数据内的 `boots.frame` 还原每只脚的米制坐标。加载时只在靴底与足弓过渡区补切三角面，按高度和前后距离配置双骨权重。原靴与趾甲两端刚性随动。基座取踝前 232 毫米，靴底上方 58 毫米。每侧一根 `BoneToeR` 或 `BoneToeL`，与检查点 5 的 `Toe_R`、`Toe_L` 足底测量标记分开。
- 每帧先读原始脚姿，再由脚跟和前端踏块相对局部 Y=0 的高度、俯角与 Walk 权重求弯折。弯折最多 15°。保留趾端接触，随折角移动弯折轴心，并用靴底前缘最近点作有限的高度补偿。离地时淡出，原动作回放、拖帧及慢放不依赖前一帧。倒地切换到原生死亡骨架，两根前掌骨随对应脚骨回正。
- [整局](../../../../src/presentation/models/marine/source.mjs)在同一批角色间共享重分配后的几何，每个角色独立算两脚。展示台[原骨架播放器](../../../showcase/units/marine12.mjs)只在打开试装后构造新蒙皮，关闭时换回原始缓冲区。进入角度对照可按 T，切近景按 F。正式 B2 GLB 和动作 JSON 均不写入新骨或关键帧。
- 从根目录运行 `npm run build` 和 `npm run build:showcase` 更新相应入口。离线出图命令为 `blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/toe-plate.py`。脚部返图用真实蒙皮顶点，保留原脚位与地面基准。当前不做坡面逆向运动学，地表接触特效仍取原有靴底标记。

<a id="cp5"></a>
## 检查点 5 · 共用结构候选与活动空间

[制作卡](../../../../docs/units/marine/README.md#cp5) · [结构母版 GLB](../../../../output/Marine-12/CP5/Marine-12-B2-Master.glb) · [机器可读结构](../../../../output/Marine-12/CP5/structure.json) · [审阅稿](../../../../output/pdf/Marine-12-B2-CP5.pdf)

基于已有的 12 B 和 B2 两份 GLB，从根目录运行。沿用下文的项目 Node 依赖、macOS 字体、本地参考库与装有 ReportLab 的 Python。产物在 `output/Marine-12/CP5/` 和 `output/pdf/`，独立于游戏资产。动作来自本地 `PLACEHOLDER_SC2`。本轮的结构母版不含参考动画。

```sh
node tools/art/marine/12/cp5-body.mjs
node tools/art/marine/12/cp5-legs.mjs
node tools/art/marine/12/cp5-upper.mjs
node tools/art/marine/12/cp5-master.mjs
node tools/art/marine/12/cp5-shield.mjs
node tools/art/marine/12/cp5-shield-board.mjs
python3 tools/art/marine/12/cp5-review.py
```

### 两档如何取结构

1. [母版生成器](cp5-master.mjs)读取已看样的 B2 和上肢座标文件。GLB 复用原有二进制区，增加 20 个非变形子节点。重建后核对 `structure.json` 的基准文件散列。候选版在结构确认前不能当作已批准的正式 LOD。
2. 统一用米，Y 向上，Z 向前，X 向角色左。按 `joints[].index` 保留 21 个关节的排列、父子关系、局部 TRS 和逆绑定矩阵。四元数为 XYZW，矩阵列主序。保留父骨缩放，位置使用完整矩阵，方向归一化。绑定骨长参考原生静止骨架，装配坐标采用 Stand 1.30 秒。两者不能混用。
3. `parts` 给出 25 个分件的骨归属、材质和装配包围范围。高低模换面片时共用 `slots` 的父骨及局部位置和朝向。枪口 +Z 沿枪管、+Y 向瞄具，枪和护木挂右手，左掌挂左手。两者间的距离随姿势变化，不能用固定腕距改动画。
4. 脚底在靴骨绑定空间按最低 1 毫米的外缘取点，Heel、Toe、Sole 为沿中线的设计标识。它们没有接管局内脚印。肩顶、盔顶只表示持枪姿势下选中的外壳顶点。定稿时同机位复看轮廓，不能只看标记。

### 取姿与局限

- [全身板](cp5-body.mjs)画正、侧、背原位投影，区分盔壳和面罩遮挡。[腿部板](cp5-legs.mjs)先去掉 B 和 B2 相同的三角面，再对改形区做纵切和同腿遮挡估计。采样时间、材料分类、切面和各观察方向在 `legs/report.json` 中。
- [上身板](cp5-upper.mjs)按 `arms.py` 的装配姿势重建握点。若修改手套、护木或座孔，先同步取点定义。记录 26 个姿势的表面交线、掌心相对枪身变化和指定部件间隙。握持接触、软套、可能外露的硬甲冲突分开解释。
- [盾板推演](cp5-shield.mjs)和[对照板](cp5-shield-board.mjs)在肘轴局部坐标中改变盾座转角及盾板纵向长度。比较 385 个姿势，排除原固定配合。试算方向仍会与左腿相交，未应用。离线几何交线不等于局内一定可见。展示台定点链接参见[操作说明](../../../showcase/README.md)。

<a id="fit"></a>
## 12 B2 · 检查点 4 试装

[风暴矿脊 · B2](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&roster=custom&skin=custom) · [展示台 B 与 B2 暂停换装](../../../../UnitShowcase.html?variant=b2&clip=walk#marine12-motion) · [结构复量](../../../../output/Marine-12/B2/fit/fit.png)

从项目根执行，保留上轮 12 B 文件。建模依赖及原骨架来源见下文。

```sh
python3 -B tools/art/marine/12/build.py --b2
node tools/art/marine/12/b2-fit.mjs
node tools/art/marine/12/b2-field.mjs --fit
blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/fit-plate.py
npm run build:showcase
npm run build
```

- [小腿甲](b2_greave.py)在每侧自己的膝踝轴上放样。五道控制截面使用检查点 2 的毫米数据，外、内、后、前四个方向的偏距独立给出。保留旧护膝和踝部软接头。后部散热片、侧护板及靴口前沿均随小腿骨，靴随脚骨。其余部件沿用 B 的造型和遮蔽烘焙。带 `--b2` 只输出 `Marine-12-B2.glb`。
- [同帧截面](b2-fit.mjs)对 SC2、B、B2 复用原量法，结果写入 `output/Marine-12/B2/fit/`。同目录的[战场剪影](b2-field.mjs)使用 `--fit` 对照 B 与 B2。省略该参数仍重建检查点 2。共同机位及离线返图见[取姿](fit-plate.mjs)和[渲染](fit-plate.py)，输出两张 `Marine-12-B2-{Fit,Poses}.png`。
- [展示台](../../../showcase/README.md)的 12 版链接默认 B，`variant=b2` 打开 B2。两版共用同一参考播放器。整局始终使用 [Marine-12-B2.glb](../../../../assets/units/marine/12/Marine-12-B2.glb) 作为自有机枪兵。检查点 5 的结构母版和对照图仅供审阅，不能替换该资产。不要单独覆盖 `out/` 内的文件。

<a id="b2"></a>
## B2 · 重走体量和原画检查点

[标准流程](../../../../docs/Soldier-Production.md#hd-checkpoints) · [制作卡与结论](../../../../docs/units/marine/README.md#b2) · [原画输入及提示词](b2-prompts.md)

从项目根执行。需要下面列出的本地参考库和 12 B 原有 GLB、Node 项目依赖、macOS 字体、ReportLab。下列步骤只生成设计材料。原模型派生图表为本地 `PLACEHOLDER_SC2` 参考，保存在 `output/Marine-12/B2/`，不进运行时。重建无需再次生成原画，不覆盖 B 或 B2 绘画稿。

```sh
node tools/art/marine/12/b2-body.mjs
node tools/art/marine/12/b2-sections.mjs
node tools/art/marine/12/b2-field.mjs
node tools/art/marine/12/b2-projections.mjs
node tools/art/marine/12/b2-art-measure.mjs
node tools/art/marine/12/b2-greave.mjs
python3 tools/art/marine/12/review_b2.py
```

| 脚本 | 产物和量法 |
| --- | --- |
| [全身](b2-body.mjs) | `body.png/json`。原模与 12 B 同姿势和比例，保留装备差异记录，正侧背叠图移除枪盾。分区不同的组合部件看数据中的口径说明 |
| [截面](b2-sections.mjs) | `sections.png/json` 与 `leg-guide.png`。垂直骨段切真实三角面，保存各方向到轴心距离、分骨数据和切面，另存原模右腿供绘制参考 |
| [剪影](b2-field.mjs) | `field.png`、`field-1x.png`、`field.json`。0.70 弧度俯角，按主矿朝向和反向投影，分开计算装备遮挡、各部分单独投影及可见面积。原尺寸另开 PNG 看，PDF 随页面缩放 |
| [模型投影](b2-projections.mjs) | `projections.json`。原生 Stand 1.30 秒，单腿单独投影，取膝踝轴投影的 50% 至 66%，17 个位置的垂直外缘跨度均值。记录正、侧及主画方向 |
| [画稿复量](b2-art-measure.mjs) | `art.json`。原稿和三轮候选同一量段，手选标记、背景阈值和取样敏感度随记录保存。两轮退回稿留在同一输出目录，文件名见提示词记录。换画布或姿势后应更新标记 |
| [小腿甲提案](b2-greave.mjs) | 读取 `sections.json` 画出[五道截面与装配提案](../../../../docs/units/marine/Marine-12-B2-Greave.png)。实测点间的设计曲面及膝踝衔接尚待三维试装 |
| [审阅稿](review_b2.py) | `output/pdf/Marine-12-B2.pdf`。使用制作人截图、存档原画、复量数据和本地测量图排版。若更换画稿，重新复量后再排版，并将结论同步回制作卡 |

## 旧版 B · 基础模型与原骨架动作

[模型](../../../../assets/units/marine/12/Marine-12-B.glb) · [动作并排](../../../../UnitShowcase.html?clip=stand&view=pair#marine12-motion) · [三姿势返图](../../../../docs/units/marine/Marine-12-B-Poses.png)

从根目录执行。需要下节所述依赖、C++17 编译器和[展示台本地参考库](../../../showcase/README.md)。第一条重建模型，第二条构建展示台，第三条单独生成静帧。

```sh
python3 -B tools/art/marine/12/build.py
npm run build:showcase
blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/plate.py
```

- [装配](build.py)用毫米建模，Y 向上、Z 向前、X 为角色左。通过 [structure.mjs](structure.mjs) 的 `--fit` 读取本地 `PLACEHOLDER_SC2` 原始绑定矩阵、待机 1.30 秒的关节和枪口。保留 Root 及以下的身体骨骼层级。展示所用的统一缩放与地面基准并入 Root。模型不含参考网格、贴图或动画轨。
- [头胸和背包](torso.py)、[腰腿和靴](lower.py)以绑定姿势建模，再按各自骨骼的绑定至待机变换转入持枪姿势。[双臂与枪盾](arms.py)、[肩壳及其徽记](shoulders.py)直接按该待机姿势装配。肩壳随上臂，短盾随左前臂，枪口以 Ref_Weapon 定位。枪轴按该帧方位前偏约 22.5°，枪长 1600 毫米。盾板约 482 × 188 毫米。手背甲以腕轴到掌心的方向定位。
- 复用 10 版的曲面工具、GLB 写入及遮蔽烘焙，复用 11 版的项目徽记三角化。当前硬甲、手套和接头分件做单骨绑定，活动处靠套接结构覆盖。双手各自跟随原手骨，握持或避让问题留给试装审阅。模型初步分色，有红蓝切换，未做最终贴图和战场减面。
- [展示适配器](../../../showcase/units/marine12.mjs)只替换蒙皮所引用的关节对象，保留 12 B 自己的逆绑定矩阵。每帧由原播放器更新一次，左右共享骨骼。死亡时切到同名身体骨骼，使用完整 Death 片段。原动作无烘焙、缩放骨长、重新求解或二次关键帧。
- [姿势取样](plate.mjs)沿用同一展示适配器，离线取三个原始时刻，[Blender](plate.py)把临时姿势并置在摄影棚里。只输出静帧，镜头和光照独立于展示台。

## 地图看样

在项目根运行 `npm run build`，保留入口旁的 `out/runtime/`。从[主入口](../../../../StarCraft3.html)选人族和「新做兵种优先」，也可以[直达风暴矿脊人族主矿](../../../../StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&roster=custom&skin=custom)。在己方视野内用 GM 投放机枪兵，或从兵营按 Q 训练陆战队员。两条路径均使用 12 B2。选择全原版外观仍会切至 SC2 模型工厂。

- **动作来源。** 12 B2 的自有网格、材质和逆绑定矩阵配合 `PLACEHOLDER_SC2` 的原生骨架与 Stand、Walk、Attack、Death 动作轨。保留原始时间、数值、插值方式和两套 Root 父级。动画仍属开发期参考，不能按已完成的自有原创动画交付。
- **动作重建。** 已保存[本次动作数据](../../../../assets/units/marine/12/Marine-12-B2-Motion.json)，普通构建无需本机参考库。仅在重新导出动作时，按[参考库准备](../../../showcase/README.md)备齐两份原始 GLB，执行 `npm run assets:marine12:motion`。[导出器](field-motion.mjs)保留 B2 展示台同源的原始关键帧和两套默认关节变换，省略参考网格与贴图。工程中另一组原版外观资源的末键时间不同，不能混用。
- **播放时钟。** [局内播放](../../../../src/presentation/models/marine/view.mjs)沿用场上移动、开火与动作过渡。阵亡时切换到 Death 专用原骨架，从第零帧开始。消失时间和特殊死法仍由整局控制。展示台按单片段播放，局内状态衔接另验。
- **历史对照。** 旧版 B、11 战场低模和自制动作不再通过 `marine` 查询参数切换，机枪兵专项构建已撤销。可在[展示台](../../../showcase/README.md)对照 B 与 B2，或查看 08、09 版自制动作。

## 重建本机结构参考

均从项目根目录执行。需要项目已安装的 Node 依赖、Python 3 与 NumPy、SciPy、Pillow、Blender，以及中文字体。版面按本机 macOS 字体排印。参考件仅供本地设计，沿用 `PLACEHOLDER_SC2`，不随源代码包带入原模型、贴图和静帧。

```sh
python3 -B tools/art/marine/12/reference_bind.py
node tools/art/marine/12/reference-poses/poses.mjs
blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/direction.py
```

- [绑定姿势](reference_bind.py)读取本地 `Marine.glb` 的顶点、索引、原始权重和逆绑定矩阵，按同位置的连接关系分离武器。肩甲随本体，盾另列。五视图统一尺度，另有头肩放大与枪盾小图。标尺 H 只用于该绑定姿势。
- [关键动作](reference-poses/poses.mjs)复用[展示台参考播放器](../../../showcase/units/reference-motion.mjs)的原生模型、蒙皮和倒地可见件，分别取 Stand 1.30 s、Walk 0.15 s、Attack 11/60 s、Death 1.20 s。按部件着色并用原图明暗辅助识别。Stand 另取前后 40° 斜俯和不带文字的正侧背投影。关节投影不是握把位置。
- [原画底稿](direction.py)由 [structure.mjs](structure.mjs) 取原始 Stand 1.30 s 在内存里解算的顶点，再由 Blender 按部件重新分色。主视图的方位角 0.39 rad、仰角 0.135 rad，和排版用的 Stand 结构图一致。光照、中心留边与材质处理不同。结构图不经过图像生成工具。

中间产物在 `.work/marine12/{bind,poses,hero}/`。原画在 `docs/units/marine/Marine-12-Concept-*.png`，由内置 ImageGen 生成。B 的补图是方向参考，不作正交尺寸或贴图依据。原画与结构图的生成步骤不写入模型。

## 本地评审稿

具备上述结构图和三张原画后，使用装有 ReportLab 的 Python 执行 `python3 tools/art/marine/12/review.py`。内部评审稿输出到 `output/pdf/Marine-12.pdf`，未纳入主工程。另存的底图原件与首页预览在 `output/Marine-12/`。

## B 版多视图与分件

制作人选定 B 方向后，内置 ImageGen 补画四向、俯仰和卸装，原图位于 `docs/units/marine/Marine-12-B-{Elevations,Angles,Bare}.png`。重排设定集直接使用这三张原图和主稿，不需再次生成原画或读取 SC2 资产。

从项目根执行，依赖 `@napi-rs/canvas`、ReportLab 和本机字体。

```sh
node tools/art/marine/12/b-head.mjs
node tools/art/marine/12/b-grip.mjs
python3 tools/art/marine/12/review_b.py
```

[头肩图](b-head.mjs)和[握点图](b-grip.mjs)手工定义二维轮廓，共用[人族徽记](../../../../src/presentation/human-crest.mjs)。原模型绑定姿势的归一化测量值作参照。枪的平面前偏角暂取 20°，轴长由横向投影除以该角的余弦得到。左右手的深度和盾座截面需要试装，不能从示意图直接推算三维骨长。

输出 `docs/units/marine/Marine-12-B-{Head,Grip}.png` 和六页 `output/pdf/Marine-12-B.pdf`。更改分件时只重绘对应的图，再重排 B 版 PDF。首轮 A、B 对照保留原状。
