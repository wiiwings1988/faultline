# 地图属性和原图风貌索引

经典地图库和本地导入共用布局解析。每张图的原地貌、地块和装饰锚点来自文件数据。通行、高度、坡道使用独立的物理属性表，GM 风貌切换不修改这些数据。

在项目根目录执行下列命令可重建索引。

```sh
python3 -B tools/art/environment/map-logic/build.py
python3 -B tools/art/environment/map-logic/source_table.py
node --experimental-strip-types tools/art/environment/map-logic/ashes.mjs
```

Python 生成器使用工作区已有的 StarEdit 数据包和 [MPQ 读取函数](../../../../experiments/lost-temple-hd/tools/import-assets.py)，仅读取 CV5、VF4 和 VX4 数字表。原始资料由该工具所属目录维护，依赖包括 mpyq 与匹配 Python 版本的 dclimplode。两张表独立生成，不执行文件内的脚本。运行时不依赖实验目录、地图图像或第三方地表贴图。

| 生成入口 | 产物和作用 |
| --- | --- |
| `build.py` | [terrain.bin](../../../../assets/environment/map-logic/01/terrain.bin) 优先承载通行、高度、遮视和坡道。 |
| `source_table.py` | [source-table.mjs](../../../../src/presentation/stage/environment/source-table.mjs) 记录 ERA、CV5 组地址与[项目原创款号](../../../../docs/maps/terrain-art/production/catalog.json)的对应方式。 |
| [prop_corrections.py](prop_corrections.py) | 由 `source_table.py` 导入。按地貌和原装饰编号校正首轮实机发现的类别偏差。同类地貌的高地与低地共用造型时分别登记，禁止按镜头位置特判。 |
| `ashes.mjs` | [ashes-source.mjs](../../../../src/presentation/stage/environment/ashes-source.mjs) 从项目内置灰烬之地使用的同一份本地地图提取 ERA、MTXM 和 DD2、THG2 中的布景锚点。内置地图即使没有加载可选地图包也能读取这层数据。 |

重建整个地图库的压缩布局另用 `npm run build:maps`，正式入口随 `npm run build` 更新。以上均为生成命令，未涵盖游戏实测。

分包保留原地貌编号、整幅 MTXM、DD2 和 THG2 中的风景锚点。相同物理布局的不同装饰版本可分别寻址。包内每个布局使用原始 DEFLATE 数据流，按实际长度解码并限制为 4 MiB，物理索引仍按下方固定长度的 zlib 流读取。不要混用这两种解码入口。

分包同时重建 [地图风貌关联.csv](../../../../docs/maps/terrain-art/atlas-01/地图风貌关联.csv)。每行按地图文件统计，保留变体。直接匹配地块不含按相邻陆地补出的底材，装饰数按款式和落位坐标去重。未识别项指缺少对应款式的装饰记录，不包含无关的单位和特效精灵。道路限制单独列出。新增映射后重建表、地图包与主入口。

表中另列半格校正、未扩展成整件的残片与重复记录。以同编号的完整占地核对 DD2，原位匹配优先，仅在证据充分时校正 2×1 占地的半格偏差。THG2 与原锚点重合的附属精灵不额外摆放。残缺的 MTXM 仍提供地表信息。只有完整占地才可在缺少 DD2 时补成整件。

## 物理属性表

文件为标准 zlib 流。使用 `DecompressionStream('deflate')` 解压后为 4,194,304 字节，无额外头。按 ERA 低三位排列 badlands、platform、install、ashworld、jungle、desert、ice、twilight。每种地貌有 32,768 个寻址位置，实际表的最大组数是 1,665，每组 16 种变化。每个位置存 4×4 个按行排列的单字节物理标记。

```js
const index = ((era & 7) * 32768 + (tileId & 0x7fff)) * 16 + dy * 4 + dx
```

若值为 `0xff`，该位置没有可用的表项，应在解码位标记前拒绝。其他值按下表解释。

| 位掩码 | 含义 |
| --- | --- |
| 0x01 | 可通行 |
| 0x06 | 右移一位得到高度层级 0、1 或 2 |
| 0x08 | 遮视标记，保留作数据，未增加视野规则 |
| 0x10 | 坡道标记 |
| 0x20 | 水域候选，限禁行格 |
| 0x40 | 混合岸缘，限禁行格 |

通行、高度和坡道由功能表提供。水面属于表现选择，混合岸缘需要结合本地文件中周边水陆位置推断，不能覆盖可通行标记。冰原低洼与高位水体按禁行类别推断，尚未逐图核对。太空、室内和熔岩不自动当水。建造规则沿用主工程的部署空间、地面层级和坡道约束。

## 原图风貌表

基础地块按[地貌编号定义](https://github.com/scm-js/scm-js/blob/main/src/data/tilesets.ts)和[相邻地块类别](https://github.com/scm-js/scm-js/blob/main/src/data/isomTables.ts)对照本地 CV5 数值。原装饰位置与投影记录见 [CHK 分段说明](https://www.starcraftai.com/map-making/chk-format)。替代款式的选择沿用项目的[地貌美术清单](../../../../docs/maps/terrain-art/README.md)。

- 完整定义表共 86 个基础笔刷、78 种过渡。项目曾在可读文件中统计到其中 83 个基础笔刷和 75 种过渡。海拔由原图高度层决定；同一材质的不同高度可以共用一款。普通地图使用哪部分表面由[风貌组合逻辑](../../../../src/presentation/stage/environment/source-layout.mjs)决定，工业铺装保留给双区样场。
- MTXM 原格编号去掉高位后，右移四位得到组号，低四位是同组的列号。组号小于 1024 时，读取 CV5 首字的笔刷类型。`projectSurface` 和 `secondarySurface` 分别给出原地块与过渡另一侧的 G 款。JSON 已携带笔刷类型时使用 `brushSurface`。
- 每块过渡地形有 4×4 个小格。离线生成时，从 VX4 数字索引去掉镜像位，只记录小格编号是否为交界某一侧的基础笔刷独有。八类原地貌共得到 7,805 个带方向证据的过渡变体。`transitionMask(era,tile)` 的低 16 位标记主面，高 16 位标记另一侧，小格按行从左上角开始。共用或未知编号继续参考周围八格。通行与实际水域优先。没有水域标记的桥台、礁石底部从附近陆地补材质，另以 `waterBeds` 记录水岸装饰原底，供[装饰接地](../../../../src/presentation/stage/environment/source-relief.mjs)按相邻水面判定是否恢复。
- [分区采样](../../../../src/presentation/stage/environment/source-ground.mjs)生成的 `source.sampled` 以 16 世界单位为一格，宽高为源地块数的四倍。地表着色、草叶与石屑共用这个索引，避免半格裸地上长出整格植被。室内地貌的 2 号笔刷对应可行走的较浅下层，使用 G17-01。7 号笔刷单独保留深井表现。
- 组号从 1024 起的 CV5 装饰定义，按第 6、7、8 个字（从零开始）读取 DD2 编号和覆盖宽高。连续行的首组号给出覆盖区上缘。有效列掩码仅保留非空单元。`tileProp` 返回以左上角为原点的偏移，便于合并原地块和 DD2 的多次引用。有明确基底类别的装饰还保留原基底笔刷。
- `sourceProp` 按地貌和装饰编号取 D 款及占地格数。`overlaySprite` 和 `spriteProp` 分别用于匹配原装饰的叠加精灵和单独摆放的环境精灵。仅收录有明确布景用途的编号。编号 0 可能有效。单位、资源、触发与动态门的交互逻辑不由此表提供。
- 本轮生成的定义库包含 1,260 个具名装饰和 228 个环境精灵编号，包含当前地图文件未使用的定义。具名源编号与本项目模型之间是按类别、占地、叠加件和造型特征选择的美术近似关系，多种编号可复用同一款。缺名、保留槽、不明确的编号及空足迹不按随机数补模型。位置、数量与最终观感尚未逐图实测。
