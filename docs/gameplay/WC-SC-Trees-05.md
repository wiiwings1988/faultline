# 第五轮 · 魔兽原图可采树

2026-12-27 · [兼容设计](WC-SC-Compatibility.md) · [树木组件](../../src/presentation/stage/harvest-forest.mjs) · [原图变体](../../src/presentation/stage/wc3-harvest-trees.mjs) · [离线转码](../../scripts/wc3-trees.py)

**强盗山脊保留了原图的 3,127 棵夏树和 40 棵秋树。** 回音群岛和扭曲草地保留本机重制版的十个夏季树墙模型变体。按原图的树坐标查找种类、变体、朝向和尺寸。正式对局的树木位置、生命、采集、碰撞和迷雾仍由原有规则决定。星际地图的 XT-01 至 XT-03 异星林木继续使用原来的加载和摆放方式。

## 对照来源

回音群岛与扭曲草地的 `war3map.doo` 都只使用 `LTlt`。对照制作人提供的 Reforged 1.36.1.21015，`destructabledata.slk` 记录了该类树的目标类别、路径图和遮挡高度。`destructableskin.txt` 指向 `Doodads/Terrain/LordaeronTree/LordaeronTree` 的 0 至 9 号模型，固定朝向 270°，缩放范围 0.8 至 1.2。实际分布见下表。导入器与游戏中的每棵树储量没有修改。

| 地图 | 总数 | 从 0 到 9 的变体数量 |
| --- | ---: | --- |
| 回音群岛 | 1,695 | 161、146、168、193、182、171、158、178、180、158 |
| 扭曲草地 | 3,308 | 345、331、337、338、346、337、301、338、319、316 |
| 强盗山脊 LTlt | 3,127 | 334、316、319、289、294、314、323、328、304、306 |
| 强盗山脊 FTtw | 40 | 9、4、4、5、1、5、5、2、3、2 |

以本地原件核对 [Weather-02](../../.work/wc3/tree5-reference-Faultline-Weather-02.html.png) 与 [Environment-03.3](../../.work/wc3/tree5-reference-Faultline-Environment-03.html.png) 的正常战场尺度、光照和阴影。树木造型依据上述原始地图库与本机模型。

## 表现

- 仅导出高清 LOD0 的 `Stand 1` 可见网格。树干和枝叶使用同一原点、同一实例与同一变换。保留伸到地面下的树根。排除死亡态、树桩和低层级重复网格。模型和地图的长度换算均为 3/8。
- 夏季 `LTlt`、秋季 `FTtw`、冬季 `WTtw`、雪地 `WTst` 共用十个原始模型，并分别使用原表给定的常态、荒芜态漫反射、法线和 ORM。村庄 `VTlt` 和达拉然遗迹 `JTtw` 也直接采用各自的原表映射。相同图像按内容共用，六种树墙的 36 个贴图引用实际对应 13 张图像。进入游戏时只为本图所需的种类解码。
- 树木视觉包用坐标关联。演员编号变化不会打乱原图变体。未覆盖的树种或没有原图种类信息的地图沿用旧模型回退。叶片按透明度裁切，主光、阴影和天气用现有战场管线。已知荒芜范围切换本树种的枯树材质，选中和工作中的树仍能高亮。
- 树按变体、材质状态及 768 世界单位的区域合批。可见树由资源快照唯一驱动，树消失时只重建受影响的批次。树冠命中使用真实枝叶的边界、原始角度和尺寸。密林中同列树干可能投影重合，直接点击根部时优先选择该坐标的树。
- 本轮沿用原有静态树实例的采集动作与消失时机。未引入独立倒树、树桩滞留或整棵树的逐骨骼风动。

## 树木组件抽查

采用本机地图数据、正式的资源规划、`FieldCamera`、`Range`、`HarvestForest` 和 WebGL2 战场渲染器。组件检查沿用真实坐标、变体和缩放，随后从组件输入移除一小片树，再提供局部荒芜范围。它验证资源更新后的显隐与拾取，没有向实战注入树木或改写地图。图中白色障碍物与地面网格属于坐标白盒。

| 地图 | 初始森林 | 模拟局部采空 | 局部荒芜 | 抽查 |
| --- | --- | --- | --- | --- |
| 回音群岛 | [1,695 株](../../.work/wc3/tree5-echo-first.jpg) | [移除 12，剩 1,683](../../.work/wc3/tree5-echo-second.jpg) | [材质切换](../../.work/wc3/tree5-echo-third.jpg) | [74 个树根全命中](../../.work/wc3/tree5-echo.json) |
| 扭曲草地 | [3,308 株](../../.work/wc3/tree5-twisted-first.jpg) | [移除 10，剩 3,298](../../.work/wc3/tree5-twisted-second.jpg) | [材质切换](../../.work/wc3/tree5-twisted-third.jpg) | [59 个树根全命中](../../.work/wc3/tree5-twisted.json) |
| 强盗山脊 | [3,167 株](../../.work/wc3/tree5-ridge-first.jpg) | [移除 12 棵秋树和 1 棵夏树，剩 3,154](../../.work/wc3/tree5-ridge-second.jpg) | [材质切换](../../.work/wc3/tree5-ridge-third.jpg) | [81 个树根全命中](../../.work/wc3/tree5-ridge.json) |
| Melting Valley | [2,780 棵雪树与 676 棵冬树](../../.work/wc3/tree5-winter-first.jpg) | [移除 11，剩 3,445](../../.work/wc3/tree5-winter-second.jpg) | [材质切换](../../.work/wc3/tree5-winter-third.jpg) | [63 个树根全命中](../../.work/wc3/tree5-winter.json) |

补测前扭曲草地出现一处同列树干抢选。改为根部优先后，在强盗山脊的第一棵秋树及其余三图的首个出生点周围 420 世界单位内逐个投影树根，全部 277 个都能取回对应实体。采空后移除的树都无法从森林组件查回，四图清空后树实例和批次均为零。

[六项专项](../../tests/environment-crosscraft-tree5.test.mjs)通过。命令为 `node --experimental-strip-types --test tests/environment-crosscraft-tree5.test.mjs`。固定用例用内存几何和解码替身验证共同原点、非等比变换、拾取、移除、荒芜、混合树种、贴图复用和换图重置。上表另用实际高清包验图。此处没有另跑整局构建、全套回归或帧率测试，正式入口实机由主会话记录。

## 本地资产

仅在工作树内运行 `python3 -B scripts/wc3-trees.py` 可重生成 `.work/wc3/trees.json`，当前缓存版本为 2。输入为用户已提供的本地缓存或 CASC，全部输出写入工作树缓存。模型、纹理与逐树摆放记录具有 `PLACEHOLDER_WC3` 性质。[本地打包适配](../../scripts/wc3-packs.mjs)将树包交给按需加载的 [wc3-tree-pack](../../src/presentation/stage/wc3-tree-pack.mjs)。这些本地模型和原始地图不进入源码或网页发行包。
