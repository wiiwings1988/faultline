# D52-02 · 第二版根系与材质

[制作卡](../../../../../docs/maps/terrain-art/cards/D52-02/02.md) · [效果与模型](../../../../../docs/maps/terrain-art/cards/D52-02/material-02/README.md) · [上一版](../01/README.md)

Blender 5.2.2 后台运行，使用自带 Python、NumPy 与 Cycles。生成剖面还需本机的 `rsvg-convert`。从项目根目录执行以下命令，在不同的工作目录和输出目录里重建。默认输出为制作卡旁的 `material-02`，下例用 `--out` 另存，保留供审稿。

```sh
work=$(mktemp -d)
blender -b --factory-startup -t 10 --python-exit-code 1 \
  -P tools/art/environment/d52-02/02/build.py -- \
  --work "$work" --out "$work/review" --size 1728 --samples 18 --maps 3072 \
  sculpt uv wood stone fibre save \
  clay-root clay-assembly clay-core sections \
  sun-assembly wet-assembly sun-fork sun-saddle sun-field dry-assembly sun-root sun-rock
```

- `sculpt` 读取第一版 `gray-01/D52-02.blend`、[原画引导点](../../../../../docs/maps/terrain-art/cards/D52-02/art-01/06b-points.json)及 01 目录的距离场和地形接口。保留原岩体、相机和可编辑标记，重新生成主根与须根。原画坐标为 X 右、Y 上、Z 朝外。树干接口中心距地面仍按 100 放样。
- `shape.py` 控制主根外形、侧根和跨过分叉的纵棱。主分叉比第一版略高，K、S 仍指接触面。小须根沿独立变半径曲线生成，见 `fibre.py`。上一级的 `section.py` 提供沿 06b 旧引导线的折剖，便于与第一版对读。折剖不等同于对新根系所有位置的交叠检查。
- `uv` 将三件分别展开，`wood stone fibre` 分别生成底色、粗糙度和切线法线。前两件的贴图边长取 `--maps`，细须为 512。纹理数据由三维坐标计算，保留在工作目录的 `textures` 中。检查分支纹路可看 `bark.py` 中各支根的局部方向和分叉混合。岩层、崖脚沉积与苔被见 `stone.py`。高度梯度按 UV 在表面的尺度转换。粗糙度放在 ORM 的 G 通道，R 固定为 1，B 固定为 0，没有画入固定光影。
- `save` 写入含内嵌贴图的 Blender 工程和干态 GLB。保留工程内可编辑封口，导出副本先将岩壁和细须的多边形端盖三角化，以便写入切线。GLB 不带棚灯、定位点和地板。Blender 中可分别为 A、B、C 切换 `stone`、`wood`、`fibre` 对应的 `/ dry` 与 `/ rain` 材质。
- `clay-` 用旧灰模灯光。仅 `dry-assembly` 用同一套中性灯光看贴图。其余 `sun-` 和 `wet-` 在同一套左侧暖光及冷色补光下对照，后者改变底色反射、粗糙度与表面清漆。雨后图没有降雨模拟。若只调整材质，复用同一工作目录的 `uv.blend` 和贴图，先重新运行相应的贴图步骤，再执行 `save` 和需要的视图。改形后则从头重建。

仅供离线美术评审，未接入游戏。制作卡旁的图册由审片图单独编排，不在上述命令内。
