# 临时占位音频（`PLACEHOLDER_SC1`）

本目录仅存放制作人当次明确授权接入的**开发期 1 代临时占位音频（`PLACEHOLDER_SC1`）**，遵循 [`docs/Classic-Reference-Assets.md`](../../docs/Classic-Reference-Assets.md) 隔离与退场红线。

- **当前内容**：`units/firebat/voice/en/`（19 条单声道 44.1 kHz / 64 kbps `.mp3`，由本地 `StarDat.mpq` 经 StormLib 完整解码 MPQ Huffman + ADPCM 后的《星际争霸 1》原版火蝠英文语音转码并衰减 `-4.5 dB`）。
- **离线重建**：`python3 -B tools/audio/import-placeholder-sc1-firebat.py`
- **正式退场清零**：自有原创火蝠配音入库至 `assets/units/firebat/07/voice/zh-CN/` 后，与 `assets/placeholder-sc2/` 一并删除本目录、`src/presentation/voice/placeholder-sc1-firebat.ts` 及 `tools/audio/import-placeholder-sc1-firebat.py`，并运行：
  ```sh
  grep -rnE "PLACEHOLDER_SC[12]|sc[12]-placeholder|sc2-casc" src/ experiments/ assets/ tools/
  ```
  确认输出为空。
