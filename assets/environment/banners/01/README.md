# 战场三族徽记旗面图集 (`banners/01`)

供 `src/presentation/stage/environment/racial-banners.mjs` 渲染三维随风飘动战旗（`破旗`）上的三族阵营徽记。

- **产物**：`emblems.webp`（`768 × 256` 无损 RGB WebP，自左至右三格各 `256 × 256`：`0 = 人类 Terran`、`1 = 异虫 Zerg`、`2 = 星灵 Protoss`）。
- **来源**：项目自有 V19 美术原稿 `assets/ui/v19/crest-terran.webp`、`assets/ui/v19/crest-zerg.webp`、`assets/ui/v19/crest-protoss.webp`（不含任何 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2` 临时资产）。
- **通道编码**（不透明 RGB，规避浏览器 Canvas 2D 预乘 Alpha 对外轮廓暗边的截断）：
  - `R`：归一化三维浮雕明暗（`[p08..p94]` 映射至 `0.18..1.0`）
  - `G`：`5px` 欧氏膨胀柔和外暗边光晕（在蓝/红及自定义座位色旗布上分离徽记轮廓）
  - `B`：抗锯齿徽记剪影遮罩
- **重建命令**：`python3 tools/art/environment/bake-racial-banners.py`
