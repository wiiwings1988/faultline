# 星际三族的队列连线与落点

三族的移动和攻击落点各有一套持续动画。巡逻与移动共用落点模型，连线改用蓝色。这个对应关系来自本地指令表和显示规则的组合，尚未对照原版实机的巡逻操作。这里讨论排队后保留在战场上的路线。点击瞬间的反馈和[生产建筑集结点](WC-SC-HUD.md#星际三族集结点和动画采样)各自独立。

## 指令与资源

| 指令 | 本地指令表 | 连线 ARGB | 持续显示类型 |
| --- | --- | --- | --- |
| 移动 | `CAbilMove move` 槽 0 | 255, 0, 255, 0 | Move |
| 攻击、攻击移动 | `CAbilAttack attack` 槽 0 | 255, 255, 0, 0 | Attack |
| 巡逻 | `CAbilMove move` 槽 1 | 255, 35, 125, 255 | Move |

- [Core 的 AbilData](../../参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/abildata.xml) 第 276–289 行把 Move 和 Patrol 注册在同一能力下。项目按这两个命令的顺序对应两个槽。[Void 的 AbilData](../../参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/abildata.xml) 第 2503–2532 行给出颜色、连线纹理和显示类型。槽 1 的 `Model` 字段指向 `WayPointConfirm_Void`，`DisplayType` 则为 `Move`。项目采用后者匹配按玩家种族选择的持续模型，保留移动贴图原有绿色。
- [Void 的 ActorData](../../参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/actordata.xml) 第 113–184 行按 `OrderDisplayType` 和玩家种族创建 `CommandUIHarness`，创建后循环播放 `Stand`，命令显示结束时销毁。对应的 [ModelData](../../参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/modeldata.xml) 第 6660–6686 行指定模型名。人族取 Void 的 `WayPointMove_Terran` 和 `WayPointAttack_Terran`，星灵取 Swarm 的 `WayPointMove_Void` 和 `WayPointAttack_Void`，异虫取 Swarm 的 `WayPointMoveSwarm` 和 `WayPointAttackSwarm`。
- [Core 的 GameUIData](../../参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/gameuidata.xml) 第 463–476 行规定战场线宽 0.15 格、重复长度 0.8 格，按本项目每格 32 换算为 4.8 和 25.6 战场单位。`WayPointLine.dds` 使用 Liberty 的 64 × 128 原图，成对折角沿 V 正向指向目标。多选淡化点和透明度原值分别为 0.9、0.25。小地图默认路径的线宽 6、重复长度 32 属于独立坐标系。滚动速度若沿用集结路线每秒一张，依据是既有集结线观察值，未从此表取得独立速度。

## 动画与本地重建

[导出脚本](../../scripts/sc2-order-waypoints.py)复用[集结点转换器](../../scripts/sc2-rally.py)的 M3 解码、原骨骼局部坐标和动画采样。运行 `python3 -B scripts/sc2-order-waypoints.py` 生成 `.work/sc2-order-waypoints/index.json`，按 `terran`、`protoss`、`zerg` 分组。每一组有 `route`、`move` 和 `attack`。导出仅使用制作人本地提供的 `PLACEHOLDER_SC2` 资源，缓存和原库不入库。

[落点动画](../../src/presentation/stage/sc2-waypoint-art.mjs)按落点出现后的对局时间采样，每 1633 毫秒循环。三族均保留地面脉冲、主体标记和落下的光柱。异虫的两个同心标记分别沿原轨旋转。人族攻击标记按原模型使用红色底图及绿色底图的透明通道，星灵和异虫使用各自标记的透明通道。着色使用项目的基础材质、混合和深度偏移。水平网格跟随地形，竖向光柱保留高度轨。实例共享贴图和材质，位置、角度、缩放与透明度按各自时间更新。

本地导出完成，共 6 个模型和 13 张源贴图。未单独测试客户端、原版逐帧一致性、连续追加时的帧耗和多选淡化观感。队列显示条件与打包由战场入口统一维护。
