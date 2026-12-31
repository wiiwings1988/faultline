# 暗夜精灵月亮井

月亮井的主体模型只有井壁、草和灯笼。战场井水来自补充技能的独立效果模型。这里记录 `wc3_emow` 的对局表现，整备界面的伊利丹月井布景另见[整备说明](../../src/presentation/models/wc3/README.md)。

## 原始资源

本机开发用 `PLACEHOLDER_WC3` 取自制作人提供的 Reforged 1.36.1.21015。依据 [abilityskin.txt](../../参考/wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt) 的 `[Ambt]` 条目，三项资源各有用途。

| 引用 | 资源 | 战场用法 |
| --- | --- | --- |
| `Effectart` | `Abilities/Spells/NightElf/MoonWell/MoonWellTarget.mdx` | 常驻井面和边缘高光。四个普通种族共用这一资源，第五项是腐化月井。 |
| `Casterart` | `Abilities/Spells/NightElf/MoonWell/MoonWellCasterArt.mdx` | 成功补充时从施法井上方升起的光点与涟漪。 |
| `Specialart` | `Abilities/Spells/Human/Heal/HealTarget.mdx` | 跟随实际受益人的回复闪光和星点。 |

`MoonWellTarget` 的 `water_geo` 与 `Highlight_geo` 采用本地原始顶点、三角面与 UV。模型 `Stand 1` 为 8 秒，水面贴图由另一个全局时钟驱动。两条 `KMTF` 各有 50 个键，按 1,633 毫秒循环，同步读取 `War3_FountainWater` 的底色和法线。井沿取 `War3_WaterRimHighlight_Ocean`，水面粗糙度取原 ORM。场景受光沿用战场渲染器，暗部另保留少量水蓝色自发光。

## 水位、补充和回复

- [技能参数](../../src/units/wc3-data.generated.ts)的 `Ambt` 第四个数值为 30。[编辑器原始字段](../../参考/wc3-placeholder/raw/war3.w3mod:_locales/enus.w3mod:ui/worldeditstrings.txt)将 `Mbt4` 标作水面高度。按 0.375 比例折算，满井的局部水位抬升 11.25，再跟随建筑本身的缩放。以当前能量除以上限确定水位，在 0.22 秒内平滑接近下一份可见快照。线性水位与平滑时长属于本作适配。
- 月亮井基础储量为 100 / 300。魔兽规则下夜间基础回复每秒 1.35，星际规则沿用原有回复分支。月井之春提高上限 125，另加每秒 0.52。实际数值以[经济系统](../../src/domain/crosscraft/economy.ts)、[升级](../../src/domain/crosscraft/hero-upgrades.ts)和[玩家快照](../../src/domain/observer.ts)为准。表现层不自行加水或扣水。
- [补充判定](../../src/domain/crosscraft/hero-combat.ts)先补生命，再用剩余井水补法力。基础每点井水补 2 生命或 0.5 法力，生命换算另受现有规则倍率影响。成功施放只使用同一条 `Ambt` 事件。井侧和受益人的反馈分别据 `replenishLife`、`replenishMana` 显示，未取得实际回复时不制造光效。己方以外的观察者只需知道可见的回复类型。
- 受益人的 1.833 秒效果使用 `HealTarget` 对应贴图，回血用暖色，回蓝用蓝色，两者同时发生时共用一次闪光和一组粒子。原先的连续转移水弧已移除。受益者移动时跟随其公开位置，目标离开视野时停止。
- 井面主灯读取实际水面世界坐标，井空、施工中、离开视野或毁坏时不再使用固定水面灯。独立灯笼和装饰符文保留原始位置。水面与井侧粒子只在建筑完工后显示，暂停时跟随战斗时钟冻结。

高清 `CORN` 依赖外部 PopcornFX 程序。此处使用原图引用和经典 `PRE2` 的发射时间、寿命、速度与尺寸数据，在现有场景重现粒子。颜色、运动方向、布置及同屏数量上限由本作适配，未执行原生粒子程序，尚未与原客户端逐帧比对。

## 加载与重建

[井面导出](../../scripts/wc3-moon-well.py)生成独立的 `.work/wc3/moon-well/index.json`，仅在需要暗夜精灵月亮井时加载。[通用粒子导出](../../scripts/wc3-emitters.py)为战场图集新增两张受益人贴图和三层发射数据，按原四列排列，旧图格顺序不变。可分别执行 `python3 -B scripts/wc3-moon-well.py` 与 `python3 -B scripts/wc3-emitters.py`，随后由整局构建打包。

[模型工厂](../../src/presentation/models/wc3/field.mjs)共享[水面](../../src/presentation/models/wc3/moon-well.mjs)、高光、材质及动画图集。[建造预热](../../src/presentation/models/wc3/site-warmup.mjs)在开局准备阶段显示完整水面和一次不触发对局事件的井侧光效。井侧使用[单批粒子](../../src/presentation/models/wc3/moon-well-particles.mjs)，[受益人](../../src/presentation/stage/wc3-effects/moon-well-replenish.mjs)使用已有的战场特效批次。补充时无需临时解码或创建着色器。

已完成本机素材导出和整局构建，并补充[专项用例](../../tests/crosscraft-moon-well.test.mjs)。未自行运行测试、打开游戏或测量帧耗。首次出现与首次补充耗时、低水位可读性、昼夜与升级衔接、多人同时补充和恢复时的观感仍需实机验收。
