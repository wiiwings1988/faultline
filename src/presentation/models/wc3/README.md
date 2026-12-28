# 七族对战 · WC3 本地高清资源

2026-12-27 · 仅用于本机开发看样。输入是制作人提供的 Warcraft III Reforged 1.36.1.21015 本地数据，引用统一标为 `PLACEHOLDER_WC3`。整局入口为 [StarCraft3.html](../../../../StarCraft3.html)。玩法规则见[七族对战](../../../../docs/gameplay/WC-SC-Compatibility.md)。

## 建筑灯具

[逐族配置与接入范围](../../../../docs/maps/terrain-art/Faction-Building-Lights.md)对应本地高清模型。出生和升级过程中读取工架或已显示的骨骼、表面挂点，完工后按实际模型等级取点。模型内坐标由原关节和模型缩放转换到战场。中立与自定义资源不使用这些默认绑定。GM 的“建筑灯光”只影响建筑表现。

## 三维通讯头像

[肖像来源、覆盖范围和重建](../../../../tools/art/hud/portraits/README.md#wc-portraits)记录独立的 `_portrait.mdx` 机位与动作。通讯窗和战场共享按需加载方式，分别持有解码后的模型与动作实例。单位图标仍用于命令卡、编队和肖像回退。

## 酒馆静态头像

本地构建时，`scripts/wc3-packs.mjs` 从 `参考/wc3-placeholder/png/icons_hd/` 读取矮人火枪手、苦工、食尸鬼和女猎手的 256 像素原图，放入 `wc3TavernPortraits`。原图缺失时酒馆使用 `wc3Icons`。战场头像和命令图标沿用各自原有来源。

## 本地构建

[局部美术与粒子重建](../../../../docs/gameplay/WC-SC-Art-P0.md)列出本地 PRE2 参数、高清图集及构建依赖。[建筑施工和毁坏](../../../../docs/gameplay/WC-SC-Building-Art.md)说明有效原轨与分族备用表现的选择条件。

- [数据编译](../../../../scripts/wc3-catalog.py)读取 `参考/wc3-placeholder/data` 下的目录及属性表，以及 `raw` 下的原始单位、武器、技能和各级研究表，生成 `src/units/wc3-ids.generated.ts` 和 `wc3-data.generated.ts`。数据变动后运行 `python3 -B scripts/wc3-catalog.py`。保留原始四字符 ID 大小写。[四族生产链](../../../../docs/gameplay/WC-SC-Tech.md)列出当前版本的菜单、研究和升级成本。
- [模型转换](../../../../scripts/wc3-models.py)调用工作区提供的 `参考/tools/mdx_to_glb.py` 与 `casc_tool`，只读本地 CASC 和已提取文件，缺少的原始输入按需写入本 worktree 的 `.work/wc3/raw/`。转换后的 HD LOD0 模型保留骨骼和动作，贴图最长边 512，保留 ORM 的队色遮罩。209 份不同模型对应 237 个单位、形态及建筑。疾病云原文件只有发射器，由舞台绘制雾团。
- [本地 HUD 与配音索引](../../../../scripts/wc3-media.py)提取头像和选择、移动、攻击、重复点选、出场、阵亡等已提供的声音。[荒芜地表](../../../../scripts/wc3-blight.py)提取漫反射、法线和粗糙度用图。依赖 Python 3、NumPy、Pillow。
- 魔兽原图的地表、树群、静态摆件与环境动物另由[场景构建流程](../../../../docs/gameplay/WC-SC-Round-05.md#本地构建)生成。
- 运行 `npm run build`。首次本地整局构建在有参考库时调用上述三项资源处理并离线生成生命线框，后续使用 `.work/wc3/`。更新资源源文件后可在工程根目录分别运行 `python3 -B scripts/wc3-models.py`、`python3 -B scripts/wc3-media.py`、`python3 -B scripts/wc3-blight.py`。模型按 rawcode 跳过已有缓存，需重做特定模型时先移走对应的 `.glb.gz`。输入与输出均留在本机。自定义输出路径和网页发行构建不装入本地媒体。
- [打包适配](../../../../scripts/wc3-packs.mjs)接入已有构建、语音交付检查和离线按需加载。每种模型使用独立 gzip 数据包，所有玩家共用原始资源，实例各自推进骨骼。命令牌与头像沿用本地原图。逐种语言覆盖、例外和事件详见本地构建产生的 [Voice-Coverage](../../../../out/Voice-Coverage.md)。

## 生命线框

[静态线框生成器](../../../../scripts/wc3-wires.mjs)按[战场动作映射](animation.mjs)选择待机和特殊形态。离线[材质采样](../../../../scripts/wc3-wire-art.mjs)按主贴图的透明边界、纹理明暗和装备轮廓补充[灰度绘制器](../../../../tools/art/hud/portraits/wire-render.mjs)的深度与法线。输出为 96 或 140 像素透明 PNG。小精灵和龙卷风原网格只含粒子内核，按本作可见的光丝、光点及旋风重新绘制灰度图。疾病云没有独立网格。

[主选状态](wire-state.ts)从当前可见实体选择 237 张基础图或 13 张状态图，复用既有生命着色。魔兽[编队与多选](../../../../docs/gameplay/WC-SC-HUD.md#编队与多选)继续使用原图。选中状态改变只查图，不加载战场模型。

- 参考库齐全时，首次本机构建自动生成图标补充表和第二版线框，已有旧缓存保留作对照。模型、动作或取景更新后运行 `node --experimental-strip-types scripts/wc3-wires.mjs` 生成 `.work/wc3/wires-v2.json`。
- 指令素材变更后运行 `python3 -B scripts/wc3-command-icons.py` 生成 `.work/wc3/command-icons.json`。随后用 `npm run build` 更新整局。离线图版重建与验收范围见[四族美术 P1](../../../../docs/gameplay/WC-SC-Art-P1.md)。

[普攻 P0](../../../../docs/gameplay/WC-SC-Weapon-Art-P0.md)记录恶魔猎手随刃特效、按武器槽分流、攻击声音素材与重建。战场与展示台共用 [glaive-trail.mjs](glaive-trail.mjs)，实击与材质反馈仅由正式战场事件触发。

[四族武器与技能](../../../../docs/gameplay/WC-SC-Combat-Art.md)记录完整战场接线和专项边界。模型只向舞台提供当前可见姿态和槽位的出手点。整局构建按需调用 `scripts/wc3-emitters.py` 和 `scripts/wc3-extra-sounds.py`，原始音源及清单路径留在本地。

[四族实机与施工声音](../../../../docs/gameplay/WC-SC-Teamfight-Review.md)记录兽族 12 种建筑的施工模块、特效预热、战斗音频和实际取样。通过本地脚本 `scripts/wc3-faction-sounds.py` 生成 `.work/wc-fight-1228/faction-sounds.json`，由战场构建按需更新。

[团战性能与保真](../../../../docs/gameplay/WC-SC-Teamfight-Performance.md)记录同体合批、部件骨骼数据、死亡预热及实机基线。模型合批后再建立部件骨骼表，阵亡前拆除合批代理，保留完整动作层级。

## 战场与整备

建筑视觉大小统一由 [fieldModelScale](scale.mjs) 在原始模型倍率上按种类调整。放置预览、实体和接地网格共用换算结果，投影和拾取包围盒读取缩放后的实体。单位、地图自定义模型和矿口保留原值。模型转换及目录数据仍使用原刻度，避免影响碰撞、寻路与地图。见[七族尺寸对照](../../../../docs/gameplay/WC-SC-Building-Art.md#七族建筑尺寸对照)。

[施法与受击](../../../../docs/gameplay/WC-SC-Cast-Hit-P1.md)记录原轨选择、移动收势与临时骨骼偏移。[分死因退场](../../../../docs/gameplay/WC-SC-Death-P1.md)记录死亡姿态、材质和落地。进入死亡时撤销临时动作，读取当前可见状态，恢复的尸体不重播致死余效。

[致死弹道](../../../../docs/gameplay/WC-SC-Visual-07.md#后续修订--致死弹道)沿用阵亡移交前的可见挂点。[第七轮战斗表现](../../../../docs/gameplay/WC-SC-Visual-07.md)使用可见快照的 `castWindup`、`attackSlot` 和 `heroView.netted`，出手事件提供 `travelSeconds` 与普攻的 `weaponSlot`。前摇允许取消，施法特效跟随出手，死亡挂点保留本地坐标。现有构建和原始资产来源不变。

[受击、阵亡与尸体生命周期](../../../../docs/gameplay/WC-SC-Casualties.md)另记真实遭遇战的截图、死因覆盖与尚未验收项。魔兽单位倒地后由当前玩家可见的尸体记录驱动腐朽，英雄走消散，建筑无可用原生损毁网格时保留带有烧蚀的底部残基。

[逐形态动作记录与战场样本](../../../../docs/gameplay/WC-SC-Animation.md)包括全部 237 个有网格形态的选轨结果与白盒渲染样本。施法读取 `Spell:技能ID` 与 `Channel:技能ID`，移动读取快照速度与原表步速。缺可见施工网格的建筑在[施工显露](construction.mjs)中按建造进度显示本体。新增中立变体和召唤物后需重新执行模型、媒体、生命线框三项缓存生成。

模型按原表 `Animprops` 区分基地等级与变体。八种古树使用扎根时的接地轮廓，按可见快照的变形进度播放扎根和拔根。采样原始骨骼可见 `Morph Alternate` 从定点姿态开始，`Morph` 以定点姿态结束。五种非基地古树建造时使用唯一的 `Birth`。飞行器、升级攻城坦克和炼金术士按空地选择武器轨，化学狂暴按快照切换炼金术士形态。灵魂行者的两种形态共享网格，虚无形态另用半透明材质。这批修改已核对本地模型轨道，整局观感待验。

2026-12-27 · 战场增补。升级塔、古树、升本基地及变形单位在待机、作战和施法时都保留当前形态的片段。施法读取合并命名的 `Attack Spell` 轨。飞行单位受网捕时按实际模型下沿贴地。英雄、星际征召和补给设施在地面显示不同徽记。魔兽建筑预览使用当前实体的完整骨架及几何，星际设施预览复用相应的建筑原型。可建造状态仍由对局判定。

暗夜矿区由[矿口与采集表现](channel.mjs)、[根须](roots.mjs)和[采集树木](../../stage/harvest-forest.mjs)组成。存活树木按实际点位分块合批，树冠和树干均可命中。小精灵只有处于采集状态时才围绕绑定的树移动，实体位置、资源归属和退出由模拟层决定。矿上有 1 至 5 人工作轨与工位流光。矿和生命之树同时可见时，根须按地形采样、随施工向矿口延伸。己方矿解除后按对局时钟收回，视野外来源直接清理。已用实际模型包和 ActorLayer 验证[树木、采集、缠绕与预览](../../../../.work/wc3/night-channel.png)，此图是离屏组件样本。

[战场模型](field.mjs)从玩家快照选择采集、移动、普攻、施法、建造、待机及阵亡片段。重型建筑和变体共用的原模型按升级阶段或形态选轨。接地过渡按可见底座几何生成，跟随地形取高。队色按组件读取材质遮罩，雨湿、积雪、阴影与主舞台共用。伤亡走现有 Casualty 和 Remains。SC 三族的新增 12 位英雄及 6 座设施复用对应原型的几何与动作，附加独立色调和比例。

整备界面复用现有指挥空间，按阵营加载圣骑士、剑圣、死亡骑士或恶魔猎手，双单位机库附一位本族常规兵。已有主入口检查覆盖四个整备模型载入。战场样本在 Chrome 的 WebGL2 后端完成红蓝步兵、四族基地、施工和战斗动作检查。原始粒子发射器、中文录音及全部单位逐动作、逐死因观感仍待完善或复核。
