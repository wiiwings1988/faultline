# 对战大厅刺蛇的贴图坐标与遮蔽

**PLACEHOLDER_SC2**。本目录保留原刺蛇大厅的附加数据。2026-12-29 出战展示改用[凯瑞甘](../lobby-kerrigan/README.md)，不再加载下列三项附件。双单位机库仍使用原刺蛇 GLB 与动作。战场模型和通用转换器保持原样。

## 坐标差异

`SMX1_HydraliskBody` 在本地 T1B 模型的漫反射、高光、法线和遮蔽层均指定 `uvSource=10`，对应第四组坐标 `uv3`。现有 StoryMode GLB 只保留了 `uv0` 和 `uv1`，这两组身体坐标相同。按现有 1024² 身体颜色图对 14,452 个身体三角形中心取样，原坐标有 4,834 个中心落在近黑区域（RGB 最大值小于 11），用第四组坐标时为 0。这是源资产采样结果，未计算镜头内可见面积。

| 文件 | 内容和用法 |
| --- | --- |
| `hydralisk-uv3.bin` | 无头小端有符号 16 位整数对，按 GLB 身体顶点顺序排列。9,817 对共 39,268 字节。每个分量除以 2048，只替换名称完全等于 `SMX1_HydraliskBody` 的网格的 `uv`。附肢和眼保持原样。 |
| `hydralisk-body-ao.webp` | 身体 `SMX1_HydraliskBody` 使用 `mods/liberty.sc2mod/base.sc2assets/assets/textures/smx1_hydraliskt1_spec.dds` 的 B 通道，沿用替换后的身体坐标。 |
| `hydralisk-parts-ao.webp` | 附肢 `SMX1_HydraliskBodydd` 使用 `campaigns/swarm.sc2campaign/base.sc2assets/assets/textures/smx1_hydraliskt1_parts_spec.dds` 的 G 通道，保留原 `uv0`。 |

两张遮蔽图均为原尺寸 1024² 无损灰度图，保持原行序。使用 `NoColorSpace`、`flipY=false`，按 `uv` 读 R 通道。现有金属度与粗糙度合图的 R 通道未保留原遮蔽。

## 重新导出

在项目根目录执行 `python3 -B tools/art/lobby-hydralisk/export.py`。依赖 Python、NumPy、支持 WebP 的 Pillow 和本地 `参考/tools` 的 M3 解析器。使用已解出的 `参考/sc2-placeholder/raw/m3_cache/` 下的两张 DDS 及 `campaigns/swarm.sc2campaign/base.sc2assets/assets/storymodecharacters/zerg/smx1_hydraliskt1b/smx1_hydraliskt1b.m3`。

脚本按材质名定位唯一部件，核对图层通道、身体顶点位置和三角形索引顺序。若原模型和[大厅 GLB](../../../assets/placeholder-sc2/terran/models/smx1_hydralisk.glb) 不对应，导出会在写入前停止。
