# 星际英雄专项用例与历史基线

2026-12-30　依据制作人确认的[战役角色与技能](WC-SC-Heroes.md#星际英雄分工)和 v1 数值，保持英雄指令的等级门槛、所有权、冷却、打断、复活及召唤边界。完整的本地原始记录见[此次复查](../../.work/campaign-heroes/README.md)。

| 用例 | 替换前 | 当前覆盖与原因 |
| --- | --- | --- |
| [征召和装备](../../tests/crosscraft-heroes.test.mjs) | 12 个不同普通兵原型，压制和承力结构 | 验证 12 个不同的战役模型键。雷诺测试一级穿透弹首发和后排 100、78 点伤害，非法目标与他人技能不得扣蓝，75 法力及冷却。泰凯斯不再学习被动加甲，改用真实护甲装备维持原有护甲断言，另验铅弹风暴在复活前后的 18% 溅射。 |
| [前摇与复活](../../tests/crosscraft-hero8.test.mjs) | 统一 8 步、Spell、旧弧光链及点射压制 | 每人独立前摇与 Spell 动作 ID。雷诺改为 11 步，1 秒结算后保有 25.81 法力。保留提前一帧、停止、连续施法、Shift 排队和回蓝断言。塔萨达尔复活检查一级灵能风暴。 |
| [七族基础建造](../../tests/crosscraft-melee.test.mjs) | 每族跨页只有一个招募按钮 | 星际三族在基础和高级页各有一个按钮，每个种族的建筑种类仍严格为一。魔兽四族仍只有一处。星际规则全部关闭。 |
| [攻击起手](../../tests/crosscraft-damage4.test.mjs)及[诺娃轨迹](../../tests/crosscraft-visual4.test.mjs) | 普攻立即命中，幽灵狙击前摇 8 步 | 德哈卡与雷诺按属性分别在第 7 步和第 5 步命中。诺娃一级狙击为 125 点，前摇 16 步。保留沉默击杀、枪口位置和旧弹道退场判定。 |
| [第七轮命中层](../../tests/crosscraft-hero-impact-round7.test.mjs) | 通过旧阵容读取控制、吸取、接管、链式伤害的输入 | 原技能退出征召池后，将 fac19e6 版本中已下线的 12 组数值冻结为[命中层输入](../../tests/fixtures/crosscraft-round7-spells.mjs)。这些场景直接调用共享结算器，保留原有时长、吸取量、目标数与英雄抗性断言，不把旧技能注册回游戏，不计为新英雄技能验收。 |
| [新阵容专项](../../scripts/sc-hero-skill-audit.mjs)与[成长复活](../../tests/crosscraft-campaign-heroes.test.mjs) | 旧用例没有新技能的逐级记录 | 新增独立的 129 条逐级参数与效果检查、31 个边界场景，以及 12 人成长和祭坛复活。参数由确认表冻结，不从受测运行时反推。 |

从 wc-sc 工作树运行以下专项。浏览器脚本使用正式入口，依赖本地构建和 Chrome。

```sh
node scripts/sc-hero-skill-audit.mjs
node --test tests/crosscraft-campaign-heroes.test.mjs
node scripts/sc-hero-altar-audit.mjs
node scripts/sc-hero-scale.mjs
node scripts/sc-hero-voice-decode.mjs
node scripts/sc-hero-media-audit.mjs
```
