# 临时占位音频（`PLACEHOLDER_SC2`）

本目录仅存放制作人当次明确授权接入的**开发期临时占位音频（`PLACEHOLDER_SC2`）**，遵循 [`docs/Classic-Reference-Assets.md`](../../docs/Classic-Reference-Assets.md) 隔离与退场红线。

- **当前内容**：
  - `units/firebat/voice/zh/`：27 条单声道 44.1 kHz / 64 kbps `.mp3`（战役火蝠中文语音，衰减 `-5 dB`）。
  - `interaction/sfx/`：72 条单声道 44.1 kHz `.mp3`，对应 68 个交互音效键（局内战术 HUD 按钮、指令卡、编队、子单位焦点、空闲工人、小地图跳转、分页/弹窗开关、局内错误提示、战场点选/移动/集结点/攻击准星确认音，以及人/虫/神三族 51 种完工建筑点选音、3 族施工中建筑点选音与星灵断电建筑点选音），由懒加载包 [`src/presentation/sc2/packs/sfx-interaction.ts`](../../src/presentation/sc2/packs/sfx-interaction.ts) 按需加载，不增加首屏包体积。
  - `bgm/`：5 首与主界面五种天气一一对应的双声道 44.1 kHz / 96 kbps `.mp3`（统一 `-16.5 LUFS` 响度归一化与无缝循环首尾淡化：`bgm_clear`《拓荒星穹 · Terran One》、`bgm_rain`《雷霆战云 · Wings of Liberty》、`bgm_snow`《凛冬孤军 · Brood War Terran Four》、`bgm_wind`《疾风铁骑 · Terran Three》、`bgm_sand`《荒漠游骑 · Heaven's Devils》），分别拆为 5 个独立懒加载块 `src/presentation/sc2/packs/bgm-<weather>.ts`，每次只按需加载当前天气对应的单曲（首屏 0 KB 增量）。
  - `terran/`：三族通用武器、命中、阵亡、采集、建造与大厅界面占位资产。
- **离线重建**：
  - 火蝠中文语音：`python3 -B tools/audio/import-placeholder-sc2-firebat.py`
  - 局内 UI / 建筑点选 / 点击操作音效包：`python3 -B tools/audio/import-placeholder-interaction-sfx.py`
  - 主界面天气联动配乐包：`python3 -B tools/audio/import-placeholder-menu-bgm.py`
- **正式退场清零**：自有原创配音与音效入库后，删除本目录、`src/presentation/voice/placeholder-sc2-firebat.ts`、`src/presentation/sc2/packs/sfx-interaction.ts`、`src/presentation/sc2/packs/bgm-*.ts` 及 `tools/audio/import-placeholder-*.py`，并运行：
  ```sh
  grep -rnE "PLACEHOLDER_SC[12]|sc[12]-placeholder|sc2-casc" src/ experiments/ assets/ tools/
  ```
  确认输出为空。
