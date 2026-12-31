# 四族建筑阴影和地面过渡

本地整局使用制作人提供的 Warcraft III Reforged 素材，标记为 `PLACEHOLDER_WC3`。适用范围为人族 16、兽族 12、亡灵 15、暗夜精灵 13 个建造和升级形态，另含同一模型工厂的 9 个中立建筑。星际三族见[星际建筑接地](SC2-Building-Ground.md)。

## 两种原始资源

[UnitSkin](../../参考/wc3-placeholder/raw/war3.w3mod:units/unitskin.txt) 的 `buildingShadow` 指向原建筑影，`uberSplat` 指向[地贴表](../../参考/wc3-placeholder/raw/war3.w3mod:splats/ubersplatdata.slk)。65 个条目共用 48 张建筑影和 15 条地贴配置。地贴配置再按当前地图选取 8 类高清材质中的一类。下表列出容易混淆的绑定。

| 形态 | 建筑阴影 | 地贴与原表 Scale |
| --- | --- | --- |
| 月亮井 | ShadowMoonWell | ESMB 110，NightElfUberSplat |
| 长者祭坛 | ShadowAltarofElders | EMDB 180，NightElfUberSplat |
| 战争古树、远古守护者 | ShadowAncientofWar、ShadowAncientProtector | EMDA 200、ESMA 120，AncientUberSplat |
| 生命之树、纪元之树、永恒之树 | 共用 ShadowTreeofLife | EMDA 200，随各级模型尺寸调整 |
| 人族三阶主城 | ShadowTownhall、ShadowKeep、ShadowCastle | HTOW 230、HTOW 230、HCAS 230，最后一级切换城堡地贴 |
| 兽族三阶主城 | ShadowGreatHall、ShadowStronghold、ShadowFortress | OLAR 240，OrcUberSplat |
| 亡灵三阶主城 | ShadowNecropolis、ShadowHallsoftheDead、ShadowBlackCitidel | ULAR 240，UndeadUberSplat |
| 缠绕金矿、闹鬼金矿、中立金矿 | 共用 BuildingShadowLarge | EMDB 180、UMED 200、NGOL 180 |

## 本作适配

- 旧实现会把建筑底部三角面画成黑色蒙版，再模糊两遍。兽族另画焦土、泥层和深色接触层。现已移除这些路径。建筑模型仍投射实时阴影，接地网格只接收投影。没有本机参考资产或找不到对应表项时，只保留实时投影。
- [接地模块](../../src/presentation/models/wc3/foundations.mjs)按 DDS 唯一红点的像素中心对齐建筑原点，阴影强度读取 Alpha。按地图每格 128 原单位和 4 × 4 阴影采样换算，每像素对应 12 个场景单位。地贴以 Scale 为半边长，乘 0.375 和本作的建筑缩放，随建筑摆角和斜坡调整。这些是本作的对齐方式，尚未对照原客户端逐像素验收。
- [UI/MiscData](../../参考/wc3-placeholder/raw/war3.w3mod:ui/miscdata.txt) 中 `ShadowImageColor` 给出黑色、Alpha 170。当前实时光照下额外静态影使用其 32%，最深处透明混合权重约 21%。此系数为本作选择。地贴使用原始颜色及覆盖范围，法线、环境遮蔽、粗糙度、金属度随战场受光。阴影和地贴合在同一网格上，先按地形取高，再在着色器内分别采样。
- 蓝图隐藏，实际建造按进度和原表 BirthTime 渐显。升级期间保持旧基座，在形态完成时更换对应绑定。八个可拔根形态按拔根进度将地贴和建筑影切换为原表 `unitShadow=Shadow`，依各自的宽、高和偏移绘制。摧毁从当前状态淡出，持续时间受地贴 Decay 和残骸时长共同限制。动画与建筑规则保持独立。

## 构建与首用

[离线脚本](../../scripts/wc3-foundations.py)从本地 CASC 导出到 `.work/wc3/foundations/`，使用原始 Alpha 图集，高清地贴按当前战场分辨率转码为 768 像素底色和至多 512 像素的法线、ORM。18 套地貌的 144 组引用按内容去重为 134 组。转码使用项目已有的 Python、Pillow、NumPy 和本地 CASC 工具。

运行 `npm run build` 时，[本地打包](../../scripts/wc3-packs.mjs)会自动补齐缺失或过期的离线缓存，并检查各形态和地貌的绑定。需要单独重转时用 `python3 -B scripts/wc3-foundations.py`。地貌标识取当前 Warcraft 场景，非魔兽地图或无匹配地貌时采用洛丹伦夏季 L。仅按本局参战种族和已显示建筑预载，交给现有战场渲染器上传和预编译。相同素材复用材质和纹理，单体有独立的地形顶点和显隐状态。

本地构建通过。[专项用例](../../tests/crosscraft-building-ground.test.mjs)已补充，按制作人约定未执行。尚未实机验收暗夜建筑影方向、昼夜强度、斜坡过渡、古树拔根、跨地图切换和首次显示帧耗。
