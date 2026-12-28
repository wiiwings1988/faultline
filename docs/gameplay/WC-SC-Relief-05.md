# 魔兽原图的浅滩、河岸和坡口

[主入口](../../StarCraft3.html) · [兼容规则](WC-SC-Compatibility.md) · [地形与天气要求](../Faultline-Terrain-Weather.md) · [几何专项](../../tests/environment-crosscraft-relief5.test.mjs)

## 原图证据

本轮在本机打开了 [Weather-02](../../.work/round5/ref-weather.jpg) 和 [03.3 固定版本](../../.work/round5/ref-storm.jpg)，对照原有岸线、风场、地表受光和正式舞台约 40° 的战场机位。随后读取本地原版地图的 W3E 与 WPM。以下数字是投影到工程 16 世界单位网格的数量。

| 地图 | 网格宽高 | 可走浅滩 | 有明确坡道标记的通行格 |
| --- | --- | ---: | ---: |
| 回音群岛 (2)echoisles | 384 × 288 | 21,224 | 0 |
| 扭曲草地 (4)twistedmeadows | 480 × 480 | 11,460 | 0 |
| Bandit Ridge (2)banditridge | 384 × 384 | 0 | 682 |

前两图的 WPM 标志 8 区域均对应有水、可走、不可建造的低地。第三图用来检查坡道。美术采样读取[本地场景数据](../../src/presentation/stage/environment/warcraft-scenery.mjs)提供的浅水和淹没范围，不以单个地表笔刷猜测水域。未命中本地包时不额外推断可走浅滩。

## 表现与规则边界

- [原图高度](../../src/presentation/stage/environment/source-relief.mjs)继续使用导入的真实采样。魔兽原图不再经过星际地图按 72 单位台阶估算的装饰地基流程。水面、岩层和岸缘的显示修订不写回通行层。为消除陡坡顶反向遮挡脚下的问题，[公共测量](../../src/domain/field-layout.ts)另在四邻全部可通行且带坡道标记的内部顶点分摊升高量，限制在原高程上下 9 个世界单位内。鼠标选点、单位贴地和地表网格共同使用这份测量；坡顶、坡脚的干地与河道保持原样。
- [水面采样](../../src/presentation/stage/environment/storm/warcraft-survey.mjs)以可走浅滩各顶点的实测高程为锚点，将相邻深水的显示层连成同一水域。无浅滩的孤立池仅取该池的低岸高度。原河床和深水位仍留在原处。近岸显示水面可高于不可通行河槽，不产生新通路。水面覆盖和深浅色使用 5 × 5 邻域做过渡。压在水面上的非通行岸缘只在显示网格上削角，回音群岛涉及 252 个顶点，扭曲草地 3,339 个。与任何可走格或坡道相邻的顶点一律不动。
- [浅滩材质](../../src/presentation/stage/environment/storm/warcraft-water.mjs)与正式舞台共用光照、风向、纹理噪声和模拟时间。水膜高出原浅滩 0.54 个世界单位用于消除深度争抢。浮物使用 waterHeightAt 读取同一三角面，雨滴也使用显示层的落点高度。装饰专用 heightAt 根据不可走岸沿的显示削角调整落点。走出原图风貌时恢复原天气贴图和坡口法线，释放新增网格、材质。
- [悬崖岩层](../../src/presentation/stage/environment/storm/warcraft-cliff.mjs)按实际干燥坡面的落差与走向生长。完整足迹必须避开每个可走格、坡道格和水面格。平坦的通行禁区不会单凭阻挡标记生成凸石。坡口基于公共测量的几何顶点与投影，额外在上下沿平滑显示法线，避免把坡面误画成岩壁。

## 检查记录

[专项](../../tests/environment-crosscraft-relief5.test.mjs)七项通过，覆盖浅滩与桥面区分、可走格四角不变、跨分块水面接缝、岩层完整足迹、浮物两种三角面、不可通行岸边的削角、坡道着色和退出风貌后的恢复。另以本地三张原图扫描生成几何，新增岩层未出现顶点进入通行格、坡道或淹没区的情况。后续修订中对水面覆盖超过 65% 的相邻采样点统计，回音群岛最大落差约 0.754，扭曲草地约 3.400。该统计只衡量连续水面内部，不涵盖真正的岸壁。

主入口镜头检查使用可移动的小精灵，全图显示和无敌已开启，便于按相同路线检查美术。没有据此判定正式比赛平衡、迷雾或多人同步。首轮实拍已显示浅水，但下列首轮截图仍能看到随地表逐格下折的色带，故继续按连通水域重算表层。

| 机位 | 旧版 | 首轮 | 后续复拍 |
| --- | --- | --- | --- |
| 回音群岛西侧浅滩 | [直角槽](../../.work/round5/base/echo/west-ford.jpg) | [初版水膜](../../.work/round5/field/echo/west-ford.jpg) | [西侧浅滩](../../.work/round5/final/echo/west-ford.jpg) |
| 扭曲草地河湾 | [裸露断面](../../.work/round5/base/twisted/river.jpg) | [初版水膜](../../.work/round5/field/twisted/river.jpg) | [河湾](../../.work/round5/final/twisted/river-matched.jpg) · [北岸](../../.work/round5/final/twisted/north-ford.jpg) |
| Bandit Ridge 北坡 | [原角度](../../.work/round5/base/ridge/north-ramp.jpg) | [坡肩复核](../../.work/round5/field/ridge/north-ramp.jpg) | [北坡](../../.work/round5/final/ridge/north-ramp.jpg) |

初次按连通区延展水面后的[河湾对照](../../.work/round5/review/twisted/river-matched.jpg)仍有深色折痕和直角切口。后续修订新增岸缘削角和水面深度写入，避免合成阶段读取旧的河槽剖面。

构建 9ab9fb5931c4 的复拍中，西侧浅滩和河湾中原有的垂直折层已不可见。扭曲草地的狭长半岛局部岸线仍偏直，Bandit Ridge 北坡仍能看到横向明度差。装饰专用 heightAt 已完成定点测试和正式入口复走。[最终西岸](../../.work/round5/delivery/echo/west-shore.jpg) · [最终河湾](../../.work/round5/delivery/twisted/river-matched.jpg)。未逐图检查全部魔兽地图库、各风貌和天气组合，也未做 WebGPU、帧耗或制作人美术验收。
