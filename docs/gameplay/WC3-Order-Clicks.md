# 魔兽四族的即时指令反馈

移动、攻击和巡逻的普通点击共用两套确认资源。点地时三支弯箭向落点收拢，点单位时目标脚下的圆环渐隐。四族皮肤沿用同一组模型。按住 Shift 追加指令时持续保留的[队列路点旗](WC3-Order-Waypoints.md)和建筑集结旗有各自的资源与生命周期。

## 原始绑定

依据制作人提供的本机 Reforged 1.36.1.21015 数据。[war3skins.txt](../../参考/wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt) 第 534、535 行在 `Default` 下指定单位与地面确认模型。人族、兽人、暗夜精灵、亡灵均没有覆盖这两项。[skinmetadata.slk](../../参考/wc3-placeholder/raw/war3.w3mod:ui/skinmetadata.slk) 第 1856、1869 行分别将其列为两个模型配置项。

| 配置 | 本地 MDX | MDX 引用的纹理 | 动作与显隐 |
| --- | --- | --- | --- |
| `TargetPointConfirm` | `ui/feedback/confirmation/confirmation.mdx` | `Textures/RallyArrow2.blp`，取对应的 512 × 256 高清 DDS | 唯一的 `Stand` 从 33 到 2000 毫秒，不循环。网格可见性 `KGAO` 在 1100 毫秒关闭，因此相对起点最多可见 1.067 秒。 |
| `TargetUnitConfirm` | `ui/feedback/target/target.mdx` | `ReplaceableTextures/Selection/SelectionCircleSmall.blp`，取对应的 512 × 512 高清 DDS | 唯一的 `Stand` 从 0 到 1000 毫秒，不循环。材质透明度 `KMTA` 由 1 降至 0，两个贝塞尔控制值约为 0.667 和 0.333。 |

两份模型位于 `war3.w3mod:`，贴图由同一资源名解析到 `war3.w3mod:_hd.w3mod:`。以 MDX 的纹理引用为准。`Confirmation` 文件夹里的 `CommandArrows` 和 `Target` 文件夹里的 `SelectionCircleUnit` 虽然名称相似，模型没有引用它们。

### 攻击标记和颜色的证据边界

[war3skins.txt](../../参考/wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt) 第 38、39 行另列 `SelectionMarker` 和 `AttackMarker`。`AttackMarker` 位于人族皮肤，高清模型只有 `Stand 1` 和指向 PopcornFX 的 `CORN` 发射器，未含三角网格。其粒子资源引用双剑图标 `UI_AttackIcon_BW`、光束、两张光斑和冲击波。该配置没有说明每次攻击地面或攻击单位都要叠加双剑，因此导出脚本只记录其来源和贴图引用，未运行粒子程序，也未将其叠加到普通点击。

原始弯箭贴图为灰度，圆环为白色带透明度。[miscdata.txt](../../参考/wc3-placeholder/raw/war3.w3mod:ui/miscdata.txt) 的 `SelectionCircle` 段给出友方绿、中立黄、敌方红，`TargetingColors` 段另列绿色目标光和黄橙色选中目标色。现有配置不足以逐条证明原客户端的命令乘色。本项目点地移动与巡逻用绿色，攻击用红色。点单位按可见的阵营关系着色，明确的攻击指令优先显示红色。

## 选择和悬停

本地 `UI/MiscData.txt` 的 SelectionCircle 表给出 Small、Med、Large 三档选择贴图及三张 Dotted 变体。导出器读取六张高清 DDS，以透明度径向峰值校准环带。实线用于选中，虚线用于悬停。以当前模型的可见选择直径折算原表 100 / 300 尺寸阈值，保留主选英雄的尺寸和地形贴合。这是当前引擎对选择状态的映射。命令确认仍单独驱动原始 TargetUnitConfirm 渐隐曲线。

## 本地导出与播放

- 在 WC/SC 工作树中执行 `python3 -B scripts/wc3-order-clicks.py`。该[导出脚本](../../scripts/wc3-order-clicks.py)复用本地 CASC 读取器和 MDX 数据结构，生成 `.work/wc3/order-clicks/index.json`。其中 `point`、`unit` 各带内嵌 PNG、原始几何、UV、时间和动画曲线，`colors` 记录阵营色，`attackMarker` 只提供核对信息。素材全部按 `PLACEHOLDER_WC3` 留在本机，原始内容不提交到源码仓库。
- [舞台实例](../../src/presentation/stage/wc3-click-art.mjs)直接使用三支弯箭原有的 30 个顶点与三个独立骨骼的绑定关系。水平坐标按地图方向换轴，比例为 0.375。位移和缩放按原 Hermite 切线插值，旋转按原四元数控制点做球面插值。箭头保持立体弯曲，跟随落点地面高度。单位圆环保留原材质淡出曲线，以目标的选择圈半径校准可见环带，细分平面并采样地形。飞行单位的圆环留在地面投影位置。
- 资源加载时解码确认模型和选择圈的贴图并建立共享材质和动画数据，实例只更新各自的顶点、颜色和透明度。预热应覆盖点地与点单位两种材质，移动、攻击与巡逻切换不会重新读图。没有变化的箭头姿态与固定位置的圆环地形采样可复用。
- 本轮完成本机素材导出。整局打包和预热由舞台统一接入。未自行运行测试或开局。实际显色、可见时长、斜坡遮挡、连续改令和首次显示耗时仍需实机核对。
