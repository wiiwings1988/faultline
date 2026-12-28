# 魔兽原图的水深、悬崖和天堂岛石梯

[正式入口](../../StarCraft3.html) · [上一轮浅滩与坡口](WC-SC-Relief-05.md) · [地形与天气要求](../Faultline-Terrain-Weather.md) · [几何专项](../../tests/environment-crosscraft-relief6.test.mjs)

## 地图核查

本机用制作人提供的四张图核对 W3E 高程及水位、WPM 通行掩码和投影后的地形。表中每格为 16 个世界单位。水深保留原表单位，供着色采样。浅滩统计已扣除与通行坡道重叠的部分。

| 地图 | 网格 | 可走坡道 | 可走浅滩 | 最大水深 | 原始崖壁顺序 |
| --- | ---: | ---: | ---: | ---: | --- |
| 冰川融冻 · glacialthaw | 384 × 384 | 422 | 14,196 | 102 | CIsn / CIrb |
| 纷争沙漠 · desertstrife | 288 × 288 | 1,098 | 9,532 | 166 | CBde / CBgr |
| 天堂岛 · paradiseislands | 384 × 384 | 519 | 46,917 | 166 | CZdi / CZlb |
| 靛蓝守护者 · indigokeeper_s2_v1.2 | 384 × 384 | 1,332 | 18,969 | 188 | CGdi / CGsq |

靛蓝守护者有 234 格同时落入浅滩和通行坡道，本轮优先保留坡面，水色在相邻湿格内过渡。纷争沙漠的四处开局高地在原始 WPM 中已经与中央区域隔开。地图 WTS 第 8 条和各高地的地精实验室对应飞艇往返的玩法。本轮保留这处隔离，不用视觉坡道连通。

## 材质与形状

- [水深取样](../../src/presentation/stage/environment/storm/warcraft-depth.mjs)从 W3E 左下角起算，每 48 个世界单位取原图一个顶点。按本机 `参考/wc3-placeholder/raw/war3.w3mod:terrainart/water.slk` 四套浅深水 RGBA 及 `ui/miscdata.txt` 的 10、64、72 分段插值。25 附近生成碎浪，地下城波速与其他三图采用 12 比 15 的原表帧率比。[水面](../../src/presentation/stage/environment/storm/warcraft-water.mjs)将色阶叠到本项目统一光照、风、时间和深浅过渡上，保留通行掩码与水深的区别。底色响应和泡沫强度经过本地调整，未复原原客户端的完整着色器。
- [本地离线脚本](../../scripts/wc3-cliffs.py)从用户提供的高清包提取 B、G、I、Z 的两套崖壁漫反射、法线和 ORM，写入 `.work/wc3/ground/wc3cliff-*.json`。每层为 496 像素原色内容与 8 像素环绕边，供本地地表图集使用。`PLACEHOLDER_WC3` 素材不纳入源码。冰川的 CIsn 使用 Cliff1、CIrb 使用 Cliff0，其余三张图按原顺序，未指定的 15 采用 1。[断面](../../src/presentation/stage/environment/storm/warcraft-cliff.mjs)按天然岩层或石砌边缘区分轮廓，分块共用世界坐标采样，石层完整投影避开通行格、水域和坡道。
- [天堂岛石梯](../../src/presentation/stage/environment/warcraft-stairs.mjs)的四种原始模型已按 +X、+Z、−X、−Z 下坡方向预旋转。八个位置的摆放角都是 0。旧表现叠加了模型内的 48.3 高差，还将一张 17 面的覆盖片当作实体踏面，导致小单位被盖住、整张图集铺在坡上。现剔除这张特定覆盖片，在源模型坐标中细分踏面，保留 UV、真实台阶起伏与两侧柱饰。每个实例按独立比例和方向投到公共地表，复用原材质。只读原始数据和高程，未修改单位贴地、选点或通行。
- [海岛崖岸](../../src/presentation/stage/environment/storm/warcraft-survey.mjs)上一轮使用固定最大削角量，遇到面向水域的两层陡崖仍留下直角。此次只在 Z 图块的不可通行崖边，根据邻接水面、坡面落差与凸角改变显示层的削角量，保留显式砌石、瀑布四周 126 单位范围以及每个可通行格的四角。天堂岛与修前对比，有 949 个不接触通行格的顶点变化，距离最近瀑布点 126.15 个世界单位。没有改变水面顶点或原始地形。

## 验证边界

本轮六项和上一轮七项地形专项通过，覆盖水色分段、首尾顶点与原图方向、跨分块水面与岩层接缝、桥面及坡面保护、海岛峭壁削角边界、四种石梯的非等比缩放、贴地和 UV 保留。另用本机天堂岛原始 GLB 几何与八座石梯的位置，沿每座中央通道取 43 × 37 条垂直射线。12,728 处均有踏面，落点高于公共地表约 0.43–3.16 个世界单位，未包含侧柱区域。

正式入口由主会话统一构建和走查。本轮对照 `2931dd2722c6` 与 `3f2258da4f0e` 的同机位截图。天堂岛东梯在 01:37 能看见小精灵，南梯整幅图集拉伸已消失。靛蓝守护者北侧上坡口仍是一段较直的水边，原始坡脚和水深在这一段连续等高，保留其轮廓。

| 机位 | 早期画面 | 修订后 |
| --- | --- | --- |
| 天堂岛东梯 | [梯面挡住小精灵](../../.work/round6/field/island/east-stairs.jpg) | [同机位踏面](../../.work/round6/review/island/east-stairs.jpg) |
| 天堂岛南梯 | [整张图集被铺满](../../.work/round6/field/island/ruins.jpg) | [台阶与侧柱](../../.work/round6/review/island/ruins.jpg) |
| 冰川融冻 | [浅滩](../../.work/round6/base/snow/shoal.jpg) | [冰蓝水色](../../.work/round6/review/snow/shoal.jpg) |
| 纷争沙漠 | [浅滩](../../.work/round6/base/desert/tide.jpg) | [沙岸水色](../../.work/round6/review/desert/tide.jpg) |
| 天堂岛 | [潟湖](../../.work/round6/base/island/lagoon.jpg) | [深浅过渡](../../.work/round6/review/island/lagoon.jpg) |
| 靛蓝守护者 | [北侧水池](../../.work/round6/base/dungeon/north-pool.jpg) | [地下水色](../../.work/round6/review/dungeon/north-pool.jpg) · [坡脚](../../.work/round6/review/dungeon/upper-stairs.jpg) |

[东瀑布修前](../../.work/round6/review/island/cascade-14.jpg)与[修后](../../.work/round6/final/island/cascade-14.jpg)对照，右上岸壁连续的两道大直角变成了斜向岩岸，瀑布仍落在原水口。[西瀑布修前](../../.work/round6/review/island/waterfall.jpg)与[修后](../../.work/round6/final/island/waterfall.jpg)对照，右岸有局部变化，近水处仍能看出较直的岩壁和小块折角。

本地镜头检查使用全图显示和无敌，供地形、通路和单位遮挡核验。没有以此替代正常对局、帧耗、跨渲染后端或制作人美术验收。截图和原始图集留在本机工作目录。
