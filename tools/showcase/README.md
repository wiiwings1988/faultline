# 单位展示

从仓库根目录运行 `npm run build:showcase`，双击 [UnitShowcase.html](../../UnitShowcase.html)。展示台默认展示 A3 机枪兵，也可直接进入 [12 B2](../../UnitShowcase.html?variant=b2#marine12) 或 [B 与 B2 动作对照](../../UnitShowcase.html?variant=b2&clip=stand&view=pair#marine12-motion)。

**整局入口。** 运行 `npm run build`，打开 [StarCraft3.html](../../StarCraft3.html)。人族「新做兵种优先」统一使用 12 B2 与 SC2 原生动作，无需额外的机枪兵构建或版本参数。展示台切换模型与动作只影响当前展示。要复看早期自制片段可选 [08](../../UnitShowcase.html#marine) 或 [09](../../UnitShowcase.html#marine09)。

- 顶部选单位。具备两档模型的单位可切换高模、战场低模或 12 人编队，沿用当前镜头和动作进度。机枪兵、火蝠、医疗兵、死神、幽灵和 SCV 工程车可在左侧切队色。机枪兵的原画对照展示 08 右侧持盾版，关闭用 Esc。
- 拖动旋转，滚轮或双指缩放，双击复位。V 切到 40° 俯视，R 自动环绕，G 切换编队，L 切换精度。
- 数字键选动作，空格暂停，拖动进度条看单帧，F 停在攻击关键帧。E 开关特效，T 轮播，C 切换冕镰虫的两版挥镰。动作按展示时钟回放，未模拟目标受伤、生产和研究。
- 展示灯光、镜头、队列间距由展示台控制。战场低模使用实际 GLB。火蝠与机枪兵需 WebGL 2。原有冕镰虫与铁卫保留各自的材质、特效和软件绘制路径。

- [机枪兵通讯头像](../../UnitShowcase.html#marine-comms)也可从机枪兵展示页按 H 进入，空格暂停或继续，拖动进度可停在单帧，Esc 返回。头像为独立展示，离线搬运还需保留 `assets/units/marine/08/comms.webp`。素材与编译步骤见[制作卡](../../docs/units/marine/README.md)。

工作树可以通过符号链接复用主工程的 `node_modules`。两次打包都保留工作树内的解析路径，第三方依赖在清单和代码中统一使用 `vendor/`。发布清单前，构建器按离线加载器使用的模块名逐条核对外部引用，缺失时中止本次输出。

## 恶魔猎手 · 高清模型上的经典和重制动作

**双刃对比**　[直接看重制版攻击 2](../../UnitShowcase.html?clip=attack2&motion=reforged&pose=swing#demon-hunter)。E 开关刀光，S 开关音效，K 停在当前版本挥刀峰值，再按一次移至下一刀。刀光默认打开，声音需手动开启。保留 F 的 0.30 秒出手定位。音效按钮下的细条反映实际 Web Audio 输出电平。离线携带新增的 `.work/edem-motion/weapon-sfx.js`，重建方式见[双刃和武器音效](../../docs/gameplay/WC-SC-Weapon-Art-P0.md)。

[直接进入经典攻击](../../UnitShowcase.html#demon-hunter) · [重制攻击出手帧](../../UnitShowcase.html?motion=reforged&clip=attack&poseFrame=18#demon-hunter) · [制作卡与离线姿势图](../../docs/units/wc3_Edem/README.md)

顶部选「恶魔猎手」。点右上两版按钮或按 **C**，同一高清模型按当前动作进度切换。按 **F** 停在两套普攻各自的 0.30 秒出手点，切换时保持对齐。空格暂停、拖进度条、左右键步进，1–8 直选常用动作。下拉菜单提供 22 组片段。自动轮播与调速沿用展示台控制。

在整合工作树根目录运行 `npm run build:showcase`。检测到本地 SD 恶魔猎手 MDX 和既有 HD 战场模型时，用 Python 3、NumPy 生成对应骨架的经典动作。模型与动作包装在本机 `.work/edem-motion/`，按需加载。缺少输入时其余展示单位仍可使用。素材来源、原有动作与适配细节见制作卡。整局不依赖展示台。

## 幽灵 01A · 前短后长半披风

[前斜视角自动环绕](../../UnitShowcase.html?clip=match&camera=wrap#ghost) · [从背后看跑动](../../UnitShowcase.html?clip=match&camera=cape#ghost) · [看收步和卧倒](../../UnitShowcase.html?clip=cycle&camera=cape#ghost)

按 R 切换环绕，拖动镜头也能停止环绕。按空格暂停角色动作，按 1 看站姿，按 9 看大步跑，按 8 看全程。主工程和展示台共用[半披风](../../src/presentation/models/ghost/cape.mjs)替换 A1 原短披肩。前片贴胸，后片随步态与气流摆动。

[大步跑侧视](../../UnitShowcase.html?clip=match&camera=side#ghost) · [同速短步跑](../../UnitShowcase.html?clip=short&camera=side#ghost) · [大步跑 40° 俯视](../../UnitShowcase.html?clip=match&camera=field#ghost) · [动捕原速](../../UnitShowcase.html?clip=walk&camera=side#ghost) · [站射](../../UnitShowcase.html?clip=attack#ghost) · [普通阵亡](../../UnitShowcase.html?death=normal#ghost) · [全程](../../UnitShowcase.html?clip=cycle#ghost) · [制作卡](../../docs/units/sc2_ghost/README.md)

按 9 看大步跑，按 X 看短步跑。1× 播放时，两者均按 89.6 战场单位／秒（4.48 米／秒）移动。大步跑每步 1.68 米，沿用真人原始步频 160 步／分。短步跑每步 1.182 米，约 227 步／分。切换时保留步相和暂停状态。按 2 看原始步幅与步频，按 8 看采用新版大步跑的 12.9 秒全程。主工程自研编制采用同一套大步跑与移速。

数字键 1–9 依次为待机、原速跑、站射、卧倒、卧射、收架、阵亡、全程、大步跑，X 为短步跑。链接的 `clip` 参数依次为 `stand|walk|attack|deploy|prone|pack|death|cycle|match|short`。站射中按 F 定格击发，阵亡中按 F 看落地或爆炸，其余动作按 F 看卧射。E 开关特效，G 切换十二人编队，V 切换 40° 俯视，A 对照带左肩铸徽的定稿。

左侧「阵亡表现」可选普通、爆炸、焦化、酸蚀、腰斩、狙杀、触电、吞食和碾压，也可用 `death=normal|blast|fire|disintegrate|eviscerate|silentkill|electrocute|eat|squish` 直接进入相应动作。

[展示适配器](units/ghost.mjs)与主工程共用[低模与动画](../../assets/units/sc2_ghost/01/)、[动态服装](../../src/presentation/models/ghost/cape.mjs)和[退场](../../src/presentation/models/ghost/fall.mjs)。仅原速与短步对照使用[参考步态](../../assets/showcase/ghost/Run-09-01.json)。展示台不模拟战斗规则、移速修正、寻路、视野或预警。整局入口为 [StarCraft3.html](../../StarCraft3.html)。

## 死神 01M · SC2 原轨与原创飞行

角色名下方显示从 GLB 读取的版号、动作来源和播放器实际选中的片段名。[越崖定帧](../../UnitShowcase.html?rev=01M-7c75c26f&clip=jump&poseFrame=50#reaper)应显示 `01M · SC2 · Jump`。从此版本起，切回窗口或重新选择死神时会读取最新资产清单。如果展示包中的死神模型有变，点「载入新版死神」可保留所选动作、队色、编队模式与暂停帧。旧页面需先完整重载一次。

[单人待机](../../UnitShowcase.html#reaper) · [与 01J 对照升空](../../UnitShowcase.html?clip=lift&art=01#reaper) · [展炮定帧](../../UnitShowcase.html?clip=intercept&poseFrame=120#reaper) · [撤收](../../UnitShowcase.html?clip=recall#reaper) · [红队三人悬停俯视](../../UnitShowcase.html?clip=hover&camera=field&view=squad&team=red#reaper) · [制作卡](../../docs/units/sc2_reaper/README.md)

- 进度条左边的下拉框列出全部 15 项，当前动作标为「SC2 原轨」或「原创」。**1–5** 依次选待机、跑动、双枪、投弹、越崖，对应 `clip=stand|walk|attack|spell|jump`。越崖依次播放 Jump Start、Jump 和 Jump End。
- 另外五项 SC2 原轨可从下拉框选择，也可直达[备用待机](../../UnitShowcase.html?clip=stand01#reaper)、[闲置](../../UnitShowcase.html?clip=fidget#reaper)、[出舱](../../UnitShowcase.html?clip=unload#reaper)、[狙杀](../../UnitShowcase.html?clip=silentkill#reaper)与[普通阵亡前段](../../UnitShowcase.html?clip=death#reaper)。出舱依次播放 Unload 和 Unload End。两种阵亡仅展示身体动作。普通阵亡的身体在原轨第 0.50 秒缩至不可见，展示台只播放前 0.4995 秒，保留原轨数据，后续特效尚未接入。
- **6–9** 依次选原创升空、悬停、俯射、对空，**X** 选回收，对应 `clip=lift|hover|strafe|intercept|recall`。片段循环播放，按 **F** 暂停在对空第 2 秒，拖动进度条可前后查看。**0** 复位镜头，**A** 对照地空原画。
- **G** 切换三人编队，同步播放以观察相邻翼尖与浮游炮。**V** 切到约 40° 斜俯视。红蓝切换只换叶轮和短副羽，保留动作进度与人族徽记颜色。
- [展示适配器](units/reaper.mjs)按[动作目录](catalog.mjs)驱动 [01M 整身基础模型](../../assets/showcase/reaper/Reaper-01M.glb)。展示构建按单档打包，在切到死神时加载。此阶段仅展示外观和动作，不接入整局、研究、伤害或阵亡规则。

## 医疗兵 01C · 战场低模

[护士治疗火蝠 · 战场俯视](../../UnitShowcase.html?clip=heal&camera=field#medic) · [双人治疗定帧](../../UnitShowcase.html?clip=heal&camera=field&poseFrame=18#medic)

[全身待机](../../UnitShowcase.html#medic) · [原画与头部对照](../../UnitShowcase.html?art=01#medic) · [战场俯视施术帧](../../UnitShowcase.html?clip=spell&camera=field&poseFrame=18#medic) · [红队行进](../../UnitShowcase.html?clip=walk&team=red#medic)

- **1–5** 依次为待机、行进、施术、闲置和阵亡，对应 `clip=stand|walk|spell|idle|death`。**F** 定位到施术第 0.30 秒，**V** 切战场俯视，**A** 显示长盾和护目镜原画。可用空格暂停、拖进度条或以 `poseFrame=N` 打开第 N/60 秒。
- [展示适配器](units/medic.mjs)使用主工程同一份[战场低模](../../assets/units/medic/01/Medic-01C-Low.glb)，可切[红蓝队与十二人编队](../../UnitShowcase.html?view=squad&team=red#medic)。单档单位仅登记 `models.low`，隐藏高模按钮。
- 单人档按 **6** 切换到「治疗火蝠」。按需读取已登记的火蝠 07 战场低模与待机动作，按局内比例缩放至 13/14。左臂喷流跟随火蝠胸甲，受疗效果围绕火蝠。**E** 同步开关两处特效，**F** 保留双人构图暂停。切换到十二人编队时回到第 3 项施术，喷流指向展示点。展示台不结算治疗和能量。
- 选「阵亡表现」可切换九类动作和表面变化，如[狙杀](../../UnitShowcase.html?death=silentkill#medic)、[爆炸](../../UnitShowcase.html?death=blast#medic)。E 控制退场表面效果。场景粒子、声音、残骸消隐与实际治疗目标在主工程查看。

## SCV 工程车 01B · 履带式维修机

[高模](../../UnitShowcase.html#scv) · [装配图对照](../../UnitShowcase.html?art=01#scv) · [低模抱矿](../../UnitShowcase.html?level=low&clip=mineral#scv) · [红队载气编队](../../UnitShowcase.html?team=red&view=squad&clip=gas#scv) · [近战定帧](../../UnitShowcase.html?clip=attack&poseFrame=26#scv) · [制作卡](../../docs/units/sc2_scv/README.md)

- **1–8** 依次查看待机、行驶、作业、抱矿、运瓦斯、近战、闲置和普通阵亡。链接对应 `clip=stand|walk|work|mineral|gas|attack|fidget|death`。抱矿和运瓦斯共用负重行驶动作，货物随左钳移动。
- **A** 展开装配多视图，**Esc** 收起。空格暂停，拖动进度条定位。**F** 停在近战第 0.43 秒。链接可加 `poseFrame=N` 停在展示时间第 N/60 秒，或加 `camera=field` 使用战场俯视角。**L** 切精度，**G** 切 12 人编队。
- [展示适配器](units/scv.mjs)使用正式 SCV 模型和履带驱动。动作独立回放，未模拟采集结算、命中和作业粒子。特殊死因由整局按致死事件选择。

## 火蝠 07 · 换骨对照

[行走 · 原速同秒](../../UnitShowcase.html?clip=walk#firebat-motion) · [行走 · 同进度](../../UnitShowcase.html?clip=walk&sync=phase#firebat-motion) · [待机](../../UnitShowcase.html?clip=stand#firebat-motion) · [高模侧视 · 暂停](../../UnitShowcase.html?clip=walk&level=high&camera=side&poseFrame=12#firebat-motion)

- 两侧使用同一档火蝠 07。左侧保留 07 旧动作，右侧与整局共用 SC2 火蝠待机、行走及前掌绑定。展示台上的切换不改整局。
- 从[火蝠展示](../../UnitShowcase.html#firebat)点「SC2 换骨对照」或按 **C**，沿用当前模型精度与队色。待机或行进时暂停再进入，会保留左侧姿势。直达链接默认战场低模、蓝队、并排行走。可加 `level=high`、`team=red` 或 `view=solo`。红蓝按钮同时给两侧换色。
- **1** 待机，**2** 行走。默认 1× 原速同秒，两侧按各自周期循环。选「同进度」按较长片段同步动作百分比，切换时保留左侧姿势。按空格暂停或拖进度条定位，左右键每次移动 1/30 秒。链接加 `poseFrame=N` 停在展示时钟第 N/60 秒。
- **D** 独看右侧或恢复并排，**B** 叠骨架。拖动旋转，滚轮缩放，选「侧面」看迈步，**V** 看战场俯视，**0** 复位。链接可指定 `camera=front|side|field`。**Esc** 返回火蝠常规展示。
- **T** 同帧切换右侧原整靴和实时前掌，**F** 切脚部近景。行走默认开启，`toe=0` 关闭。待机回正。可从[右脚蹬地帧](../../UnitShowcase.html?clip=walk&view=solo&camera=feet&poseFrame=26&toe=1#firebat-motion)打开，按 **B** 查看踝部到前掌的骨段。展示台按模型局部平地处理，不改整局骨骼。
- 运行 `blender --factory-startup --background --python-exit-code 1 --python tools/art/firebat/08/toe-plate.py` 重建[左右靴同帧开关对照](../../docs/units/firebat/Firebat-08-Toes.png)。每只脚各取一个弯折最大的展示帧，按实际蒙皮顶点绘制，保留同一地线与缩放比例。
- 展示构建与整局共用[火蝠动作数据](../../assets/units/firebat/07/Firebat-07-Motion.json)，由 `node tools/art/firebat/08/field-motion.mjs --write` 从[本地火蝠参考](units/sc2-reference.mjs)提取骨架、绑定矩阵和五段本体原轨道，并附上 07 战场低模的倒地接触数据和酸蚀时的手臂方向。对照页只播放 `Stand` 和 `Walk`。分臂普攻和普通死亡看主工程，常规展示保留 07 自制动画。进入对照页才加载生成的 `PLACEHOLDER_SC2-firebat.js`。右侧[实时映射](units/firebat-motion.mjs)按 07 的肢段长度和靴底高度解算，保留原片段关键帧。原版网格和贴图不进入火蝠对照页。
- 从仓库根目录执行 `blender --factory-startup --background --python-exit-code 1 --python tools/art/firebat/08/plate.py` 可重新生成[离线姿势图](../../docs/units/firebat/Firebat-08-Motion.png)。上下两排共用 07 低模和原贴图，使用 Blender 摄影棚灯光与近似材质参数。时间取自展示台播放头，图中靴底数值为蒙皮后顶点最低点相对地面的高度。

## 机枪兵 12 B 与 B2 · 原骨架动作

[B2 待机并排](../../UnitShowcase.html?variant=b2&clip=stand&view=pair#marine12-motion) · [B2 持枪跑动](../../UnitShowcase.html?variant=b2&clip=walk#marine12-motion) · [B2 点射](../../UnitShowcase.html?variant=b2&clip=shot#marine12-motion) · [B2 中弹倒地](../../UnitShowcase.html?variant=b2&clip=fall#marine12-motion) · [B2 原画对照](../../UnitShowcase.html?variant=b2&art=12#marine12)

[B 待机并排](../../UnitShowcase.html?clip=stand&view=pair#marine12-motion) · [B 持枪跑动](../../UnitShowcase.html?clip=walk#marine12-motion) · [B 点射](../../UnitShowcase.html?clip=shot#marine12-motion) · [B 中弹倒地](../../UnitShowcase.html?clip=fall#marine12-motion) · [B 原画对照](../../UnitShowcase.html?art=12#marine12)

- 保留 `#marine12` 和 `#marine12-motion` 默认的 B 版。用 `variant=b2` 指定 B2。静态页下方和动作页模型名旁可点选 B 或 B2，当前版本以页面所示为准。要分享指定版本请使用上方对应链接。
- [B2 实时前掌 · 跑动近景](../../UnitShowcase.html?variant=b2&toe=1&clip=walk&camera=feet#marine12-motion)。普通 B2 链接默认原脚，`toe=1` 开启试装，`camera=feet` 指定靴子斜侧近景。按 **T** 或点「实时前掌」切换，按 **F** 在近景和全身间切换。可拖动旋转、滚轮缩放、调播放倍率，用空格暂停或拖进度条后按 T 同帧对照。宽屏显示角色左右前掌转角。切到 B 保留机位、停用试装，切回 B2 恢复选择。实时计算只在 B2 的 Walk 片段生效。另可在[主工程](../../StarCraft3.html?map=storm&scenario=sc2&race=terran&roster=custom&skin=custom&toe=1)用同名参数开启，两个入口的开关互不影响。
- 检查点 5 的动作链接可加 `poseFrame=N`，打开时停在片段第 N/60 秒，超出范围时停在片段末尾，原动作数据不变。`camera=side` 看左侧，`front` 和 `field` 分别为正面和战场视角。按空格恢复播放，S 切换盾板，B 叠加骨架。[深屈膝](../../UnitShowcase.html?variant=b2&clip=walk&poseFrame=10&camera=side#marine12-motion) · [盾与枪](../../UnitShowcase.html?variant=b2&clip=walk&poseFrame=20&camera=side#marine12-motion) · [点射靴口](../../UnitShowcase.html?variant=b2&clip=shot&poseFrame=11#marine12-motion) · [倒地肩盾](../../UnitShowcase.html?variant=b2&clip=fall&poseFrame=36&camera=side#marine12-motion)
- 按 C 播动作，1–4 选片段，D 切换并排，S 卸装短盾，键盘 B 看关节，V 俯视，空格暂停，左右键逐帧。暂停后点 B / B2 可在同一帧看差异，沿用当前机位、倍率、关节、带盾和队色选择。Esc 回到当前版本的静态模型，A 对照该版原画，X 看左前侧。
- [两版蒙皮](units/marine12.mjs)分别用自身逆绑定矩阵，共享本地原骨骼对象和[原片段播放器](units/reference-motion.mjs)，不调用 11 的姿态修正。倒地保留整个 Death 片段，含落地停留。两份原始 GLB 依赖见下方本地参考准备。缺少参考时提示补齐，不会改用自制动画。静态模型可独立打开。
- 展示构建从[目录](catalog.mjs)分别打包 [B 模型](../../assets/units/marine/12/Marine-12-B.glb)和 [B2 模型](../../assets/units/marine/12/Marine-12-B2.glb)，以及 [B 原画](../../docs/units/marine/Marine-12-Concept-B.png)和 [B2 原画](../../docs/units/marine/Marine-12-B2-Hero.png)。既有量测脚本的 `units.marine12.models.high` 仍指向 B。模型重新导出后运行 `npm run build:showcase`。[模型制作说明](../art/marine/12/README.md)。

## 机枪兵 11 · S01 装配与 SC2 动作试放

从 11 版模型页按 C 或点击「SC2 动画」。也可以直接进入[持枪跑动](../../UnitShowcase.html?clip=walk#marine11-motion)、[待机](../../UnitShowcase.html?clip=stand#marine11-motion)、[点射对照](../../UnitShowcase.html?clip=shot&view=pair#marine11-motion)或[中弹倒地](../../UnitShowcase.html?clip=fall#marine11-motion)。

- 静态页顶栏和动作页的机枪兵 11 标题旁可切换红蓝。直接进[红队模型](../../UnitShowcase.html?team=red#marine11)或[红队跑动](../../UnitShowcase.html?team=red&clip=walk#marine11-motion)。选择随 Esc 返回模型，只影响本作样兵。实例的 `setPlayerColor(0xRRGGBB)` 也可传入 `#RRGGBB` 字符串，传 `null` 恢复初始蓝色。材质标记见[导出说明](../art/marine/11/README.md)。
- 1–4 依次选待机、跑动、点射、倒地。默认 1× 单看，D 切到同步并排，S 切换带盾和卸盾，B 看关节，空格暂停，左右键逐帧，Esc 返回模型。11 的动画页只提供原版驱动。
- 依赖下方本地参考库的两份 GLB，沿用 `PLACEHOLDER_SC2` 集中登记。整身仍读取 11 高模。[分件绑定](units/marine11-rig.mjs)在当前实例建立临时骨架，[动作适配](units/marine11-motion.mjs)直接使用同一时刻的原版姿势，并按 11 版的臂展、握点和靴底调整。倒地截取前 1.8 秒，略去长时间停尸。肩甲通过[共用解算](../../src/presentation/models/marine/pauldron11.mjs)跟随上臂并为前臂、盾沿及头盔留位。参考动作和临时队色不写回 GLB。11 版的两档战场资产及自制动作见[历史记录](../art/marine/11/README.md#战场高低模)。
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
3. 正式兵种改造型后先重新生成资产。当前机枪兵见 [12 B2 重建说明](../art/marine/12/README.md#fit)。复现 11 静态整身用 `npm run assets:marine11`，08 历史资产与 HUD 用 `npm run assets:marine`。执行展示构建更新 `out/showcase/`。桌面离线加载器按版本读独立脚本，按需读取当前模型的一档数据。新单位无需改 HTML。离线搬运须保留入口、`tools/showcase/start.js`、`tools/showcase/style.css`、`out/showcase/`、`docs/units/marine/Marine-08.png` 的相对位置。
