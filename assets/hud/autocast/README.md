# 自动施法的指令卡美术

以下资源来自制作人提供的本地资料库，用于开发占位。运行时加载 WebP 和 PNG。开着自动施法时叠加对应动画，关闭时只显示技能图标。

| 文件 | 原始素材与播放方式 |
| --- | --- |
| `wc3.webp` · `PLACEHOLDER_WC3` | 《魔兽争霸Ⅲ》`war3skins.txt` 的 `CommandButtonAutocast` 指向 `ui/feedback/autocast/ui-modalbuttonon.mdx`。使用该模型的四条金色粒子轨道、1667 毫秒 Stand 周期和重制版 `textures/herolevel-particle.dds`。按钮外预留宽高各 10% 的边距，叠加方式为加亮。 |
| `sc2.webp` · `PLACEHOLDER_SC2` | 《星际争霸Ⅱ》3.1.4 的 `assetsproduct.txt` 将 `UI/ButtonAutocast` 指向 `ProtossAutoCast8x4.dds`。三族共用这张原图。按 `gamebutton.sc2layout` 从 8×4 图集读取 32 帧，1000 毫秒一轮，覆盖按钮全幅。 |

`sc2-buttons/` 下的按钮直接取自本地索引指向的 PNG，一一对应对战数据的按钮面。

| 技能或命令 | 按钮记录 | 本地纹理名 |
| --- | --- | --- |
| 医疗运输机治疗 | `Heal` | `btn-ability-terran-heal-color` |
| 寡妇雷哨兵导弹 | `WidowMineAttack` | `btn-command-attack` |
| 不朽者屏障 | `ImmortalOverload` | `btn-ability-protoss-invulnerabilityshield` |
| 毒爆虫攻击建筑 | `SapStructure` | `btn-ability-zerg-attackstructure-color` |
| 虫族钻地 | `BurrowDown` | `btn-ability-zerg-burrow-color` |
| 虫族钻出 | `BurrowUp` | `btn-ability-zerg-upburrow-color` |

从工作区运行 `python3 -B scripts/autocast-art.py` 可由本地资料重建这两段动画并复制六枚按钮图标。
