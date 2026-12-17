# 火蝠 07 · 豆包中文试音

本目录只负责离线试音，不导入游戏客户端。角色方向和触发时机见[试音稿](../../../../../../docs/Firebat-Voice.md)。同一名火蝠用同一个基础音色，A 和 B 只改变表演指令。装甲助手只录一遍，两组共用。

## 制作

需要 Python 3 和可在命令行调用的 FFmpeg。由本机安全环境向合成进程提供 `DOUBAO_TTS_API_KEY` 或 `VOLCENGINE_TTS_API_KEY`。只使用已开通语音合成的火山语音凭据，不把凭据写入代码、台词、运行时或交付目录。

从项目根目录运行以下命令。首轮向豆包语音合成 2.0 发送七条短句及对应表演指令，使用项目的合成额度。原始录音为 24 kHz 单声道 PCM 封装的 WAV。

```sh
python3 -B tools/art/firebat/07/voice/doubao/render.py .work/firebat-voice/doubao/01
```

每句完整返回后才写入 `raw/`。中断后使用同一命令补齐剩余台词。改音色或指令时修改 `takes.json`，并改用新的轮次目录以保留旧录音。合成接口与音色标识分别见[火山语音文档](https://docs.volcengine.com/docs/doubao-voice/unidirectional-streaming-text-to-speech-http?lang=zh)和[音色列表](https://docs.volcengine.com/docs/doubao-voice/tone-list-3?lang=zh)。

## 只做后期

从控制台导出的原始录音也可以直接放进独立轮次的 `raw/`。下列命令只用本地文件，保留原件。

```sh
python3 -B tools/art/firebat/07/voice/doubao/mix.py .work/firebat-voice/doubao/01
```

| 文件 | 内容 |
| --- | --- |
| `A-push.wav`、`B-push.wav` | 都站我后头。 |
| `A-vent.wav`、`B-vent.wav` | 掩护我！ |
| `A-heat.wav`、`B-heat.wav` | 我就是热源。 |
| `system.wav` | 装甲助手提示，缺少时跳过 |

`dry/` 保留清理首尾静音、调整响度后的原声。`helmet/` 增加通话带宽、轻压缩、短反射和开麦声。两套均输出 48 kHz、16 位单声道 WAV。

先听 `Firebat-Doubao-Dry.wav`，再听 `Firebat-Doubao-AB.wav`。两份都按平推、强制散热、彩蛋排序，每句先 A 后 B。要听完整演绎，分别播放 `Firebat-Doubao-A.wav` 和 `Firebat-Doubao-B.wav`。正式音频待选角后单独入库。
