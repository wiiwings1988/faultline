# 临时占位音频（`PLACEHOLDER_SC2`）

本目录仅存放制作人当次明确授权接入的**开发期临时占位音频（`PLACEHOLDER_SC2`）**，遵循 [`docs/Classic-Reference-Assets.md`](../../docs/Classic-Reference-Assets.md) 隔离与退场红线。

- **当前内容**：`units/firebat/voice/zh/`（27 条单声道 44.1 kHz / 64 kbps `.mp3`，由本地 CASC 的《星际争霸 II》战役火蝠中文语音转码并衰减 `-5 dB`，避免原始 Ogg Vorbis 在 Safari Web Audio 解码失败以及原始 IMA ADPCM WAV 在浏览器无法解码）。
- **离线重建**：`python3 -B tools/audio/import-placeholder-sc2-firebat.py`
- **正式退场清零**：自有原创火蝠配音（豆包 / ElevenLabs / 实录）入库至 `assets/units/firebat/07/voice/zh-CN/` 后，删除本目录、`src/presentation/voice/placeholder-sc2-firebat.ts` 与 `tools/audio/import-placeholder-sc2-firebat.py`，并运行：
  ```sh
  grep -rnE "PLACEHOLDER_SC[12]|sc[12]-placeholder|sc2-casc" src/ experiments/ assets/ tools/
  ```
  确认输出为空。
