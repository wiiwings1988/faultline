# 01B2 双炮型 · 结构交接

2026-12-20。制作人指定低背双炮型重做本体，保留现有动画与升级后的双肩水银，银面增加黑色。沿用[现有身份、属性、职业和原模结构测量](README.md#检查点-2--原模结构)与[原画](Marauder-01B2-Low.png)。本轮仅做战场档。

![低背双炮装配与视图设定](Marauder-01B2-Views.png)

这是根据 01B2 主图补画的设定。上排从左到右为正面、士兵右侧、背面、士兵左侧，下排为顶面、前后斜俯与右肩组件。统一中立姿势，四张平视图以同一全高和地线绘制。下排按同一设计绘制，图像透视、留白和细节有偏差，右下拆件另放大。各角度统一使用下表绑定空间尺寸，沿用[量表](Marauder-01B-Dimensions.json)和[原装配底图](Marauder-01B-Assembly.png)的方向，不按像素反推骨长。+Y 向上，+Z 向前，佩戴者右侧为 −X。此处记录制作取舍，成品观感待制作人判断。

| 固定关系 | 本轮形体处理 |
| --- | --- |
| 头与胸分骨，保留转头空间 | 头盔独立，琥珀横缝、进气口和下颌嵌入深色八角领。胸甲为整块浅暖灰切面，腰部以黑色伸缩节收窄 |
| 上背随胸，供给盒跟两侧背骨 | 原壳顶高 1.144、后缘 −0.536。中央风道降到约 0.98，两扇并排百叶朝后上方，侧盒低于或接近盔顶。后视、俯视均无火蝠式圆罐。软管从供给盒后侧绕向肘外侧，不能挡住翼徽 |
| 肩部和上臂一起运动，肘下整段是炮 | 宽肩上前面有队色带。只在自身右肩放翼徽，左侧图若出现徽章按本条取舍。研究后整块肩甲连带肩带撤掉，沿用 01J 两肩球座和完整水银球。胸前徽记保留。暗色倒影随曲面运动，不给球上黑漆 |
| 左右炮轴和炮口分别按原测量定位，右炮随 Object02、左炮随 BoneForeArmL | 主炮口外径由 0.092 增至约 0.19，内壁后缩。朝上并列的铜盖为复进机构，非第二炮口。两片蓝色护罩包住中央活塞，炮口下方露出承重箍。炮罩和肩带共用玩家色。图示举炮角度不覆盖待机原轨 |
| 膝踝与脚底不变 | 以原小腿和靴宽为依据，保留外侧活塞、露铜的膝轴、膝前板、厚鞋头及履齿状分块。腿与脚分段，靴前端跟趾骨 |

**装配次序**　胸腰与独立颈座 → 背部横梁、供给盒和贯通软管 → 双肘、炮轴、大炮筒和封闭复进器 → 腿脚。普通肩壳最后装入，同一装配面可替换成镜甲。定稿优先级为本表固定尺寸、主图色块、视图补充的内侧和背面细节。原有[动作底图](Marauder-01B-Motion.png)标出左右发射与跨步的检查帧。

**图稿生成**　内置 imagegen，以 Marauder-01B2-Low.png 单图为输入。原始提示如下。

```text
Production concept reference for the same original industrial armored grenadier from the supplied image, version B2. Create a single wide 3D character design turnaround sheet, ratio 2:1 or wider, 2 rows × 4 equal slots, one subject in each slot. Render the exact provided design with close adherence in every view: compact stocky human in warm light iron power armor, small helmet amber slit, inset black neck rim, broad planar angular shoulder plates with one narrow vertical cobalt blue stripe running over each shoulder, white triangular wing emblem on wearer's RIGHT shoulder only, 2 equal large heavy cylindrical forearm grenade cannons with blue twin upper shrouds, bronze recuperator immediately above each single deep circular open muzzle, NO hands. Identical neutral standing pose looking forward, cannons hanging down and slightly forward. LOW horizontal boxy back with two black louvered top vents side-by-side, NOT tall cylinders or tall fuel tanks, two short matching feeder boxes either side behind shoulders integrated below helmet crown, corrugated hose to each elbow. Wide armored greaves and two chunky plated boots. Row 1 exactly four separate complete orthographic views in order FRONT, RIGHT side profile, BACK, LEFT side profile, lined up at identical height, same scale. Row 2 top-down, isometric 40 degree overhead front 3/4, isometric 40 degree overhead rear 3/4, last slot neatly separated part design: removed right pauldron over elbow, feed hose attached to supply box and complete cannon with exposed recoil piston, clearly indicate seating by proximity. Consistent scale between all body views, do not crop. Neat plain slate background, no lettering, no titles, no grid lines, controlled studio light, painted weathered hard surface, sharp readable details. No additional characters, no liquid orbs, no flames.
```
