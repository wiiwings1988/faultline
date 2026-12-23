# 战役近景的环境反射

在项目根目录运行 `node tools/art/campaign-optics/bake.mjs`。生成器使用 Three.js r170、项目已有的 Playwright 和本机支持 WebGL 2 浮点颜色缓冲的 Chrome，在离线空白画布内生成[三份环境图](../../../assets/ui/campaign-optics/)。不需打开游戏。重新绘制背景或更新 Three.js 后需重新核对朝向、亮度和图集布局。

## 配光

[战役运行时](../../../src/presentation/sc2/packs/portrait-optics.ts)读取下表中的人族和神族环境图。刺蛇保留画面中的日食，表面反射改用[对战大厅的 `hive-cubeuv.bin`](../lobby-optics/README.md)，每面 256 像素。此处生成的 `hydra.bin` 仅保留作旧版对照。

[生成器](bake.mjs) 从[战役背景](../../../assets/ui/campaign/02/)采样远景的低频色彩，另行构造有方向的高动态范围光源和镜头一侧的反射。背景在 −Z，镜头在 +Z，+Y 向上，−X 为画面左侧。以下均值按最高分辨率六个面的立体角加权，使用线性 sRGB 亮度系数。它们描述环境本身，实机还会受到直射光、表面粗糙度、反射强度与色调映射影响。

| 环境图 | 色彩来源 | 反射特征 | 平均亮度 | 朝镜头一面的平均亮度 |
| --- | --- | --- | ---: | ---: |
| `marine.bin` | human.webp | 左后日落、云隙与工业桥灯，正面有暖色补光和偏冷的天空反光 | 0.382 | 0.404 |
| `hydra.bin` | brood.webp | 左后暗日与火红日冕，紫白弧光和细小冷光反射在甲壳和湿膜上 | 0.302 | 0.228 |
| `templar.bin` | choir.webp | 蓝天、金环和圣城尖顶，亮地平线下方保留深色云海，金甲能映出明暗分界 | 0.590 | 0.592 |

## 文件与采样

- 512 × 256 的等距柱状 HDR 天空经过 `PMREMGenerator.fromEquirectangular()` 预滤波，生成每面 128 像素的 384 × 512 CubeUV 图集。每份文件均为 gzip 压缩的小端 RGBA16F，解压后 1,572,864 字节。三份压缩文件共约 1.09 MiB。
- 完成预滤波后，半浮点尾数的小数部分舍入至 7 个二进制位。保留完整指数范围，正规数与未量化半浮点值的相对误差上限约 0.39%，三个文件合计节省约 32% 压缩体积。
- 按 WebGL 原始行序读取为 `Uint16Array`，构造 `DataTexture`，使用 `RGBAFormat`、`HalfFloatType`、`CubeUVReflectionMapping` 和 `LinearSRGBColorSpace`。放大缩小均用 `LinearFilter`，关闭 `flipY` 与 `generateMipmaps`。图集内已含高粗糙度需要的额外滤波层。
