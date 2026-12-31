# 魔兽四族工人作业表现

## 数据与时机

战场只消费观察者已经公开的快照。工人到位并实际工作后，`work.action` 与 `work.target` 才同时出现。排队、赶路、目标离开视野、修复结束后的声音尾段都不能继续挥锤或引导。金矿动画读取 `activeWorkers`，旧快照缺少该字段时才使用 `workers`。实际人数为零时停工，即使面板仍显示已经派工。

| 场景 | 动作和效果 |
| --- | --- |
| 人族农民、兽族苦工 | 施工和维修用 Stand Work，按原模型 SNDXAREP 时点从实时工具挂点发出一次敲击反馈。原木和金袋只在对应载货量大于零时使用相应 Stand、Walk、Stand Work 变体。 |
| 农民、苦工、食尸鬼伐木 | 空手时循环未背木料的挥砍，第一次实际取得木料才进入 Attack Lumber。斧击按本地单位表第二武器的命中时点驱动，停工后不延用战斗攻击计时。 |
| 小精灵 | 采木用 Stand Lumber 和 Wisp_Working，树木原点上的三条带状粒子使用 Awha.Targetart 的支点、宽度、颜色、寿命和频率。修复用 Stand Work 和 Wisp1。缠绕矿依据实际人数选一至五人动作，在 Wisp1 至 Wisp5 挂点上复用已有工位亮点与 EntangleWisp 位移轨迹。 |
| 侍僧和亡灵建筑 | 引导时沿 Acolyte_Cast 两只手部挂点和 CastRune 原点显示，只有已分配工位的采集才叠加 Abgm.Effectart 的矿圈。闹鬼矿的光跟随水晶骨骼。献祭池仅在牺牲转换真正计时时播放 Stand Work 和 SacrificialPit_Working，等待出口时停止。 |
| 中立金矿、伐木场 | 工作中的金矿沿 GM_Working 和 ItemBookGlow 原始位置显示，伐木场仅在原模型 Stand Work 期间显示锯屑。 |
| 交付和转换 | 卸货沿用实际货量切换，直接入账只短暂加强当前引导。飘字由交付事件的独立显示层负责。原表将 GoldCredit 配给赏金，采集不附加赏金硬币。Amil 和 Amic 没有单列转换粒子，沿用农民与民兵原模型切换。 |

## 本机资源与准备

`scripts/wc3-worker-fx.py` 读取本地 `参考/wc3-placeholder/data/catalog.json`，使用 `参考/tools/casc_tool` 从 `参考/wc3-casc` 提取相关模型、粒子引用和贴图。运行 `python3 -B scripts/wc3-worker-fx.py` 需要 Pillow。离线导出生成 `.work/wc3/worker-fx/index.json`，本轮图集含 15 张纹理，连同轨迹数据约 329 KiB。和其他本机 WC3 资源一样，仅供带本地素材的开发版本使用，归入 PLACEHOLDER_WC3。

[动作选择](../../src/presentation/models/wc3/animation.mjs)和[作业效果](../../src/presentation/stage/wc3-worker-effects.mjs)共用战场时间。开局按公开参战族和已见单位准备图集，纹理解码和两种材质的预编译走现有离屏流程。场上仅使用两份[动态批次](../../src/presentation/stage/wc3-worker-batch.mjs)，不为每个工人创建单独粒子材质。缺少本机资源时仍保留原模型动作。用户自定义模型不加载这套附加效果。

## 范围和验收状态

已完成本机离线资产导出。原生粒子系统的发射和混合在当前引擎按原始挂点、纹理和可读时间数据重现，未运行 PKB 程序。敲击碎片的运动、强度、束光和入账脉冲属于表现适配。此处不修改经济收益、采集频率、建造速度、修复判定或声音路由。

[专项用例](../../tests/crosscraft-worker-effects.test.mjs)覆盖等待、遮蔽、携带、入驻人数和工具挂点。整局构建已完成，未运行测试或客户端。实际镜头下的明暗、动作衔接、混编和首用帧耗仍待验收。
