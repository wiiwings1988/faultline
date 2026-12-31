# 局外界面拟音

从本项目 UI 试听台里的 Sound 原创单条混音导出，保留立体声，采用 160 kbps MP3。运行时由 [UiFoley](../../../src/platform/ui-foley.ts) 引用本目录的文件，不依赖试听台、临时目录或网络。未使用原游戏的对比音、试听串烧、音乐或常驻环境声。

| 来源 | 单条混音 | 用途 |
| --- | --- | --- |
| 酒馆 | skim、chip、leaf | 轻拂、木筹码、翻页 |
| 酒馆 | drawer、badge、mug | 抽屉、铜徽、酒杯落桌 |
| 星舰 | cue0 → hatch、cue1 → slide、cue2 → latch | 重型气密门、快速滑门、门栓 |

原 WAV 位于本机 `.work/ui-sound-audition/tavern/` 和 `.work/ui-sound-audition/airlock/`。保留已混好的相对强弱，使用 FFmpeg 的 libmp3lame 转码。接入后按事件调整增益和播放速度，具体映射见源码。
