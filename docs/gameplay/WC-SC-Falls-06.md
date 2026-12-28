# 天堂岛 · 原图瀑布

[装配与取样](../../src/presentation/stage/environment/warcraft-falls.mjs) · [本地转码](../../scripts/wc3-falls.py) · [场景接线](../../src/presentation/stage/environment/warcraft-doodads.mjs) · [专项用例](../../tests/environment-crosscraft-falls6.test.mjs)

在本机 `02-冰封王座官方/(4)paradiseislands.w3x` 中读到 15 处 `LWw0`。每个点保留原图锚点、朝向和三轴缩放。可见水流由原始水帘网格和序列贴图生成，原有环境发射器继续提供水花与雾。没有改变地图高程、寻路、碰撞或战争迷雾。

## 原始模型与时间

来源为用户提供的重制版 1.36.1.21015 本地档案，属 `PLACEHOLDER_WC3`。

- `war3.w3mod:doodads/doodadskins.txt` 的 `LWw0` 指向 `Doodads/Terrain/CliffDoodad/Waterfall/Waterfall`。使用高清层同路径的 `waterfall.mdx`，原始 `Stand 1` 与 `GLBS` 周期均为 1,633 毫秒。
- 按 `KMTF` 表中的实际纹理 ID 与帧时间提取。四套彩色序列和一套共享动态法线各 50 帧，另有一张底色。前 49 个间隔约为 33 或 34 毫秒，最后一个时间键位于 1,633 毫秒。播放以对局时间按最近关键帧采样，点位相位稳定，不受相机移动、页面刷新率或暂停时间影响。
- 动态关节只有模型局部 X 向的 `KGTR` 平移。转码时按每顶点的四路蒙皮权重计算各帧位移，保留到 0.01 原始单位。运行时与水纹帧同步采样。相位只随点位改变。
- 彩色贴图来自 `_hd.w3mod:_tilesets/z.w3mod:replaceabletextures/water/`。法线来自 `_hd.w3mod:textures/water/war3_waterfallblurred_####_normal.dds`。本次只为沉没的遗迹地貌 `Z` 使用这组水色。其他地貌未套用天堂岛水色。

| 原始网格 | 每处三角面 | 纹理与作用 |
| --- | ---: | --- |
| WaterSpray | 192 | WaterSpray_Diff，上游水花 |
| Waterfall_Outer | 200 | WaterFallBig_Diff，主水帘与动态法线 |
| Waterfall_Outer | 100 | WaterFallFade_Diff，入口和出口的过渡与动态法线 |
| Waterfall_Mist1 | 64 | WaterFallMist_Diff，下游薄雾 |
| Waterfall_BackColor | 300 | WaterFallUnderColor_Diff，瀑布内层底色 |

合计 251 个 DDS 输入，打包为六张 WebP 图集。转码运行 `python3 -B scripts/wc3-falls.py`，仅生成本地 `.work/wc3/falls.json`，当前版本 1。临时解包目录随脚本退出清理。主工程通过 `landscapeAssets.falls` 在需要该素材的场景按需加载。当前地图合并为五个绘制批次，共 12,840 个三角面。

## 地势与重叠

天堂岛原图点位的缩放为 0.6431 到 1.0。模型平面长度按 3/8 转换。沿各自的出水方向在两侧各取三个水面高度，采用中值排除偶发的高岸。再沿落差寻找中点，按真实上下游高度调整垂直跨度。天堂岛 15 处都找到约 47–48 个战场单位的落差。没有明显顺流落差的位置不生成悬空水帘。

初次观察发现模型下半截被斜崖遮挡。修正后让弧形水头略靠近上游，主水帘悬离斜面，每帧位移后用实际水面约束顶点。对相邻、同向且覆盖范围相交的水流分摊透明度，使用正常混合。两处完全重合的同向水帘各取一半权重，方向相反或距离较远的水流独立。边缘按横向位置渐隐。落水保持深度测试且不写透明深度。

## 复核范围

局部白盒复核使用实际地图文件、原图场景记录、正式高度与水面接口、FieldCamera 和 Chrome WebGL2 战场渲染器。西段中心约为 `(2270, 514)`，东段约为 `(3750, 510)`。在内存中检查两处落沿和水流变化，15 处均有网格，退出后瀑布组清空。全局明暗、天气与合成效果见[第六轮正式入口记录](WC-SC-Round-06.md)，包括[东侧水帘](../../.work/round6/final/island/cascade-14.jpg)和[西侧落沿](../../.work/round6/final/island/waterfall.jpg)。白盒组件检查不能证明完整地貌或制作人验收通过。

`node --experimental-strip-types --test tests/environment-crosscraft-falls6.test.mjs` 的五项检查通过。覆盖顺流高差、平地回退、叠放透明度、横向尺度、动画与地表接触、循环、暂停、镜头范围和资源释放。未运行整局构建或全套回归，未接原版独立瀑布循环录音，未做流体物理或 WebGPU 性能验收。
