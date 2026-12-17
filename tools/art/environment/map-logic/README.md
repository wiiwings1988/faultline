# 本地地图地形属性索引

浏览器依据所选文件的地貌编号和格子编号查询通行、高度与坡道。索引与具体地图无关，项目内的风暴矿脊组件负责绘制地貌。

在项目根目录执行下列命令可重建索引。

```sh
python3 -B tools/art/environment/map-logic/build.py
```

生成器使用工作区已有的 StarEdit 数据包和 [MPQ 读取函数](../../../../experiments/lost-temple-hd/tools/import-assets.py)，仅读取各地貌的 CV5 和 VF4 数字表。原始资料由该工具所属目录维护，依赖包括 mpyq 与匹配 Python 版本的 dclimplode。工具无需网络，不打开地图，不执行游戏程序。运行时只使用 [terrain.bin](../../../../assets/environment/map-logic/01/terrain.bin)，不依赖实验目录、地图图像或第三方地表贴图。

## 读取约定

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
