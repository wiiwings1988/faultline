# 人族控制台方形图标

在工程根目录执行 `node tools/art/hud/19/icons/render.mjs`。使用项目的 esbuild、Playwright 和 Chromium，生成 13 张 PNG 至 `assets/hud/19/icons/`。正常构建只内嵌已入库图标。

| 对象 | 来源与处理 |
| --- | --- |
| 采掘车、铁卫机甲、游隼战车 | 用整局的 `IndustrialFactory` 创建蓝队实例，使用实际网格、队色、材质和动作。采掘车展示载矿状态。独立离线摄影棚按各自轮廓取景，从 640 × 640 缩到 128 × 128，再用 v19 的仪表色调曲线处理。 |
| 火蝠、定向平推 | 直接复用 `assets/units/firebat/07/portrait.png` 和 `push.png`。由火蝠 07 的源工程重建。 |
| 指令浮雕 | 从本项目 Command v19 的 `orderrelief.js` 迁入轮廓、倒角、金属、磨损和照明算法，离线生成 104 × 104 透明图。原版 attack 对应 advance，all 对应 army。采集和集结点新增晶簇和旗帜轮廓。 |

`src/presentation/hud/icons.ts` 按 ID 提供纯图像。兵种图使用兵种 ID，指令使用动作 ID。快捷键、可用状态、提示和点击由上层按钮处理。图标资源本身不增加玩法能力。重建和运行都不需要旧演练页或草稿目录。
