# 《星际争霸》一、二代参考与临时占位资产手册

工作版 1.0 · 2026-12-17 · 适用于全工程兵种/建筑/界面/音效的设计对照与早期临时占位

> **边界与红线**
> 1. 本地 [`参考/`](../参考/README.md) 目录内的《星际争霸 1（1.16.1）》与《星际争霸 II（3.1.4.41219）》资产**仅作《断层前线》开发期设计参考与临时占位（Placeholder）**，正式交付前必须 100% 替换为自有原创资产。
> 2. 占位资产与仓库主构建隔离，未经制作人当次明确指令，**不得自动打入**根入口 [StarCraft3.html](../StarCraft3.html) 或提交进公开源码导出包。
> 3. 代码或配置中凡引用本库资源，统一标注 `PLACEHOLDER_SC1` 或 `PLACEHOLDER_SC2`，确保定稿替换时可一键清零。

---

## 1　资产目录总览

本地资产与工具统一归口在工作区根目录的 [`参考/`](../参考/README.md) 下（不随 Git / `pack:source` 导出）：

| 路径 | 规模 | 核心内容 |
| :--- | :--- | :--- |
| [`参考/sc1-placeholder/`](../参考/sc1-placeholder/) | **94 MB** | **1 代（母巢之战 1.16.1）即用包**：<br>• `data/catalog.json`：228 单位与 130 武器一站式关联总表<br>• `png/`：**867 张**透明背景 `.png` 序列帧表（含三族单位/建筑/弹道爆炸、金色指令卡 `cmdicons.png`、线框图 `wirefram.png`）<br>• `raw/sound/`：**1,148 条**标准 PCM `.wav` 单位语音与武器/界面音效<br>• `raw/arr/`、`raw/rez/`、`raw/tileset/`：原始 `.dat` / `.tbl` / 8 套地形图块 |
| [`参考/sc2-placeholder/`](../参考/sc2-placeholder/) | **248 MB** | **2 代（虚空之遗 3.1.4）即用包**（已合并 `core → liberty → swarm → void → voidmulti` 继承链）：<br>• `data/catalog.json`：**686 个单位**（含 **364 个标准对战 Melee 单位/建筑**）与 **106 种武器**中英双语总表<br>• `glb/`：由 `.m3` 离线转出、Three.js `GLTFLoader` 可直读的三维模型（已预转三族典型单位、建筑与树木共 11 个 `.glb` 及渲染总览 `preview.png`，其余 23,924 个 `.m3` 可随时一键转出）<br>• `png/textures/`：**1,856 张**由 `.dds` 转码好的透明 `.png` 按钮图标（`btn-*`）与线框图（`wireframe-*`）<br>• `raw/`：**2,144 条**对战单位中英文语音与武器音效（`.ogg` / `.wav`）及全套 `gamedata/*.xml`、`gamestrings.txt`<br>• `data/casc_all_files.txt`：本地可用 **184,977 个** CASC 原始资产全路径清单 |
| [`参考/sc2-casc/`](../参考/sc2-casc/) | 26.07 GB | 2 代纯净原始 CASC 数据仓（`SC2Data/` + `.build.info`，不含任何 `.exe`），供按需秒级提取或转换 `.m3` 三维模型与 `.dds` 材质贴图 |
| [`参考/tools/`](../参考/tools/) | 7 个工具 | `m3_to_glb.py`（2 代 `.m3 → .glb` 离线转换器）、`query_sc1.py`、`query_sc2.py`、`extract_sc1_mpq.py`、`extract_sc2_casc.py`、`mpq_tool`（Mac 原生 `arm64` StormLib MPQ 解码提取器，支持 Huffman + ADPCM 音频解压）、`casc_tool`（Mac 原生 `arm64` CASC 提取器） |
| [`map/`](../map/README.md) | 358 MB | 已整理去重的 **3,270 张** 1 代 `.scm` / `.scx` 经典地图与 `地图索引.csv` |

---

## 2　一秒检索与按需提取（人机通用 CLI）

无需翻找缩写文件名（如 1 代指挥中心为 `control.png`、2 代资料片坦克模型为 `tankex1.m3`），直接调用查询脚本：

### 2.1 检索 1 代（`query_sc1.py`）

```sh
# 按英文名或 ID 查单位完整属性、序列帧尺寸、图标裁剪框、四类语音 WAV 与武器数值
python3 参考/tools/query_sc1.py firebat
python3 参考/tools/query_sc1.py --id 30

# 列某族全部单位清单与主序列帧 PNG
python3 参考/tools/query_sc1.py --race Terran --list

# 搜特效 PNG（如爆炸、火焰）或公共音效 WAV（如开火、按钮）
python3 参考/tools/query_sc1.py --sprites explo
python3 参考/tools/query_sc1.py --sounds bullet
```

### 2.2 检索 2 代及按需提取 3D 模型/贴图（`query_sc2.py`）

```sh
# 支持英文 ID、英文名或中文名检索（返回中英名称、属性、克制表、PNG 图标、M3 路径与中英语音）
python3 参考/tools/query_sc2.py SiegeTank
python3 参考/tools/query_sc2.py 毒爆

# 列出某族全部标准对战（Melee）单位与图标路径
python3 参考/tools/query_sc2.py --race Terran --melee --list

# 搜索 1,856 张已转码 PNG 图标/线框，或 2,144 条已提取语音音效
python3 参考/tools/query_sc2.py --icons btn-ability-terran
python3 参考/tools/query_sc2.py --sounds siegetank

# 在 184,977 个本地 CASC 原始资产中搜三维模型（.m3）或 PBR 贴图（diffuse/normal/specular/emissive .dds）
python3 参考/tools/query_sc2.py --casc "assets/units/terran/marine/"

# 按需从 sc2-casc 一键解出指定模型或贴图目录
python3 参考/tools/query_sc2.py --extract "*/assets/units/terran/marine/*" 参考/sc2-placeholder/extracted/marine

# 一键将任意 2 代单位或 .m3 模型（含 CASC 贴图、法线重排、队色合成、骨骼与全部动作）转为 Three.js 可直读的 .glb
python3 参考/tools/m3_to_glb.py Marine Marauder SiegeTank
python3 参考/tools/m3_to_glb.py Marine --team-color "#dc2626" -o 参考/sc2-placeholder/glb/Marine-Red.glb
python3 参考/tools/m3_to_glb.py "assets/doodads/belshirtree/belshirtree_00.m3"
```

---

## 3　前端/原型接入规范（3D GLB、切图、方向、音效）

### 3.0 2 代三维模型（`.m3 → .glb`）规范与 Three.js 接入

[`参考/tools/m3_to_glb.py`](../参考/tools/m3_to_glb.py) 无需启动 Blender，直接解析 `MD34`（兼容自由之翼 `v23`、虫群之心 `v25`、虚空之遗 `v29`）并自动从 `sc2-casc` 拉取配套 `.dds` 完成四项转换：

1. **坐标与朝向对齐主工程**：将 M3 的 `Z 朝上、-Y 朝前` 经刚体旋转 $R_x(-90^\circ)$ 转为 glTF 2.0 / Three.js 的 **`+Y 朝上、+Z 朝前`**（与主工程 `Firebat-07` 的 `heightAxis: '+Y', faceAxis: '+Z'` 完全一致，脚底/履带自然贴合 `Y = 0` 地面）。
2. **暴雪材质重排**：自动将暴雪双通道橙色法线（`X=Alpha, Y=Green`）重建为标准切线空间 RGB 法线贴图；将漫反射 Alpha 队色遮罩按 `--team-color`（默认蓝队 `#1354ff`，传 `none` 可关闭）带灰度磨损层次合成；将高光图转为 PBR `metallicRoughnessTexture` 并保留 `emissiveTexture`。
3. **完整骨骼、挂点与动作轨道**：保留层级骨骼蒙皮（`JOINTS_0` / `WEIGHTS_0` / `inverseBindMatrices`）、`Ref_Weapon` / `Ref_Head` / `Ref_Center` 等原版命名挂点节点，以及 `Stand`、`Walk`、`Attack`、`Death`、`Burrow` 等全部 `SEQS` 骨骼动画（可直接交由 `THREE.AnimationMixer` 播放；注意部分升级配件如机枪兵防弹盾默认在网格内，播放 `Cover` 动作即可按未升级状态隐藏）。

### 3.1 1 代 PNG 序列帧切分与 32 方向镜像规则

1 代 [`sc1-placeholder/png/`](../参考/sc1-placeholder/png/) 中每张序列帧表的网格参数记录在 `catalog.json` 的 `assets.sprite`（`{ frameWidth, frameHeight, columns, frames }`）：

- **单帧裁剪框**：`col = frameIndex % columns`，`row = Math.floor(frameIndex / columns)`，像素起点 `(col * frameWidth, row * frameHeight)`。
- **17 列还原 32 朝向**：原版单位采用 32 方向制（`dir = 0..31`，`0` 为正北 12 点钟方向，顺时针递增，`8` 正东、`16` 正南、`24` 正西），序列帧每行固定 **17 列**：
  - 东侧半圆（`dir` 为 `0..16`）：取列 `col = dir`，不翻转（`flipX = false`）；
  - 西侧半圆（`dir` 为 `17..31`）：取对称列 `col = 32 - dir`，**水平镜像翻转**（`flipX = true`）；
  - 复合单位（如坦克）：底盘取 `assets.sprite`，炮塔取 `assets.turretSprite` 按瞄准角独立取列叠加。
- **1 代指令图标与线框裁剪**：`catalog.json` 中 `assets.commandIcon`（`36×34`）与 `assets.wireframe`（`64×64`）已预计算好 `{ png, x, y, width, height }`，直接传入 `ctx.drawImage` 即可。

### 3.2 2 代 UI 图标与双语语音直接引用

- **2 代独立单图 PNG**：2 代每个图标与线框均为独立透明 `.png`（如 `png/textures/btn-unit-terran-marine.png`，`76×76`；`wireframe-terran-marine.png`，`124×124`），无需网格切帧，直接作为 `<img>` 或纹理贴图加载。
- **语音时机分组对照**（可对齐主工程 [`src/presentation/voice/README.md`](../src/presentation/voice/README.md)）：

| 触发时机 | 1 代 `catalog.json` (`assets.sounds`) | 2 代 `catalog.json` (`assets.soundsEn` / `soundsZh`) | 音频格式 |
| :--- | :--- | :--- | :--- |
| 出厂就绪 | `ready`（单条 `*rdy00.wav`） | `ready[]` | 1 代 `.wav` (PCM 22kHz)<br>2 代 `.ogg` (Vorbis) / `.wav` |
| 点选响应 | `select[]`（`*wht00..03.wav`） | `what[]` | Web Audio / `<audio>` 均原生直读 |
| 移动/指令确认 | `acknowledge[]`（`*yes00..03.wav`） | `yes[]` / 攻击指令另含 `attack[]` | 编队下令时只取领头一人播放 |
| 连续点击彩蛋 | `annoyed[]`（`*pss00..06.wav`） | `pissed[]` | 非战斗必需 |

---

## 4　两代量纲与《断层前线》20 Hz 规则换算表

查阅 `units_stats.json` / `weapons_stats.json` 对照数值时，必须先统一空间与时间基准：

| 维度 | 《星际争霸 1》(1.16.1 Fastest) | 《星际争霸 II》(3.1.4 LotV Faster) | 《断层前线》三维训练场换算 |
| :--- | :--- | :--- | :--- |
| **空间基本单位** | `1 建造格 = 32 × 32 px`<br>（含 4×4 个 `8px` 通行格） | `1.0 地图格 = 1.0 世界单位`<br>（枪兵半径 `0.375`，射程 `5.0`） | 按具体地图格宽或白盒尺度比例换算，先核对射程与碰撞直径的比值 |
| **时间与逻辑步** | `1 逻辑帧 = 42 ms`（`23.81 FPS`）<br>`秒 = frames × 0.042` | 游戏内秒（GameSec）÷ `1.4` = **Faster 真实秒（FasterSec）**<br>（2 代 `catalog.json` 已同时导出两列） | 模拟固定步为 **20 Hz（`1 tick = 50 ms`）**：<br>• 由 1 代帧换算：`ticks = round(frames × 0.84)`<br>• 由真实秒换算：`ticks = round(realSec × 20)` |
| **减伤与克制机制** | **百分比体型减伤** + 固定护甲减法：<br>• 普通：小/中/大均 `100%`<br>• 震荡：小 `100%` / 中 `50%` / 大 `25%`<br>• 爆炸：小 `50%` / 中 `75%` / 大 `100%` | **基础伤害 + 标签额外加成**（无百分比减成）：<br>例如掠夺者 `10 (+10 vs Armored)`，毒爆虫 `20 (+15 vs Light)` | 本作具体兵种数值以各兵种 `docs/units/<id>/README.md` 制作人确认项为准，不照搬旧作原始数值 |

---

## 5　跨处复用与 Placeholder 退场纪律

1. **薄适配层隔离**：在独立实验页或原型模块中试用占位贴图/音效时，集中写在一个映射表文件内，并在所有引用处显式标注 `PLACEHOLDER_SC1` 或 `PLACEHOLDER_SC2`；禁止把 `参考/` 路径散落硬编码进业务规则层（`src/domain/`）。
2. **退场清零校验**：替换自有高低模、图标与配音后，在工程根目录执行：
   ```sh
   grep -rnE "PLACEHOLDER_SC[12]|sc[12]-placeholder|sc2-casc" src/ experiments/ assets/
   ```
   输出为空，方可确认经典占位资产已完全退场。
3. **脚本重建入口**：若需重新生成占位目录或刷新 `catalog.json`，分别运行 `python3 参考/tools/extract_sc1_mpq.py`（随后运行 `./参考/tools/mpq_tool repair-sounds experiments/lost-temple-hd/reference/source 参考/sc1-placeholder/raw/sound` 完整解压 MPQ `0x41`/`0x81` Huffman+ADPCM 音频扇区）与 `python3 参考/tools/extract_sc2_casc.py`。
