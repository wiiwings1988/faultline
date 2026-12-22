# 地貌首件 01 的制作与重建

[制作目录](../../../../docs/maps/terrain-art/production/catalog.json)是款号与名称来源。[看样入口](../../../../docs/maps/terrain-art/atlas-01/README.md)区分概念、离线模型、GM 图鉴和地图实机。以下命令均在项目根目录运行。

## 资源

Python 使用 NumPy、SciPy 和 Pillow。维护记录与 PDF 另需 ReportLab，工作簿导出依赖带有 `@oai/artifact-tool` 的 Node 环境，可用 `ATLAS_NODE_HOME` 指定。Blender 5.2 用于组图，不依赖游戏渲染。

```sh
python3 -B tools/art/environment/atlas/surfaces/generate.py
python3 -B tools/art/environment/atlas/nature/build.py
python3 -B tools/art/environment/atlas/structures/build.py
python3 -B tools/art/environment/atlas/edges/build.py
node tools/art/environment/atlas/catalog.mjs
npm run build
```

| 来源 | 产物与使用方法 |
| --- | --- |
| [地表](surfaces/README.md) | 6×6 图集，左上起按款号排列。每格 512 像素，内侧有效 496，两侧各 8 像素回绕。RGB 掩码依次为粗糙、金属、发光。 |
| [自然装饰](nature/README.md) | `nature.glb`，D01–D21 按款号独立分组，底部保留入土。 |
| [结构装饰](structures/README.md) | `structures.glb`，D22–D51，含桥、棚屋、仓储、机具和遗构。 |
| [断面和衔接](edges/README.md) | `edges.glb`，E01–E14 以及 D52-01。共用 nature 的基础网格和微表面生成工具。 |
| [已有树岩组合](../terrain-lab/tree/README.md) | D52-02 沿用 `assets/environment/terrain-lab/01/tree.glb`，不重复打包。 |

### 组合和战场位置

`node tools/art/environment/atlas/catalog.mjs` 读取正式款号、`atlas-biomes.mjs` 的各风貌候选件和 `arrangeRuin`、`arrangeFactory` 的装配步骤，同步 [战场位置表](../../../../docs/maps/terrain-art/atlas-01/Placement.md)、GM 款号用途和[组合目录](../../../../docs/maps/terrain-art/sets/catalog.json)。组合目录只重写带本脚本 `source` 的记录，原始工业干道和盘根抱石的手工条目保留。工业模型导出时沿用手工条目的安装名称。

修改风貌、组件或装配后重新生成目录并执行 `npm run build`。表中的数字统计有装配方案的款号，不统计地图实例数。运行时定位由场景实例另行生成，独立于资料文件。常规生产不启动游戏或回归。

## 看样记录

2026-12-22 材质修订覆盖 [62 款自然件](nature/README.md)、[77 款建筑与设施](structures/README.md)及 [33 款过渡与悬生件](edges/README.md)。保持款号与挂点。重建三个 GLB 后运行 `records.py` 和 `npm run build`。制作卡在原版本上递增，原有地表与 D52-02 沿用旧卡。旧 PDF 和组图记录首版造型，当前材质按[装饰专项](../../../../docs/maps/terrain-art/atlas-01/Prop-Review.md)在主入口和 GM 看样。

动件版保持原款号和 `atlas/01` 包名。自然与结构生成器在局部关节、灯和喷口上写入 `extras.ambient`。重新生成相关 GLB 后，用下方 `records.py` 同步版本卡、逐节点清单与工作簿，运行 `npm run build` 更新游戏。52 款 v02 卡保留 v01 静置版的链接。喷口为空节点，不参与三角面或外形尺寸统计。动画时序由[环境模块](../../../../src/presentation/stage/environment/README.md#装饰物动作)控制。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/art/environment/atlas/studio.py -- surfaces edges nature structures
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/art/environment/atlas/landscapes.py --
python3 -B tools/art/environment/atlas/records.py
python3 -B tools/art/environment/atlas/book.py
```

`studio.py` 从实际 GLB 读取网格并渲染 4×3 版面。页内次序由每包同名 JSON 决定，材质与灰模留在同一格。可以只传一个包名。地表用原三通道贴图与法线出材质片。离线试拼可在末尾传单个英文风貌名，例如 `-- glacier`。图册依赖 macOS 本地中文和数字字体。重建记录时，请先阅读生成器的覆盖策略并保护人工评审结论。以上脚本不启动游戏。

GM 模块通过 `src/presentation/maps/packs/terrain-atlas-*` 懒加载，说明和图册不参与游戏依赖。地图组合见 [atlas-biomes.mjs](../../../../src/presentation/stage/environment/atlas-biomes.mjs)，实际绑定见 [环境组件说明](../../../../src/presentation/stage/environment/README.md)。修改款号时同步重建 GM 索引并更新材质坐标与组合引用。
