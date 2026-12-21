# 01B3 重装下肢 · 装配和动作依据

2026-12-20。制作人指定按[左右同框原画](Marauder-01B3-Lineup.png)右侧和[战场俯视稿](Marauder-01B3-Field.png)重做下半身，参考雷神重新做行走，其余动作复用原轨，保留双肩水银。造型方向已选，所有尺寸和步态参数为本轮试装。

2026-12-21 修订。上身撤去两侧外露动力管及两端接头，后跟承力件继续使用。自研编制速度和落地停顿见[当前制作卡](README.md)。下方为首轮设计记录。

![正侧后、顶视、两侧斜俯和拆甲](Marauder-01B3-Leg-Study.png)

图为建模前下肢补画，采用 01B3 两张原画作为输入。上排按同一地线排列，下排补充遮挡处。上排最右只取平滑内壁的设计，外侧两条腿都装深色百叶。图中膝盖铜轴的件数、髋甲分片和左右踝甲开口略有出入，装配按下表统一。上身参照[01B2 原装配](Marauder-01B2-Production.md)，保留胸腰交界、双臂、炮口、肩壳及升级替换面。

| 部件 | 按原图取舍与装配 |
| --- | --- |
| 髋甲 | 中央腰带和裆板沿用，外侧叠加左右分开的宽裙甲，随各自大腿翻转，前缘避让裆板，后缘避开软管 |
| 膝关节 | 保留原髋、膝和踝轴距，青铜销帽在外，内侧平齐。膝盾立于胫甲前上方，独立留出关节缝 |
| 胫甲 | 旧胫宽约 0.232，按向下扩开的斜面改至约 0.35。外侧每边一组百叶，内壁向中线收窄。背面中央留出暗槽、活塞和承力环 |
| 脚底 | 旧靴宽约 0.23，扩至约 0.35，增量向外侧分配。踝罩下缘在脚背上方留开口。鞋底分为前掌、后跟，足尖沿用原趾轴，护踝下沿与足骨过渡 |
| 动作 | 骨架和原触地标尺沿用[测量表](Marauder-01B-Dimensions.json)。自研步行强调先下压、单侧承重、另一脚贴地前送、换脚。保持原有速度、碰撞、开炮间隔与其他动作资产 |

补图由 imagegen 生成，提示词如下。

```text
Single widescreen 2:1 game-art production sheet for the lower body of the RIGHT soldier ONLY in these two reference paintings. This is a close technical turnaround of this original equipment to guide our 3D sculpt. Exclude both torsos, both sets of arms, weapons and all images of the secondary soldier. Only show the right character's pelvic belt through both big grounded feet. Make a restrained graphite blue studio background, straight-on orthographic mechanical illustrations, crisp PBR hard edges in matching lightly weathered warm grey steel. Two aligned rows of four cleanly separated groups. No text, arrows, UI or graphic decoration. Upper row: exactly the same fully assembled lower body in front, right, rear, left in identical slightly bent-knee neutral stance, same uniform scale and same ground level. Keep pelvis and legs large and legible. Lower row: top view, front 40 degree overhead, rear 40 degree overhead, and an isolated shin with ankle cover pulled away to show the INNER side, bronze knee hinge and heel actuator. 
DESIGN LOCK: echo precisely the right heavy gunner in the reference. Compact broad heavy paired hip skirts over thick thighs. Substantial independent angular kneecap with small round brass pivot on the outboard side. Key silhouette: each shin is a single massively flared trapezoidal tank armour housing with wide vertical front chamfer planes expanding to a very broad base over the foot. Black recessed vertical grille with four horizontal slats on OUTER side of each calf, smooth inner face with relief for clearance. Sloping ankle spat with an open rectangular arch over a broad low steel segmented toe, thick separate black segmented lug soles. Behind each leg a narrow dark piston channel above a broad bevelled armoured heel block. Keep short broad feet, wide stance but with daylight between legs; no wheels, no treads running up the sides, no thrusters, no knees touching. Precise repeating shapes. Show a manufacturing assembly drawing in shaded color, strong dimensionality and precise forms, subtly brushed metal and chipped edges.
```
