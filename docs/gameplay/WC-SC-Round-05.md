# 第五轮 · 魔兽原图走查

2026-12-27 · [整局试玩](../../StarCraft3.html) · [坡道、悬崖与水面](WC-SC-Relief-05.md) · [实体树木](WC-SC-Trees-05.md) · [通行诊断](WC-SC-Routes-05.md)

在正式入口选择单机对战，装载本地重制版 1.36.1.21015 的官方 W3X，使用「跟随原图」。三张地图都从主基地走到外围、分矿、敌方附近，再回到己方基地。原图对照依据是本机提供的地图、通行数据、高清模型与贴图。没有启动原版客户端做同机位逐帧比较。

## 实际路线

[走查脚本](../../scripts/wc3-map-walk.mjs)用 Chrome WebGL2 经大厅进入单机对局。选择暗夜精灵、小精灵、星际规则和运营型电脑以减少交战干扰。通过单机聊天命令开启全图视野和我方无敌，防止遮蔽与死亡中断地貌检查。自动操作选择和移动指令，使用本地测试时钟，按 20 Hz 正常模拟。仅相机跟随与补看附近风景，未直接设置单位坐标。单独移动相机看海岸、鲸鱼或火盆不计为路点。此样本不验迷雾、难度、跨机同步或胜负。

| 地图 | 主要路径 | 到达 | 位置采样 | 记录 |
| --- | --- | ---: | ---: | --- |
| 回音群岛 | 西侧树林 → 浅滩 → 两处分矿 → 东岸 → 对面基地 → 中路 → 西北林缘 | 16 / 16 | 76 | [轨迹](../../.work/round5/delivery/echo/walk.json) · [回到基地](../../.work/round5/delivery/echo/return.jpg) |
| 扭曲草地 | 西南矿区 → 东南河湾 → 东岸 → 北部渡口与对面基地 → 西矿 → 雕像与睡莲 → 西岸 | 18 / 18 | 109 | [轨迹](../../.work/round5/delivery/twisted/walk.json) · [回到基地](../../.work/round5/delivery/twisted/return.jpg) |
| 强盗山脊 | 北坡 → 东部高地与矿区 → 南坡 → 敌方附近 → 低地 → 西矿 → 西坡 | 13 / 13 | 71 | [轨迹](../../.work/round5/delivery/ridge/walk.json) · [回到基地](../../.work/round5/delivery/ridge/return.jpg) |

路点判定以实际坐标和编队可落脚点的距离小于 65 个世界单位为准。移动中一般在 22 内记录，进入空闲且已满足到达门限时也记录，防止工人自动回采。扭曲草地最初选中的两点在原始 WPM 中是孤岛，改从可达岸边观察，原岛保持不可达。强盗山脊从南坡向西矿时曾反复在两个格点间折返。修正仅在魔兽本地布局中常规寻路失败时尝试小单位自身的净空，并逐段校验碰撞。[原始失败](../../.work/round5/base-ridge.log) · [复现和回归](WC-SC-Routes-05.md)

## 实景对照

| 部位 | 走查发现 | 修订和证据 |
| --- | --- | --- |
| 地表和树木 | 多类草土被归并成相同材质。不同朝向和树形都使用同一旧模型。 | 保留 W3E 的 48 单位画笔间距，按相邻样本混合颜色、法线、表面参数和草石。按 W3do 的变体、坐标、角度和缩放放置树木。[旧林缘](../../.work/round5/base/echo/forest.jpg) · [新林缘](../../.work/round5/delivery/echo/forest.jpg) |
| 回音群岛浅滩 | 旧版把可走水面当干地，深水像垂直坑。 | [原镜头](../../.work/round5/base/echo/west-shore.jpg) · [初次加水后的折层](../../.work/round5/field/echo/west-shore.jpg) · [连通水面、岩石和浅水植物](../../.work/round5/delivery/echo/west-shore.jpg) |
| 扭曲草地河湾 | 河湾边缘沿显示网格成直角，雨滴与漂浮物没有共同水高。 | [旧岸线](../../.work/round5/base/twisted/river.jpg) · [同一机位](../../.work/round5/delivery/twisted/river-matched.jpg) · [北侧水域](../../.work/round5/delivery/twisted/whale.jpg) |
| 悬崖和坡口 | 回音、扭曲没有明确标记的通行坡道，另选有 682 个坡道格的强盗山脊。原来北坡在斜俯视下会遮住自身坡脚。 | 消除平地假岩山，在陡壁禁行足迹内生成岩层。只在相邻四格全是可走坡道的内部点平滑高差，最大改动 9 个世界单位，地表、脚底和鼠标拾取共用测量。坡道边界、原始文件、WPM 和建造限制不变。[原北坡](../../.work/round5/base/ridge/north-ramp.jpg) · [新北坡](../../.work/round5/delivery/ridge/north-ramp.jpg) · [西坡](../../.work/round5/delivery/ridge/west-ramp.jpg) |
| 场景装饰 | 旧布局保留树与资源，原始雕像、花、石头和漂浮物大量缺失。人工小旗占了原图坡口，战场遗迹会排进浅水。 | [西岸雕像](../../.work/round5/delivery/twisted/ruins.jpg) · [睡莲](../../.work/round5/delivery/twisted/lilies.jpg) · [石岸花丛](../../.work/round5/delivery/echo/flowers.jpg) · [火盆](../../.work/round5/delivery/ridge/brazier.jpg)。原图风貌不再补训练旗。战争遗迹保留在干地并避开原图摆件，不干预实际战斗留下的尸体和痕迹。 |

## 数据与边界

| 原图 | 可采树 | 静态装饰点 | 原骨架动物点 | 环境效果点 |
| --- | ---: | ---: | ---: | ---: |
| 回音群岛 | 1,695 | 864 | 42 | 15 |
| 扭曲草地 | 3,308 | 314 | 26 | 3 |
| 强盗山脊 | 3,167 | 296 | 3 | 5 |

按原始物件记录分类，排除隐藏、失效和纯路径阻挡物，不重复计算火盆本体与焰光。上表是接入分类，镜头外实例会裁剪，不能据此声称每个物件都已人工核对。树木在场景里仍是实际可采资源，切换荒芜及砍伐均读取实体快照。强盗山脊含 40 株秋树。六类树共享十个原始几何变体与不同材质，其他树种仍有降级。一个空的岩石模型 `ARrk_0` 使用了同族变体。

鱼、鱼群、鸟和鲸使用本地动画。火盆与火炬的光焰、虫群、气泡、蒸汽和瀑布水雾为项目表现，未逐项复刻原生粒子。坡面岩层按地形生成，扭曲草地一段半岛岸线仍偏直，强盗山脊北坡仍有横向明度差。未对全部风貌、季节、雪天、WebGPU 和性能做验收。

## 本地构建

魔兽地图导入和原有分包保持独立。只读取已有官方地图的地形、路径、物件和单位数据，不运行地图脚本。[离线场景提取](../../scripts/wc3-scenery.mjs)为官方三个目录中 259 个可读文件生成 247 份独立显示数据，按地图尺寸、画笔与树矿坐标匹配。命中时仅加载当前地图所需的资源，未匹配的自定义图与 W3Champions 图保留原有通用地表。没有逐图走查这 259 个文件。

本机首次执行 `npm run build` 时，[本地打包](../../scripts/wc3-packs.mjs)按需调用下列转换。更新原始资源后在本工作树按顺序重建。需已提供的本机参考库、地图与 CASC。缓存和带 `PLACEHOLDER_WC3` 的素材仅供本地开发使用，未发布。

```sh
node --experimental-strip-types scripts/wc3-scenery.mjs
python3 -B scripts/wc3-ground.py
python3 -B scripts/wc3-trees.py
python3 -B scripts/wc3-doodads.py
python3 -B scripts/wc3-wildlife.py
npm run build
```

[本地汇总](../../.work/wc3/scenery/audit.json) · [主入口接线](../../src/presentation/stage/environment/README.md) · [三图数据与投影专项](../../tests/environment-crosscraft-scenery5.test.mjs)。154 个画笔代码复用 134 组原始高清地表。静态装饰包收录 120 个变体，按实例与摄像机筛选显示。把 `echo`、`twisted` 或 `ridge` 作为走查脚本第一参数即可复查，第二参数省略时新建按时间命名的输出目录。

## 验证状态

[正式构建](../../.work/round5/ready-build.log)摘要前缀 `c4fc41c4b53f`。[地形、通行和遗迹专项](../../.work/round5/loaded-tests.log)通过 49 项。首次直接执行 Node 时，原有遗迹用例无法导入 PNG，改用[本地资源加载脚本](../../.work/round5/asset-loader.mjs)读取原文件后复跑，断言未改动。早期开场交互变化导致旧脚本未能进场，适配开场点击后完成走查。

TypeScript 检查已过，工程 `npm run check` 仍在[架构检查](../../.work/round5/ready-check.log)失败。并行开发中的 [UGC 物件模块](../../src/platform/wc3-ugc/object-data.ts)从平台层直接导入兵种目录，违反现有依赖方向。未改动该导入模块或放宽架构规则。场景构建期间 `Entity` 的六个公共字段被重复声明，已合并重复行并保留全部字段。本轮没有启动全量回归。
