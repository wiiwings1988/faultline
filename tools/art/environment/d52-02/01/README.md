# D52-02 盘根抱石 · 首轮灰模

[看试拼图与建模判断](../../../../../docs/maps/terrain-art/cards/D52-02/gray-01/README.md) · [原画标记](../../../../../docs/maps/terrain-art/cards/D52-02/art-01/06b-points.json)

本目录在 Blender 后台制作独立模型。Blender 5.2.2 自带 Python 和 NumPy。仅绘制剖面时调用本机 `rsvg-convert` 把 SVG 排至 PNG。重建不依赖游戏页面、图生模型服务、第三方模型或网络。

## 从项目根目录重建

```sh
blender -b --factory-startup --python-exit-code 1 \
  -P tools/art/environment/d52-02/01/build.py -- \
  --save --size 1620 --samples 16 \
  assembly heel sections rock root front root-front back top bottom flank field angle
```

默认写入 `docs/maps/terrain-art/cards/D52-02/gray-01/`。另存新稿时加 `--out 目录`。省去 `--save` 只出图，省去 `sections` 不需要 librsvg。命令按名重建模型和所列图件，图册与文档另行排版。不要将这一版审阅用网格打包进主工程。

## 改动入口

- `roots.py` 从 06b 读取相对坐标。主干、分叉、支根以变半径曲线定义，按分支合并距离场，再沿等值面生成网格。K 与 S 是接触面的参考，不能把它们当作中心线。编辑 `splines()` 调整中段外拱、支根走向和落脚，`sculpt()` 只在岩缘局部修出贴合面。细须、叶簇和树皮纹未制作。
- `slate.py` 的 `terraces()` 决定崖顶与中层岩唇，`outline()` 组织折线断面与斜向破裂层。岩壁由独立连续表面生成，移除根系不留树根形阴影。两侧是供邻件对接的端面。底边用于离线展示。
- `build.py` 生成灰模、保留软选择顶点组、布置棚灯和正交相机，写入 Blender 源文件与双对象 GLB。视图 `field` 只复用约 40° 俯角，绝对机位与主工程独立。
- `section.py` 分别沿 06b 的主根到左、右脚路径，将高度对应的横坐标 X(Y) 在实际网格的三角形上插值，串接交线再投影至 Z/Y。此图说明沿选定路径的局部接触，不能证明全表面无穿插。

## 坐标与编辑

按原画坐标，X 朝右、Y 向上、Z 离开岩壁。换到 Blender 为 (X, -Z, Y)，导出 GLB 后恢复 Y 向上。根颈上方接树干的截面中心距地面 100，未换算到最终地图单位。七个定位空物件存于隐藏的 `Landmarks` 集合。启用该集合和视图叠加可以显示参考位置。在根系编辑模式可按 `Guide_K/S/F/L/R/T` 选择局部顶点，权重随距参考点的距离衰减。定位点只作参考，不带联动约束。

重建时如需从手工调整后的 Blender 工程继续，单独保留改过的文件。脚本重新生成的网格不继承手工改动。
