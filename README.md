<div align="center">

# 断层前线 · FAULTLINE

**「《星际争霸Ⅲ》等不了了。AI 来了，我们决定自己动手做。」**

一款运行在现代桌面浏览器里的原创硬核三维即时战略（WebGL 2 RTS）游戏  
**40° 战术斜俯视实时三维战场 · 20 Hz 独立线程确定性模拟 · 动态雨雪沙暴与爆炸风场 · 原创高维接触科幻宇宙**

[![立即在线试玩](https://img.shields.io/badge/%E2%96%B6_%E7%AB%8B%E5%8D%B3%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-wiiwings1988.github.io%2Ffaultline-0ea5e9?style=for-the-badge)](https://wiiwings1988.github.io/faultline/)
[![源码协议](https://img.shields.io/badge/Code-PolyForm_Noncommercial_1.0-334155?style=for-the-badge)](LICENSE)
[![美术与设定协议](https://img.shields.io/badge/Art_%26_Lore-CC_BY--NC--SA_4.0-475569?style=for-the-badge)](LICENSE-ASSETS.md)

**[在线直玩（免安装 · 流式秒开）](https://wiiwings1988.github.io/faultline/)** · **[世界观：第四文明](docs/Faultline-Civ04-03.md)** · **[人族篇：谁还有资格出港](docs/Faultline-Human-04.md)** · **[许可与二创规范](NOTICE)**

</div>

![断层前线 40° 实时三维战场与工业指挥台](docs/readme/hero-hud-v19.jpg)

---

## 为什么做《断层前线》？

1. **等不到的续作，自己接棒**：传统 RTS 黄金年代落幕十余年，老玩家始终没能等来下一代正统非对称三族对抗。双矿开局、视野侦察、科技转兵、分矿拉扯与多线包夹的博弈快感不该断代——既然等不来《星际争霸Ⅲ》，我们就亲手造一款有续作骨架、更有独立灵魂的新即时战略游戏。
2. **AI 时代的开发范式重构**：人类制作人牢牢把控战术手感、镜头语言、美术品位与世界观终审；AI 深度协同完成确定性模拟引擎、WebGL 2 地表与体积天气着色器、程序化硬表面/生物资产管线、骨骼动作衔接及自动化回归——把过去需要百人团队数年堆砌的 RTS 工业门槛，压缩进单仓高频迭代。
3. **点开网页即刻开战**：自研「微缩底图内嵌 + Worker 子线程裸二进制流式热替换」架构，**首屏主菜单仅 `0.86 MiB` 秒开**，默认流式进局门槛约 `18 MiB`，局内按建造与科技信号在后台无感升级 `2048px` 高清贴图并永久落盘浏览器本地缓存，免客户端、免注册、点开即打。

---

## 核心世界观：纸外之手，与人类的两道追问

> 第一年，夜班借助一次异常信号，只出一班船员便从风暴里救回了三艘船。死里逃生的人挤在码头上，非要等船长下班亲手道谢。  
> 第二年，帝国按「一班三船」重新核定编制，撤去了三分之二的船员岗位。  
> 第三年，拒绝接入接口的船员无法续证。老船长把自己的手写航线本留给了见习生。  
> 第四年，一艘停在港里的救援船在没有收到任何调令的情况下自行离港，带回三百名矿工。全港都在为这次奇迹申请表彰——老船长只问了一句：  
> **「你们有没有想过，它是怎么知道那里需要救援的？」**  
> ——摘自[《断层前线 · 人族篇 04：谁还有资格出港》](docs/Faultline-Human-04.md)

### 一、第四文明：不是第四支太空舰队，而是「纸外伸入城中的手」

在人类（**矿带联合**）、虫群（**棘潮**）与星裔（**弦庭**）三族争锋的断层星域之外，存在着被称为「候鸟」的**第四文明**（详见[《文明设定 04 · 三艘船，四份目击记录》](docs/Faultline-Civ04-03.md)）：

- **高维侵占而非正面登陆**：就像二维纸面上的居民筑起密不透风的城墙，纸外的一只手却能直接触及城心，查遍城墙也找不到一道破口。第四文明通过**侵占**各类生物与机械的感知来探索世界；救下三艘船与抹平一座城市，可能出自同一种毫无善恶概念的“观察”。
- **只见后果、不见来路的高维战场现象**：三族永远无法还原其全貌，只能在战场上学会预判并利用三种局部投影——
  - **截面**：两道平行反光在地面与装甲上收窄，线内一层物质瞬间缺失；门外没有弹孔，门内的铁闩已经断开。
  - **邻接**：两片不相邻的地面短暂映出彼此的影子，隔山的部队在几秒内听见对方的脚步、甚至直接短兵相接。
  - **剥离**：轮廓与影子错开，局部空间被无声切离可见世界，留下比最精密激光更平整的断口。

### 二、人族的撕裂与「三个技术世代」同场服役

面对看似能救命、提效、补齐空编的高维接触，早已高度机械化的人类社会沿着 **接触期 → 应用期 → 狂热期 → 依赖期** 一步步滑向无法退出的深水区，最终撞上两道无人能替别人作答的问题：

> **当一个文明必须牺牲一部分人才能走向未来，那么，被牺牲的那部分人，还有没有义务为这个未来而战？**
>
> **当人类为了拥有更好的未来，逐渐放弃了构成人类的一切，那么最终抵达那个未来的，还是人类吗？**

**传统派**（捍卫拒绝权与人类独立班组）、**实用派**（追求可控授权与断电隔离）、**超越派**（拥抱感官重构与新演化形态）在同一座港口与同一支军队内交锋，演化出同场作战的**三代装备体系**：

| 技术世代 | 运作方式与战场特征 | 谁在承担代价 |
| :--- | :--- | :--- |
| **一代 · 传统军事工业** | 铸造重甲、履带底盘、液压支腿与高压火器，受力路径连续硬朗，断网断电仍可独立死战 | 士兵与车组承受常规战损，拒绝接入者依然拥有能打赢决战的完整编制 |
| **二代 · 高维衍生装置** | 在可拆卸工业装置内局部复现短截面、折径弹道与回镜探测，操作员无须献出肉身，停机即关闭窗口 | 承担部署暴露与窗口误判风险，关掉开关即可物理切断本次调用 |
| **三代 · 深度活体接入** | 活人的神经、记忆与意识直接成为高维现象的载体——换掉这个人，能力随之消失 | 承受记忆混杂与自主性侵蚀；没有任何仪表能证明关机后他脑中只剩他自己 |

![断层前线 人族三代技术与兵种大盘](docs/Human-Roster-04.png)

---

## 实时三维战场与原创美术画廊

### 40° 战术俯视 · 四季实时天气、双层风场与活体地表

统一 WebGL 2 舞台同时驱动全局慢变风与爆炸局部冲击波气流，实时作用于斜雨、暴雪、横贯战场的体积沙墙、岸草与破旗；落雪动态回填行军车辙，而虫群活体菌毯蔓延之处积雪实时消融。

<table>
  <tr>
    <td width="50%">
      <img src="docs/readme/battle-firebat-push.jpg" alt="火蝠双臂平推阻击虫群" />
      <p align="center"><b>矿湾防线 · 火蝠 07 双臂平推等离子火线阻击棘潮虫群</b></p>
    </td>
    <td width="50%">
      <img src="docs/readme/weather-snow-creep.jpg" alt="暴雪车辙与活体菌毯消融" />
      <p align="center"><b>暴雪与菌毯 · 实时行军雪迹回填与紫色活体菌毯覆雪消融</b></p>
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

### 自有原创三维兵种定妆展台（持续扩充中）

每一个自研兵种均遵循「多视图结构定稿 → 工业/生物材质旧化 → 四层骨骼动作 → 九类全死因物理反馈 → 中英双语配音契约」标准管线打造，可在根目录 [UnitShowcase.html](UnitShowcase.html) 三维展示台逐帧检视：

<table>
  <tr>
    <td width="33%" align="center">
      <img src="docs/units/marine/Marine-12-B2-Hero.png" alt="自研机枪兵 12 B2" />
      <br /><b>机枪兵 · 12 B2 型</b>
      <br /><sub>重型铸造珐琅甲、球面金膜面罩与队色肩章</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/readme/unit-firebat-07.jpg" alt="自研火蝠 07" />
      <br /><b>火蝠 · 07 型</b>
      <br /><sub>左肩铸铁浮雕徽记、双背罐供能与锁向平推火器</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/units/medic/Medic-01-Hero.png" alt="自研战地医疗兵 01C" />
      <br /><b>战地医疗兵 · 01C 型</b>
      <br /><sub>防暴救护重盾、双肩探照灯与生物修复喷雾臂</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="docs/units/sc2_scv/SCV-01-Hero.png" alt="自研履带式 SCV 01B" />
      <br /><b>履带工程车 · SCV 01B</b>
      <br /><sub>防滚架琥珀舱罩、右臂旋进矿钻与左臂抱矿钳</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/units/sc2_reaper/Reaper-01M-Field.png" alt="自研多形态死神 01M" />
      <br /><b>突袭死神 · 01M 多形态</b>
      <br /><sub>双涵道折叠羽翼背包、高低台跃迁与双枪齐射</sub>
    </td>
    <td width="33%" align="center">
      <img src="docs/readme/unit-anvil-07.jpg" alt="07 型沉锚重甲" />
      <br /><b>07 型「沉锚」重甲 & 棘潮虫群</b>
      <br /><sub>偏置驾驶舱工业重机甲与六足琥珀棘刺裂冠虫</sub>
    </td>
  </tr>
</table>

---

## 关于《星际争霸Ⅱ》临时占位资产（Placeholder）与全原创替换声明

> [!IMPORTANT]
> **透明开发声明：借经典骨架快速验玩法，终极目标是 100% 全量自有原创高清资产。**
>
> 为了在早期单仓开发阶段快速跑通完整的**三族非对称经济、建造生产、科技树克制与百人口同屏对抗验证**，当前在线试玩版中**尚未完成自研建模的部分兵种、建筑、指令图标与历史配音，临时采用了《星际争霸Ⅱ》（及少量一代数值/地图对照）的提取资源作为开发期临时占位（Placeholder）**。
>
> 1. **严格代码隔离**：所有临时占位资源均集中收纳于 `assets/placeholder-sc2/`、`assets/placeholder-sc1/` 与 `src/presentation/sc2/packs/`，并在代码适配层显式标注 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2`，绝不与自研原创资产混写。
> 2. **不纳入开源授权**：上述经典占位资产及 `StarCraft` 相关商标的一切知识产权归 **Blizzard Entertainment, Inc.** 所有，仅用于早期非商业技术兼容研究，**明确排除在本仓库的开源/二创许可范围之外**（详见 [NOTICE](NOTICE)）。
> 3. **全原创清零路线图**：所有占位资产均为过渡性质。随着《断层前线》自有世界观建模、动作、特效与配音逐批完工（目前已实装自研 SCV、机枪兵、火蝠、医疗兵、死神、07 重甲/游隼/裂冠虫及原创风暴/海岸地形天气系统，大厅支持开启「新做兵种优先」），我们将逐个兵种与建筑执行 `PLACEHOLDER_*` 检索清零，直至实现 **100% 全原创高清资产交付**。

---

## 快速体验与操作指南

### 1. 在线即玩（推荐）

直接用桌面浏览器（Chrome / Edge / Safari / Firefox，开启硬件加速 WebGL 2）访问：  
👉 **https://wiiwings1988.github.io/faultline/**

- **前厅（主菜单）**：可进入**自定义对战大厅**选择阵营、对手 AI 强度与战场地图（内置训练白盒、风暴矿脊·四高台、断潮矿湾，或直接导入本地 `.scm / .scx / .json` 经典地图），或点击 **快速测试** 一键开打。
- **装载策略切换**：默认开启**「丝滑流式进局」**（微缩底图极速开场 + 后台子线程无感高清热替换）；亦可在右上「设置 → 战场资产装载策略」中切换为**「战前完整预载」**或一键清空本地持久缓存。

### 2. 本地克隆与离线构建

环境要求：**Node.js >= 24**。构建完成后可直接双击根目录 [StarCraft3.html](StarCraft3.html) 离线运行（移动产物时须同时保留 `out/Faultline-Training-01.html` 与 `out/runtime/`）：

```sh
git clone https://github.com/wiiwings1988/faultline.git
cd faultline
npm ci
npm run build
```

### 3. 核心战术键位速查

| 操作 / 快捷键 | 战场功能 |
| :--- | :--- |
| **单击 / 双击 / 框选** | 单选、同屏同类全选、区域框选；`Shift` 增减编或追加路径点，`Alt` 框选保留工程车 |
| **`Ctrl/Cmd + 数字` / `数字`** | 编队保存、选取编队、双击镜头定位编队 |
| **`A` / `M` / `S` / `H`（或 `D`）** | 攻击移动（A-Move）/ 移动 / 停止 / 坚守阵地 |
| **`B`（轻按或按住）** | 打开右侧生产调度台，支持手动补兵与设定目标兵力「自动补员」 |
| **`Space` / `J` / `V`** | 返回己方指挥中枢 / 跳转最近交战警报点 / 查看敌方出生点 |
| **右上角 `GM` 面板** | 实时切换白盒与正式地形、晴/雨/雪/沙尘暴/雷暴、全局风向、菌毯及九类战斗死因调试 |
| **`P` 或 `Esc` / `Tab`** | 打开战术暂停菜单（重开、投降结算、返回大厅）/ 切换对局倍速 |

---

## 工程架构与开发者文档

- **双线程确定性架构**：`src/domain/` 以 **20 Hz 固定时间步**在独立 Web Worker 内推进寻路、采集、建造、视野迷雾与伤害结算；`src/presentation/` 仅消费只读玩家快照渲染 WebGL 2 舞台与 HUD，严禁表现层反向污染模拟状态（详见[《三维训练场架构规范》](docs/Training-Architecture.md)）。
- **渐进流式资产管线**：构建器在内存期为高模贴图注入 `64px ~ 128px` 微缩 WebP 底图，配合 `AssetDecodeWorker` 子线程零拷贝 `ImageBitmap` 解码、每帧微预算 `initTexture` 显存热替换、`KHR_parallel_shader_compile` 异步着色器预热及 `TechTreeStreamDirector` 科技树三级预测加载。
- **核心研发规范入口**：
  - [项目施工总则 (AGENTS.md)](AGENTS.md) · [三维训练场架构](docs/Training-Architecture.md) · [地形、材质与实时天气基线](docs/Faultline-Terrain-Weather.md)
  - [兵种五项制作流程](docs/Soldier-Production.md) · [兵种工程与接地/语音契约](docs/Soldier-Engineering.md) · [人族工业材质标准](docs/units/Human-Materials.md) · [受击与九类阵亡反馈矩阵](docs/Combat-Feedback.md)

<details>
<summary><b>展开完整本地开发、模型展示台与自动化回归命令</b></summary>

#### 单位三维展示台与专项入口

- **单位展示台**：运行 `npm run build:showcase` 后打开 [UnitShowcase.html](UnitShowcase.html)（维护见 [tools/showcase/README.md](tools/showcase/README.md)），支持检视 [机枪兵 12 B2](UnitShowcase.html?variant=b2&art=12#marine12)、[历史机枪兵 11](UnitShowcase.html?art=11#marine11)、火蝠 07、[医疗兵 01C](UnitShowcase.html?clip=spell#medic)、[履带式 SCV 01B](UnitShowcase.html?level=low&clip=mineral#scv)、死神、铁卫·砧式与冕镰虫的多角度材质、红蓝队色、骨骼动作与九类阵亡表现。
- **快捷战场直达参数**：
  - [风暴矿脊 · 自定义人族新兵种开局](StarCraft3.html?map=storm&scenario=sc2&race=terran&ai=terran&roster=custom&skin=custom)
  - [风暴矿脊 · 主矿雷雨实景](StarCraft3.html?map=storm&scene=terrain&weather=rain&fog=0) · [断潮矿湾 · 雪景与动态积雪](StarCraft3.html?map=coastal&scene=terrain&weather=snow&fog=0) · [矿区雪地与活体菌毯](StarCraft3.html?scene=terrain&weather=snow&creep=1)
  - [地图演练 · 导入本地 SCM/SCX/JSON 地图](StarCraft3.html?map=storm&maps=1&weather=rain&fog=0)（支持 64–256 格、2–8 出生点经典地图，格式边界见 [本地布局说明](docs/Training-Architecture.md#local-layout)）

#### 新增兵种与设定集资料

人族设计先读[第四文明与高维接触](docs/Faultline-Civ04-03.md)、[人族篇 04 · 谁还有资格出港](docs/Faultline-Human-04.md)和[人族兵种大盘 04](docs/Human-Roster-04.md)。[一页总览](docs/Human-Roster-04.png)分列出厂配置、科技换装和志愿接入。大盘是评议稿，具体生产与技能仍以当前工程为准。

[死神 01X 多形态制作卡样板](docs/units/sc2_reaper/README.md#field-card)展示了如何把[四层动画](docs/Soldier-Production.md#animation-principles)和[五项制作要求](docs/Soldier-Production.md#dynamic-workflow)落到同一张卡。新兵种从[单位制作流程](docs/Soldier-Production.md)和[设定集模板](docs/units/template/Template.md)起步，语音契约与双语声组覆盖报告见[语音接入说明](src/presentation/voice/README.md)。

#### 自动化验证命令（由制作人统一发起测试时执行）

```sh
npx playwright install chromium
npm run check      # 严格 TypeScript、跨层依赖与兵种双档资产门禁
npm test           # 确定性模拟内核、规则与帧摘要单测
npm run smoke      # 30 秒内真实浏览器开局、框选、生产、施放与重开冒烟
npm run verify     # 完整类型、单测、构建、键鼠、骨骼、环境、HUD、GM 与海岸新局全量回归
npm run pack:source # 导出无远端信息的可移植 Git 源码快照包
```

</details>

---

## 许可与二创协议

本项目奉行 **「禁止任何商业用途 · 欢迎非商业二创 · 必须标记出处」** 的分层授权规则，完整权利边界与可直接复制的中英文二创署名模板见 **[NOTICE](NOTICE)**：

- **自研引擎、模拟逻辑与工具源码**（`src/`、`scripts/`、`tools/`、`tests/`、[build.mjs](build.mjs)，不含占位数据包）：采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**。允许个人研究与非商业修改、分发二创版本，须保留 [NOTICE](NOTICE) 中的 `Required Notice:` 原项目出处，**严禁任何形式商用**。
- **自有原创美术、三维模型、地形天气与世界观文档**（`assets/` 自有目录与 `docs/`）：采用 **[CC BY-NC-SA 4.0](LICENSE-ASSETS.md)**（署名-非商业性使用-相同方式共享 4.0 国际许可协议）。二创请显著标明原作者 `wiiwings1988` 与原仓库地址 `https://github.com/wiiwings1988/faultline`，并说明修改情况，不得冒充官方发布或用于商业变现。
- **开发期临时占位与第三方组件隔离**：仓库内标记 `PLACEHOLDER_SC1` / `PLACEHOLDER_SC2` 的早期开发临时占位目录（`assets/placeholder-sc1/`、`assets/placeholder-sc2/`、`src/presentation/sc2/packs/`）**排除在开源与二创授权之外**，相关经典商标与原始参考资产权利归 Blizzard Entertainment, Inc. 所有；运行时依赖 Three.js 遵循 [MIT 协议](assets/THREE-LICENSE.txt)。

<!-- LOCAL REFERENCES -->

<details>
<summary><b>本地完整工作区归档与历史审片入口（离线研发专用）</b></summary>

- [一、二代参考与临时占位资产手册](docs/Classic-Reference-Assets.md)　本机 [`参考/`](参考/README.md) 归档 1 代（1.16.1）与 2 代（3.1.4）全量单位数值总表 `catalog.json`、透明 PNG 图标/序列帧、中英语音音效及 CASC 按需提取工具，本机经典地图收藏见 [`map/README.md`](map/README.md)，均仅作开发对照与临时 Placeholder。
- **地形与材质样片**：实时天气基线见 [Weather-02](out/Faultline-Weather-02.html) 及 [源码说明](tmp/hud-sketch/operations2/README.md)；候选效果见 [Environment-03.5 单兵试爆网页](out/Faultline-Environment-03.html)、[18 秒雨雪试爆短片](out/Faultline-Soldier-Gust-01.mp4)、[03.3 的 60 秒天气总览](out/Faultline-Environment-03.mp4) 及 [实现说明](experiments/environment-03/README.md)。单一母材与草土过渡看样见 [海岸裸土预览](out/Coastal-Soil-01.html)（[说明](experiments/coastal-soil-study/README.md)）与 [草地裸土过渡样片](out/Grass-Soil-01.html)（[说明](experiments/grass-soil-study/README.md)）。
- **火蝠独立历史样本**：[火蝠动作和射程实录](out/Firebat-Weight.mp4) · [火蝠 07 三维战斗试玩](out/Firebat-07-Play.html)（[短片](out/Firebat-07-Play.mp4) / [源码包](out/Firebat-07-Kit.zip) / [复现说明](experiments/firebat-play/README.md)） · [火蝠 07 肩徽居中版](out/Firebat-Field-v2.html)（[对照](out/Firebat-Field-v2-Placement.jpg) / [短片](out/Firebat-Field-v2.mp4)） · [火蝠 07 高低模对照](out/Firebat-Field.html)（[对比图](out/Firebat-Field-Compare.jpg) / [说明](experiments/firebat-field/README.md)） · [火蝠 07 V3 交互版](out/Firebat-07-v3.html)（[同机位对比](out/Firebat-07-v3-Compare.jpg) / [说明](experiments/firebat07-v3/README.md)）。

</details>
