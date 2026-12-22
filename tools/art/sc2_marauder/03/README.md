# 铁卫 · 砧式 07　03 液压动力拳

[单位制作卡](../../../../docs/units/sc2_marauder/README.md) · [02D 穿戴甲多视图](../../../../docs/units/sc2_marauder/Marauder-02D-Production.md) · [03 动力拳装配图](../../../../docs/units/sc2_marauder/Anvil-03-Fists.png) · [03 战场低模](../../../../assets/units/sc2_marauder/03/Marauder-03-Low.glb)

## 部件设计

沿用 02D 的琥珀面罩、肩梁、镜甲接缝、腰腿和分趾靴。03 将双臂改为近战动力拳。肩叉带动肘轴，液压双缸穿过黄铜压盖接到暖白护腕。手背和缸体用玩家色。四枚铸钢指节分别包住向掌侧弯曲的指段，拇指从内侧扣住食指与中指。中间两枚指节先接触目标。拳套、指段和液压缸在本档固定为握拳姿势，随整段前臂转动，无独立张指或活塞伸缩轨。

[尺寸表](layout.mjs)以左肘轴为原点，单位为毫米。+X 为左臂外侧，+Y 朝肩轴，+Z 为手背方向。右臂沿人体中线镜像。装配图从尺寸表的轮廓与截面投影得到，先于低模导出，图中 08 格为分解示意。制作人验收以整局中抬拳、回收、命中和镜甲状态下的实际表现为准。

| 部位 | 角色右臂，米 | 角色左臂，米 | 绑定 |
| --- | --- | --- | --- |
| 肩轴 | −0.465, 0.817, 0.009 | +0.465, 0.817, 0.009 | 肩梁 `BoneBack02` 与肩叉 `BoneArmR/L` |
| 肘轴 | −0.465, 0.650, 0.006 | +0.465, 0.650, 0.006 | 肩叉与前臂 `BoneForeArmR/L` |
| 击面中心 | −0.465, 0.210, 0.006 | +0.465, 0.210, 0.006 | 右侧 `Muzzle_R` 属于 `BoneForeArmR`，左侧 `Muzzle_L` 属于 `BoneForeArmL` |

肘轴至击面 0.440 米。导出接口保留历史挂点名，两点用作击打接触位置，初始法向为 −Y。抬臂后击面朝前，手背朝上，拇指朝胸口。右拳网格不再使用原右炮复进器 `Object02`。基础与镜甲型使用同一副拳套。

## 离线制作

在工程根目录执行。改动手部时先改尺寸表，生成设计图明确关节、内侧和击面关系，再导出模型。

```sh
node tools/art/sc2_marauder/03/drawing.mjs
node tools/art/sc2_marauder/03/export.mjs
node tools/art/sc2_marauder/01/fit-sheet.mjs --anvil
node tools/art/sc2_marauder/01/fit-sheet.mjs --anvil --mirror
node tools/art/sc2_marauder/01/fit-sheet.mjs --anvil --punch
npm run build
```

[臂甲装配](gauntlets.mjs)使用原有的 [02D 外壳与顶点遮蔽](../02/shell.mjs) 和 [共用导出器](../write-field.mjs)。新模型为 `Marauder03`，单网格、单材质、24,688 个顶点。基础 13,824 三角面，镜甲 13,208 三角面。末段 616 面沿用肩部限位件与接缝，镜甲型绘制前 39,624 个索引。继续使用 `_PANEL`、`_BIND` 与 `_MIRROR`，原有动作骨架和战斗事件由主工程加载。
