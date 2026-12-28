# 第六轮 · 冰川、荒地与海岛可采树

[上一轮树墙与季节材质](WC-SC-Trees-05.md) · [本地转码](../../scripts/wc3-trees.py) · [模型选择](../../src/presentation/stage/wc3-harvest-trees.mjs) · [树群组件](../../src/presentation/stage/harvest-forest.mjs) · [专项用例](../../tests/environment-crosscraft-tree5.test.mjs)

本轮让冰冠树墙 `ITtw`、荒地树墙 `BTtw`、遗迹树墙 `ZTtw` 分别读取自己的原始高清树干、树冠和材质。同一地图可混用不同类型。可采树位置、通行、碰撞、木材、技能目标和战争迷雾仍由原有规则决定。

## 四张原图

统计来自工作区地图的 `war3map.doo` 及本地场景记录。前三张位于 `map/wc3/02-冰封王座官方/`，靛蓝守护者位于 `map/wc3/03-官方社区天梯/`。表中的移除属于森林组件检查，在一个局部范围剔除实例，验证地面显示和拾取是否同步更新。

| 地图 | 可采树种类 | 初始实例 | 局部移除后 | 树根命中 |
| --- | --- | ---: | ---: | ---: |
| 冰川融冻 · (2)glacialthaw.w3x | 3,187 棵 ITtw | 3,187 | 3,176 | 29 / 29 |
| 纷争沙漠 · (4)desertstrife.w3x | 1,118 棵 BTtw 和 2 棵 FTtw | 1,120 | 1,113 | 24 / 24 |
| 天堂岛 · (4)paradiseislands.w3x | 2,303 棵 ZTtw | 2,303 | 2,287 | 14 / 14 |
| 靛蓝守护者 · (8)indigokeeper_s2_v1.2.w3x | 1,192 棵 WTtw 和 970 棵 WTst | 2,162 | 2,154 | 39 / 39 |

四图共 8,772 棵，使用了 0 至 9 的全部变体序号。白盒战场内可辨识冰冠的冷蓝树冠、荒地的金黄宽枝、海岛的棕榈叶和原有冬季针叶林。纷争沙漠保留地图中的两棵秋树，靛蓝守护者继续按原图分配冬季与雪地材质。

## 模型和地面关系

使用制作人提供的重制版 1.36.1.21015 本地资料。树类取自 `destructabledata.slk`，模型与替换纹理依照 `destructableskin.txt`。每类十个原始序号，原图已有的角度和各轴缩放优先。

| 原始类型 | 模型目录 | 常态纹理 | 缩放范围 |
| --- | --- | --- | --- |
| ITtw | Doodads/Terrain/AshenTree | AshenvaleTree/Ice_Tree | 0.8–1.0 |
| BTtw | Doodads/Terrain/BarrensTree | BarrensTree/BarrensTree | 0.8–1.2 |
| ZTtw | Doodads/Terrain/RuinsTree | RuinsTree/RuinsTree | 0.65–1.05 |

- 只取 LOD0 在 `Stand 1` 可见的树干和枝叶，保留共同原点及原始负高度树根。依照战场地表采样确定原点高度，影子和树体共用同一实例。每类树的命中范围由所选变体的树冠几何计算。
- 每棵树按原坐标查找树种和变体。相同序号跨树种不再引用同一个树冠。荒芜只换对应材质，保留同一网格。高亮、采集中提示和砍伐移除仍按资源实体 ID 关联。
- 新增三类均接入常态与荒芜态的原始漫反射、法线及 ORM。只解码当前地图使用的模型族和纹理。同一图内相同内容共用，不增加额外装饰树或树桩。
- [本地资源装配](../../scripts/wc3-packs.mjs)仍使用 `.work/wc3/trees.json`，本轮缓存版本为 3。四个模型族共 40 个变体位置、九个树种绑定和 25 张去重纹理，原始序号不等于不同轮廓数。可用 `python3 -B scripts/wc3-trees.py` 重新转码。未覆盖的其他原图树种继续走已有回退。临时素材标识为 `PLACEHOLDER_WC3`。

## 检查边界

八项树木专项通过，包含旧版季节材质、新模型族的独立树冠、共享原点、不同缩放、荒芜、投影选择、实例移除和切图。执行命令为 `node --experimental-strip-types --test tests/environment-crosscraft-tree5.test.mjs`。

另从四份本机地图读取布局和树种，使用正式 `FieldCamera`、`Range`、`HarvestForest` 与 Chrome WebGL2 战场渲染器做组件抽查。首个出生点周围 420 世界单位内共 106 个树根，投影后全部命中对应实体。局部移除 42 株后不可从树群查回，施加局部荒芜时没有额外实例，清空时四图实例和批次均归零。检查未模拟完整砍伐流程，未测全图性能与其他地图树种。组件画面在内存中检查，正式入口走查、整局构建和验收见[第六轮现场记录目录](../../.work/round6/)。
