# 星际三族建筑接地与投影

本地开发版使用制作人提供的《星际争霸Ⅱ》3.1.4.41219 模型和贴图，标记为 `PLACEHOLDER_SC2`。模型实时投影继续由战场灯光和阴影通道承担。地表仅绘制模型自带的投影图案，或沿底座轮廓的窄过渡。

## 黑底来源

[战场实体](../../src/presentation/stage/actors.mjs)会跳过 `contactDecal = false` 的通用圆影，星际建筑已使用这个设置。[旧贴图生成器](../../tools/sc2/build_building_splats.py)在原图外增加了多层黑色模糊边缘，还对水晶塔叠了一层实体轮廓。原整面接触层最高不透明度在泰伦和星灵为 74%，异虫为 56%，三族祭坛为 79%，气泉为 88%。普通建筑也可能在贴图解码前先显示空白材质。施工中断、升空后摧毁的旧淡出逻辑还可能把原已透明或隐藏的地贴重新设为完全可见。

## 实际来源和适配

| 类别 | 本地数据与显示处理 |
| --- | --- |
| 泰伦、星灵 | 用 [Liberty ModelData](../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/modeldata.xml) 核对 29 份建筑投影 M3。保留各自的投影盒、材质和 DDS 指定通道。指挥中心、轨道指挥部、行星要塞共用 `TerranBuildingSplats1.A`，同一文件的 G 通道则属于兵营。传送门和折跃门共用 `Gateway_Splat.A`。 |
| 水晶塔 | `Splat_Pylon.m3` 选用 `Pylon_Emissive.A` 的遮罩和发光强度，源材质底色为 0、141、255，使用加法混合。保留蓝色底环。 |
| 异虫脊针爬虫、孢子爬虫 | [Liberty ActorData](../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/actordata.xml) 第 10097 和 10227 行均继承 [Core BurrowedSplatBase](../../参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/actordata.xml)。加载 `Splat_ZerglingBurrowed_00/01/02` 的三种裂纹与冲击痕，按实体编号稳定分配，孢子爬虫采用原表的 0.8 比例。挂点宽度使用战场实际底座大小，拔根后按本项目地贴规则立即隐藏。 |
| 其余异虫建筑、自动机炮台、三族英雄祭坛 | 本地未找到这些形态单独绑定的常驻地面投影。根据实际 GLB 的底部三角面生成窄边过渡。异虫保留原 `Goosplat_2brown` 纹理的细碎边缘。大尖塔独立取自己的模型，自动机炮台不再借用导弹塔图案。三族商店沿用各自的原型建筑。 |
| 裸露气泉 | `VespeneGeyserSplat` 使用 `VespeneGeyser00_Diffuse` 的 RGB 和 A。精炼厂、同化炉、萃取场建成后，继续由可见实体快照切换至各建筑的地贴。气泉模型和矿晶岩石保持原有实现。 |

大多数原始建筑投影本身是黑色接触图案。为配合本项目实时投影，普通图案透明度按原通道的 34% 混合。以指挥中心为例，峰值约为 195/255 × 0.34，即仅在最深处将地面线性亮度降低约 26%。气泉彩色图案按 42% 混合，水晶塔加法层按 82% 混合。底座衍生图只保留窄边，整面填充最高约 2.4%。这些强度是本项目的适配参数，原始彩色投影取漫反射和透明度，未额外模拟其法线、镜面与高度通道。

## 首次显示与生命周期

[离线提取器](../../scripts/sc2-building-splats.py)运行方式为 `python3 -B scripts/sc2-building-splats.py`。结果写到 `.work/sc2-building-splats/index.json`，共 56 个建筑形态和资源映射、53 张地贴、4 页图集。[打包脚本](../../scripts/sc2-building-splats.mjs)仅替换本地开发版的 `presentation/sc2/packs/building-splats.js`，保留原有两张机身徽记，原参考库和旧生成物不变。

[地贴模块](../../src/presentation/models/sc2/ground-splats.mjs)在加载时解码图集并进入显存上传队列。普通和发光两种混合方式与放置模型一起预热。只有纹理就绪后才挂到可见网格上。[模型工厂](../../src/presentation/models/sc2/index.mjs)保留 10 × 10 地形网格、地表偏移和逐顶点采样，按朝向及实际缩放贴地。蓝图、升空与拔根时隐藏，施工按种族进度渐显。降落时与仍在下沉的机身分离，升级保留地形采样，销毁从当前可见度淡出。地贴不投射第二道阴影。

本地源表核对和离线转换已完成，整局构建通过。尚未启动客户端或测试，低角度落地、白盒与正式地形上的强度、三族建筑首次出现时的帧耗仍待制作人实机验收。
