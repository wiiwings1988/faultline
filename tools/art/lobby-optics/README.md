# 对战大厅的环境反射与装甲细纹

[plates.mjs](plates.mjs) 固定了人族 PBR 样片 01 的灯板位置、颜色、强度、模糊参数和细纹随机种子。修改光源布置或纹理算法时，在项目根目录执行 `node tools/art/lobby-optics/bake.mjs`。生成需要 Three.js r170、Playwright、本地 Chrome、支持浮点颜色缓冲的 WebGL 2 以及 libwebp 的 `cwebp`。脚本只使用空白离线页面，普通项目构建直接使用[已烘焙资产](../../../assets/ui/lobby-optics/)。

[hive.mjs](hive.mjs) 单独生成虫族孵化室反射图。在项目根目录执行 `node tools/art/lobby-optics/hive.mjs`，依赖与上面相同，无需 `cwebp`。采样中心位于舱内高度 12，面向镜头为 +Z。顶上和左前方的弧形裂隙形成狭长冷白高光，底色为暗酒红，保留湿膜与硬壳之间的反光差异。此图与战役刺蛇共用，卵囊反射沿用原刺蛇大厅的位置。2026-12-29 [凯瑞甘 02](../lobby-kerrigan/README.md)取消孵化室陈设，保留低强度的原反射，未重烘共用反射图。

| 资产 | 生成和采样约定 |
| --- | --- |
| `bay-cubeuv.bin` | 用 `PMREMGenerator.fromScene(stage, .008, .2, 60)` 输出 768 × 1024 的 CubeUV 图集，每个面 256 像素。按 WebGL 原始行序保存小端 RGBA16F，以 gzip 压缩。线性 sRGB、双线性采样，图集已含各档粗糙度的反射，不再生成 mipmap。 |
| `hive-cubeuv.bin` | 沿用人族图集的 PMREM 参数、编码和采样方式，解压后 6 MiB。按六个最高分辨率面的立体角加权，线性亮度均值约为 0.251，人族整备舱约为 0.376。该值仅描述环境图，不包含场景灯光、表面材质与后处理。 |
| `enamel-grain.webp` | 1024 × 1024 的三通道细纹和划痕，无损 WebP。保留画布行序与各通道数值，无颜色转换，重复平铺，使用 mipmap 和 4 倍各向异性过滤。 |

[loadBayOptics()](../../../src/presentation/stage/command-room/bay-optics.mjs) 异步解压两张反射图，均不翻转 Y。首次使用后保留可复用的像素源，每次调用返回新的 `envMap` 和 `hive`。人族军械库改用雷诺后，大厅不再预载旧火蝠的装甲细纹。调用方需在退出场景或取消加载时分别释放纹理。运行时依赖浏览器原生 gzip 解压和 WebP 解码。更新 Three.js 后需核对 CubeUV 布局再重新生成。
