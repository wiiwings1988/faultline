# 对战大厅 · 刀锋女王凯瑞甘 05

2026-12-29，制作人指定[这张图](reference.png)作为虫族出战界面凯瑞甘的依据。角色沿用本地剧情版高模，限开发期 `PLACEHOLDER_SC2`，退场要求见[参考资产手册](../../../docs/Classic-Reference-Assets.md)。这是大厅展示角色，不加入参战编制。战役、双单位机库和战场仍用各自的资产。

## 05 表情和可旋转场景

制作人指出 04 的嘴部表情偏离高清稿，要求前伸骨刺、黏液和后排士兵都有真实纵深。05 保留正面低机位，拖动时[相机](../../../src/presentation/stage/command-room/index.mjs)绕整个场景水平移动，左右各约 43°。凯瑞甘、门框和后排使用同一世界坐标，松手回正。门框保持固定，手掌按待机姿势靠近内缘，未实现手掌碰撞或抓握约束。

- **脸与嘴部。** [面部材质](../../../src/presentation/stage/command-room/kerrigan-face.mjs)在初始姿态为蒙皮网格生成第二套细节坐标。用特写中的眉间、面颊和唇纹补充原材质，保留独立眼球、眼睑、牙齿与舌头。调整上唇峰、下唇弧度、下颌和嘴角骨骼，降低口腔深处的反光。眨眼、咬牙和呼吸仍由骨骼驱动。
- **前景。** [门框](../../../src/presentation/stage/command-room/kerrigan-gate.mjs)由立体甲片、管束和发光槽组成。[两侧镰刺](../../../src/presentation/stage/command-room/kerrigan-talons.mjs)从剧情骨架的左右第三翼关节向前延伸，按翼关节位移和转角跟随。黏液沿曲面挂点下垂，连接处加厚，液滴脱离后保留释放位置和速度，再受重力下落。这是局外表现，不是流体求解或战斗判定。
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
