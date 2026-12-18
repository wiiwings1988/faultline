# 机枪兵 08 · 控制台图标与选中头像

在仓库根目录执行 `node tools/art/marine/08/icons/render.mjs`。沿用火蝠 07 的方形 PNG 和 WebP 帧图集规格。脚本直接加载机枪兵高模、材质和动作，通过 Three.js 读取骨骼及网格，在 CPU 端完成投影、深度遮挡、面罩反光和队色处理，使用 @napi-rs/canvas 编码，不需要启动浏览器或对局。

| 产物 | 用途 |
| --- | --- |
| `assets/units/marine/08/portrait.png` | 256 × 256 蓝队图标，供编队与混编选中列表使用 |
| `assets/units/marine/08/portrait.webp` | 2048 × 896，16 列、7 行，每格 128 × 128。前 52 格蓝队，接下来的 52 格红队 |

每队第 0–31 帧待机，第 32–39 帧行军，第 40–51 帧开火。待机与行军每秒 12 帧，开火每秒 20 帧。渲染时序由 [inspector.ts](../../../../../src/presentation/hud/inspector.ts) 读取快照的移动、开火状态和模拟时钟。画面受暂停控制，头像的反光不在战场上加灯，也不触发伤害或语音。
