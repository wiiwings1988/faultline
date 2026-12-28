# 玩法与模式设计

2026-12-27 · 项目玩法设计总入口

## 产品结构

制作人已决定保留两种模式。

| 模式 | 定位 | 当前阶段 | 文档 |
| --- | --- | --- | --- |
| 经典即时战略（制作人讨论中简称「星际原版」） | 承接现有三族 RTS 对战、采集生产、科技发展、侦察与战术博弈方向。已确定 WC 与 SC 七族同场、双规则自选的扩展方向。具体游戏内容沿用项目已有的原创设计与资产替换计划。 | 本地已接七族双规则，平衡、全量回归与制作人验收待完成 | [WC vs SC 跨界对战](WC-SC-Compatibility.md) · [项目早期设计记录](../Faultline-Design-v0.3.md) · [人族大盘](../Human-Roster-05.md) · [工程架构](../Training-Architecture.md) |
| **Frontier Defense（边境防线）** | 生产经营、实体工事防守及有限规模的小队 RPG，优先单人及合作 PvE；计划包含剧情模式与无尽模式。 | 核心设计 v0.5 讨论稿已成形，已有 A0 经营原型，完整模式待施工 | [模式主文档](frontier-defense/README.md) · [生产经营管线](frontier-defense/Production-Economy.md) · [Stronghold 完整产业拆解](frontier-defense/Stronghold-Production-System.md) · [可视化对比](frontier-defense/Economy-Visual-Comparison.md) · [纪元人口与民生对标](frontier-defense/Anno-Population-Benchmark.md) · [经营对标](frontier-defense/Stronghold-Economy-Benchmark.md) · [首个完整可玩体验 v0.5](frontier-defense/Integrated-First-Playable.md) · [并行施工方案](frontier-defense/Parallel-Construction.md) · [资产盘点](frontier-defense/Asset-Inventory.md) |

两种模式未来可共享适用的原创单位、地貌、战斗表现与底层工程能力，具体共享的经济、生产、AI、成长及对局规则由各自玩法需求和后续工程设计决定。设计稿中的候选机制不代表已经接入现有试玩。

## WC vs SC 跨界对战

[七族对战与规则兼容](WC-SC-Compatibility.md)汇总制作人在 Antigravity 两个会话中确认的双规则自选、双向地图资源适配与野怪方向，并记录当前跨族对战实现与验证边界。魔兽规则下的 36 位英雄和星际三族 6 座专属设施见[英雄与征召设施](WC-SC-Heroes.md)。按种族追查开局、生产、战斗与技能时，从[魔兽四族机制核对](WC-SC-Factions.md)进入。腐地、分级技能、逐形态动作及战场截图见[第二轮实测](WC-SC-Round-02.md)。四族开局、练级、团战和战果见[第三轮八场整局](WC-SC-Round-03.md)。双规则跨族交战、人口与开局价格、魔兽地图地表连续性见[第四轮](WC-SC-Round-04.md)。重制版地图的地表、河流、坡口、树群、装饰和实机路径见[第五轮三图走查](WC-SC-Round-05.md)。冰川、沙漠、海岛和地下城的地表、瀑布和飞艇路线见[第六轮四图走查](WC-SC-Round-06.md)。

## 酒馆大厅与玩家社交

[WC vs SC 酒馆设计稿](frontier-tavern/README.md)记录普通对战与 UGC 共享大厅的提议、选座组房和老板引导创作。WC3 工作树已将双层酒馆与现有联机房间、整备和主入口接线，待制作人发起实机验收。

## 本轮决策依据与历史版本

本轮由近期 RTS 市场和跨品类案例逐步聚焦 Stronghold 式建设心流，再与科幻生存防守产品进行深入对照。完整调查、市场数据、评论样本、官方视频截帧及历史提案已在工作区本地 `参考/玩法研究/2026-12-20_21/` 归档，沿用 `参考/` 的 Git 排除约定。第三方视频截帧和其他参考材料仅用于研究。

关键研究结论保留如下，供后续设计复查。

- Stronghold 的建设、生活模拟和战争具有连续因果关系，城堡建设提供即时成果并在攻防中兑现；其自由建造已有和平期及玩家主动触发侵袭的设置。[主创访谈](https://www.cgmagonline.com/interviews/stronghold-with-nick-tannahill) · [官方手册](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2140020/manuals/Stronghold_Definitive_Edition_Manual_-_English_v1.01.pdf#page=30)
- From Glory To Goo 已有殖民地经营、舰船成长、英雄、地图改造与虫潮防守；2026年底的测试版进一步增加敌人架桥、工事拆除与自动部署。用户评价中的节奏、操作负担及规则理解问题，提示基地经营与军事行动的注意力冲突需要认真验证。[Steam 商店](https://store.steampowered.com/app/2607060/From_Glory_To_Goo/) · [测试版更新](https://www.reddit.com/r/fromglorytogoo/comments/1ynhupr/from_glory_to_goo_05_beta_patch_notes/)
- 银河破裂者用主动探索、战斗与自动工业相互提供收益；开发团队根据玩家反馈删除部分繁琐控制和离线前哨攻击尝试。官方公开的 Demo 反馈与商业数据证明相邻玩法的融合具备市场潜力。[原型经济与节奏](https://www.exorstudios.com/blog/rb-prototype) · [取消机制复盘](https://www.exorstudios.com/blog/rb-throwback) · [首次体验设计](https://www.exorstudios.com/blog/rb-design-choices) · [五周年数据](https://www.exorstudios.com/blog/rb-5-years)
- 异星前哨已有类似题材、英雄差异及虫潮，但早期技术与信任问题、经营体验和长期停更共同影响市场判断。它的结果无法单独用于评估品类需求。[首发介绍](https://steamdb.info/patchnotes/10078112/) · [用户评测](https://steamcommunity.com/app/1516750/reviews/?browsefilter=toprated)

市场指标、用户体验证据、作者设计动机和对本项目的推断需要分开使用。三款科幻竞品都不是边境防线的设计定稿，产品创新与心流要通过自己的原型验证。

## 文档组织

- `docs/gameplay/` 是当前玩法设计入口。已确认的模式定位在此登记，新模式的实质设计在对应目录中逐步深化。
- `docs/gameplay/frontier-defense/README.md` 汇总目前已确认、待讨论及待验证的模式设计，并链接具体专题。
- 早期模式提案 v0.1/v0.2 保留在本地研究归档；生产经营专题的 [v0.1](frontier-defense/Production-Economy-v0.1.md)、[v0.2](frontier-defense/Production-Economy-v0.2.md) 和 [v0.3](frontier-defense/Production-Economy-v0.3.md) 保留为对标基线，当前讨论稿为 [v0.4](frontier-defense/Production-Economy.md)。项目既有设计、世界观、兵种制作卡与工程规范由现有文档维护。
- [v0.5 模式主文档](frontier-defense/README.md)统一索引经营、城防、小队探索、剧情与无尽专题；[首个完整体验](frontier-defense/Integrated-First-Playable.md)负责各系统的整局规格，[并行施工设计](frontier-defense/Parallel-Construction.md)负责后续工作包与共享规则。
