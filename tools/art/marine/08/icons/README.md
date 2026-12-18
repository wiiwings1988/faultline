# 机枪兵 08 · 控制台图标与选中头像

在仓库根目录执行 `node tools/art/marine/08/icons/render.mjs`。沿用火蝠 07 的方形 PNG 和 WebP 帧图集规格。脚本直接加载机枪兵高模、材质和动作，通过 Three.js 读取骨骼及网格，在 CPU 端完成投影、深度遮挡、面罩反光和队色处理，使用 @napi-rs/canvas 编码，不需要启动浏览器或对局。

| 产物 | 用途 |
| --- | --- |
| `assets/units/marine/08/portrait.png` | 256 × 256 蓝队图标，供编队与混编选中列表使用 |
| `assets/units/marine/08/portrait.webp` | 保留原有高模烘焙版本，每队 52 格，供制作对照 |
| `assets/units/marine/08/comms.webp` | 机枪兵展示页，400 像素一格 |
| `assets/units/marine/08/comms-hud.webp` | 正式场景 HUD，160 像素一格 |

通讯头像单独运行 `node tools/art/marine/08/icons/comms.mjs` 生成，已纳入 `npm run assets:marine`。两张图集均为 6 列 × 6 行，蓝队在左三列，红队在右三列，每队上三行是表情，下三行是转头。[局内控制器](../../../../../src/presentation/hud/marine-portrait.ts) 只读取可见快照和模拟时钟，受暂停控制。头像反光不在战场上加灯，也不触发伤害或语音。
