# 对战大厅 · 刀锋女王凯瑞甘 17

2026-12-29，制作人指定[这张图](reference.png)作为虫族出战界面凯瑞甘的依据。角色沿用本地剧情版高模，限开发期 `PLACEHOLDER_SC2`，退场要求见[参考资产手册](../../../docs/Classic-Reference-Assets.md)。这是大厅展示角色，不加入参战编制。战役、双单位机库和战场仍用各自的资产。

## 17 持续迎面风与多向阵风

2026-12-30，制作人要求提高平时的风力，持续吹动头发，间歇叠加更强的风和不同方向的气流。

- [发辫](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)和[散发](../../../src/presentation/stage/command-room/kerrigan-flyaways.mjs)共用增强的持续迎面风，约每 6 秒叠加一次持续约 2 秒的强风。左侧斜上风、右侧斜下风和下方的上升气流按不同周期掠过发束。迎风侧先动，上升气流先托起发梢。时序与力度为本轮初值。
- 保留重力回落、原有散发时差和减少动态效果模式。只改异虫出战位的发束受风，保留 16 的机位和脚姿。
- [WCSC 构建记录](../../../.work/queen-storm/17/build.log)。本轮未打开入口或运行测试，持续飘散幅度和多股风叠加时的遮挡待实机判断。

## 16 斜侧仰视与悬空脚姿

2026-12-30，制作人更喜欢[这张截图](../../../.work/queen-storm/16/angle-reference.png)的斜侧视角，希望脚尖更垂直，强化悬浮感。

- [镜头](../../../src/presentation/stage/command-room/index.mjs)参考画面左边的门灯与右侧骨刺位置，将异虫出战默认机位从正面向画面右侧绕约 21.5°。拖动仍能到达原有两端，松手回到新角度。常规界面多留一些脚下空间，H 纯画面沿用原有近景尺度。
- [腿脚姿势](../../../src/presentation/stage/command-room/kerrigan.mjs)由脚踝和前脚掌共同向下伸展，脚尖比身体起伏稍晚，保留双腿原有前后差。未改手部握点、发束或门扇。
- [WCSC 构建记录](../../../.work/queen-storm/16/build.log)。角度按截图估算。本轮未打开入口或运行测试，构图、脚尖余量与悬浮感待实机判断。

## 15 重力下垂与受风弯曲

2026-12-30，制作人指出部分头发像是自带弧度。14c 的补充发束在静态曲线中预设了外撇和上翘，主辫也有固定侧偏，部分散发摆动独立于风强。

- [补充发束](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)保留贴头皮的走向和各束长度。离开头型后以竖直下垂为初始形状，第一节活动关节放在发束离开头皮的位置。[主辫](../../../src/presentation/stage/command-room/kerrigan-hair-rig.mjs)移除固定左偏，保留发根安装角和原有长度。
- [受风动作](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)按场景中的向下重力和迎面气流计算各节目标方向，保留阻尼与沿发束传递的时差。[细发](../../../src/presentation/stage/command-room/kerrigan-flyaways.mjs)的分流、回卷、抖动都随风强衰减。保留 14c 的 1.15 倍风力，日常阵风有持续底风。这是骨骼受力近似，未做发丝碰撞模拟。
- [WCSC 构建记录](../../../.work/queen-storm/15/build.log)。本轮未打开入口或运行测试，弱风时的回落、强风时的轮廓和肩背遮挡待实机判断。

## 14 加强迎面风与散发

2026-12-30，制作人要求打开出战位对比凯瑞甘和伊利丹，并加强风力。用同一窗口查看 [13 凯瑞甘](../../../.work/queen-storm/13/queen-06.png)和[伊利丹](../../../.work/queen-storm/13/illidan-04.png)的连续画面。凯瑞甘左肩下的长辫大多一起抬落，右侧发梢集中在肩后。伊利丹的马尾外缘有细发脱离主轮廓。

- [主辫](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)保留 13 的骨架。增大持续风和阵风，按发束错开受力时刻，分段传递波动。借鉴[伊利丹的马尾](../../../src/presentation/stage/command-room/moonwell-wind.mjs)，用相邻关节的目标角度差驱动弯曲，让发梢在根部扬起时仍能回卷。
- [散发](../../../src/presentation/stage/command-room/kerrigan-flyaways.mjs)沿[鬓角和肩后的发辫](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)取三维骨骼位置，分出不同长度和朝向的细发。增加右肩外侧的长度。第一次复看发现亮云前的细发有断点，第二次调整减少左侧重叠，发梢保留宽度并逐渐淡出。
- 只调整异虫出战位，伊利丹场景与两边的天气保持原样。未增加毛发碰撞模拟。

### 14c 迎面风微调

制作人反馈 14b 的散发效果已改善，希望再加一点风力。主辫与散发共用的迎面风强度在 14b 基础上提高 15%，保留风向、阵风周期、各束回落时差和减少动态效果设置。[14c 构建记录](../../../.work/queen-storm/14c/build.log)。本次未做实机复看，下方截图均为调强前的版本。

### 14 出战位对照

[WCSC 构建通过](../../../.work/queen-storm/14b/build.log)。按制作人指定范围，在同一台机器的 Chrome 无头窗口用 1586 × 992 视口查看两位角色。默认入口的酒馆引导停在选角提示，改从同一 `StarCraft3.html?legacyMenu=1` 的旧菜单进入正式对战页。选异虫和暗夜精灵，按 H 分别采集约 4.6 秒内的 13 帧，并拖动镜头。[采样时刻](../../../.work/queen-storm/14b/shots.log)记录截图间隔。没有录制视频，未跑整局回归或性能测试。

- [凯瑞甘出战窗口](../../../.work/queen-storm/14b/queen-lobby.png)与[发梢扬起](../../../.work/queen-storm/14b/queen-08.png)、[回落](../../../.work/queen-storm/14b/queen-12.png)。可见左肩下的辫梢高低错开，右侧细发从主辫分开。[斜侧面](../../../.work/queen-storm/14b/queen-turn.png)有前景骨刺遮挡部分发梢，未见遮住眼睛。
- 同一窗口复看[伊利丹马尾](../../../.work/queen-storm/14b/illidan-00.png)与[外侧散发](../../../.work/queen-storm/14b/illidan-05.png)。两者的发型、取景比例和风向不同，比较主辫与散发的相对运动。最终美术表现待制作人判断。

## 13 参照魔兽高模加密发辫骨骼

2026-12-30，制作人反馈 12 的头发飘动仍然僵硬，要求参照魔兽出战高模的骨骼数量布局。对照本地 `.work/wc3/commanders/` 下各高模 GLB 的关节与非零蒙皮权重。计数限发辫、马尾和发束关节，头骨和额外绘制的散发不计入。

| 高模 | 有权重的发骨 | 分布 |
| --- | ---: | --- |
| 伊利丹 Edem | 29 | 马尾 7 节，后发 4 节，六束鬓发各 3 节 |
| 阿尔萨斯 Udea 王座版 | 16 | 最长侧发 5 节，三束各 3 节，另两束各 1 节 |
| 格罗姆 Ogrh | 16 | 四束各 3 节，两束各 2 节 |
| 吉安娜 Hjai | 6 | 左右各 3 节 |

- [出战用发辫骨架](../../../src/presentation/stage/command-room/kerrigan-hair-rig.mjs)在凯瑞甘 T1 副本的 16 根发辫骨骼之间及梢端增加 14 根关节。两束后发各由 3 节加到 7 节，左右侧辫各由 3 节加到 5 节，左右鬓发各由 2 节加到 3 节，共 30 根。保留原始 GLB 和其他场景的绑定。
- 发片纵向长边补点，保留两套纹理坐标和头皮绑定。按原有发束归属分配新关节权重，每个顶点最多受四根骨骼影响。[补充发束](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)仍为长束七节、短束四节，使用同一套三次 B 样条权重。[风动](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)按沿发束的距离传递，短鬓发先收住，后发较晚回落。
- [WCSC 构建记录](../../../.work/queen-storm/hair-13-build.log)。未打开入口或运行测试。弯曲连续性、肩背遮挡和加载开销待实机判断。

## 12 粗辫外摆与发梢回落

2026-12-30，制作人反馈 11 的风几乎看不出效果，询问头发是否有骨骼。读取[剧情模型](../../../assets/placeholder-sc2/lobby/smx1_kerrigan.glb)的关节索引和权重，确认原发网格有 16 根发辫骨骼参与蒙皮。5,896 个顶点中有 3,005 个顶点的最大权重落在头骨上。两侧外辫的第一节分别主导 352 和 522 个顶点，末节分别主导 36 和 16 个顶点。以上是资产数据，不能说明实机摆幅。

- [发辫动作](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)保留向后的风力，加强靠近耳后的第一节转动，让整束粗辫随阵风向外扬起。外辫比内辫摆幅大，鬓发较轻。各节依次受力和回落，减少动态效果时只保留较慢的小幅起伏。
- [补充发束](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)中，头顶短束保持四节，长束改为七节，根部固定。七缕细发加宽中段，保留尖梢。沿用原有模型和蒙皮材质。
- [WCSC 构建记录](../../../.work/queen-storm/hair-12-build.log)。未运行测试或打开入口，正面可见幅度、转动后的穿插和性能仍待实机判断。

## 11 迎面微风与散开发束

2026-12-30，制作人希望从屏幕向里吹一股小风，让部分头发散开。只调整异虫出战位的发束，沿用 10 的紫色甲壳、红眼和握门动作。

- [发束](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)在原有蒙皮网格中增加七缕细发，分布在两侧鬓角和肩后。发根贴住头部，末段随风向后扬起。
- [局部风](../../../src/presentation/stage/command-room/kerrigan-hair-wind.mjs)沿镜头视线吹向场景深处，在头部两侧分流。原有粗辫、鬓发和补充发束共用大厅时间。各节按位置和发束粗细错开响应，镜头旋转时逐渐转向。系统选择减少动态效果时只保留微弱的后掠偏转。
- [WCSC 构建记录](../../../.work/queen-storm/hair-11-build.log)。未打开入口或运行测试。正面散开幅度、转动时的惯性及肩背遮挡待实机判断。

## 10 紫色甲壳与红眼握门

2026-12-30，制作人明确保留原来的紫色身体，红色集中在眼睛里，用眼神表现狂怒。指出上一版双手像搭在门面上，呼吸起伏让滑动更明显。

- [角色材质与表情](../../../src/presentation/stage/command-room/kerrigan.mjs)恢复 08 的紫色甲壳、发辫、四肢纹路和[骨刺](../../../src/presentation/stage/command-room/kerrigan-talons.mjs)。[脸侧](../../../src/presentation/stage/command-room/kerrigan-face.mjs)保留紫纹，眼内用暗瞳、猩红虹膜与小高光。发力时内眉压低、眼睑张开，眼周只留局部反光。
- [握门动作](../../../src/presentation/stage/command-room/kerrigan-grip.mjs)将腕部和掌向固定在各自门扇的局部坐标中。按剧情模型的爪尖长度布置[刻槽](../../../src/presentation/stage/command-room/kerrigan-claws.mjs)，成形后沿板面法向采样沟底，让各节手指弯曲扣入。每帧用肩肘两段逆向运动学维持握点，减小身体上下浮动，保留胸腔呼吸和出战抬升。
- 进场时两扇[闸门](../../../src/presentation/stage/command-room/kerrigan-gate.mjs)先受力，再向外错开，短暂回弹后保持原有八字轮廓。电弧随破口移动。减少动态效果时直接保持撑开姿势。握点针对当前模型预设，未做实时钢板断裂或全手碰撞模拟。
- [WCSC 构建记录](../../../.work/queen-storm/gate-10-build.log)。未运行测试或打开入口。转动视角下的眼神、手指与钢板遮挡，待机和出战过程中握点的稳定性待实机判断。

## 09 八字门沿与狂怒状态

2026-12-30，制作人要求对照[原图](reference.png)的八字形门沿，加强双手抓过钢板的凹凸、破损和电火花，强化狂怒感。09 将红色扩至全身，制作人随后澄清红色主要在眼里，10 已调整。保留仰头姿势、左右手高低差和环绕镜头。

- 两扇[闸门](../../../src/presentation/stage/command-room/kerrigan-gate.mjs)以掌根为支点，上端内收，下端向外撇。[掌边裂口](../../../src/presentation/stage/command-room/kerrigan-fracture.mjs)加宽，短蓝灯仍在手下方。
- [抓痕](../../../src/presentation/stage/command-room/kerrigan-claws.mjs)从初始撑门姿势的末两节指骨估算爪尖落点，只细分接触区钢板。四指的刻槽向外散开，拇指反向压入。槽底内凹，边缘挤出裸钢。成形后随门固定，不做手指碰撞或实时撕裂。
- 掌下、指侧和断线处轮流跳出分叉电弧，伴随局部蓝光和下落的橙色火星。复用每扇门原有的点光源与火星批次。远景落雷和虫群沿用原场景。
- [凯瑞甘](../../../src/presentation/stage/command-room/kerrigan.mjs)收眉咬牙，发力时手指收紧、颈部轻颤，骨翼张开。[眼睛与脸侧纹路](../../../src/presentation/stage/command-room/kerrigan-face.mjs)、前臂、腿甲和[前伸骨刺](../../../src/presentation/stage/command-room/kerrigan-talons.mjs)的红光随发力增强。系统选择减少动态效果时关闭门上电弧和火星，取消颈部颤动并稳定发力强度。
- [WCSC 构建记录](../../../.work/queen-storm/gate-09-build.log)。未跑测试或打开入口。门沿轮廓、爪尖和刻槽的贴合、旋转遮挡与红光强度待实机判断。

## 08 从掌边撕开的钢门

2026-12-30，制作人要求对照[原图](reference.png)，让人能从整道破口看出凯瑞甘把门扯烂了。沿用 07 的暗钢面、少量信号灯和落雷。两扇门保持撕开后的姿态，未增加开门动画或手部碰撞。

- [门沿几何](../../../src/presentation/stage/command-room/kerrigan-fracture.mjs)按两侧掌根的高度分别塑形。掌边的褶皱向外散开，外板从指侧斜裂，露出后方内甲。画面左侧从掌下翻出长钢片，右侧在手上方和下段各扭出一截。翻片与断面共用轮廓，切口和整片钢板分别受光。
- [门上的电线与火花](../../../src/presentation/stage/command-room/kerrigan-gate.mjs)从下方裂缝两端引出，保留原有闪烁和下落时序。移除旧的矩形故障槽。
- [WCSC 构建记录](../../../.work/queen-storm/gate-08-build.log)。未跑测试或打开入口，正面受力感、手指与翻边的遮挡以及旋转视角待实机判断。

## 07 深色钢门与破损信号

2026-12-30，制作人再次指定[原图](reference.png)，认为 06 的门上标志过密。人族基地大门的归属不变。按原图保留大块暗钢面、窄冷光和破损痕迹。

- [门扇](../../../src/presentation/stage/command-room/kerrigan-gate.mjs)用厚钢截面连续成形，在掌根附近弯折，断口处错位。退下鹰徽、黄黑条、箭头、成排锁销与液压杆。两扇门共用[带擦痕的钢面](../../../assets/ui/tavern/entry/steel.webp)，受大厅灯光和落雷影响。骨刺、黏液、虫群和镜头沿用原有实现。
- 画面右侧保留三道短蓝灯，左侧留一道较暗的灯。两侧断口错开短路，信号短暂变暗，断线处的蓝白弧光照到邻近钢面。少量火星从破口向门内飞出，向下弯落，冷却熄灭。发光、轨迹和遮挡跟随三维场景与大厅时间。系统开启减少动态效果时，保留稳定的信号灯，关闭门上的火花和短路闪光。
- [WCSC 构建记录](../../../.work/queen-storm/gate-07-build.log)。未打开本轮试玩入口，未跑测试或录制视频，钢面明暗、信号可读性及转动时的手掌贴合待实机判断。

## 06 人族基地闸门与落雷

2026-12-30，制作人明确两侧是凯瑞甘扯开的人族基地大门，并要求天空不时落雷，照亮凯瑞甘和下方生物。保留 05 的镜头、姿态、前伸骨刺、黏液和后排虫群。

- 06 历史门扇使用人族 [Foundry](../../../src/presentation/models/industrial/foundry.mjs) 的倒角钢板、梁和管件。门扇在两手位置错开，内缘有黄黑防夹条、断裂锁销与翻起的金属边，外侧有分段蓝灰装甲、液压杆、软管和警示灯。当时复用人族旧化漆面与泰伦鹰徽，07 已停用。门扇保持被扯开的姿态，没有另加开门演出或手掌碰撞。前伸镰刺仍随角色骨翼移动，[甲壳几何](../../../src/presentation/stage/command-room/kerrigan-shell.mjs)由镰刺独立使用。
- [落雷](../../../src/presentation/stage/command-room/kerrigan-lightning.mjs)使用大厅时钟。在异虫出战位连续展示约 2.2–3.3 秒后出现第一道，之后每隔约 5.7–10.8 秒从八条三维分叉路径中换一条，部分有一次较弱的回击。开始时根据视角选取侧方落点，放电期间不跟随镜头转动。落点取[虫群岩脊](../../../src/presentation/stage/command-room/kerrigan-swarm.mjs)的高度。
- 云层局部辉光、上方冷色方向光和落点附近的点光源共用放电时序。模型按自身法线与材质受光，保留原有地平线火光。新增灯不另绘阴影贴图。系统选择减少动态效果时放慢并降低亮度，取消回击。间隔与强度是本轮初值，未加入雷声，不影响局内天气与伤害。
- WCSC 工作区 `npm run build` 已通过，见[构建记录](../../../.work/queen-storm/build.log)。沿用制作人发起测试的约定，未打开本轮试玩入口、未跑测试或录制视频。手掌与门缝的贴合、雷光强弱、旋转遮挡和性能待验。

## 05 表情和可旋转场景 · 历史版本

制作人指出 04 的嘴部表情偏离高清稿，要求前伸骨刺、黏液和后排士兵都有真实纵深。05 保留正面低机位，拖动时[相机](../../../src/presentation/stage/command-room/index.mjs)绕整个场景水平移动，左右各约 43°。凯瑞甘、门框和后排使用同一世界坐标，松手回正。门框保持固定，手掌按待机姿势靠近内缘，未实现手掌碰撞或抓握约束。

- **脸与嘴部。** [面部材质](../../../src/presentation/stage/command-room/kerrigan-face.mjs)在初始姿态为蒙皮网格生成第二套细节坐标。用特写中的眉间、面颊和唇纹补充原材质，保留独立眼球、眼睑、牙齿与舌头。调整上唇峰、下唇弧度、下颌和嘴角骨骼，降低口腔深处的反光。眨眼、咬牙和呼吸仍由骨骼驱动。
- **前景。** 05 旧门框由立体甲片、管束和发光槽组成，06 改为人族闸门。[两侧镰刺](../../../src/presentation/stage/command-room/kerrigan-talons.mjs)从剧情骨架的左右第三翼关节向前延伸，按翼关节位移和转角跟随。黏液沿曲面挂点下垂，连接处加厚，液滴脱离后保留释放位置和速度，再受重力下落。这是局外表现，不是流体求解或战斗判定。
- **后景。** [虫群](../../../src/presentation/stage/command-room/kerrigan-swarm.mjs)通过[资源加载器](../../../src/presentation/stage/command-room/resources.mjs)复用战场 `zergling`、`hydralisk`、`mutalisk` 模型包和各自的待机动画。十只跳虫、四只刺蛇分布在地面，四只飞龙分布在不同高度与纵深。侧翼随相机转动进入视野。实例共用几何与贴图，独立蒙皮和动画相位。地面、碎岩和余烬在三维空间中。只有远方云层和火光使用天空贴图，04 整幅场景图不再加载。

### 05 资源来源

内置 imagegen 以 04 扩展绘景为输入，分别生成[纯天空](../../../assets/ui/versus/05/kerrigan-sky-05.webp)与[甲壳表面](../../../assets/ui/versus/05/kerrigan-chitin-05.webp)。保留[天空提示词](sky-05-prompt.txt)和[甲壳提示词](chitin-05-prompt.txt)，用 `cwebp -q 95 -m 6` 与 `cwebp -q 93 -m 6` 编码。[面部细节](../../../assets/ui/versus/05/kerrigan-face-05.webp)取自下方高清特写，使用 `cwebp -lossless -crop 964 126 256 256`。这些资源随大厅加载，重建 GLB 不会覆盖它们。

## 高清参考 01 · 场景依据

制作人要求先高清化[原图（565 × 353）](reference.png)，随后确认以高清稿对齐场景。以下两张由内置 imagegen 重绘。原图及高清稿均作为制作参考保留。

- [全图（1586 × 992）](reference-hd-01.png)依据原图的仰视构图、双臂高低差和上下逆光补画。[全图提示词](reference-hd-01-prompt.txt)
- [表情与手部近景（2098 × 749）](reference-hd-01-detail.png)以高清全图为输入另行重绘，便于看清眉间、唇齿、掌根与指节。[近景提示词](reference-hd-01-detail-prompt.txt)

两次重绘补充了低分辨率原图无法确认的眉骨纹路、牙齿和手指遮挡关系。全图决定构图与光色，特写补充细节。高清稿已选定，实机结果单独判断。

## 04 场景 · 历史版本

- [凯瑞甘与门框](../../../src/presentation/stage/command-room/kerrigan.mjs)以 16∶10 的 H 纯画面为对照。以双眼、手腕、肩肘、翼关节和腰胯位置调整左右臂伸展、躯干扭转和骨翼角度。角色右手较高，露出手背与拇指，左手贴近右侧门框。正面待机时对齐画面中的接触位置，拖动旋转时手掌随模型离开门框。
- 将眉间、面颊和四肢的紫色纹路按原模型绑定坐标着色。眼周反光跟随眨眼，甲片亮点只跟随呼吸与出战预演。保留原有发辫，[补充的三维发束](../../../src/presentation/stage/command-room/kerrigan-tendrils.mjs)在中立姿态下换算到头骨坐标，每束由四个关节控制，头部转动时根部跟随，末梢错开摆动。
- 内置 imagegen 从高清全图[移去角色与骨翼](plate-04-prompt.txt)，再以无人物版为输入[向上、下扩画](plate-04-extended-prompt.txt)。[主绘景](../../../assets/ui/versus/05/kerrigan-04.webp)与[扩展绘景](../../../assets/ui/versus/05/kerrigan-04-extended.webp)分别用 `cwebp -q 96 -m 6`、`cwebp -q 95 -m 6` 编码。中间取主图，仅在上下边缘衔接扩展区，避免较窄窗口露黑边或重复飞行剪影。两侧甲壳比云层和火光更靠近人物，按同一低机位投影。远方虫群、飞行剪影和闪电来自绘景，没有独立骨骼。

## 01 至 03 迭代记录

- **03 表情与手势。** 制作人要求进一步对齐来图。[角色](../../../src/presentation/stage/command-room/kerrigan.mjs)混合 `SeriousEyes` 和 `AngryEyes`，以 `Eye Blink` 控制眼睑。另用叠加动作压低眉头、微抬上唇、收紧嘴角，随呼吸和预演改变力度。眉骨遮光、眼周紫光与下唇反光使用面部绑定坐标，转身时跟随头部。
- 角色右手高、左手低。按腕骨和指根的位置求出掌面方向，腕部抵消前臂转动，让掌根向外撑，指尖向上收。拇指单独内收，其余四指分节弯曲。原剧情版站姿垂臂，身体按图另作骨骼驱动。骨翼和发辫按关节顺序延迟摆动。
- [参考图](reference.png)由制作人提供。使用内置 imagegen 按[完整提示词](plate-prompt.txt)移除人物及相连的骨翼，补足云层与火光，将结果用 `cwebp -q 92 -m 6` 编码为[背景 01](../../../assets/ui/versus/05/kerrigan-01.webp)。角色由三维骨骼模型单独绘制。
- **02 调整依据。** 制作人反馈 01 与原图差距大。复看主入口，旧孵化架和地台占了上下画幅，景深模糊了身后的战场。02 取消旧架、卵囊和地台，将绘景投到两侧向前弯折的网格上。虫族单独使用低机位，按头顶和手掌取景，保留清晰的云层和火光。正面光减弱，面部单独补冷光，发辫延长并向画面左后方摆动。
- 正面待机时双掌与甲壳边缘在画面中对齐。模型允许独立拖动，手掌随身体转离两侧，不做抓握锁定。切换种族不重置大厅时钟。出战预演时身体上浮，骨翼进一步张开。

## 从本地资产重建

在根目录执行 `python3 -B tools/art/lobby-kerrigan/export.py`。需要本地 `参考/sc2-casc`、资产索引、`参考/tools`，以及 NumPy 和支持 WebP 的 Pillow。复用[剧情模型转换器](../../sc2/build_storymode_ui_packs.py)和[贴图打包工具](../../sc2/pack_shared_textures_webp.py)的单项函数，重建范围仅限本角色。正常构建不需要重新提取资产。

1. 来源为本地 3.1.4 的 `smx1_kerriganinfestedt1.m3` 和 `smx1_kerriganinfested_facialanims.m3a`。[GLB](../../../assets/placeholder-sc2/lobby/smx1_kerrigan.glb)包含 20,434 个三角面、16,592 个顶点与三段面部动作，由[单模型入口](../../../src/presentation/sc2/packs/model-smx1_kerrigan.ts)加载。
2. 躯干和腿翼的遮蔽取原始颜色图 A 通道，头部与头发分别取头部遮蔽贴图 R、G 通道。头发遮蔽使用第二组 UV，发丝裁切使用第一组。头发、脸、翼甲和眼睛分别处理反光与发光。
3. 分包的贴图在 GLB 中保留 256 像素的预览，眼睛和发光等较小资源直接内嵌。[头部、躯干及腿翼三个高清包](../../../src/presentation/sc2/packs/shared-tex-lobby/)按需加载，[彩色贴图](../../../assets/placeholder-sc2/lobby/kerrigan/)最高 2048 像素。单独放在子目录，避免全军纹理重新打包时被清理。不会改写双单位机库的模型清单或其他角色的纹理包。

## 05 构建和画面对照

`npm run build` 通过。开发中一次天空纹理坐标重名导致大厅退回双单位机库，已修正。最后从 [StarCraft3.html](../../../StarCraft3.html) 重新进入对战 → 异虫，本机 Chrome 无头模式 1586×992、1728×852，双倍像素。复看[出战窗口](../../../.work/lobby-kerrigan/05/queen05b-lobby.png)、[按 H 的正面](../../../.work/lobby-kerrigan/05/queen05b.png)、[拖动视角](../../../.work/lobby-kerrigan/05/queen05b-angles.png)、[脸部前后对比](../../../.work/lobby-kerrigan/05/queen05b-expression.png)和[黏液间隔截图](../../../.work/lobby-kerrigan/05/queen05b-drips.png)。左右拖动可见两侧长刺掠过前景，地面队形和飞龙的遮挡关系随视角改变。未录制视频、未跑统一回归或性能测试。表情及场景最终美术待制作人判断。

## 04 构建和画面对照

2026-12-29，`npm run build` 通过。按制作人要求从 [StarCraft3.html](../../../StarCraft3.html) 进入对战 → 异虫，在本机 Chrome 无头模式以双倍像素复看。首轮窄窗露出黑边和重复的飞翼，补上下扩展绘景后复看。保留本地 [1586×992 出战页](../../../.work/lobby-kerrigan/queen04b-full.png)、[与高清全图同构图的 H 纯画面](../../../.work/lobby-kerrigan/queen04b-cinema-preview.png)、[手脸细节](../../../.work/lobby-kerrigan/queen04b-detail.png)、[拖动](../../../.work/lobby-kerrigan/queen04b-turn.png)、[1440×900](../../../.work/lobby-kerrigan/queen04b-narrow.png)和 [1728×852](../../../.work/lobby-kerrigan/queen04b-wide.png)截图。剧情版的脸型、骨翼分叉和手指轮廓与画稿仍有差异。未跑统一回归或性能测试，最终美术待制作人判断。

## 03 构建和画面对照

`npm run build` 已通过。2026-12-29 按制作人要求，从根目录 [StarCraft3.html](../../../StarCraft3.html) 进入对战 → 异虫，在本机 Chrome 无头模式下复看 1728×852、1440×900 两种窗口和双倍像素画面。留存本地[02 细节](../../../.work/lobby-kerrigan/old-detail.png)、[03 细节](../../../.work/lobby-kerrigan/hands3-detail.png)、[出战页](../../../.work/lobby-kerrigan/hands3.png)、[H 纯画面](../../../.work/lobby-kerrigan/hands3-cinema.png)、[拖动](../../../.work/lobby-kerrigan/hands3-turn.png)和[较窄窗口](../../../.work/lobby-kerrigan/hands3-narrow.png)截图。仅检查本次画面，未跑统一回归、性能测试或录制视频。角色面部仍沿用剧情模型，最终美术待制作人判断。
