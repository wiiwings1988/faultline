# 人族整备舱的环境反射与装甲细纹

[plates.mjs](plates.mjs) 固定了人族 PBR 样片 01 的灯板位置、颜色、强度、模糊参数和细纹随机种子。修改光源布置或纹理算法时，在项目根目录执行 `node tools/art/lobby-optics/bake.mjs`。生成需要 Three.js r170、Playwright、本地 Chrome、支持浮点颜色缓冲的 WebGL 2 以及 libwebp 的 `cwebp`。脚本只使用空白离线页面，普通项目构建直接使用[已烘焙资产](../../../assets/ui/lobby-optics/)。

| 资产 | 生成和采样约定 |
| --- | --- |
| `bay-cubeuv.bin` | 用 `PMREMGenerator.fromScene(stage, .008, .2, 60)` 输出 768 × 1024 的 CubeUV 图集，每个面 256 像素。按 WebGL 原始行序保存小端 RGBA16F，以 gzip 压缩。线性 sRGB、双线性采样，图集已含各档粗糙度的反射，不再生成 mipmap。 |
| `enamel-grain.webp` | 1024 × 1024 的三通道细纹和划痕，无损 WebP。保留画布行序与各通道数值，无颜色转换，重复平铺，使用 mipmap 和 4 倍各向异性过滤。 |

[loadBayOptics()](../../../src/presentation/stage/command-room/bay-optics.mjs) 异步解压和解码，两张图均不翻转 Y。首次使用后保留可复用的像素源，每次调用返回新的 `envMap` 和 `grain`。调用方需在退出场景或取消加载时分别释放纹理。运行时依赖浏览器原生 gzip 解压和 WebP 解码。更新 Three.js 后需核对 CubeUV 布局再重新生成。
