<div align="center">

<img src="assets/ui/v19/starcraft-logo.webp" width="460" alt="星际争霸：灰潮回响 · StarCraft: Ashen Echoes" />

# 星际争霸：灰潮回响 · StarCraft: Ashen Echoes

**「不等遥遥无期的续作。在 AI 重塑造物边界的时代，亲手重铸下一代硬核即时战略。」**

一款运行在现代桌面浏览器里的三维即时战略（WebGL 2 RTS）游戏  
**40° 战术斜俯视实时三维战场 · 20 Hz 独立线程确定性模拟 · 动态雨雪沙暴与双层风场 · 高维接触科幻宇宙**

[![立即在线试玩](https://img.shields.io/badge/%E2%96%B6_%E7%AB%8B%E5%8D%B3%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-wiiwings1988.github.io%2Ffaultline-0ea5e9?style=for-the-badge)](https://wiiwings1988.github.io/faultline/)
[![源码协议](https://img.shields.io/badge/Code-PolyForm_Noncommercial_1.0-334155?style=for-the-badge)](LICENSE)
[![美术与设定协议](https://img.shields.io/badge/Art_%26_Lore-CC_BY--NC--SA_4.0-475569?style=for-the-badge)](LICENSE-ASSETS.md)

**[在线直玩（免安装 · 流式秒开）](https://wiiwings1988.github.io/faultline/)** · **[世界观：第四文明](docs/Faultline-Civ04-03.md)** · **[人族篇：谁还有资格出港](docs/Faultline-Human-04.md)** · **[原创兵种设计](#原创兵种与装备设计从战术机制到工业结构)** · **[许可与二创规范](NOTICE)**

</div>

![星际争霸：灰潮回响 40° 实时三维战场与工业指挥台](docs/readme/hero-hud-v19.jpg)

---

## 创作初衷：为什么在这个时代自己做一款 RTS？

距上一部定义时代的非对称三族即时战略问世，已经过去了十余年。双矿开局、迷雾侦察、分矿拉扯、科技转兵与多线包夹——那种在方寸屏幕间同时调度宏观经济与微观阵型的纯粹博弈，始终没能等来真正意义上的正统接棒者。

- **从漫长的等待者，变成造物者**：与其无限期苦等一纸渺茫的次世代续作，不如趁人工智能彻底改写软件工程与数字资产门槛的当下，由依然深爱这一品类的玩家与创作者亲自下场接棒——保留老玩家刻进肌肉记忆的操作节奏，在《星际争霸：灰潮回响》中注入全新的战术变数与高维科幻叙事。
- **以「人类主创 + AI 工业管线」重构高门槛品类**：三维 RTS 曾是游戏工业最沉重的王冠之一。在这里，人类制作人牢牢把控体验手感、镜头尺度、工业审美与叙事灵魂；AI 深度协同推进确定性同步内核、WebGL 2 体积天气着色器、多视图硬表面建模、骨骼重定向与自动化回归门禁，将昔日百人团队级别的研发体量凝练进单仓敏捷迭代。
- **打破几十 GB 客户端的围墙**：依托自研「微缩底图内嵌 + 子线程裸二进制流式热替换」架构，**首屏主菜单仅 `0.86 MiB` 秒开**，默认流式进局门槛约 `18 MiB`，全套 `2048px` 高清材质随科技树建造信号在后台无感升级并永久落盘浏览器本地缓存——无需下载安装，点开链接即是前线。

---

## 核心世界观：纸外之手，与人类的两道追问

> 第一年，夜班借助一次异常信号，只出一班船员便从风暴里救回了三艘船。死里逃生的人挤在码头上，非要等船长下班亲手道谢。  
> 第二年，帝国按「一班三船」重新核定编制，撤去了三分之二的船员岗位。  
> 第三年，拒绝接入接口的船员无法续证。老船长把自己的手写航线本留给了见习生。  
> 第四年，一艘停在港里的救援船在没有收到任何调令的情况下自行离港，带回三百名矿工。全港都在为这次奇迹申请表彰——老船长只问了一句：  
> **「你们有没有想过，它是怎么知道那里需要救援的？」**  
> ——摘自[《人族篇 04：谁还有资格出港》](docs/Faultline-Human-04.md)

### 一、第四文明：不是第四支太空舰队，而是「纸外伸入城中的手」

在人类、虫群与星灵（星裔）三族争锋的灰潮星域之外，游荡着被称为「候鸟」的**第四文明**（详见[《文明设定 04 · 三艘船，四份目击记录》](docs/Faultline-Civ04-03.md)）：

- **高维侵占而非正面登陆**：就像二维纸面上的居民筑起密不透风的城墙，纸外的一只手却能直接触及城心，查遍每一寸城墙也找不到破口。第四文明通过**侵占**生物与机械的感知来探索世界；救回三艘船与抹去一座城市，可能出自同一种毫无善恶概念的“观察”。
- **只见后果、不见来路的高维战场现象**：三族无法理解其全貌，只能在战场上学会预判并冒险利用三种局部投影——**截面**（两道反光收窄，门外无弹孔而门内铁闩已断）、**邻接**（不相邻的两片地面短暂重叠，隔山听见彼此脚步）、**剥离**（轮廓与影子分离，局部空间被无声切离可见世界）。

### 二、人族的撕裂与「三个技术世代」同场服役

面对看似能救命、提效、填补空编的高维接口，高度机械化的人类社会沿着 **接触期 → 应用期 → 狂热期 → 依赖期** 滑向无法退出的深水区，最终撞上两道无人能替他人作答的追问：

> **当一个文明必须牺牲一部分人才能走向未来，那么，被牺牲的那部分人，还有没有义务为这个未来而战？**
>
> **当人类为了拥有更好的未来，逐渐放弃了构成人类的一切，那么最终抵达那个未来的，还是人类吗？**

**传统派**（捍卫拒绝权与人类独立班组）、**实用派**（追求有限授权与物理断电隔离）、**超越派**（拥抱感官重构与新生存形态）在同一支军队内交锋，演化出同场服役的**三代装备体系**：

| 技术世代 | 运作方式与战场辨识特征 | 谁在承担代价 |
| :--- | :--- | :--- |
| **一代 · 传统军事工业** | 铸造重甲、差速履带、液压支腿与高压火器，受力路径连续硬朗，断网断电仍可独立死战 | 士兵与车组承受常规战损；拒绝接入者依然拥有能打赢决战的完整职业编制 |
| **二代 · 高维衍生装置** | 在可拆卸工业框架内局部复现短截面、镜面吞弹与折径弹道；操作员无须献出肉身，关机即切断窗口 | 承担部署暴露与窗口误判风险，拉下快拆开关即可物理终止调用 |
| **三代 · 深度活体接入** | 活人的神经、记忆与意识直接成为高维现象载体——换掉这个人，原能力即刻消失 | 承受感知错位与自主性侵蚀；没有任何仪表能替他证明关机后脑中只剩自己 |

![星际争霸：灰潮回响 人族三代技术与兵种大盘](docs/Human-Roster-04.png)

---

## 原创兵种与装备设计：从战术机制到工业结构

我们不满足于“换层高清贴皮”。《灰潮回响》中的每一个新制单位都从**战场博弈职责、毫米级机械装配关系、40° 战略视距剪影分色、四层骨骼动作与九类物理死因**重新设计。

![人族核心步兵与工程车 40° 同尺度工业分色对照](docs/units/Human-Paint-Blue.png)
<p align="center"><sub>▲ 40° 固定战场正投影同尺度列装：冷瓷白医疗兵 01C · 银灰白机枪兵 12 B2 · 暖铁灰火蝠 07 · 骨白履带工程车 SCV 01B（详见<a href="docs/units/Human-Materials.md">《人族工业材质标准》</a>）</sub></p>

### 1. 死神 01X ·「四翼猎鹰」地空双形态突袭兵 `已实装试装`

> **战术重构**：前期收拢四翼贴地巡航，仅在跨越单层断崖时随移速短暂展翼跃迁，以双枪点射矿工、KD8 击退雷撕扯防线；星港落成并研究独有被动**「飞羽系统」**后，金属主副羽与四组涵道叶轮全幅展开，永久升空越过地形封锁——双枪俯射地面、下翼分离双炮拦截空军，且破例保留地面护士与医疗运输机的生物救护资格（[完整设计卡](docs/units/sc2_reaper/README.md)）。

<table>
  <tr>
    <td width="52%">
      <img src="docs/units/sc2_reaper/Reaper-01L-Modes.png" alt="死神收翼地面巡航与飞羽升空双形态对照" />
      <p align="center"><sub>收翼地面巡航（左）与「飞羽系统」解锁后四涵道升空对空拦截态（右）</sub></p>
    </td>
    <td width="48%">
      <img src="docs/units/sc2_reaper/Reaper-01G-Spread.png" alt="死神四涵道金属主副羽展开结构" />
      <p align="center"><sub>金属主羽 + 队色短副羽与四叶轮机械铰链展开特写</sub></p>
    </td>
  </tr>
</table>

### 2. 履带式维修工程车 · SCV 01B `已实装`

> **工业重构**：舍弃悬浮双足矿工造型，回归重工底色——采用**双侧 28 节独立差速履带底盘**与反光防滚架琥珀舱罩；按驾驶员左右分工，右臂搭载 **0.90 米大刃径旋进矿钻**负责钻采与近战切割，左臂液压夹钳真实抱持辉晶矿块与瓦斯罐，在降雪地表转向时扫出真实双道履带车辙（[完整设计卡](docs/units/sc2_scv/README.md)）。

<table>
  <tr>
    <td width="58%">
      <img src="docs/units/sc2_scv/SCV-01B-Turnaround.png" alt="SCV 01B 正交三视图与钻臂夹钳底盘拆解图" />
      <p align="center"><sub>01B 正/侧/背正交工程图与履带转台、旋进矿钻、抱矿液压钳单件拆解</sub></p>
    </td>
    <td width="42%">
      <img src="docs/units/sc2_scv/SCV-01-Hero.png" alt="SCV 01B 实模烘焙成品" />
      <p align="center"><sub>骨白/队色重分色后的高低模烘焙成品（雪地矿线高辨识度）</sub></p>
    </td>
  </tr>
</table>

### 3. 火蝠 07 · 双臂锁向「平推」与热容博弈重装步兵 `已实装`

> **微操重构**：站定时单臂持续近距压制；开启主动技能**「平推」**后双臂等离子喷口锁定扇面稳步推进，随持续喷射跨入红温峰值提高瞬时压制力，热容耗尽则触发强制散热真空期——迫使交战双方围绕“横向拉出火线扇面”与“抓散热窗口反扑”展开博弈，并完整接入动能、爆裂、焦炭、酸蚀、腰斩等九类独立物理死因（[完整设计卡](docs/units/firebat/README.md)）。

<table>
  <tr>
    <td width="46%">
      <img src="docs/readme/unit-firebat-07.jpg" alt="火蝠 07 左肩铸铁浮雕徽记特写" />
      <p align="center"><sub>左肩裸铸铁浮雕肩徽、暖铁灰双背罐与 07 臂套旧化细节</sub></p>
    </td>
    <td width="54%">
      <img src="docs/units/firebat/Firebat-08-Motion.png" alt="火蝠 07 步态周期与靴底离地量测卡" />
      <p align="center"><sub>离线摄影棚同周期双脚接地高度、实时前掌与全身重心量测卡</sub></p>
    </td>
  </tr>
</table>

### 4. 战地医疗兵 01C & 机枪兵 12 B2 · 前排步兵协同防线 `已实装`

> **视觉与反馈协同**：机枪兵 12 B2 以银灰白铸造重甲、球面金膜面罩与双脚前掌实时弯曲骨骼重构基础步兵体量（[设计卡](docs/units/marine/README.md)）；战地医疗兵 01C 携冷瓷白长盾与双肩探照灯跟进救护，左臂喷射薄荷绿修复雾流，并在伤员体表生成随护甲前后遮挡的立体救护光雾，支持跨层救护空中飞羽死神（[设计卡](docs/units/medic/README.md)）。

<table>
  <tr>
    <td width="52%">
      <img src="docs/units/medic/Medic-01C-Design.png" alt="战地医疗兵 01C 角色与护目镜设计稿" />
      <p align="center"><sub>战地医疗兵 01C · 长盾、双肩照明灯、烟灰护目镜与左臂生物喷雾器设定</sub></p>
    </td>
    <td width="48%">
      <img src="docs/units/marine/Marine-12-B2-Angles.png" alt="机枪兵 12 B2 多视角结构量测" />
      <p align="center"><sub>机枪兵 12 B2 · 顶/仰/正斜俯/背斜俯硬甲装配与防滑靴底结构</sub></p>
    </td>
  </tr>
</table>

### 5. 啄木鸟 · 原生二代步兵 `04A 双箱反甲导弹`

> **当前版本**　[啄木鸟 04A](docs/units/sc2_marauder/README.md)担任后排机动反甲。[出厂装备](docs/units/sc2_marauder/Marauder-04A-Fit.png)含悬浮镜盖、实体导弹与镜面侵蚀。侵蚀达到 40% 时使目标护甲降低 1 点，不叠加。04A 无震撼弹、无吞弹防御。下图的 01G 胸甲和 [01J 肩球](docs/units/sc2_marauder/Marauder-01J-Field.png)保留为早期设计探索。
>
> *维修档案摘录：“第四号约束爪断裂，镜面未发生位移。更换约束爪后，故障指示灯熄灭。设备恢复正常，准予归队。”*

<table>
  <tr>
    <td width="50%">
      <img src="docs/readme/design-marauder-mirror-chest.jpg" alt="劫掠者 01G 四爪约束悬浮镜面胸甲概念图" />
      <p align="center"><sub>01G 悬浮镜面胸甲概念稿 · 双榴弹炮重甲与四爪无接触约束框架</sub></p>
    </td>
    <td width="50%">
      <img src="docs/readme/design-marauder-mirror-absorb.jpg" alt="高维镜面吞弹与方形水纹近景" />
      <p align="center"><sub>吞弹瞬间近景 · 弹头没入曲面激起方形几何波纹，下方保留红色机械快拆柄</sub></p>
    </td>
  </tr>
</table>

### 6. 跨阵营异构剪影探索：07 型「沉锚」重甲 & 棘潮「裂冠」虫群 `原型样件`

<table>
  <tr>
    <td width="50%">
      <img src="docs/readme/unit-anvil-07.jpg" alt="人族 07 型沉锚工业重机甲" />
      <p align="center"><sub><b>07 型「沉锚」工业重甲</b>：源于矿井施工机的偏置驾驶舱与不对称重锤肩线</sub></p>
    </td>
    <td width="50%">
      <img src="docs/readme/unit-crown-swarm.jpg" alt="棘潮六足裂冠虫群" />
      <p align="center"><sub><b>六足裂冠近战虫群</b>：奔袭时背甲收梭、扑击前向两侧裂开露出琥珀色棘刺</sub></p>
    </td>
  </tr>
</table>

---

## 实时三维战场：四季体积天气、双层风场与活体地表

主对战按[地图地貌随机生成天气](docs/Faultline-Terrain-Weather.md#battle-weather)，每场的强度和持续时间也会变化。右上角资源栏下显示地面与空军移速修正，悬停查看具体条件。变天前 10 秒预报，三族在开局及变天时共用[短提示音](assets/environment/weather-alert/01/README.md)。大雨、沙尘和积雪会拖慢地面部队，[异虫菌毯](src/presentation/stage/environment/README.md#动态菌毯边缘)能免除积雪减速。场景中的雨雪、沙墙、草旗同时响应全局风与爆炸产生的局部气流。

<table>
  <tr>
    <td width="50%">
      <img src="docs/readme/battle-firebat-push.jpg" alt="火蝠双臂平推阻击虫群" />
      <p align="center"><b>矿湾防线 · 火蝠小队双臂平推等离子火线阻击虫群</b></p>
    </td>
    <td width="50%">
      <img src="docs/readme/weather-snow-creep.jpg" alt="暴雪车辙与活体菌毯消融" />
      <p align="center"><b>历史画面 · 暴雪行军雪迹回填与旧版菌毯覆雪消融</b></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/readme/weather-thunder-rain.jpg" alt="海岸矿湾雷雨与湿润反射" />
      <p align="center"><b>坡口雷雨 · 75% 湿润岩土高光、破旗风摆与海湾动态波浪</b></p>
    </td>
    <td width="50%">
      <img src="docs/readme/weather-sandstorm.jpg" alt="矿区体积沙墙与队色辨识" />
      <p align="center"><b>风暴沙墙 · 世界空间深度体积沙尘暴与高对比队色剪影</b></p>
    </td>
  </tr>
</table>

---

## 关于《星际争霸Ⅱ》临时占位资产（Placeholder）与全原创替换声明

> [!IMPORTANT]
> **透明开发声明：借经典骨架快速跑通完整对战闭环，终极目标是 100% 全量自有原创高清资产。**
>
> 为了在早期单仓开发阶段快速验证完整的**三族非对称经济、建造生产、科技树克制与百人口同屏对抗**，当前在线试玩版中**尚未完成自研重制的剩余兵种、部分建筑、指令图标与历史配音，临时采用了《星际争霸Ⅱ》（及少量一代数值/地图对照）的提取资源作为开发期临时占位（Placeholder）**。
>
> 1. **严格模块隔离**：所有临时占位资源均集中隔离于 `assets/placeholder-sc2/`、`assets/placeholder-sc1/` 与 `src/presentation/sc2/packs/`，并在代码适配层显式标注 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2`，不与自有原创资产混写。
> 2. **排除在开源授权之外**：《星际争霸》(StarCraft) 相关商标及上述经典占位资产的一切原始知识产权归 **Blizzard Entertainment, Inc.** 所有，本项目为非商业独立研发与同人精神续作实验，经典占位资产**明确不纳入本仓库的开源或二创许可范围**（详见 [NOTICE](NOTICE)）。
> 3. **全原创清零路线图**：随着《灰潮回响》自有三族建模、动作、着色器特效与原创配音逐批交付（对战大厅可选择「原创新人类」体验已接入的自研兵种），我们将逐个单位检索清零 `PLACEHOLDER_*`，直至实现 **100% 全原创高清资产交付**。

---

## 快速体验与操作指南

### 1. 在线即玩（推荐）

直接用桌面浏览器（Chrome / Edge / Safari / Firefox，开启硬件加速 WebGL 2）访问：  
👉 **https://wiiwings1988.github.io/faultline/**

- **前厅（主菜单）**：可进入**进入对战**大厅选择三族阵营、电脑 AI 与战场地图（内置训练场·灰烬之地、风暴矿脊·四高台、断潮矿湾，或直接导入本地 `.scm / .scx / .json` 经典地图），或点击 **快速训练** 一键进场。
- **装载策略切换**：默认开启**「丝滑流式进局」**（微缩底图极速开场 + 后台子线程无感高清热替换）；亦可在「游戏设置 → 战场资产装载策略」中切换为**「战前完整预载」**或一键清空本地持久缓存。

### 2. 本地克隆与离线构建

[四族建筑占地、碰撞和出兵](docs/gameplay/WC-SC-Building-Footprints.md)记录所有建筑形态的尺寸与贴墙判定。

[团战阴影与主线程复测](docs/gameplay/WC-SC-Teamfight-Shadows.md)记录本轮实际帧耗、资源预取和未达到的性能目标。

[首次阵亡与固定高画质团战](docs/gameplay/WC-SC-Teamfight-First-Loss.md)记录 32 与 56 单位的同版对照、加载代价和 60 / 90 FPS 的达成情况。

[四族团战性能与等画质对照](docs/gameplay/WC-SC-Teamfight-Performance.md)记录无重负载时的帧耗、绘制优化和实机画面对照。

[四族团战实机与兽族施工](docs/gameplay/WC-SC-Teamfight-Review.md)提供本机声画取样和性能记录。

[魔兽四族战场动作与指令界面](docs/gameplay/WC-SC-Art-P1.md)记录施法、受击、阵亡、图标及生命线框。[武器、技能与战斗音效](docs/gameplay/WC-SC-Combat-Art.md)记录双槽、法球、命中和本地素材接入。

本地整合工作树的[魔兽战场美术](docs/gameplay/WC-SC-Art-P0.md)收录场景连续性、四族建筑和技能特效的重建入口。[第八轮平衡与换边记录](docs/gameplay/WC-SC-Round-08.md)覆盖七族和两套规则。[七族战斗与跨图运输](docs/gameplay/WC-SC-Round-07.md)记录施法时序、对战覆盖及第七轮首发英雄时间。魔兽地图使用独立的显示资源包。原版地表、树木与装饰的构建方法、走查记录及未验项见[第五轮三图走查](docs/gameplay/WC-SC-Round-05.md)和[第六轮雪地、沙漠、海岛、地下城](docs/gameplay/WC-SC-Round-06.md)。

[界面音效](src/presentation/ui/README.md#界面音效)在酒馆、战役、整备、联机和战场共用。可在设置或暂停菜单里单独调成标准、轻声或关闭。

本地[对战大厅](src/presentation/ui/README.md#对战大厅-07)使用七族实时整备场景、选族铜章和对战规则滑块，支持 1V1 至 4V4 对电脑。左侧种族栏和右侧「自己」可切换 SC2 经典人族与原创新人类。点右侧电脑席位逐个选择，两种编制可以同场对战。[联机房间](docs/Multiplayer-Guide.md)内每人选择自己的编制，电脑由房主设置。

环境要求：**Node.js >= 24**。构建完成后可直接双击根目录 [StarCraft3.html](StarCraft3.html) 离线运行（仓库工程目录代号为 `faultline`，移动构建产物时须同时保留 `out/Faultline-Training-01.html` 与 `out/runtime/`）：

```sh
git clone https://github.com/wiiwings1988/faultline.git
cd faultline
npm ci
npm run build
```

开发工具 · [七族光源离线扫描](tools/light-scan/README.md)。准备好七族名册与本地模型缓存后，运行 `npm run scan:lights` 生成候选和逐款处理清单。

### 3. 核心战术键位速查

第一次上手建议从「快速训练」进局。跟着「新手引导」先认基地和胜负目标，再派工人采矿、看资源到账、增加工人、扩充人口、生产部队，最后在小地图上下令进攻。三族有可用瓦斯泉时，还会练习建采气设施和派工人采气。金色光标跟随画面中的单位移动，标明点击位置和鼠标左右键。开局基地的金圈沿停机坪外沿铺在地面上，其他建筑保留随模型缩放的横向椭圆。右上角高亮对应资源，指令栏同步高亮按钮和快捷键。

普通对战也能使用，教学期间战斗照常进行。「收起」只影响本局。走完一次或点击「跳过引导」后，当前浏览器会记住选择，后续开局不再显示引导或入口。想再练习时，按 `Enter` 输入 `重看新手引导`，只在本局重新开启。浏览器禁用本地存储时，记录只在本页有效。

| 操作 / 快捷键 | 战场功能 |
| :--- | :--- |
| **单击 / 双击 / 框选** | 单选、同屏同类全选、区域框选；`Shift` 增减编或追加路径点，`Alt` 框选保留工程车 |
| **`Ctrl/Cmd + 数字` / `数字`** | 编队保存、选取编队、双击镜头定位编队 |
| **左手分区（默认）** | Q / W / E / R 战斗技能。A 攻击移动，S 停止，D 坚守，F 巡逻，G 移动 |
| **星际 II 标准（经典）** | A 攻击移动，S 停止，H 坚守，P 巡逻，M 移动。各兵种使用专属技能键 |
| **`Tab` / `Shift+Tab`** | 正向或反向切换当前兵种。按 F10 切换键位方案，F12 看手册，另见[三族单位快捷键速查](docs/Unit-Hotkeys.md) |
| **`~`（数字 1 左侧）** | 三族对战中轻按打开生产调度台，按住配合 1–4 切换生产页。早期训练场仍用 B |
| **`Space` / `Backspace` / `F5`** | 三族对战中跳转最近警报、循环己方基地、查看敌方出生点 |
| **`Enter` → `显示GM面板`** | 默认隐藏右上角 GM 按钮。点击候选或输入指令即可展开面板并显示按钮。按 `Esc` 收起，输入 `隐藏GM面板` 同时隐藏按钮。待命时按 `Shift + Enter` 打开指令栏，单按 `Enter` 仍会开始对局。 |
| **GM → 场景风貌** | 普通开局默认[跟随原图](src/presentation/stage/environment/README.md#跟随原图)，按实际地块与装饰坐标显示。手动换风貌后可同局切回。普通地图不铺工业道路。见[逐图风貌关联表](docs/maps/terrain-art/atlas-01/地图风貌关联.csv)。 |
| **GM → 地貌图鉴** | [94 组 209 款](docs/maps/terrain-art/atlas-01/README.md)按类别、组和款号浏览，支持转面、材质与灰模对照。[装饰物动作](src/presentation/stage/environment/README.md#装饰物动作)可重播，选 D41-01 看光伏板，选 D16-03 看菌球喷孢子。 |
| **GM → 地貌图鉴 → 战争遗迹** | 另有 [22 款战场布景](src/presentation/stage/environment/README.md#战争遗迹)。可选 W06-01 看医疗运输机迫降，W02-06 看雷兽残骨，W05-03 看倒地的幽灵。选已落位的款号可定位交战现场。 |
| **GM → 地貌图鉴 → 本图可定位** | 选择已摆放的款号，按「定位此款」查看实例。各款使用范围见[战场位置表](docs/maps/terrain-art/atlas-01/Placement.md)。 |
| [**直达风暴矿脊 · 河岸铸造厂**](StarCraft3.html?scene=storm-foundry) | 工业风貌已更新岩体、材质分区与水洼外的湿路反射。右上角对照仅切换厂房细节，滚轮拉回正常战场视距。[05 版、06 版与改绘并排对照](docs/maps/terrain-art/storm-riverside/06/README.md) |
| [**直达雨夜铸造厂**](StarCraft3.html?scene=night-shift) 或 GM → 地貌测试 → 雨夜标杆 · 铸造厂（新局） | 右上角可恢复界面，GM 可同机位对照原版。[第三版实机截图](src/presentation/stage/environment/README.md#第三版的构件与损坏)及[正式地图接入记录](docs/maps/terrain-art/Night-Shift-Integration.md) |
| **GM → 地貌测试 → 进入双区测试（新局）→ 厂区组合** | 仅样场工业区铺设车道。原厂墙、货运检修站、光伏中继站与深井机房可同局切换。共用 [StarCraft3.html](StarCraft3.html) 入口。见[看样与投兵说明](src/presentation/stage/environment/README.md#双区地貌测试) |
| **`P` 或 `Esc` / `Tab`** | 打开战术暂停菜单（重开、投降结算、返回大厅）/ 切换对局倍速 |

---

## 工程架构与开发者文档

[魔兽本地 PKB 粒子转换、绑定与验证](tools/wc3/pkfx/README.md)

- **玩法设计入口**：[双模式与设计进展](docs/gameplay/README.md) · [Frontier Defense（边境防线）](docs/gameplay/frontier-defense/README.md)（新模式，设计讨论阶段）。
- **双线程确定性架构**：`src/domain/` 以 **20 Hz 固定时间步**在独立 Web Worker 内推进寻路、采集、建造、视野迷雾与伤害结算；`src/presentation/` 仅消费只读玩家快照渲染 WebGL 2 舞台与 HUD，严禁表现层反向污染模拟状态（详见[《三维训练场架构规范》](docs/Training-Architecture.md)）。
- **渐进流式资产管线**：构建器在内存期为高模贴图注入 `64px ~ 128px` 微缩 WebP 底图，配合 `AssetDecodeWorker` 子线程零拷贝 `ImageBitmap` 解码、每帧微预算 `initTexture` 显存热替换、`KHR_parallel_shader_compile` 异步着色器预热及 `TechTreeStreamDirector` 科技树三级预测加载。
- **核心研发规范入口**：
  - [项目施工总则 (AGENTS.md)](AGENTS.md) · [三维训练场架构](docs/Training-Architecture.md) · [地形、材质与实时天气基线](docs/Faultline-Terrain-Weather.md)
  - [地貌美术生产与评审](docs/maps/terrain-art/production/README.md) · [资产清单](docs/maps/terrain-art/README.md) · [评分细则](docs/maps/terrain-art/production/Review.md)
  - [兵种五项制作流程](docs/Soldier-Production.md) · [兵种工程与接地/语音契约](docs/Soldier-Engineering.md) · [人族工业材质标准](docs/units/Human-Materials.md) · [受击与九类阵亡反馈矩阵](docs/Combat-Feedback.md)

<details>
<summary><b>展开完整本地开发、模型展示台与自动化回归命令</b></summary>

#### 单位三维展示台与专项入口

- [恶魔猎手经典与重制动作切换](UnitShowcase.html#demon-hunter)在同一高清模型上比较 22 组片段，按 **C** 切换，按 **F** 对齐出手点。详见[制作卡](docs/units/wc3_Edem/README.md)。
- **单位展示台**：运行 `npm run build:showcase` 后打开 [UnitShowcase.html](UnitShowcase.html)（维护见 [tools/showcase/README.md](tools/showcase/README.md)），支持检视 [机枪兵 12 B2](UnitShowcase.html?variant=b2&art=12#marine12)、[历史机枪兵 11](UnitShowcase.html?art=11#marine11)、火蝠 07、[医疗兵 01C](UnitShowcase.html?clip=spell#medic)、[履带式 SCV 01B](UnitShowcase.html?level=low&clip=mineral#scv)、死神、铁卫·砧式与冕镰虫的多角度材质、红蓝队色、骨骼动作与九类阵亡表现。
- **快捷战场直达参数**：
  - [风暴矿脊 · 自定义人族新兵种开局](StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&roster=custom&skin=custom)
  - [风暴矿脊 · 主矿雷雨实景](StarCraft3.html?map=storm&scene=terrain&weather=rain&fog=0) · [断潮矿湾 · 雪景与动态积雪](StarCraft3.html?map=coastal&scene=terrain&weather=snow&fog=0) · [矿区雪地与活体菌毯](StarCraft3.html?scene=terrain&weather=snow&creep=1)
  - [地图演练 · 导入本地 SCM/SCX/JSON 地图](StarCraft3.html?map=storm&maps=1&weather=rain&fog=0)（支持 64–256 格、2–8 出生点经典地图，格式边界见 [本地布局说明](docs/Training-Architecture.md#local-layout)）

#### 新增兵种与设定集资料

人族设计先读[第四文明与高维接触](docs/Faultline-Civ04-03.md)、[人族篇 04 · 谁还有资格出港](docs/Faultline-Human-04.md)和[人族兵种大盘 05](docs/Human-Roster-05.md)。[现行表](docs/Human-Roster-05.md#一张表看完)分列一代、原生二代、科技改装和志愿接入。啄木鸟 04A 是兵营首个原生二代步兵。其余兵种取舍见评议稿，具体生产与技能以当前工程为准。

[死神 01X 多形态制作卡样板](docs/units/sc2_reaper/README.md#field-card)展示了如何把[四层动画](docs/Soldier-Production.md#animation-principles)和[五项制作要求](docs/Soldier-Production.md#dynamic-workflow)落到同一张卡。新兵种从[单位制作流程](docs/Soldier-Production.md)和[设定集模板](docs/units/template/Template.md)起步，语音契约与双语声组覆盖报告见[语音接入说明](src/presentation/voice/README.md)。

#### 自动化验证命令（由制作人统一发起测试时执行）

```sh
npx playwright install chromium
npm run check       # 严格 TypeScript、跨层依赖与兵种双档资产门禁
npm test            # 确定性模拟内核、规则与帧摘要单测
npm run smoke       # 30 秒内真实浏览器开局、框选、生产、施放与重开冒烟
npm run verify      # 完整类型、单测、构建、键鼠、骨骼、环境、HUD、GM 与海岸新局全量回归
npm run pack:source # 导出无远端信息的可移植 Git 源码快照包
```

</details>

---

## 许可与二创协议

本项目奉行 **「禁止任何商业用途 · 欢迎非商业二创 · 必须标记出处」** 的分层授权规则，完整权利边界与可直接复制的中英文二创署名模板见 **[NOTICE](NOTICE)**：

- **自研引擎、模拟逻辑与工具源码**（`src/`、`scripts/`、`tools/`、`tests/`、[build.mjs](build.mjs)，不含占位数据包）：采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**。允许个人研究与非商业修改、分发二创版本，须保留 [NOTICE](NOTICE) 中的 `Required Notice:` 原项目出处，**严禁任何形式商用**。
- **自有原创美术、三维模型、地形天气与世界观文档**（`assets/` 自有目录与 `docs/`）：采用 **[CC BY-NC-SA 4.0](LICENSE-ASSETS.md)**（署名-非商业性使用-相同方式共享 4.0 国际许可协议）。二创请显著标明原作者 `wiiwings1988`、作品名《星际争霸：灰潮回响》（*StarCraft: Ashen Echoes*）与原仓库地址 `https://github.com/wiiwings1988/faultline`，并说明修改情况，不得冒充官方发布或用于商业变现。
- **开发期临时占位与第三方商标隔离**：仓库内标记 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2` 的早期开发临时占位目录（`assets/placeholder-sc1/`、`assets/placeholder-sc2/`、`src/presentation/sc2/packs/`）**排除在开源与二创授权之外**，《星际争霸》(StarCraft) 相关注册商标及经典参考资产权利归 Blizzard Entertainment, Inc. 所有；运行时依赖 Three.js 遵循 [MIT 协议](assets/THREE-LICENSE.txt)。

<!-- LOCAL REFERENCES -->

- [WC/SC 融合版 · 贝尔石神殿水庭](StarCraft3.html?map=belshir&view=temple&ai=none) 也可从 GM → 地图演练 → 贝尔石 · SC2 丛林欢迎你开启新局。限本机两席看样，资源装配见[环境组件说明](src/presentation/stage/environment/README.md#belshir)。

<details>
<summary><b>本地完整工作区归档与历史审片入口（离线研发专用）</b></summary>

- [一、二代参考与临时占位资产手册](docs/Classic-Reference-Assets.md)　本机 [`参考/`](参考/README.md) 归档 1 代（1.16.1）与 2 代（3.1.4）全量单位数值总表 `catalog.json`、透明 PNG 图标/序列帧、中英语音音效及 CASC 按需提取工具，本机经典地图收藏见 [`map/README.md`](map/README.md)，均仅作开发对照与临时 Placeholder。
- **地形与材质样片**：实时天气基线见 [Weather-02](out/Faultline-Weather-02.html) 及 [源码说明](tmp/hud-sketch/operations2/README.md)；候选效果见 [Environment-03.5 单兵试爆网页](out/Faultline-Environment-03.html)、[18 秒雨雪试爆短片](out/Faultline-Soldier-Gust-01.mp4)、[03.3 的 60 秒天气总览](out/Faultline-Environment-03.mp4) 及 [实现说明](experiments/environment-03/README.md)。单一母材与草土过渡看样见 [海岸裸土预览](out/Coastal-Soil-01.html)（[说明](experiments/coastal-soil-study/README.md)）与 [草地裸土过渡样片](out/Grass-Soil-01.html)（[说明](experiments/grass-soil-study/README.md)）。
- **火蝠独立历史样本**：[火蝠动作和射程实录](out/Firebat-Weight.mp4) · [火蝠 07 三维战斗试玩](out/Firebat-07-Play.html)（[短片](out/Firebat-07-Play.mp4) / [源码包](out/Firebat-07-Kit.zip) / [复现说明](experiments/firebat-play/README.md)） · [火蝠 07 肩徽居中版](out/Firebat-Field-v2.html)（[对照](out/Firebat-Field-v2-Placement.jpg) / [短片](out/Firebat-Field-v2.mp4)） · [火蝠 07 高低模对照](out/Firebat-Field.html)（[对比图](out/Firebat-Field-Compare.jpg) / [说明](experiments/firebat-field/README.md)） · [火蝠 07 V3 交互版](out/Firebat-07-v3.html)（[同机位对比](out/Firebat-07-v3-Compare.jpg) / [说明](experiments/firebat07-v3/README.md)）。

</details>
