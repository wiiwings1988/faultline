# 02D 穿戴式劫掠者 · 结构与动作交接

2026-12-21。制作人指定[镜面甲壳](Marauder-02D-Field.png)和[吞弹效果](Marauder-02D-Impact.png)投入主工程。沿用[穿戴关系](Marauder-02C-Wear.png)的站姿与关节，舍弃旧肩球、独立座舱和外露管线。身份、科研价格、目标资格、双语应答与实机边界见[制作卡](README.md)。

![02D 基础装甲多视图及炮臂单件](Marauder-02D-Views.png)

上排为正面、角色右侧、背面、角色左侧，下排为顶面、前后斜俯及肩架组件。图稿有透视和小件差异，按下列约束统一。右侧拆解图只用于看销轴关系，常态两边都保留黑银接入面。建模坐标沿用[关节量表](Marauder-01B-Dimensions.json)，+Y 朝上、+Z 朝前，左右以穿戴者为准，地线 Y=0。沿用单档战场低模，原画不作为贴图。

| 部位 | 装配取舍 |
| --- | --- |
| 头盔与躯干 | 前探的琥珀件为贴近头部的面罩，向下接蓝色下颌板。头部嵌在横梁内，胸腹之间为连续深色褶层。双脚穿入靴内，无座椅、踏板或悬空腰盘 |
| 肩梁 | 以胸背承重骨带动横梁、两座斜风口和外侧端盖。保持横向完整轮廓，角色右端为翼徽、左端为 02，升级不换外形。镜面受击位置避开通风口，涟漪随原有折面弯曲 |
| 炮臂 | 体内感应臂套驱动外置短连杆。下挂炮轴与膝盾错开，黄铜件为封闭复进器。双方各有一个空心炮口和自己的发射点，近侧看不见的内壁仍要封口 |
| 下肢 | 髋、膝、踝和前掌沿用现役关节，对齐穿戴者。保留护腿下可见的深色内衬和外骨架，分趾足、蓝色护胫贴片及白色双短线。以 02D 尺度优先，不继承 01B3 的外扩整靴 |
| 行走与转接 | 独立播放已有雷神 Walk，常速 2 秒一轮。按骨轴与装甲销轴映射原片姿势，保留独立双脚控制轨，取消行走锁脚与人为停顿。待机、警戒、双炮攻击与死亡仍走劫掠者原有动作和事件 |
| 镜面与方向 | 基础型以骨白外壳搭配内侧接缝。镜甲型以两肩为主，面罩边框、髋膝为辅。蓝色队漆、翼徽、进气口、关节和炮口保持原材质。只有成功吸收事件触发当侧局部凹点与方波，避免全身闪烁和额外伤害判定 |

## 多视图绘制记录

使用内置 imagegen，由 02D 斜俯原画补绘。原画中两臂挂于肩梁下方，与髋部和膝盾留出间隙。设计口径以本页装配表和当前制作卡为准。

```text
Professional hard-surface production concept sheet for our 02D WEARABLE personal powered armor, a rigorous orthographic turnaround of the approved subject. Match EXACTLY the image's LEFT soldier (ordinary armor) in all views. Use a wide 2:1 page with two rows of 4 groups, cleanly separated and technically consistent. No captions, no grids, no text except 02 stencil. Blue gray dark slate background, neutral PBR, worn warm ivory and cobalt enamel. Same orthographic scale, joint heights and stance for all views. Top row FULL BODY front, wearer right profile facing right with wing insignia, BACK, opposite left profile facing left with 02 endplate. Bottom row TOP looking directly down, 40° overhead front 3/4, 40° overhead BACK 3/4, and an isolated arm assembly closeup of a single right armored shoulder opened up, its underhung paired steel link pivot, pin, cannon sleeve and the ONE complete grenade tube with a closed brass upper piston. Uniform scale on body views, no cropping.

Key invariants: The soldier stands upright inside the armor. No seat, no vehicle cockpit, no turret floating on an empty waist. Same front projecting faceted amber face shield with a faint man's face filling it, set into the CENTER of the low armored prow between two black side quarter windows, cobalt chin and ivory bumper, blue dorsal strip overhead, no head sticking out. Wide continuous horizontal bridge with TWO small low louvered scoops on top, two flat blue shoulder tips, front vents AND two narrow black molten silver slits inset horizontally beside them. Full dark ribbed flexible abdomen, protected human hips and thick armored leg sleeves with black undersuit. Distinct large blue knee panels with two ivory ticks, split steel armored toes, mechanical heel. On back two dark rectangular heat exchangers either side of small blue service hatch, dark armoured ribbed spine to belt. No backpack cylinders, no protruding artillery. The arms attach BELOW the outer tips of the wide shoulder. They hang on short mechanical forks with circular bronze hinges. EACH has one short blue and white armored forearm gun, OPEN circular muzzle pointing forward, slightly down, and small solid brass cap on top. Guns visible outside knees, with closed backs in rear view. No exposed hands, no hoses or cables. NO GLOBES, no sphere, no mirror upgrade on this page. Strong precise readable forms; use the supplied design, make it a clear engineering view.
```
