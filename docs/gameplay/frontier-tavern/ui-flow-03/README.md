# WC vs SC · 界面流程 03

[交互版](WC-vs-SC-UI-Flow-03.html) · [总图](WC-vs-SC-UI-Flow-03.png) · [上一版](../ui-flow-02/README.md)

## 05B · 左右选族

点工具栏「05B 选族」或总图里的经典对战。在角色两侧点箭头、按键盘 ← → 或在角色区域横滑。开房、单机、匹配和房间整备四种状态使用同一套选族操作，所选阵营随玩家进入房间，右侧自己的席位同步更新。中央地图、房主设定的规则与其他人的席位保持原样。

沿用现有 05 的顶部导航、左侧指挥空间、中央地图雷达和右侧席位。取消底部种族选择按钮。七族顺序、场景和展示角色为本稿提案，两个世界的人族分别标明来源。旧版对照仍展示原来的按钮。

[开房整备](storyboard/05b-classic.png) · [切至星际人族](storyboard/05b-terran.png) · [自己玩](storyboard/05b-classic-solo.png) · [匹配](storyboard/05b-classic-match.png) · [房间](storyboard/06-room.png)

## 02 · 酒馆门前

点「看开场」，再点沙盘查看转场。左侧悬挂联盟和部落的战旗，右侧为星际人族、异虫、星灵的三枚盾徽。啤酒木招牌、暖窗与酒桶用于表现酒馆。打开门时旗帜和盾徽留在门框两侧，镜头通过门口进入大厅。静态分镜见[加载画面](storyboard/02-loading.png)与[门厅原画](storyboard/02-door.png)。

## 图像来源和展示边界

左侧角色由 Three.js 从项目现有模型离线取景。魔兽四族使用本地 Hamg、Obla、Udea、Edem 静态姿势，星际三族使用 sm_firebat、smx2_zealot、smx1_hydralisk 和对战大厅 05 原绘景。临时素材沿用 PLACEHOLDER_WC3、PLACEHOLDER_SC2 标记。酒馆门与[四族背景](storyboard/wc-spaces.png)使用内置 imagegen，[提示词与参考](storyboard/prompts.md)另存。其余图像依据见[第二版](../ui-flow-02/README.md)。

检查范围仅为交互设计稿。已核对四种整备状态、七族左右切换、模拟触屏横滑、开门转场和六档宽度布局。角色为定帧，加载演示不连接游戏资源加载器。未改动、构建、启动或测试游戏。
