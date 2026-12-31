# WC-SC 菌毯 02

`PLACEHOLDER_SC2` · Blizzard Entertainment · 本地《虚空之遗》3.1.4.41219 开发期占位材质。参见[用途与重建方法](../../../../tools/art/environment/creep/README.md)。

| 资源 | 原始贴图 | 取样 |
| --- | --- | --- |
| diffuse.webp | Core 的 Creep.dds | 1024²，底色 RGB，按 sRGB 读取 |
| specular.webp | Core 的 CreepSpecularMask.dds | 1024²，保留反光遮罩 RGB |
| edge.webp | Void 的 CreepEdgeNormal_ex2.dds | 1024²，边缘法线 RGB |
| surface.webp | 同一张边缘法线与 Core 的 CreepHeight.dds | 1024²，R 保存边缘图的 Alpha，G 保存高度图的红通道。按各自世界坐标尺度读取 |
| noise.png | Core 的 CreepNoise.dds | 256²，红通道 |

WebP 采用无损编码。边缘法线与透明度分开存放，避免浏览器在解码透明像素时丢失法线。除底色外，各图按线性数据使用。
