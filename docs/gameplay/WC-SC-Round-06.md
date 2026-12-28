# 第六轮 · 雪地、沙漠、海岛与地下城

2026-12-27 · [整局入口](../../StarCraft3.html) · [实走路线图](../../.work/round6/routes.png) · [第五轮](WC-SC-Round-05.md)

小精灵在四张图到达 61 个指定路点，371 次地面位置采样均落在可走区域。纷争沙漠的高台与中场原本隔绝，走查中实际购买飞艇完成两次装卸和往返。最终四图走查均未出现页面异常。下表点击路点数可查看实际坐标、时刻和路线记录。

| 地貌与地图 | 路点 | 实走经过 | 同区域对照 |
| --- | ---: | --- | --- |
| 雪地 · 冰川融冻 | [15 / 15](../../.work/round6/final/snow/walk.json) | 南矿、西坡、冰面、蒸汽口、水晶岸、对侧基地、东坡 | [旧林地](../../.work/round6/base/snow/crystal.jpg) → [冰川与雪树](../../.work/round6/final/snow/crystal.jpg) · [浅滩](../../.work/round6/final/snow/shoal.jpg) |
| 沙漠 · 纷争沙漠 | [15 / 15](../../.work/round6/final/desert/walk.json) | 地精实验室、高台、中场、绿洲、北坡、石拱、西滩 | [旧高台边缘](../../.work/round6/ferrytrial/desert/terrace.jpg) → [修订后](../../.work/round6/final/desert/terrace.jpg) · [拱门与仙人掌](../../.work/round6/final/desert/arch.jpg) |
| 海岛 · 天堂岛 | [16 / 16](../../.work/round6/final/island/walk.json) | 棕榈林、礁盘、南矿、遗迹、石梯、潟湖、东西瀑布 | [石梯遮住单位](../../.work/round6/field/island/east-stairs.jpg) → [可见的小精灵](../../.work/round6/final/island/east-stairs.jpg) · [东侧岩岸](../../.work/round6/final/island/cascade-14.jpg) |
| 地下城 · 靛蓝守护者 | [15 / 15](../../.work/round6/final/dungeon/walk.json) | 雾区、冰门、方尖碑、地裂、火炬、北侧坡口、喷泉和西矿 | [旧地面方块](../../.work/round6/base/dungeon/ravine.jpg) → [暗岩与地表过渡](../../.work/round6/final/dungeon/ravine.jpg) · [冰门通行](../../.work/round6/gate/dungeon/ice-wall.jpg) |

## 核查口径

四张图来自用户本机 Reforged 1.36.1.21015 地图库。前三张为冰封王座官方地图，靛蓝守护者 v1.2 是随包收录的社区天梯图，地图头地貌代码为 G。对照 W3E 地表、WPM 通行、W3do 摆放、WTS 说明、SLK 和高清 CASC 的原始数据及素材。未启动原版客户端录制相同机位，也没有执行地图脚本。

[正式入口自动走查](../../scripts/wc3-map-walk.mjs)在 Chrome WebGL2 中从大厅选图开局，通过玩家控制器发出小精灵移动命令，镜头跟随。战场按 20 Hz 推进，使用手动测试时钟加速。为检查地图外沿和遮挡，用单机聊天命令打开全图视野与我方无敌。未传送、直接生成单位、赠送资源或指定战果。邻近水面与特效的补看镜头单独取样，不计入路点。路线图的实线是按采样连接的折线，飞艇以起降点虚线示意，不能作为每一帧都未穿行的证明。

- 采用上一轮小于 65 世界单位的落点门限，实测最大误差 22。天堂岛原东北目标在对侧施工区附近曾停在 264 单位外，改走同侧林缘后到达，原尝试见[失败记录](../../.work/round6/base-island.log)。
- 沙漠最初按星际规则尝试从高台步行，未抵达中场。[首轮记录](../../.work/round6/base-desert.log)与 WPM、WTS 第 8 条一致。改用魔兽规则，经单机指令卡等待地精实验室的原始库存，支付 240 金和 60 木。小精灵装载后[飞往中场](../../.work/round6/final/desert/ferry-outbound-air.jpg)，走完 15 个路点，再由同一飞艇[带回高台](../../.work/round6/final/desert/ferry-homebound-land.jpg)。保留原图隔离，未增设地面捷径。其他三图使用星际规则减少营地干扰。星际规则关闭中立商店，不能直接使用这条飞艇路线。
- 这是场景走查。没有用这些开局判断对战平衡、正常迷雾、联机同步或机器性能。

## 实际修订

**地表和坡岸。** 第八种画笔曾占用图集的 G14-01 天井位置，导致纷争沙漠的草地和地下城的混合地面出现整块深坑。现在按用途保留槽位，普通地面不再和深坑、冰雪、液体冲突。高清原色只在最终着色阶段线性化，附加旋转错位采样减少单一纹理重复。水下的雪画笔保留底色，排除永久积雪和干地压痕。水色使用原表各地貌深度分段，崖壁按地形层号选择两套高清材质，保留冰冠的反向编号。仅处理天然岩岸的禁行侧，不改 WPM。详见[水深、岩岸和石梯](WC-SC-Relief-06.md)。

**装饰与遮挡。** 四图 [8,772 株可采集树](WC-SC-Trees-06.md)使用对应的高清树种。原图非树装饰共 3,247 处，静态模型匹配从 548 处提高到 [3,030 处](WC-SC-Props-06.md)。动态类 217 处另走动画和环境效果。天堂岛八座石梯原有一张覆盖片遮住踏步，还叠加了模型自带的高度。现在按行走面拟合，保留侧柱和实际方向。冰门与大型拱门只对玩家快照中已经可见的地面单位局部淡化，不用门的模型修改实际阻挡。每组处理至多八个近邻单位，密集情况下仍需复核。

**环境动态。** 天堂岛 15 个落水点接入[原始五层瀑布、50 帧贴图和法线序列](WC-SC-Falls-06.md)，依据上下池高差调整落沿。地精照明、火盆、泡泉、蒸汽和雾气利用本机粒子图集，按场景时钟与局部风场运行。靛蓝守护者 159 个 CObl 读取原始位置与比例，按原发射器的六秒寿命和每秒三粒节奏重建，纯装饰不提供腐地加成。墙泉分层出水，喷流、下落和水花以原模型为基准。热带鱼使用本地骨架片段。未逐项运行原生 PKB，粒子、火光、喷流和水体的着色为本工程适配。未增加独立瀑布录音。

| 机位 | 首帧 | 0.25 秒后 | 0.70 秒后 |
| --- | --- | --- | --- |
| 天堂岛西瀑 | [落沿](../../.work/round6/final/island/waterfall.jpg) | [水帘](../../.work/round6/final/island/waterfall-5.jpg) | [尾流](../../.work/round6/final/island/waterfall-14.jpg) |
| 地下城北泉 | [出水](../../.work/round6/final/dungeon/north-pool.jpg) | [喷流](../../.work/round6/final/dungeon/north-pool-5.jpg) | [水花与火光](../../.work/round6/final/dungeon/north-pool-14.jpg) |
| 冰川蒸汽口 | [浅滩](../../.work/round6/final/snow/steam.jpg) | [气泡](../../.work/round6/final/snow/steam-5.jpg) | [雾团](../../.work/round6/final/snow/steam-14.jpg) |

## 本地构建

保留 [第五轮的场景分包与入口](WC-SC-Round-05.md#本地构建)。本地 `npm run build` 使用 [wc3-packs.mjs](../../scripts/wc3-packs.mjs) 处理用户已提供的地图和资源，不改变地图导入和房间协议。场景记录已升级至版本 3，树木缓存为版本 3，装饰与动物为版本 2。需要刷新本地源数据时，先运行 `node --experimental-strip-types scripts/wc3-scenery.mjs`，再按变更选择对应的本机转换脚本，最后重新构建。

| 产物 | 转换脚本 |
| --- | --- |
| 地表与崖壁 | [画笔](../../scripts/wc3-ground.py) · [崖壁](../../scripts/wc3-cliffs.py) |
| 树木、装饰与动物 | [树木](../../scripts/wc3-trees.py) · [静态变体](../../scripts/wc3-doodads.py) · [动物动画](../../scripts/wc3-wildlife.py) |
| 环境效果 | [粒子纹理页](../../scripts/wc3-atmosphere.py) · [瀑布](../../scripts/wc3-falls.py) |

复走命令为 `node --experimental-strip-types scripts/wc3-map-walk.mjs island`，其他三个参数分别为 `snow`、`desert`、`dungeon`。本机详细证据保留在 `.work/round6/`。没有发布或推送本地资产。

## 验收边界

构建 `1d21a43b3240` 实走四条完整路线。最后为半透明小精灵修正了冰门中心的深度遮挡，在[交付构建](../../.work/round6/gate-build.log) `6d4833252286` [复走地下城](../../.work/round6/gate/dungeon/walk.json)，15 处全部抵达。该次没有重复其余三张图。[工程静态和架构检查](../../.work/round6/gate-check.log)已通过，并行 UGC 与酒馆模块曾在中间版本报错，未更改检查规则。[地图、地表、特效与遗迹专项](../../.work/round6/gate-tests.log)通过 75 项，沿用上轮本地资源加载器读取原 PNG。未运行全量 smoke / verify。

天堂岛少数岸段仍有较直的短边，靛蓝守护者北坡口的长直水线与原图连续等高的坡脚相符。原始石梯和悬崖的适配保留通行面，并非原客户端逐顶点重现。未验全图库、跨机、WebGPU 或所有天气组合。
