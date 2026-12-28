# 魔兽四族与中立单位的动作核对

2026-12-27 · [规则](WC-SC-Compatibility.md) · [科技树](WC-SC-Tech.md) · [战场模型](../../src/presentation/models/wc3/README.md) · [动作专项](../../tests/crosscraft-animation.test.mjs)

对照本机 `参考/wc3-placeholder` 的 Reforged 1.36.1.21015 原始 MDX、单位表、`unitskin.txt`、`abilityskin.txt` 与本地转换后的 GLB。238 条记录中，237 个形态可见，复用 209 份独立网格。疾病云单独使用粒子表现。全部为开发用 `PLACEHOLDER_WC3`。

**本轮核对范围**涵盖 237 个形态的模型与选轨，首批 105 个形态与第二批 132 个形态均已在白盒战场组件中渲染。样本使用当前 World、Observer 的实体数据，在指定位置和动作状态下由 ActorLayer、Range 和主舞台渲染器生成。测试镜头约 40°，后端为 Chrome WebGL2。为了对比姿态，摆拍时指定了施法、载货、移动和建造进度等快照字段，隐藏了白盒障碍物。图中部分浅灰椭圆来自白盒底图的固定阴影。

**尚未验收**全部技能的玩家手动施放、前后摇和打击时刻、全部受击与死因画面、运动中的脚底滑动、实战性能和多人对局。下方的片段名称仅说明选轨结果。截图里能看到的姿态与渲染范围以本页样本为准。

## 画面样本

截图在本机隔离工作树的 `.work/wc3/`。每排从左到右，排与排之间用斜杠分开。

| 样本 | 画面 |
| --- | --- |
| [四族英雄](../../.work/wc3/anim-heroes.jpg) | 圣骑士、山丘之王、大法师、血法师 / 先知、牛头人酋长、暗影猎手、剑圣 / 死亡骑士、恐惧魔王、地穴领主、巫妖 / 丛林守护者、月之女祭司、恶魔猎手、守望者 |
| [中立英雄和发条地精](../../.work/wc3/anim-neutral.jpg) | 兽王、黑暗游侠、炎魔、娜迦海巫 / 熊猫酒仙、深渊领主、修补匠、炼金术士 / 三级发条地精与机械地精 |
| [联盟人族](../../.work/wc3/anim-humans.jpg) · [兽人](../../.work/wc3/anim-orc.jpg) · [暗夜精灵](../../.work/wc3/anim-night.jpg) · [亡灵](../../.work/wc3/anim-dead.jpg) | 每图十六个单位，含空地攻击、普通施法、携带形态与召唤物。它们各自的片段名称见逐项记录。 |
| [特殊形态](../../.work/wc3/anim-forms.jpg) | 防御、天神下凡、持树、化学狂暴 / 狂战士、熊、恶魔、机械地精 / 绵羊、猪、飞羊、信天翁 / 火焰、风暴、大地之灵和发条地精 |
| [施工对比](../../.work/wc3/anim-build.jpg) | 从上到下为 34%、69%、完成。从左到右为两族兵营、战争古树、地穴。 |
| [采集与维修前帧](../../.work/wc3/anim-orders-0.jpg) · [后帧](../../.work/wc3/anim-orders-1.jpg) | 树旁伐木与环绕 / 四族维修 / 携木、携金、食尸鬼携木和侍僧采金。树冠遮挡了部分动作。 |
| [步态前帧](../../.work/wc3/anim-stride-0.jpg) · [后帧](../../.work/wc3/anim-stride-1.jpg) | 四族地面兵、骑乘单位与工人。步速由快照与原表共同决定。 |
| [状态前帧](../../.work/wc3/anim-hover-0.jpg) · [后帧](../../.work/wc3/anim-hover-1.jpg) | 巫妖、女妖、影魔、剑刃风暴 / 举盾移动、化身投锤、雷霆一击、机械地精发射火箭。画面左边缘裁掉了巫妖的部分武器。 |
| [风柱和变形前帧](../../.work/wc3/anim-storm-0.jpg) · [后帧](../../.work/wc3/anim-storm-1.jpg) | 娜迦海巫、龙卷风、恐惧魔王 / 地穴恶魔出土、德鲁伊变熊、雕像变毁灭者 |

## 第二批逐形态画面

其余 132 个形态分 11 组摆拍两帧。建筑设置施工进度 39% 与完成态，完成后向生产建筑传入工作状态。活动单位优先采样移动与攻击，静态目标使用待机或武器动作。中立设施、非攻击型结界与钻地甲虫保持待机姿态。图中模拟的是动作状态，未执行建造或训练命令。

[两帧记录](../../.work/wc3/animation-sweep.json)包含各实体的动作片段、可见网格数与施工替代状态。表中各行按截图内从左至右排列，斜杠换排。

| 类别 | 两帧 | 位置与原始 ID |
| --- | --- | --- |
| 联盟建筑 | [前](../../.work/wc3/anim-human-sites-0.jpg) · [后](../../.work/wc3/anim-human-sites-1.jpg) | htow hkee hcas halt hgra / hwtw hgtw hctw hatw hhou / harm hars hbla hlum hvlt |
| 兽人建筑 | [前](../../.work/wc3/anim-orc-sites-0.jpg) · [后](../../.work/wc3/anim-orc-sites-1.jpg) | ogre ostr ofrt oalt / obea ofor osld otto / otrb ovln owtw |
| 暗夜建筑 | [前](../../.work/wc3/anim-night-sites-0.jpg) · [后](../../.work/wc3/anim-night-sites-1.jpg) | etol etoa etoe egol / eaoe eaow eate eden / edob edos emow etrp |
| 亡灵建筑 | [前](../../.work/wc3/anim-dead-sites-0.jpg) · [后](../../.work/wc3/anim-dead-sites-1.jpg) | unpl unp1 unp2 uaod / uzig uzg1 uzg2 ugol / ubon ugrv usap uslh utod utom |
| 中立设施 | [前](../../.work/wc3/anim-neutral-sites-0.jpg) · [后](../../.work/wc3/anim-neutral-sites-1.jpg) | ngad ngme nmer ntav / nfoh ndfl nmoo ngol nmrk |
| 飞行单位 | [前](../../.work/wc3/anim-flight-0.jpg) · [后](../../.work/wc3/anim-flight-1.jpg) | nrdk nzep uloc / nwe1 nwe2 nwe3 / nowl now2 now3 |
| 结界与静态形态 | [前](../../.work/wc3/anim-wards-0.jpg) · [后](../../.work/wc3/anim-wards-1.jpg) | nfac nfa1 nfa2 hpxe / nwad oeye ohwd otot / osp1 osp2 osp3 osp4 ucsB ucsC |
| 营地与佣兵一 | [前](../../.work/wc3/anim-creeps-a-0.jpg) · [后](../../.work/wc3/anim-creeps-a-1.jpg) | nfsh nfsp nftb nftk nftr nftt / ngna ngnb ngno ngnv ngnw / nkob nkog nkot nwzg nmrl nmrm |
| 营地与佣兵二 | [前](../../.work/wc3/anim-creeps-b-0.jpg) · [后](../../.work/wc3/anim-creeps-b-1.jpg) | nggr ngrk ngst ninf / ngir ngsp nba2 ntrg / nomg nogm nogr nmrr |
| 召唤物一 | [前](../../.work/wc3/anim-summons-a-0.jpg) · [后](../../.work/wc3/anim-summons-a-1.jpg) | hwt2 hwt3 osw2 even / ucs1 ucs2 ucs3 / ndr1 ndr2 ndr3 |
| 召唤物二 | [前](../../.work/wc3/anim-summons-b-0.jpg) · [后](../../.work/wc3/anim-summons-b-1.jpg) | ngz1 ngz2 ngz3 / nlv1 nlv2 nlv3 / nqb1 nqb2 nqb3 |

第二批里，生命之树的施工轨显示一个可见网格，实图却是空白。复查发现动画使该网格的 3,214 个顶点收缩到原点。现同步检查蒙皮后尺寸，几何收缩时改用施工显露，已在暗夜组复核生命之树的两种状态。

最初取样时，浏览器同一帧内切换动作会复用骨骼矩阵，截图中出现动作名已切换、画面仍停在前一姿势的情况。飞行、结界、营地与召唤物六组的后帧已单独跨帧重取。中立设施是静态样本。活动组个别大型翅膀互相遮挡，猫头鹰和豪猪部分边缘触及下边界。首批的相邻截图同样仅作姿态参考，不用于推断实际移动距离或动画连续性。

## 关于原始动作与补充表现

- 施法按原表的 `Animnames` 标签组合选轨，区分投掷、砸地、连锁闪电、复合攻击与持续引导。缺专用施法片段时，仍可能复用普通施法、普攻或待机。普通被动技能不强行播放主动动作。
- 移动中不再被残留枪火或攻击计时锁在原地姿势。持盾、搬运、慢走与奔跑按当前距离、原表步速及动作片段调整，兼容普通骨骼姿态间的短过渡。女妖、巫妖和影魔采用地面悬浮高度，仍按地面目标判定。
- 剑圣的原生旋转轨会隐藏全部七个网格。旧取样中只能看到英雄脚标。现在使用原始骨骼姿势显示本体，旋转由对局时间驱动。原始粒子系统未随骨骼导出。
- 原始建筑 `Birth` 中部分阶段完全隐藏了网格。若建造轨在 45% 时没有可见网格，或蒙皮后整体缩到原点，施工期间按进度从下到上显示目标形态的真实模型，深度和投影共用裁切。仍含可见模型的施工轨继续按原轨推进。古树的 `Morph Alternate` 离开定点姿态，`Morph` 回到定点姿态。
- 新增 `npn1 npn2 npn3 ncgb ncg1 ncg2 Nrob npig nshe nshf nalb ntor`。均有模型、头像和生命线框。三元素有选择、移动、攻击和重复回应，原包无独立死亡动作和死亡录音，使用常规消散。三种发条地精有出场、选择、移动、攻击和死亡录音。机械地精复用修补匠应答，动物有选择和死亡录音。龙卷风无角色配音，原始 MDX 中的序列未转换为骨架动画，现有风柱网格使用程序风带和旋转。以上为音频索引核对，未逐条实机试听。
- 实现集中在[动作选择](../../src/presentation/models/wc3/animation.mjs)、[战场模型](../../src/presentation/models/wc3/field.mjs)与[施工显露](../../src/presentation/models/wc3/construction.mjs)。首批动作与科技两个专项共 18 项通过。第二批生命之树修复以实际战场组件的前后图复核，整局构建和验收另计。

## 逐项记录

“模型与片段数”表示本地模型包代号与片段总数，共用模型的单位可能选取不同姿态。单位一列列出行走与攻击，建筑一列列出建造与攻击或工作，古树同时列出建造和拔根行走。若单位不具备该行为或没有对应片段，以横线标记。施法字段来自对局提供的英雄技能与单位技能，列出施放起始的候选姿态，持续引导、变形和切换另受快照状态控制。工人菜单、建筑订单和被动效果按对应机制进入工作或状态动作。样本列链接到对应画面。第二批还标出了行列和两次取样实际播放的片段。每行只代表所示状态，其他动作仍待逐项实机验收。

<details>
<summary>英雄与英雄形态</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 恶魔猎手 Edem | Edem · 46 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 法力燃烧 AEmb Spell 1，献祭 AEim Spell 1，闪避 AEev 被动，恶魔变形 AEme 变形 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 恶魔猎手 Edmm | Edem · 46 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate 1 | Death Alternate 1 | 法力燃烧 AEmb Spell Alternate 1，献祭 AEim Spell Alternate 1，闪避 AEev 被动，恶魔变形 AEme 变形 | [形态](../../.work/wc3/anim-forms.jpg) |
| 丛林守护者 Ekee | Ekee · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 纠缠根须 AEer Spell 1，自然之力 AEfn Spell 1，荆棘光环 AEah 被动，宁静 AEtq Stand Channel 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 月之女祭司 Emoo | Emoo · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 灼热之箭 AHfa Attack 1，斥候 AEst Spell 1，强击光环 AEar 被动，星辰坠落 AEsf Spell 1，影遁 Ashm Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 守望者 Ewar | Ewar · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 闪现 AEbl Spell Throw 1，刀扇 AEfk Spell Slam 1，暗影突袭 AEsh Spell 1，复仇 AEsv Spell 1，影遁 Ashm Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 大法师 Hamg | Hamg · 11 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 暴风雪 AHbz Stand Channel 1，辉煌光环 AHab 被动，召唤水元素 AHwe Spell 1，群体传送 AHmt Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 血法师 Hblm | Hblm · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 烈焰风暴 AHfs Spell Channel 1，放逐 AHbn Spell 1，法力虹吸 AHdr Spell Channel 1，凤凰 AHpx Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 山丘之王 Hmkg | Hmkg · 34 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 雷霆一击 AHtc Spell Slam 1，风暴之锤 AHtb Spell Throw 1，猛击 AHbh 被动，天神下凡 AHav Stand Alternate 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg)、[形态](../../.work/wc3/anim-forms.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 圣骑士 Hpal | Hpal · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 圣光术 AHhb Spell 1，圣盾术 AHds Spell 1，复活术 AHre Spell 1，虔诚光环 AHad 被动 | [四族英雄](../../.work/wc3/anim-heroes.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 炼金术士 Nalc | Nalc · 26 | Stand 1 | Walk 1 | Attack One 1 | Death 1 | 治疗喷雾 ANhs Spell Channel 1，酸液炸弹 ANab Attack Spell Two，化学狂暴 ANcr 变形，点金术 ANtm Attack Spell Two | [中立英雄](../../.work/wc3/anim-neutral.jpg)、[形态](../../.work/wc3/anim-forms.jpg) |
| 黑暗游侠 Nbrn | Nbrn · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 沉默 ANsi Spell 1，黑蚀箭 ANba Attack 1，生命吸取 ANdr Spell Channel 1，蛊惑 ANch Spell 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 兽王 Nbst | Nbst · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 召唤巨熊 ANsg Spell Slam 1，召唤豪猪 ANsq Spell Slam 1，召唤战鹰 ANsw Spell Slam 1，群兽奔腾 ANst Spell 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 炎魔领主 Nfir | Nfir · 11 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 焚身化骨 ANia Spell 1，灵魂燃烧 ANso Spell 1，召唤熔岩爪牙 ANlm Spell 1，火山爆发 ANvc Stand Channel 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 海巫 Nngs | Nngs · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 叉状闪电 ANfl Spell 1，冰霜箭 ANfa Attack 1，法力护盾 ANms Spell 1，龙卷风 ANto Spell 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg)、[龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 酒仙 Npbm | Npbm · 11 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 火焰之息 ANbf Spell Slam 1，酩酊酒雾 ANdh Spell 1，醉拳 ANdb 被动，风火雷电 ANef Spell Throw 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 深渊领主 Nplh | Nplh · 17 | Stand 1 | Walk Fast 1 | Attack 1 | Death 1 | 火焰之雨 ANrf Stand Channel 1，恐惧嚎叫 ANht Spell Slam 1，顺劈斩 ANca 被动，末日降临 ANdo Spell 1 | [中立英雄](../../.work/wc3/anim-neutral.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 修补匠 Nrob | Nrob · 24 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate 1 | Death Alternate 1 | 口袋工厂 ANsy Spell Alternate Slam 1，集束火箭 ANcs Spell Alternate One，工程学升级 ANeg 被动，机械地精 ANrg 变形 | [中立英雄](../../.work/wc3/anim-neutral.jpg)、[形态](../../.work/wc3/anim-forms.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 修补匠 Ntin | Nrob · 24 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 口袋工厂 ANsy Spell Slam 1，集束火箭 ANcs Spell One，工程学升级 ANeg 被动，机械地精 ANrg 变形 | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 剑圣 Obla | Obla · 16 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 疾风步 AOwk Attack Slam 1，致命一击 AOcr 被动，镜像 AOmi Attack Slam 1，剑刃风暴 AOww Attack Walk Stand Spin 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 先知 Ofar | Ofar · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 视界术 AOfs Spell 1，野性之魂 AOsf Spell 1，闪电链 AOcl Spell Chain Lightning 1，地震术 AOeq Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 暗影猎手 Oshd | Oshd · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 治疗波 AOhw Spell Throw 1，妖术 AOhx Spell 1，毒蛇结界 AOsw Spell 1，巫毒狂舞 AOvd Stand Channel 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 牛头人酋长 Otch | Otch · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 震荡波 AOsh Attack Slam 1，坚韧光环 AOae 被动，重生 AOre 被动，战争践踏 AOws Spell Slam 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 地穴领主 Ucrl | Ucrl · 17 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 穿刺 AUim Spell 1，尖刺甲壳 AUts 被动，腐尸甲虫 AUcb Spell 1，虫群风暴 AUls Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 死亡骑士 Udea | Udea · 30 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 凋零缠绕 AUdc Spell 1，天灾契约 AUdp Spell 1，邪恶光环 AUau 被动，亡者再临 AUan Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg) |
| 恐惧魔王 Udre | Udre · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 吸血光环 AUav 被动，沉睡 AUsl Spell 1，腐臭蝠群 AUcs Spell Slam 1，地狱火 AUin Spell 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg)、[龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 巫妖 Ulic | Ulic · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 冰霜新星 AUfn Spell 1，霜甲术 AUfu Spell 1，黑暗仪式 AUdr Spell 1，枯萎凋零 AUdd Stand Channel 1 | [四族英雄](../../.work/wc3/anim-heroes.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |

</details>

<details>
<summary>联盟人族</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 列王祭坛 halt | halt · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 1排4列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 车间 harm | harm · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 3排1列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 奥秘圣殿 hars | hars · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 3排2列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 奥术塔 hatw | hatw · 24 | Stand Upgrade Third Attack Ready | Birth Upgrade Third | Stand Upgrade Third Attack Ready | Death Upgrade Third | 暴露 AHta Stand Upgrade Third Attack Ready | 联盟建筑 2排4列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Upgrade Third Attack Ready](../../.work/wc3/anim-human-sites-1.jpg) |
| 兵营 hbar | hbar · 7 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | [建造](../../.work/wc3/anim-build.jpg) |
| 铁匠铺 hbla | hbla · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 3排3列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 城堡 hcas | hcas · 24 | Stand Upgrade Second | Birth Upgrade Second | Stand Work Upgrade Second | Death Upgrade Second | 战斗号召 Amic Stand Spell Upgrade Second | 联盟建筑 1排3列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work Upgrade Second](../../.work/wc3/anim-human-sites-1.jpg) |
| 火炮塔 hctw | hatw · 24 | Stand Upgrade Second | Birth Upgrade Second | Attack Stand  Ready Upgrade Second | Death Upgrade Second | — | 联盟建筑 2排3列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Attack Stand Ready Upgrade Second](../../.work/wc3/anim-human-sites-1.jpg) |
| 龙鹰骑士 hdhw | hdhw · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 迷雾之云 Aclf Stand Channel 1，空中枷锁 Amls Stand Channel 1 | [人](../../.work/wc3/anim-humans.jpg) |
| 步兵 hfoo | hfoo · 27 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 防御 Adef Stand Defend 1 | [人](../../.work/wc3/anim-humans.jpg)、[形态](../../.work/wc3/anim-forms.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 狮鹫巢 hgra | hgra · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 1排5列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 狮鹫骑士 hgry | hgry · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [人](../../.work/wc3/anim-humans.jpg) |
| 警戒塔 hgtw | hatw · 24 | Stand Upgrade First Ready Attack | Birth Upgrade First | Stand Upgrade First Ready Attack | Death Upgrade First | — | 联盟建筑 2排2列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Upgrade First Ready Attack](../../.work/wc3/anim-human-sites-1.jpg) |
| 飞行器 hgyr | hgyr · 10 | Stand 1 | Walk 1 | Attack Two | Death 1 | 飞行器炸弹 Agyb Attack Two | [人](../../.work/wc3/anim-humans.jpg) |
| 农场 hhou | hhou · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 联盟建筑 2排5列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 要塞 hkee | hcas · 24 | Stand Upgrade First | Birth Upgrade First | Stand Work Upgrade First | Death Upgrade First | 战斗号召 Amic Stand Spell Upgrade First | 联盟建筑 1排2列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work Upgrade First](../../.work/wc3/anim-human-sites-1.jpg) |
| 骑士 hkni | hkni · 16 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [人](../../.work/wc3/anim-humans.jpg) |
| 伐木场 hlum | hlum · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 3排4列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 民兵 hmil | hmil · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 战斗号召 Amil Attack 1 | [人](../../.work/wc3/anim-humans.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 牧师 hmpr | hmpr · 10 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 治疗术 Ahea Attack Spell 1，心灵之火 Ainf Attack Spell 1，驱散魔法 Adis Attack Spell 1 | [人](../../.work/wc3/anim-humans.jpg) |
| 迫击炮小队 hmtm | hmtm · 10 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 照明弹 Afla Attack Spell 1 | [人](../../.work/wc3/anim-humans.jpg) |
| 攻城坦克 hmtt | hmtt · 15 | Stand 1 | Walk 1 | Attack One | Death 1 | 火箭弹幕 Aroc Attack One | [人](../../.work/wc3/anim-humans.jpg) |
| 农夫 hpea | hpea · 26 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 战斗号召 Amil Attack 1 | [人](../../.work/wc3/anim-humans.jpg)、[工人](../../.work/wc3/anim-orders-1.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 凤凰 hphx | hphx · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [人](../../.work/wc3/anim-humans.jpg) |
| 凤凰蛋 hpxe | hphx · 15 | Stand Alternate 1 | — | — | Death Alternate 1 | — | 结界与静态形态 1排4列 · [Stand Alternate 1](../../.work/wc3/anim-wards-0.jpg) → [Stand Alternate 1](../../.work/wc3/anim-wards-1.jpg) |
| 火枪手 hrif | hrif · 16 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [人](../../.work/wc3/anim-humans.jpg) |
| 攻城坦克 hrtt | hmtt · 15 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate One | Death Alternate 1 | 火箭弹幕 Aroc Attack Alternate Two | [人](../../.work/wc3/anim-humans.jpg) |
| 女巫 hsor | hsor · 11 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 隐形术 Aivs Attack Spell 1，变形术 Aply Attack Spell 1，减速术 Aslo Attack Spell 1 | [人](../../.work/wc3/anim-humans.jpg) |
| 破法者 hspt | hspt · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 法术窃取 Asps Spell 1，控制魔法 Acmg Spell 1 | [人](../../.work/wc3/anim-humans.jpg) |
| 议政厅 htow | hcas · 24 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 联盟建筑 1排1列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 奥秘宝库 hvlt | hvlt · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 联盟建筑 3排5列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-human-sites-1.jpg) |
| 水元素 hwat | hwat · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [人](../../.work/wc3/anim-humans.jpg) |
| 水元素 hwt2 | hwt2 · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 1排1列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 水元素 hwt3 | hwt3 · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 1排2列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 哨塔 hwtw | hatw · 24 | Stand 1 | Birth | Stand 1 | Death | — | 联盟建筑 2排1列 · [施工显露](../../.work/wc3/anim-human-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-human-sites-1.jpg) |

</details>

<details>
<summary>兽人</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 被污染的生命之泉 ndfl | ndfl · 3 | Stand 1 | Stand 1 | Stand 1 | Death 1 | — | 中立设施 2排2列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 监视结界 nwad | nwad · 6 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 2排1列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 风暴祭坛 oalt | oalt · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 1排4列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 兵营 obar | obar · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | [建造](../../.work/wc3/anim-build.jpg) |
| 兽栏 obea | obea · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 2排1列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 投石车 ocat | ocat · 6 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg) |
| 巫医 odoc | odoc · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 警戒结界 Aeye Spell 1，治疗结界 Ahwd Spell 1，静滞陷阱 Asta Spell 1 | [兽](../../.work/wc3/anim-orc.jpg) |
| 警戒结界 oeye | oeye · 6 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 2排2列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 战争磨坊 ofor | ofor · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 2排2列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 堡垒 ofrt | ofrt · 18 | Stand Upgrade Second | Birth Upgrade Second | Stand Work Upgrade Second | Death Upgrade Second | — | 兽人建筑 1排3列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work Upgrade Second](../../.work/wc3/anim-orc-sites-1.jpg) |
| 大厅 ogre | ofrt · 18 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 1排1列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 兽人步兵 ogru | ogru · 33 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 猎头者 ohun | ohun · 22 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 狂暴 Absk Attack 1 | [兽](../../.work/wc3/anim-orc.jpg) |
| 治疗结界 ohwd | ohwd · 4 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 2排3列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 科多兽 okod | okod · 17 | Stand 1 | Walk Fast 1 | Attack 1 | Death 1 | 吞噬 Adev Spell Slam 1 | [兽](../../.work/wc3/anim-orc.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 苦工 opeo | opeo · 23 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg)、[工人](../../.work/wc3/anim-orders-1.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 狼骑兵 orai | orai · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 诱捕 Aens Spell 1 | [兽](../../.work/wc3/anim-orc.jpg) |
| 萨满祭司 oshm | oshm · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 嗜血 Ablo Spell 1，闪电之盾 Alsh Spell 1，净化 Apg2 Spell 1 | [兽](../../.work/wc3/anim-orc.jpg) |
| 灵魂小屋 osld | osld · 7 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 2排3列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 毒蛇结界 osp1 | osp1 · 5 | Stand 1 | — | Attack 1 | Death 1 | — | 结界与静态形态 3排1列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Attack 1](../../.work/wc3/anim-wards-1.jpg) |
| 毒蛇结界 osp2 | osp2 · 5 | Stand 1 | — | Attack 1 | Death 1 | — | 结界与静态形态 3排2列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Attack 1](../../.work/wc3/anim-wards-1.jpg) |
| 毒蛇结界 osp3 | osp3 · 5 | Stand 1 | — | Attack 1 | Death 1 | — | 结界与静态形态 3排3列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Attack 1](../../.work/wc3/anim-wards-1.jpg) |
| 毒蛇结界 osp4 | osp4 · 5 | Stand 1 | — | Attack 1 | Death 1 | — | 结界与静态形态 3排4列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Attack 1](../../.work/wc3/anim-wards-1.jpg) |
| 灵魂行者 ospm | ospm · 9 | Stand 1 | Walk 1 | — | Death 1 | 肉身形态 Acpf 变形，灵魂链接 Aspl Morph Spell，消魔 Adcn Morph Spell，先祖之魂 Aast Morph Spell | [兽](../../.work/wc3/anim-orc.jpg) |
| 灵魂行者 ospw | ospm · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 肉身形态 Acpf 变形，灵魂链接 Aspl Morph Spell，消魔 Adcn Morph Spell，先祖之魂 Aast Morph Spell | [兽](../../.work/wc3/anim-orc.jpg) |
| 据点 ostr | ofrt · 18 | Stand Upgrade First | Birth Upgrade First | Stand Work Upgrade First | Death Upgrade First | — | 兽人建筑 1排2列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work Upgrade First](../../.work/wc3/anim-orc-sites-1.jpg) |
| 幽灵狼 osw1 | osw1 · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg) |
| 恐狼 osw2 | osw2 · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 1排3列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 影狼 osw3 | osw3 · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg) |
| 牛头人 otau | otau · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg) |
| 狂战士 otbk | ohun · 22 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate 1 | Death Alternate 1 | 狂暴 Absk Attack Alternate 1 | [兽](../../.work/wc3/anim-orc.jpg)、[形态](../../.work/wc3/anim-forms.jpg) |
| 蝙蝠骑士 otbr | otbr · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 不稳定化合物 Auco Death Spell 1 | [兽](../../.work/wc3/anim-orc.jpg) |
| 静滞陷阱 otot | otot · 6 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 2排4列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 地洞 otrb | otrb · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 兽人建筑 3排1列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 牛头人图腾 otto | otto · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 兽人建筑 2排4列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 巫毒小屋 ovln | ovln · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 兽人建筑 3排2列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 了望塔 owtw | owtw · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 兽人建筑 3排3列 · [施工显露](../../.work/wc3/anim-orc-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-orc-sites-1.jpg) |
| 驭风者 owyv | owyv · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [兽](../../.work/wc3/anim-orc.jpg) |

</details>

<details>
<summary>暗夜精灵</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 知识古树 eaoe | eaoe · 17 | Stand Alternate 1 | Birth / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell Eattree 1 | 暗夜建筑 2排1列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Walk 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 战争古树 eaom | eaom · 17 | Stand Alternate 1 | Birth / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell Eattree 1 | [建造](../../.work/wc3/anim-build.jpg) |
| 风之古树 eaow | eaow · 16 | Stand Alternate 1 | Birth / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell Eattree 1 | 暗夜建筑 2排2列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Attack Alternate 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 弓箭手 earc | earc · 17 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 骑乘角鹰兽 Aco2 Attack 1，影遁 Ashm Attack 1 | [夜](../../.work/wc3/anim-night.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 长者祭坛 eate | eate · 5 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 暗夜建筑 2排3列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 投刃车 ebal | ebal · 5 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [夜](../../.work/wc3/anim-night.jpg) |
| 奇美拉 echm | echm · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [夜](../../.work/wc3/anim-night.jpg) |
| 利爪德鲁伊 edcm | edcm · 23 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate 1 | Death Alternate 1 | 熊形态 Abrf 变形，咆哮 Ara2 Attack Spell Alternate 1 | [夜](../../.work/wc3/anim-night.jpg)、[形态](../../.work/wc3/anim-forms.jpg)、[龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 奇迹古树 eden | eden · 18 | Stand Alternate 1 | Birth / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell Eattree 1 | 暗夜建筑 2排4列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Attack Alternate 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 猎手大厅 edob | edob · 5 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 暗夜建筑 3排1列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 利爪德鲁伊 edoc | edcm · 23 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 熊形态 Abrf 变形，回春术 Arej Spell 1，咆哮 Aroa Spell Slam 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 奇美拉栖木 edos | edos · 5 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 暗夜建筑 3排2列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 猛禽德鲁伊 edot | edot · 20 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 飓风术 Acyc Spell 1，风暴乌鸦形态 Arav 变形，精灵之火 Afae Spell 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 树妖 edry | edry · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 驱除魔法 Aadm Spell 1 | [夜](../../.work/wc3/anim-night.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 猛禽德鲁伊 edtm | edot · 20 | Stand Alternate 1 | Walk Alternate 1 | Attack Alternate 1 | Death Alternate 1 | 风暴乌鸦形态 Arav 变形，精灵之火 Afa2 Spell Alternate 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 精灵龙 efdr | efdr · 7 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 法力闪耀 Amfl Attack Spell 1，相位变换 Apsh Attack Spell 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 树人 efon | efon · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [夜](../../.work/wc3/anim-night.jpg) |
| 被缠绕的金矿 egol | egol · 10 | Stand 1 | Birth | Stand Work Fifth | Death 1 | — | 暗夜建筑 1排4列 · [Birth](../../.work/wc3/anim-night-sites-0.jpg) → [Stand Work Fifth](../../.work/wc3/anim-night-sites-1.jpg) |
| 角鹰兽 ehip | ehip · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 搭载弓箭手 Aco3 Attack 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 角鹰兽骑士 ehpr | ehpr · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 解散 Adec Attack 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 月亮井 emow | emow · 4 | Stand 1 | Birth | Stand 1 | Death 1 | 补充法力和生命 Ambt Stand 1 | 暗夜建筑 3排3列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 山岭巨人 emtg | emtg · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 嘲讽 Atau Spell 1，战棍 Agra Spell Eattree 1 | [夜](../../.work/wc3/anim-night.jpg)、[形态](../../.work/wc3/anim-forms.jpg) |
| 女猎手 esen | esen · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 哨兵 Aesn Spell 1，影遁 Ashm Spell 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 复仇的化身 espv | espv · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 复仇之魂 Avng Spell 1 | [夜](../../.work/wc3/anim-night.jpg) |
| 纪元之树 etoa | etoa · 49 | Stand Upgrade Alternate First | Birth Upgrade Alternate First / Walk Upgrade First | Attack Upgrade Alternate First | Death Upgrade Alternate First | 吃树 Aeat Spell Eattree Upgrade First | 暗夜建筑 1排2列 · [Birth Upgrade Alternate First](../../.work/wc3/anim-night-sites-0.jpg) → [Attack Upgrade Alternate First](../../.work/wc3/anim-night-sites-1.jpg) |
| 永恒之树 etoe | etoa · 49 | Stand Upgrade Alternate Second | Birth Upgrade Alternate Second / Walk Upgrade Second | Attack Upgrade Alternate Second | Death Upgrade Alternate Second | 吃树 Aeat Spell Eattree Upgrade Second | 暗夜建筑 1排3列 · [Birth Upgrade Alternate Second](../../.work/wc3/anim-night-sites-0.jpg) → [Attack Upgrade Alternate Second](../../.work/wc3/anim-night-sites-1.jpg) |
| 生命之树 etol | etoa · 49 | Stand Alternate 1 | Birth Alternate / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell 1 | 暗夜建筑 1排1列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Attack Alternate 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 守护古树 etrp | etrp · 19 | Stand Alternate 1 | Birth / Walk 1 | Attack Alternate 1 | Death Alternate 1 | 吃树 Aeat Spell Eattree 1 | 暗夜建筑 3排4列 · [施工显露](../../.work/wc3/anim-night-sites-0.jpg) → [Walk 1](../../.work/wc3/anim-night-sites-1.jpg) |
| 复仇之魂 even | even · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 1排4列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 小精灵 ewsp | ewsp · 5 | Stand 1 | Stand 1 | — | Death 1 | 自爆 Adtn Stand 1 | [夜](../../.work/wc3/anim-night.jpg)、[工人](../../.work/wc3/anim-orders-1.jpg) |
| 猫头鹰斥候 now2 | now2 · 6 | Stand 1 | Walk 1 | — | Death 1 | — | 飞行单位 3排2列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |
| 猫头鹰斥候 now3 | now3 · 6 | Stand 1 | Walk 1 | — | Death 1 | — | 飞行单位 3排3列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |
| 猫头鹰斥候 nowl | nowl · 6 | Stand 1 | Walk 1 | — | Death 1 | — | 飞行单位 3排1列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |

</details>

<details>
<summary>亡灵</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 憎恶 uabo | uabo · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 食尸 Acn2 Stand Channel 1 | [亡](../../.work/wc3/anim-dead.jpg) |
| 侍僧 uaco | uaco · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 献祭 Alam Attack 1，反召唤建筑 Auns Attack 1 | [亡](../../.work/wc3/anim-dead.jpg)、[工人](../../.work/wc3/anim-orders-1.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 黑暗祭坛 uaod | uaod · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 1排4列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 女妖 uban | uban · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 反魔法护罩 Aam2 Spell 1，诅咒 Acrs Spell 1，占据 Aps2 Spell 1 | [亡](../../.work/wc3/anim-dead.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 埋骨地 ubon | ubon · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 3排1列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 毁灭者 ubsp | ubsp · 14 | Stand Alternate 1 | Walk Alternate 1 | Attack Spell Alternate 1 | Death Alternate 1 | 吞噬魔法 Advm Attack Spell Alternate 1，毁灭宝珠 Afak Attack Spell Alternate 1，吸收法力 Aabs Attack Spell Alternate 1 | [亡](../../.work/wc3/anim-dead.jpg)、[龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 钻地的地穴恶魔 ucrm | ucrm · 10 | Stand Alternate 1 | — | — | Death 1 | 蛛网 Aweb Stand Alternate 1，钻地 Abur 变形 | [亡](../../.work/wc3/anim-dead.jpg) |
| 地穴恶魔 ucry | ucrm · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 蛛网 Aweb Attack 1，钻地 Abur 变形 | [亡](../../.work/wc3/anim-dead.jpg)、[龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 腐尸甲虫 ucs1 | ucs1 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 2排1列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 腐尸甲虫 ucs2 | ucs2 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 钻地 Abu2 Attack 1 | 召唤物一 2排2列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 腐尸甲虫 ucs3 | ucs3 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 钻地 Abu3 Attack 1 | 召唤物一 2排3列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 钻地的腐尸甲虫 ucsB | ucs2 · 10 | Stand Alternate 1 | — | — | Death 1 | 钻地 Abu2 Stand Alternate 1 | 结界与静态形态 3排5列 · [Stand Alternate 1](../../.work/wc3/anim-wards-0.jpg) → [Stand Alternate 1](../../.work/wc3/anim-wards-1.jpg) |
| 钻地的腐尸甲虫 ucsC | ucs3 · 10 | Stand Alternate 1 | — | — | Death 1 | 钻地 Abu3 Stand Alternate 1 | 结界与静态形态 3排6列 · [Stand Alternate 1](../../.work/wc3/anim-wards-0.jpg) → [Stand Alternate 1](../../.work/wc3/anim-wards-1.jpg) |
| 冰霜巨龙 ufro | ufro · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [亡](../../.work/wc3/anim-dead.jpg) |
| 石像鬼 ugar | ugar · 10 | Stand 1 | Walk 1 | Attack 2 | Death 1 | 石像形态 Astn 变形 | [亡](../../.work/wc3/anim-dead.jpg) |
| 食尸鬼 ugho | ugho · 19 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 食尸 Acan Stand Channel 1 | [亡](../../.work/wc3/anim-dead.jpg)、[工人](../../.work/wc3/anim-orders-1.jpg)、[行进](../../.work/wc3/anim-stride-1.jpg) |
| 闹鬼金矿 ugol | ugol · 5 | Stand 1 | Birth | Stand 1 | Death 1 | — | 亡灵建筑 2排4列 · [Birth](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 石像鬼石像形态 ugrm | ugar · 10 | Stand Alternate 1 | — | — | Death Alternate 1 | 石像形态 Astn 变形 | [亡](../../.work/wc3/anim-dead.jpg) |
| 坟场 ugrv | ugrv · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 3排2列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 蝗虫 uloc | uloc · 2 | Walk 1 | Walk 1 | Walk 1 | Death 1 | — | 飞行单位 1排3列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |
| 清道夫 umtw | umtw · 5 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 获取尸体 Amel Attack 1，卸载尸体 Amed Attack 1 | [亡](../../.work/wc3/anim-dead.jpg) |
| 通灵师 unec | unec · 13 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 残废术 Acri Attack Spell 1，亡者复生 Arai Attack Spell 1，邪恶狂热 Auhf Attack Spell 1 | [亡](../../.work/wc3/anim-dead.jpg) |
| 亡者大厅 unp1 | unp1 · 18 | Stand Upgrade First | Birth Upgrade First | Stand Upgrade First | Death Upgrade First | — | 亡灵建筑 1排2列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Upgrade First](../../.work/wc3/anim-dead-sites-1.jpg) |
| 黑色城堡 unp2 | unp1 · 18 | Stand Upgrade Second | Birth Upgrade Second | Stand Upgrade Second | Death Upgrade Second | — | 亡灵建筑 1排3列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Upgrade Second](../../.work/wc3/anim-dead-sites-1.jpg) |
| 浮空城 unpl | unp1 · 18 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 1排1列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 黑曜石雕像 uobs | ubsp · 14 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 荒芜精华 Arpl Attack Spell 1，灵魂之触 Arpm Attack Spell 1，毁灭者形态 Aave 变形 | [亡](../../.work/wc3/anim-dead.jpg) |
| 献祭深渊 usap | usap · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | 献祭 Asac Stand 1 | 亡灵建筑 3排3列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 地穴 usep | usep · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | [建造](../../.work/wc3/anim-build.jpg) |
| 影魔 ushd | ushd · 6 | Stand 1 | Walk 1 | — | Death 1 | — | [亡](../../.work/wc3/anim-dead.jpg)、[悬浮](../../.work/wc3/anim-hover-1.jpg) |
| 骷髅战士 uske | uske · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [亡](../../.work/wc3/anim-dead.jpg) |
| 骷髅法师 uskm | uskm · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [亡](../../.work/wc3/anim-dead.jpg) |
| 屠宰场 uslh | uslh · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 3排4列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 诅咒神殿 utod | utod · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 3排5列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 遗物陵墓 utom | utom · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 亡灵建筑 3排6列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand Work 1](../../.work/wc3/anim-dead-sites-1.jpg) |
| 幽魂之塔 uzg1 | uzg1 · 17 | Stand Upgrade First | Birth Upgrade First | Attack Upgrade First | Death Upgrade First | — | 亡灵建筑 2排2列 · [Birth Upgrade First](../../.work/wc3/anim-dead-sites-0.jpg) → [Attack Upgrade First](../../.work/wc3/anim-dead-sites-1.jpg) |
| 蛛魔塔 uzg2 | uzg1 · 17 | Stand Upgrade Second | Birth Upgrade Second | Attack Upgrade Second | Death Upgrade Second | — | 亡灵建筑 2排3列 · [Birth Upgrade Second](../../.work/wc3/anim-dead-sites-0.jpg) → [Attack Upgrade Second](../../.work/wc3/anim-dead-sites-1.jpg) |
| 通灵塔 uzig | uzg1 · 17 | Stand 1 | Birth | Stand 1 | Death 1 | — | 亡灵建筑 2排1列 · [施工显露](../../.work/wc3/anim-dead-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-dead-sites-1.jpg) |

</details>

<details>
<summary>中立与其他</summary>

| 单位 ID | 模型与片段数 | 待机 | 走或建 | 攻或工 | 死亡 | 技能与施法轨 | 样本 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 信天翁 nalb | nalb · 8 | Stand 1 | Walk 1 | — | Death 1 | — | [形态](../../.work/wc3/anim-forms.jpg) |
| 末日守卫 nba2 | nba2 · 11 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 残废术 ACcr Spell 1，驱散魔法 Adsm Spell 1，战争践踏 Awrs Attack Slam 1，火焰之雨 ACrf Spell 1 | 营地与佣兵二 2排3列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 发条地精 ncg1 | ncg1 · 5 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 发条地精 ncg2 | ncg1 · 5 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [中立英雄](../../.work/wc3/anim-neutral.jpg)、[形态](../../.work/wc3/anim-forms.jpg) |
| 发条地精 ncgb | ncg1 · 5 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | [中立英雄](../../.work/wc3/anim-neutral.jpg) |
| 小型黑暗奴仆 ndr1 | ndr1 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 3排1列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 黑暗奴仆 ndr2 | ndr2 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 3排2列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 大型黑暗奴仆 ndr3 | ndr3 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物一 3排3列 · [Walk 1](../../.work/wc3/anim-summons-a-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-a-1.jpg) |
| 口袋工厂 nfa1 | nfa1 · 4 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 1排2列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 口袋工厂 nfa2 | nfa2 · 4 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 1排3列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 口袋工厂 nfac | nfac · 4 | Stand 1 | — | — | Death 1 | — | 结界与静态形态 1排1列 · [Stand 1](../../.work/wc3/anim-wards-0.jpg) → [Stand 1](../../.work/wc3/anim-wards-1.jpg) |
| 生命之泉 nfoh | nfoh · 3 | Stand 1 | Stand 1 | Stand 1 | Death 1 | — | 中立设施 2排1列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 森林巨魔高阶祭司 nfsh | nfsh · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 治疗术 Anh2 Spell 1，心灵之火 ACif Spell 1，驱除魔法 ACd2 Spell 1 | 营地与佣兵一 1排1列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 森林巨魔暗影祭司 nfsp | nfsp · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 治疗术 Anh1 Spell 1，驱除魔法 ACdm Spell 1 | 营地与佣兵一 1排2列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 森林巨魔狂战士 nftb | nftb · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 1排3列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 森林巨魔督军 nftk | nftk · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 1排4列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 森林巨魔 nftr | nftr · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 1排5列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 森林巨魔诱捕者 nftt | nftt · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 诱捕 ACen Spell 1 | 营地与佣兵一 1排6列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 地精实验室 ngad | ngad · 3 | Stand 1 | Stand 1 | Stand Work 1 | Death 1 | — | 中立设施 1排1列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 花岗岩魔像 nggr | nggr · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 投掷巨石 ACtb Spell Slam 1，砸击 ACtc Spell Slam 1 | 营地与佣兵二 1排1列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 伐木机 ngir | ngir · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵二 2排1列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 地精商店 ngme | ngme · 6 | Stand 1 | Stand 1 | Stand Work 1 | Death 1 | — | 中立设施 1排2列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 豺狼人偷猎者 ngna | ngna · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 2排1列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 豺狼人蛮兵 ngnb | ngnb · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 2排2列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 豺狼人 ngno | ngno · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 2排3列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 豺狼人督察 ngnv | ngnv · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 2排4列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 豺狼人看守 ngnw | ngnw · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 净化 ACpu Spell 1 | 营地与佣兵一 2排5列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 金矿 ngol | ngol · 6 | Stand 1 | Birth | Stand Work 1 | Death 1 | — | 中立设施 2排4列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 泥土魔像 ngrk | ngrk · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 减速术 ACsw Spell Slam 1 | 营地与佣兵二 1排2列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 工兵 ngsp | ngsp · 7 | Stand 1 | Walk 1 | — | Death 1 | 咔嘣！ Asds Death Spell 1 | 营地与佣兵二 2排2列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Walk 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 岩石魔像 ngst | ngst · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 投掷巨石 ACtb Spell Slam 1 | 营地与佣兵二 1排3列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 巨熊 ngz1 | ngz1 · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 1排1列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 怒熊 ngz2 | ngz2 · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 1排2列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 灵熊 ngz3 | ngz3 · 15 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 1排3列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 地狱火 ninf | ninf · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵二 1排4列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 狗头人 nkob | nkob · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 3排1列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 狗头人地卜师 nkog | nkog · 9 | Stand 1 | Walk 1 | Attack Spell 1 | Death 1 | 减速术 ACsw Attack Spell 1，驱除魔法 ACdm Attack Spell 1 | 营地与佣兵一 3排2列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack Spell 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 狗头人隧道工 nkot | nkot · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 3排3列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 熔岩爪牙 nlv1 | nlv1 · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 2排1列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 熔岩爪牙 nlv2 | nlv2 · 10 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 2排2列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 熔岩爪牙 nlv3 | nlv3 · 9 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 召唤物二 2排3列 · [Walk 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 雇佣兵营地 nmer | nmer · 4 | Stand 1 | Stand 1 | Stand Work 1 | Death 1 | — | 中立设施 1排3列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 法力之泉 nmoo | nmoo · 3 | Stand 1 | Stand 1 | Stand 1 | Death 1 | — | 中立设施 2排3列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 市集 nmrk | nmrk · 4 | Stand 1 | Stand 1 | Stand Work 1 | Death 1 | — | 中立设施 2排5列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 鱼人奔潮者 nmrl | nmrl · 17 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵一 3排5列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 鱼人夜行者 nmrm | nmrm · 16 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 影遁 Ashm Spell 1 | 营地与佣兵一 3排6列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 鱼人猎手 nmrr | nmrr · 16 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 诱捕 ACen Spell 1 | 营地与佣兵二 3排4列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 食人魔重殴者 nogm | nogm · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵二 3排2列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 食人魔战士 nogr | nogr · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵二 3排3列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 食人魔法师 nomg | nomg · 13 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 嗜血 ACbb Spell 1 | 营地与佣兵二 3排1列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 猪 npig | npig · 7 | Stand 1 | Walk 1 | — | Death 1 | — | [形态](../../.work/wc3/anim-forms.jpg) |
| 火焰之灵 npn1 | npn1 · 11 | Stand 1 | Walk 1 | Attack 1 | — | — | [形态](../../.work/wc3/anim-forms.jpg) |
| 风暴之灵 npn2 | npn2 · 11 | Stand 1 | Walk 1 | Attack 1 | — | 驱散魔法 Adsm Spell 1，飓风术 ACcy Spell 1，疾风步 ANwk Spell 1 | [形态](../../.work/wc3/anim-forms.jpg) |
| 大地之灵 npn3 | npn3 · 11 | Stand 1 | Walk 1 | Attack 1 | — | 嘲讽 ANta Spell 1 | [形态](../../.work/wc3/anim-forms.jpg) |
| 豪猪 nqb1 | nqb1 · 16 | Stand 1 | Walk Fast 1 | Attack 1 | Death 1 | — | 召唤物二 3排1列 · [Walk Fast 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 恐怖豪猪 nqb2 | nqb2 · 16 | Stand 1 | Walk Fast 1 | Attack 1 | Death 1 | 狂乱 Afzy Spell Slam 1 | 召唤物二 3排2列 · [Walk Fast 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 暴怒豪猪 nqb3 | nqb3 · 10 | Stand 1 | Walk Fast 1 | Attack 1 | Death 1 | 狂乱 Afzy Spell Slam 1 | 召唤物二 3排3列 · [Walk Fast 1](../../.work/wc3/anim-summons-b-0.jpg) → [Attack 1](../../.work/wc3/anim-summons-b-1.jpg) |
| 红色雏龙 nrdk | nrdk · 7 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 飞行单位 1排1列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Attack 1](../../.work/wc3/anim-flight-1.jpg) |
| 绵羊 nshe | nshe · 12 | Stand 1 | Walk 1 | — | Death 1 | — | [形态](../../.work/wc3/anim-forms.jpg) |
| 飞羊 nshf | nshf · 3 | Stand 1 | Walk 1 | — | Death 1 | — | [形态](../../.work/wc3/anim-forms.jpg) |
| 酒馆 ntav | ntav · 4 | Stand 1 | Stand 1 | Stand Work 1 | Death 1 | — | 中立设施 1排4列 · [Stand 1](../../.work/wc3/anim-neutral-sites-0.jpg) → [Stand 1](../../.work/wc3/anim-neutral-sites-1.jpg) |
| 龙卷风 ntor | ntor · 0 | 风柱 | 风柱 | — | — | — | [龙卷风](../../.work/wc3/anim-storm-1.jpg) |
| 超巨型海龟 ntrg | ntrg · 14 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 营地与佣兵二 2排4列 · [Walk 1](../../.work/wc3/anim-creeps-b-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-b-1.jpg) |
| 战鹰 nwe1 | nwe1 · 8 | Stand 1 | Walk 1 | — | Death 1 | — | 飞行单位 2排1列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |
| 雷霆雄鹰 nwe2 | nwe2 · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 飞行单位 2排2列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Attack 1](../../.work/wc3/anim-flight-1.jpg) |
| 灵魂战鹰 nwe3 | nwe3 · 8 | Stand 1 | Walk 1 | Attack 1 | Death 1 | — | 飞行单位 2排3列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Attack 1](../../.work/wc3/anim-flight-1.jpg) |
| 变节巫师 nwzg | nwzg · 12 | Stand 1 | Walk 1 | Attack 1 | Death 1 | 净化 ACpu Spell 1，闪电之盾 ACls Spell 1 | 营地与佣兵一 3排4列 · [Walk 1](../../.work/wc3/anim-creeps-a-0.jpg) → [Attack 1](../../.work/wc3/anim-creeps-a-1.jpg) |
| 飞艇 nzep | nzep · 7 | Stand 1 | Walk 1 | — | Death 1 | — | 飞行单位 1排2列 · [Walk 1](../../.work/wc3/anim-flight-0.jpg) → [Walk 1](../../.work/wc3/anim-flight-1.jpg) |

</details>
