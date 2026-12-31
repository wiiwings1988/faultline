# HUD 21 双规则底板

七种皮肤分别提供两套底板。按对局规则选结构，再按玩家皮肤选美术。[游戏 HUD](../../../../src/presentation/hud/relief/index.mjs) 已按本局组合接入，旧母图和 HUD 20 资产保留供烘焙使用。

[道具和指令开孔近景](../../../../.work/hud-21/right-wells.png) · [十四张底板对照](../../../../.work/hud-21/plates.png) · [正方形格子与地图净空](../../../../.work/hud-21/grid.png) · [虫族宽高比对照](../../../../.work/hud-21/aspect.png) · [无背包盲板](../../../../.work/hud-21/covers.png)

[星际中段前后对照](../../../../.work/hud-21/stretch-review/starcraft-comparison.png) · [魔兽中段前后对照](../../../../.work/hud-21/stretch-review/warcraft-comparison.png) · [相邻宽度对照](../../../../.work/hud-21/stretch-review/one-pixel.png)

## 选择资源

读取 [plates.json](../../../../assets/hud/21/plates.json) 的 `plates[frame.rules][race]`。规则键和皮肤键相互独立。资源相对于 `assets/hud/21/` 存放，按同一条目的 `asset` 加 `.webp` 和 `.bin` 成对加载。另外加载同一条目的 `rail.asset` 对应的 `.webp` 和 `.bin`。这七份中段材质按皮肤复用，两套规则共用同一份。[资源入口](../../../../src/presentation/hud/relief/plates.mjs) 按对局加载对应的一个组合。

| 规则键 | 从左到右 | 指令格 | 物品格 |
|---|---|---|---|
| `starcraft` | 小地图、信息窗、肖像、指令卡 | 5×3 | 无 |
| `warcraft` | 小地图、肖像、信息窗、物品栏、指令卡 | 4×3 | 2×3 |

魔兽规则下无背包时将 `<asset>-cover.webp` 按 `inventoryCover` 原位盖住物品孔，禁止该区域响应物品操作。切换选中单位不移动其他面板。英雄内容、属性条和快捷栏由运行时控制。

| 皮肤键 | 星际规则 | 魔兽规则 |
|---|---|---|
| `terran` | [星际人族](../../../../.work/hud-21/starcraft-terran.png) | [星际人族](../../../../.work/hud-21/warcraft-terran.png) |
| `protoss` | [神族](../../../../.work/hud-21/starcraft-protoss.png) | [神族](../../../../.work/hud-21/warcraft-protoss.png) |
| `zerg` | [虫族](../../../../.work/hud-21/starcraft-zerg.png) | [虫族](../../../../.work/hud-21/warcraft-zerg.png) |
| `wc_human` | [联盟人族](../../../../.work/hud-21/starcraft-wc_human.png) | [联盟人族](../../../../.work/hud-21/warcraft-wc_human.png) |
| `wc_orc` | [兽人部落](../../../../.work/hud-21/starcraft-wc_orc.png) | [兽人部落](../../../../.work/hud-21/warcraft-wc_orc.png) |
| `wc_nightelf` | [暗夜精灵](../../../../.work/hud-21/starcraft-wc_nightelf.png) | [暗夜精灵](../../../../.work/hud-21/warcraft-wc_nightelf.png) |
| `wc_undead` | [亡灵天灾](../../../../.work/hud-21/starcraft-wc_undead.png) | [亡灵天灾](../../../../.work/hud-21/warcraft-wc_undead.png) |

## 中段接入

两侧雕饰、按钮座和整孔留在原位。中间上沿、下沿分别选择接缝，按原方向平铺连续材质。城垛和骨节是完整独立部件，末端留够位置后新部件渐显。虫族中央背甲和神族主光饰各放一次。星际人族的接头、兽人木纹和暗夜花叶沿各自的底材布置。

- `insert` 是上下两条可变区域的外包区间。旧版的镜像折返算法已停用。不要继续对整段 `insert` 使用 HUD 20 的 `fitRail`，也不要将整张底板横向缩放。
- 调用 [layout.mjs](layout.mjs) 的 `layout(die, sw, sh)`。返回的 `runs` 只含左右固定端。用 `bands` 填补中间，各自的 `lo`、`end` 是展开后的图集横坐标，`y`、`h` 是纵向起点与高度。屏幕 X 反算为 `u = die.deck[0] + (x + 0.5) / fit.pitch`。当 `u < lo`，采原左端。当 `u >= end`，采 `u - fit.extra` 处的原右端。上沿以下、下沿以上保留黑色信息窗。
- `rail.bands` 内的 `base` 和 `ornaments[].frames` 为材质图集中的 `[x, y, width]`，高为该条的 `h`。底材横向循环，独立部件按本帧边界夹取。UV 和遮罩读取 [rail.mjs](rail.mjs) 的 `columnSamples`、`paintColumn`。每个采样使用 `l/r` 两列及插值 `t`，注意末端的轮廓校正 `dy`、混合权重 `alpha` 和透明前景标记 `over`。浮雕高度和囊体权重使用相同的层顺序与采样位置，按 4 像素格距换算，在每个部件内独立采样。色图与高度图禁止跨部件过滤。
- [compose.mjs](compose.mjs) 的 `deckPixels` 为离线合成参考。它接收底板和材质图集像素、板型、布局、输出宽度，返回按屏幕宽、图集高度裁片构成的像素。纵向按 `pitch` 投影。离线预览和游戏复用 [projection.mjs](../../../../src/presentation/hud/relief/projection.mjs)、[compose.mjs](../../../../src/presentation/hud/relief/compose.mjs) 与 [rail.mjs](../../../../src/presentation/hud/relief/rail.mjs)。运行时只合成中段，窗口尺寸、像素比或底板切换时更新，战斗、生产侧栏与快速生产分别缓存。

## 投影与交互

- 星际三族图集为 2172×724，魔兽四族图集为 2172×852，已含 128 像素分离带。沿用原皮肤的顶栏裁片和投影。高度场每 4×4 像素一格，两个字节依次为浮雕高度和虫族囊体权重。
- `deck` 顺序为左、右、上、下。其余矩形采用左、上、右、下的半开坐标。新版底栏以 [layout.mjs](layout.mjs) 的 `layout(die, sw, sh)` 为参考，返回屏幕像素，避免重复缩放。若父层已有统一缩放，子控件先换回逻辑像素。战斗界面只伸缩信息窗，`commandsInsert` 只给原有生产折叠界面预留。
- `radar` 是半径 9 个图集像素的小圆角正方形。内缩 3 个图集像素得到完整的 `radarPlot`，1280×800 下边长约 160 逻辑像素。用 `mapContent` 按地图自身比例居中放入，绘制、镜头框和鼠标反算共享结果。小地图三键读取 `radarRail.slots`，亡灵按钮之间没有烛灯。
- `radio` 按开口位于 `insert` 左侧或右侧决定锚点。按规则和皮肤读取 `portraitShiftDx`，勿沿用固定偏移。亡灵的 `lanternWicks` 和 `skullEyes` 已是最终图集坐标。夜枭双瞳保留原坐标。
- `commandGrid`、`inventoryGrid` 表示放格子的矩形。用 `slots(rect, cols, die.cell)` 生成格子，再按 `fit.box` 投影。1280×800 下每格 49×49，横纵间隙均为 4。星际指令区 261×155，魔兽指令区 208×155，物品区 102×155。外框和空槽圆角为 3，图标圆角为 2。[烘焙程序](sockets.mjs) 按两孔共同可用行收紧边框，把空出的宽度归还信息窗。遇到獠牙、锁链和肖像底托时保留相应净空。图标和点击热区使用同一格。[运行时样式](../../../../src/presentation/hud/style.css) 统一使用 `--hud-cell` 和 `--hud-grid-gap`，图标等比缩放。

## 离线构建

在工作树根目录执行以下命令。需要仓库的 `@napi-rs/canvas`、HUD 20 的 `four-holes.json`、六孔母图和已烘焙的七族按钮底板。不会访问外部原版贴图。预览中的色块仅用于核对坐标，未写入底板。

```sh
node tools/art/hud/21/bake.mjs
node tools/art/hud/21/preview.mjs
```

烘焙时检查实际玻璃孔、地图净空、格子可用范围和中部拼接余量。每套预览展示 1024×768、1280×800、1920×1080、3440×1440 和 5120×1440 的底栏裁片，超宽图按比例缩小展示。更新整局试玩版使用 `npm run build`。离线预览只用于检查美术和几何，游戏操作与不同屏幕的实机效果由制作人验收。
