# HUD 21 星际三族四孔单卡底板

星际三族（`terran`、`protoss`、`zerg`）采用原版《星际争霸Ⅱ》四孔单卡结构（从左到右：小地图 + 三键立柱、信息窗、3D 通讯肖像、`5×3` 指令卡），由 [游戏 HUD](../../../../src/presentation/hud/relief/index.mjs) 按玩家种族动态加载，旧母图与 HUD 20 资产保留供烘焙复现使用。

## 资源与坐标契约

- 读取 [plates.json](../../../../assets/hud/21/plates.json) 的 `plates.starcraft[race]`：
  - 底板：`assets/hud/21/starcraft/<race>.{webp,bin}`（`2172×724` 色图 + 4×4 格距高度/虫族囊体权重场）。
  - 中段连续伸缩带：`assets/hud/21/rails/<race>.{webp,bin}`，由 [rail.mjs](../../../../src/presentation/hud/relief/rail.mjs) 与 [compose.mjs](../../../../src/presentation/hud/relief/compose.mjs) 按视口宽度单向平铺（停用旧镜像折返，虫族中央背甲与神族主光饰居中单次摆放）。
- `radar` 为半径 9 图集像素的圆角正方形，内缩 3 图集像素得到完整无遮挡的 `radarPlot`（`1280×800` 下约 `160×160` 逻辑像素）；小地图右侧立柱三键（战术信号、地形图层、敌我颜色 `Alt+A / Alt+F`）读取 `radarRail.slots`。
- `commandGrid` 与 `die.cell` 定义严格 `1:1` 正方形指令格（`1280×800` 下每格 `49×49`、横纵间距 `4px`、总宽 `261×155`），运行时统一由 `--hud-cell` 与 `--hud-grid-gap` 驱动。

## 离线复现

```bash
node tools/art/hud/20/bake.mjs
node tools/art/hud/21/bake.mjs
```
