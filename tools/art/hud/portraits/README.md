# 三族 HUD 通讯头像

2026-12-24，制作人看过机枪兵样本后指定核对三族覆盖，先统一用本地二代原版头像占位。仅用于《断层前线》的开发版。原始库、转换物和加载代码均按 [PLACEHOLDER_SC2 约定](../../../../docs/Classic-Reference-Assets.md)管理，公开发行前换成原创资产。

## 当前范围

[主入口](../../../../StarCraft3.html)的三族对战使用同一套通讯窗。选中单个单位或按 Tab 切子组时，通讯窗和线框取同一主选对象。生产按钮和左侧常驻编组保留彩色小图。其他场景的原有通讯员和机枪兵 08 图集保留。

对战单选、多选和堆叠卡使用[独立生命线框](#life-wires)。原版外观继续优先取升级或变形后的线框。旧训练场保留原有姿态图。

[本作阵容](../../../../src/units/sc2-terran.ts)有 119 个二代条目。按本地 3.1.4 的 ActorData、ModelData 与单位禁选标记核对，116 项使用角色头像，包括形态和建筑共用。另有 3 项使用通用画面。按兵种选用的[模型表](../../../../assets/placeholder-sc2/hud-portraits/roles.json)省去 sc2_ 前缀。建筑默认按种族取头像。另纳入本作医疗兵，共 62 份独立三维模型。

| 情形 | 当前处理 |
| --- | --- |
| 人族、异虫、星灵建筑 | 对应副官、虚空之遗虫族建筑头像、执行官。自动炮台用副官，菌毯肿瘤用虫族建筑头像 |
| 拦截机、晶矿、瓦斯泉 | 原版拦截机[禁止选择](../../../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/unitdata.xml#L2435)。本作仍可选，用原版 [StaticPortrait](../../../../参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/modeldata.xml#L155) 的静态纹理。空选也显示该待机画面 |
| 火蝠、医疗兵 | 使用本地自由之翼战役头像，兼容本作同名单位 |
| 啄木鸟、铁卫 | 两种自研装备用劫掠者头像，保留各自的兵种名 |
| 黑暗圣堂 | 原版按外观切换，当前使用第 0 种头像和线框 |
| 形态 | 坦克、维京、恶火与恶蝠、解放者、潜伏者、折跃棱镜按原版共用。维京空战、恶蝠、解放者防卫和隐形女妖另叠加 Morph Stand。未接飓风锁定专属动作 |
| 语音 | 57 个模型带 Talk，虫茧、观察者、母舰、折跃棱镜、虫族建筑这 5 个模型只有待机。只在选中的同类己方单位实际发声时切换说话动作，不做逐音素口型 |

<a id="life-wires"></a>
## 人族生命线框

新制与改型按[单位制作流程 §1.9](../../../../docs/Soldier-Production.md#hud-wireframes)交付，逐形态填写[制作卡](../../../../docs/units/template/Template.md#hud-wireframes)。

2026-12-24，制作人确认[履带 SCV](../../sc2_scv/01/README.md)的灰度线框风格。按此标准另做 8 套自研造型、10 张透明 PNG。[常用兵种](../../../../.work/hud-portraits/wire/wire-main.png)和[装备与形态](../../../../.work/hud-portraits/wire/wire-variants.png)给出同一 HUD 图槽下的原版与新版，含多选生命三色。整局构建通过，离线图待看样，未实机验收。

- [取图规则](../../../../src/presentation/hud/icons.ts)按外观与编制选择彩色按钮、独立线框。机枪兵按盾牌升级切换，死神按飞行状态切换。[选中窗](../../../../src/presentation/hud/inspector.ts)按实际装备区分啄木鸟、铁卫、劫掠者。多选堆叠沿用首名成员的形态及合计生命比例。原版没有啄木鸟、铁卫和展翼形态，分别与劫掠者、劫掠者和死神对照。
- [离线取姿](wire-poses.mjs)使用当前战场网格、骨架和自研装备。幽灵补装半披风，04A 生成弹箱、举镜和悬浮镜盖。重甲姿态沿用本地开发用 `PLACEHOLDER_SC2` 骨架，参考模型网格不参与绘制。[共用绘制器](wire-render.mjs)按深度断面、法线和材质分区画明暗与亮边。医疗兵和持盾机枪兵按原图为 140 × 140，其余为 96 × 96。着色使用当前 HUD 的生命状态滤镜。
- 根目录运行 `node tools/art/hud/portraits/wire-export.mjs` 导出本批线框，可追加[指定 id](wire-units.mjs)。SCV 保留单独命令 `node tools/art/sc2_scv/01/wire.mjs`。运行 `node tools/art/hud/portraits/wire-board.mjs` 从本地原图与新版 PNG 离线排版。整局只依赖静态 PNG，更新入口运行 `npm run build`。

<a id="glass"></a>
## 三族通讯玻璃

2026-12-24，制作人确定三族各自的通讯表现。三族共用通讯窗和操作，按**当前选中对象的种族**切换。切换单位或重新接入时，从三维模型显示的首帧开始计时。空选、通用待机画面、静态回退和旧训练场不叠加新玻璃。

| 主入口 | 接通 | 通话与待机 |
| --- | --- | --- |
| [人族](../../../../StarCraft3.html?portrait=marine&map=training&quick=1) | 绿磷光 CRT 扫屏，局部横向失步 | 应答时回扫、亮灯，待机时保留密集弧形扫描纹、颗粒和滚动波纹 |
| [异虫](../../../../StarCraft3.html?scenario=sc2&race=zerg&map=training&quick=1) | 半透明眼膜从视线处向上下分开，模糊的头像逐渐清晰 | 湿润反光随甲壳起伏，应答时一阵收缩和暖色波纹传过眼膜 |
| [星灵](../../../../StarCraft3.html?scenario=sc2&race=protoss&map=training&quick=1) | 两层取自头像的光粒向面部聚拢，再显出肩甲 | 半透明投影随轮廓折射，应答时亮度和辉光由面部向外扩散 |

制作人反馈虫族红色灯带和神族金色折线显得刻意，难以辨认通讯状态。两族已撤下装饰边框，效果直接作用在三维头像上。接通时长分别为人族约 0.6 秒、异虫约 0.77 秒、星灵约 0.86 秒。人族 CRT 保留。

[战斗 HUD](../../../../src/presentation/ui/pages/battle-hud/index.ts)将主循环每帧的时间增量传给通讯窗。三维骨骼、机位和[接通信号](../../../../src/presentation/hud/radio-signal.ts)按显示帧更新，解除原来随 20 Hz 快照刷新产生的限制。待机和装备动作跟随游戏倍速，说话和玻璃效果跟随显示时间，暂停或终局时冻结。手动步进模式保留快照时间。实际帧率取决于整局渲染性能，尚未实测。通话按现有发声者判定，系统开启减少动态效果时保留静态材质与通话状态。

[玻璃材质](../../../../src/presentation/hud/radio-glass.mjs)在原头像渲染器内采样当前帧，仅写回同一块头像画布。窗口遮罩、姓名和指令区仍由 HUD 管理。可见区域按实际开口换算。人族使用整幅绿磷光明暗映射，保留部分装甲原色。约 58 道扫描纹、荧光余辉与画面共用显像管曲面，边缘变形较强，面部中央只保留轻微横向扰动。

运行 `node tools/art/hud/portraits/signals.mjs` 导出刺蛇和狂热者的[同姿态材质对照](../../../../.work/hud-portraits/Radio-Medium.png)。追加 `--motion` 通过本机 img2webp 编码[四秒循环动图](../../../../.work/hud-portraits/Radio-Medium.webp)。动图使用原有骨骼动作，按离线脚本设定接通和应答时点，无声音。导出规格为 60 帧每秒，实际对局帧率未测。

玻璃缓冲或着色器不可用时回退到原三维头像。此前的模型总览不含通讯玻璃。[人族 CRT 材质静帧](../../../../.work/hud-portraits/Terran-CRT.png)从左到右为陆战队员待机、幽灵接通和 SCV 应答示意，使用离线设定的时间和通话状态。构建已通过，未运行测试，局内观感、语音同步与帧率待验收。

## 刺蛇和狂热者近景材质

2026-12-24，制作人指定先将这两套 HUD 模型的材质品质对齐战场。其余 60 套原样保留。两套头像继续使用原有镜头、骨骼、主光、轮廓光、补光和通讯玻璃。战场天气不会改变通讯窗。

- [近景烘焙](closeups.py)调用[战场材质工具](../../../sc2/upgrade_pbr_materials.py)生成底色、环境遮蔽、粗糙度、金属度、独立高光与切线。主体底色和法线采用 1024 像素原图，遮蔽与材质参数为 512 像素。头像没有原生队色，另按头像 UV 划分刺蛇头冠甲片和狂热者蓝色嵌饰，遮罩放在 ORM 图的 A 通道。刺蛇底色 A 继续供原始高光使用。
- [近景渲染](../../../../src/presentation/sc2/radio-surface.mjs)复用战场 HDR 环境反射生成器，固定为晴天设施环境。独立主光增加 512 像素自阴影，背景不投影。刺蛇区分湿膜、软组织和牙齿，增加双层反光和透光。狂热者区分皮肤、金属与发光嵌饰。针对小窗调整中间调，限制高光溢出，保持原有眼膜与灵能投影。
- [主入口截图对比](../../../../.work/hud-portraits/quality/live-compare.png)来自两次蓝队训练对局，待机姿势略有差异。升级后整局见[刺蛇](../../../../.work/hud-portraits/quality/final/zerg-screen.png)和[狂热者](../../../../.work/hud-portraits/quality/final/protoss-screen.png)。[离线固定姿势对比](../../../../.work/hud-portraits/quality/compare.png)为同机位 4.45 秒的原始三维与通讯窗。已完成构建及指定截图，未跑回归和性能测试。
- 重新烘焙这两套使用 `python3 -B tools/art/hud/portraits/pack.py hydralisk zealot`，再运行 `npm run build`。离线对照脚本为 `node tools/art/hud/portraits/compare.mjs before` 和 `node tools/art/hud/portraits/compare.mjs after`，前者要在更换模型和代码之前运行，默认保护已有基线。

## 加载和重建

[通讯窗](../../../../src/presentation/hud/communications.ts)按玩家可见快照选角，读取既有语音通道的发声者。[三维适配器](../../../../src/presentation/sc2/radio.mjs)按需读取独立的 radio-*.js 包。同一窗口只用一个渲染器，保留最近四个已解析的模型，最多同时加载两个头像。载入中或三维不可用时只保留待机底图，不插入单位图标。切换时过期的加载结果不会覆盖当前画面。未改战斗规则或战场模型。

- 现有包直接运行 `npm run build`。重新制作全部头像用 `python3 -B tools/art/hud/portraits/pack.py`，也可追加 `marine ghost` 等模型表键，只更新指定角色。仅更新静态画面与补充线框用 `--stills`。依赖工作区本地参考库、NumPy 和 Pillow。头像保留原镜头关节与视场角，除上述两套近景材质外，纹理最长边 512 像素。M3 体积、投影与动画贴图效果未完整还原。
- 从项目根目录运行 `node tools/art/hud/portraits/catalog.mjs`，用 Chrome 离屏渲染[三族静帧总览](../../../../.work/hud-portraits/三族通讯头像.jpg)，导出[逐项对应表](../../../../.work/hud-portraits/对应表.tsv)。可在同一入口[直接选中机枪兵](../../../../StarCraft3.html?portrait=marine&map=training&quick=1)。无需另建 HTML。
- 替换时同步清理 `assets/placeholder-sc2/hud-portraits/`、`src/presentation/sc2/packs/radio-*.ts`、补充线框和专用材质处理。保留主选单位、语音通道和时钟的接线。

整局构建通过，已导出全部模型的离线静帧。工蜂外壳材质名中的空字符会截断着色器源码，已在适配器中清理并重新出图。批量版未运行对局测试，混编快速切换、形态衔接、语音配合和性能仍待实机验收。
