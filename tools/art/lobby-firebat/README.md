# 大厅火蝠 · PLACEHOLDER_SC2

2026-12-29 主线出战展示改用[军械库雷诺](../lobby-raynor/README.md)。本页保留旧版做法。原人族对战大厅使用本地《星际争霸 II》自由之翼军械库的 `SM_Firebat`。该资产仅限开发期临时占位，退场规则见[参考资产手册](../../../docs/Classic-Reference-Assets.md)。本工具独立更新大厅展示素材，保留战场火蝠及其他角色。

## 重建

在项目根目录运行以下命令。需要本地 `参考/sc2-casc`、`参考/sc2-placeholder/data` 和 `参考/tools`，以及 Python 3、NumPy、Pillow、项目所用的 Node.js 和 Three.js，命令行需能直接调用 Blender。

```sh
python3 -B tools/art/lobby-firebat/export.py
```

导出脚本只调用[共用转换器](../../sc2/build_storymode_ui_packs.py)中的单模型转换函数，跳过军械库货箱 `Standard_6`，贴图长边上限沿用独立样片的 2048 像素。模型内保留 `Stand`、`Stand Work`、`Stand Work 01`、`Stand Work 02` 和 `Stand_01`。导出不重写三族清单。临时解包与采样数据在本工具目录下自动清理。

[geometry.mjs](geometry.mjs) 在 `Stand` 的第 1.85 秒采样骨骼变换后的顶点和法线。[occlusion.py](occlusion.py) 用 Blender 的 BVH 在半径 0.15 内烘焙局部遮蔽。每个顶点对应一个可见度字节，255 表示完全可见。参考姿势的遮蔽会随网格运动，无法反映每帧的接触变化。

## 配套产物

单模型导出生成内嵌贴图的 GLB。工作区若已执行[公共贴图拆包](../../sc2/pack_shared_textures_webp.py)，则 GLB 的 `images[].extras` 记录高清包和贴图地址，大厅通过 `parseSc2Gltf` 加载它们。两种形式使用同一套网格与遮蔽数据。拆包会重写其他单位的资源，无需为单个角色重跑。火蝠的六张原始贴图实际均为 1024 × 1024。机舱的环境反射和细纹另见[光照资产](../lobby-optics/README.md)。

- [展示模型](../../../assets/placeholder-sc2/terran/models/sm_firebat.glb)和[懒加载入口](../../../src/presentation/sc2/packs/model-sm_firebat.ts)对应同一套骨骼、材质和动作。
- [顶点可见度](../../../assets/placeholder-sc2/lobby/firebat-ao.bin)与[部件表](../../../assets/placeholder-sc2/lobby/firebat-parts.json)按蒙皮网格的遍历顺序排列，每段记录材质名、起始字节和顶点数。多个部件共用材质名。替换模型时需一起重建，以免绑定错位。

独立样片的初始包包含 12,140 个三角面、9,378 个顶点、5 段可见度数据。旧版火蝠展示使用上述四个产物，运行时无需本地参考库或 Blender。
