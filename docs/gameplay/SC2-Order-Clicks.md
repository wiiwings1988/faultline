# 星际三族的普通下令反馈

普通移动、攻击和巡逻在落点播放一次。点单位时，确认圈跟随目标当前可见的位置和选择圈大小。持续保留的[队列路点](SC2-Order-Waypoints.md)和[建筑集结点](WC-SC-HUD.md#星际三族集结点和动画采样)各有独立的动作和寿命。

## 取材和播放

本地素材来自制作人提供的《星际争霸Ⅱ》3.1.4.41219 数据，仅作 `PLACEHOLDER_SC2` 开发占位。

| 下令方式 | 对应原表 | 本项目的播放方式 |
| --- | --- | --- |
| 地面单位移动或巡逻至地点 | `ConfirmationLocalGround` | 绿色四角向内收束。将 967 毫秒的 Stand 重定时至 0.5 秒。 |
| 地面单位攻击移动 | `ConfirmationLocalGroundAttack` | 同一地面模型，按攻击事件着红色。原片 967 毫秒播一次。 |
| 空军对地点下令 | `ConfirmationLocalAir`、`ConfirmationLocalAirAttack` | 按主选单位的飞行状态切换。保留 800 毫秒的空中确认模型及其下落、缩放和扩散。攻击用红色。 |
| 点单位 | `FlashingSelection`、`GroundLocalFlashingSelection` 和 `CliffLocalFlashingSelection` | 在单位投影处显示四段旋转圈，持续 1.5 秒。己方绿、盟友黄、敌方红，明确攻击用红圈。中立目标借用黄色。离开视野就收回。 |

[Core 的 ActorData](../../参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/actordata.xml) 第 2043–2078 行把 `Confirmation.*.Start` 绑定到一次性演员，分本地与同步、地面与空中、攻击与非攻击。攻击复用相同模型并指定 `SetTintColor 255,255,0,0`。本项目保留原图明暗，以亮度驱动红色，避免直接把绿色像素乘红色而消失。巡逻属于 Move 的命令，未找到独立的巡逻确认模型或蓝色染色规则。蓝色队列线不影响此处的短时颜色。

[Swarm 的 ActorData](../../参考/sc2-placeholder/raw/mods/swarm.sc2mod/base.sc2data/gamedata/actordata.xml) 第 764–767 行仅对 `ConfirmationLocalGround` 增加 0.5 秒的 `AsDuration`。攻击演员另行继承 `Confirmation`。本地早期教学画面的[移动点地](../../.work/order-click-reference/movement-12.9.png)和[攻击移动](../../.work/order-click-reference/combat-30.8.png)都可见绿色内聚箭头。当前工程选用上述攻击指令红色和地面重定时，保留这个版本差异。

### 模型选择的证据边界

[Liberty 的 ModelData](../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/modeldata.xml) 在第 1757–1768 行指定通用确认模型。[Swarm 的 ModelData](../../参考/sc2-placeholder/raw/mods/swarm.sc2mod/base.sc2data/gamedata/modeldata.xml) 第 246–251 行改用 `Confirmation_GroundSwarm`、`Confirmation_AirSwarm`。本地 CASC 另有同名后缀 `_Terran` 和 `_Void` 两对完整模型。本项目按玩家阵营选择人族、星灵、异虫对应版本。未在本机 Void 的一次性确认演员中找到直接逐族分发的规定。

- 人族和星灵的地面模型使用 `Con2b_void` 和各自独立的 `Con_Terran`、`Con5_Void` 发射环。异虫的地面模型使用 `Con2`，只有四角动作，没有额外发射环。
- 三族的空中模型均保留独立光环。人族使用 `Con_Terran_Air`，星灵使用 `UI_WaypointMove_RingLMP_Void`，异虫使用 `UI_WaypointMove_RingLMP`。
- 在源片中，部分骨骼先于 Stand 结束隐藏。发射器以自身发射率曲线积分，另有第 433 毫秒同时发出的两枚脉冲。单枚寿命 0.35 秒。运行时按出现后的年龄逐帧读取，无单独计时器。

### 点单位

Core 的 ActorData 第 2623–2644 行把 `SelectionLocalFlash` 交给本地参与者的脚圈，另有 `SelectionSyncFlash`。原表参数是四段、每段实线比例 0.4、透明度 0.75、转速字段 8、内宽 0.15 格、外宽 0.03 格、持续 1.5 秒。颜色取 [GameUIData](../../参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/gameuidata.xml) 第 606–609 行。本项目用接地网格按选择半径绘制，转速按弧度每秒解释。原表没有列出触发本地闪圈的全部鼠标操作，点单位只出脚圈的处理结合了[教学战斗参考](../../.work/order-click-reference/combat.jpg)，尚未逐指令对照原版实机。

### 选中与悬停

同一张 Core/ActorData 表的 `LocalSelection` 带有新月标记。此前把 0.14 偏移直接乘选择半径，造成星灵枢纽背面整片绿色、近侧几乎消失。现在三族使用同心细环，以原表 `OuterWidth` 0.03 格作为线条半宽，按屏幕导数平滑边缘。该画法是项目适配，保留原有选择半径与主选英雄尺寸。悬停读取 `PreSelection` 的八段、每段 80% 实线、透明度 0.75、转速字段 0.5 及内外宽度。[舞台材质](../../src/presentation/stage/field-selection.mjs)在 UV 内完成悬停旋转，地形拟合顶点不动。色值沿用 GameUIData 的 Selected、Ally、Enemy。保留主选英雄识别圈的尺寸和短促选中脉冲。它们和四段式目标确认圈各自独立。

## 本地构建与验收

运行 `python3 -B scripts/sc2-order-clicks.py`，由[离线转换器](../../scripts/sc2-order-clicks.py)生成 `.work/sc2-order-clicks/index.json`。原始 M3 的刚性顶点转入各自关节空间，保留父子节点、位置、四元数旋转、缩放、显隐、贴图 UV、混合与粒子关键帧。导出完成，共 6 套地空模型和 7 张源贴图。

[素材打包](../../scripts/order-click-packs.mjs)按族写入独立本地资源包。[动画实例](../../src/presentation/stage/sc2-click-art.mjs)共享材质、原图和动作采样计划。[战场点击层](../../src/presentation/stage/order-clicks.mjs)在首次输入前准备地面、空军和目标圈，复用落点实例。点地和点单位不依赖持续路点对象。

本专项仅执行离线导出。未自行启动客户端、运行测试或测量帧耗。实机仍需观察三族地空确认、点友军和敌军、目标离场、多次快速下令和第一次显示的耗时。
