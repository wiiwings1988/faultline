# 出战大厅 · 阿塔尼斯 01

制作人于 2026-12-29 选定[看样 01](../../../outputs/Artanis/01/Artanis-01.png)作为星灵出战位的姿势和构图依据，左臂刃改按[后补参考](blade-reference.png)制作。看样图仅保存在本机。模型为本地 SC2 3.1.4 剧情资产，按 [PLACEHOLDER_SC2 约定](../../../docs/Classic-Reference-Assets.md)供开发期展示。双单位机库、战役头像、对局编制和兵种模型均独立维护。

## 姿势与构图

[初始参考](pose-reference.png)中的支撑动作由主菜单 `Birth Z` 5.10 秒定格修改而来。以带辫版 `SMX2_Artanis_T1_WithBraids` 保留双侧白金护臂，左拳取 `Attack Complex A` 末帧的手指弯曲，按来图重摆腰腿、右手指节、头颈、左肩和背甲。

[姿势数据](pose.json)保存 237 根骨骼在父节点坐标下的局部矩阵，使用 glTF 列主序、Y 向上和 +Z 向前。`BladeEmitter` 是 `Ref_Weapon Left` 下的额外挂点。模型顶点、原逆绑定矩阵和蒙皮权重保持独立。运行时从这些关节初值叠加动作，右臂相对根骨固定，胸肩起伏和前后发辫的滞后随大厅时间计算。拖动不改骨骼姿势。预演加强发光。

[相机与角色](../../../src/presentation/stage/command-room/artanis.mjs)沿用看样的 36 mm 画幅宽、32.9 mm 焦距和低机位。制作人反馈人物占屏过大，WCSC 将阿塔尼斯整体沿 Z 轴后移 3 个场景单位，臂刃、面部补光和旋转中心同步移动。普通视图和 H 纯画面共用这处调整，正面机位、人物比例、姿势与三层景物位置不变。

[臂刃](../../../src/presentation/stage/command-room/artanis-blade.mjs)以新参考的白蓝中心、宽根、收尖和不规则电弧为准。刃身由立体网格组成，弧光按护腕本地坐标逐帧变化。背景没有烘入主角或臂刃。

[艾尔远景](aiur.png)由内置 imagegen 按[提示词](plate-prompt.txt)生成，远处的圣堂武士属于绘景。[动态背景](../../../src/presentation/stage/command-room/aiur.mjs)在不同深度布置云团、左侧放电与余光、地面尘雾和风吹余烬，前景碎石使用三维实例。沿用大厅渲染器、转场、时钟与资源释放流程。

## 艾尔战场三层景物

制作人认可阿塔尼斯当前的出战展示，并要求沿用姿势和镜头。普通视图和 H 纯画面均支持整景旋转。相机按原拖动方向和幅度绕阿塔尼斯转动，[三层景物](../../../src/presentation/stage/command-room/aiur-ruins.mjs)、人物和光源保持相对位置。天空绘景、云层和闪电按正面机位固定在场景里，画幅以外两侧沿弧面延展云层。松手沿用大厅回正逻辑，动态继续按大厅时钟播放。

| 层次 | 本地模型 | 画面与动作 |
| --- | --- | --- |
| 近景 | `aiur_temple_statue_zealotbust_crumbled_00/03`、`aiur_stone_temple_rubble_00`、`aiur_powercrystal` | 倾倒的狂热者雕像居左，碎石托住两侧水晶，晶体明暗起伏，碎屑随风扬起 |
| 中景 | `aiur_city_pillar_destroyed_00`、`shakuras_banner_torn_00` | 断柱倾倒在两侧。萨古拉斯残旗循环原有 `Stand` 骨骼动作，两条飘带从原模型挂点伸出，使用原飘带纹理 |
| 远景 | `aiur_destroyed_protoss_carrier`、`phoenix` | 航母的三段破损舰体保留相对位置，甲板冒烟并有残火。凤凰战机可与风暴战舰编队飞过，飞龙另成一波 |

## 出战页上空

制作人指出普通大厅上方有纵向拉伸。原先超出绘景的区域重复采样同一行，且绘景高度会随展示区改变。[天空材质](../../../src/presentation/stage/command-room/aiur.mjs)现在固定绘景宽高比，在顶部边缘以内渐变到两层不同尺度的滚动云场，左右转视也使用同一云场延展。人物偏移和焦距沿用前一版。

[分叉闪电](../../../src/presentation/stage/command-room/aiur-storm.mjs)在上方左右两处云层和左侧圣堂武士附近错开出现，辉光随放电位置变化。[空中编队](../../../src/presentation/stage/command-room/aiur-air.mjs)按展示区高度调整航线，切换 H 时保留飞行进度。制作人要求取消交火并加快飞行。每波随机选 1 至 4 个单位，星灵机群与飞龙最多连续出现两波同一阵营。每波独立选择左右方向、飞行高度、爬升或俯冲幅度，成员错开 0.24 至 0.55 秒入场。航线时间倍率从 1.35 调至随机 1.70 至 2.05，振翅保持原速。末架飞出另一侧后，间隔随机 2.2 至 5.2 秒再开始新一波。所有随机参数在波次开始时确定，拖动和切换 H 不重新抽取。大厅只加载机体，移除了瞄准、攻击动作、弹道与命中特效。此调整不影响对局。

## 重建

在工程根目录执行 `python3 -B tools/art/lobby-artanis/export.py`。依赖本地 `参考/sc2-casc`、文件索引、`参考/tools`、NumPy 和支持 WebP 的 Pillow。脚本使用原始网格和[姿势数据](pose.json)生成[大厅专用 GLB](../../../assets/placeholder-sc2/lobby/smx2_artanis.glb)，区分实际眼球和背甲，保留单组前辫。大图随包内嵌 256 像素预览，由[头部、胸甲和腿部三个纹理包](../../../src/presentation/sc2/packs/shared-tex-lobby/)加载高清贴图。脚本另将远景编码为[大厅 WebP](../../../assets/ui/versus/05/aiur-01.webp)。普通构建直接使用这些产物，无需本地参考库、Blender 或临时看样目录。

背景单独执行 `python3 -B tools/art/lobby-artanis/export_aiur.py`，依赖与人物导出相同。脚本合并本地原模型的可见表面，保留残旗骨骼与动画，凤凰战机只取正常飞行机体。输出[三维景物包](../../../assets/placeholder-sc2/lobby/aiur_ruins.glb)和[飘带纹理](../../../assets/placeholder-sc2/lobby/aiur-streamer.webp)，由[大厅加载器](../../../src/presentation/stage/command-room/resources.mjs)随大厅载入和释放。无需重新导出阿塔尼斯。

## 交付边界

`npm run build` 已通过。制作人已认可新增景物前的神族展示。本次仅构建，普通视图与 H 纯画面的顶部衔接、闪电强度、分波进出、机群速度与遮挡、拖动及帧率均待实机验收。
