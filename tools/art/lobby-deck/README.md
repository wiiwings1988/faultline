# 对战大厅地板贴图

在项目根目录运行 `node tools/art/lobby-deck/bake.mjs`。脚本使用项目已有的 `@napi-rs/canvas` 和本地 libwebp 的 `cwebp`，直接调用 [人族转台与烟雾](../../../src/presentation/stage/lobby-hangar-deck.mjs) 和 [虫、神两族地板](../../../src/presentation/stage/command-room/bases.mjs) 的原始纹理函数。调整这些函数后重新生成 [无损 WebP](../../../assets/ui/lobby-deck/)，再按项目流程构建。普通构建直接使用已有图片。

[05 大厅](../../../src/presentation/stage/command-room/deck-textures.mjs) 按需并行解码这些数据，缓存图片，每次进入时单独创建并释放 GPU 纹理。人族军械库只读取停机坪钢板，保留画布的行方向。颜色用 sRGB，法线和粗糙度保留线性数值。转台和旧烟雾贴图仍保留，雷诺的烟雾由单独的动作模块生成。凯瑞甘和[阿塔尼斯](../lobby-artanis/README.md)改用各自的战场背景，普通出战页不再解码旧虫族与神族地台贴图。

[凯瑞甘 17](../lobby-kerrigan/README.md)的人族闸门复用[暗钢纹理](../../../assets/ui/tavern/entry/steel.webp)，按 sRGB 取色，同一张图提供细微凹凸。闸门不再请求旧化面漆和鹰徽。普通地台烘焙不重写这张图。

经典双单位机库仍可单独调用 `ensureBuilt(anisotropy)`。它保留同步生成方式，无需加载 05 大厅图片。
