# 天气提示音 01

2026-12-25，制作人选定本地试听的 01 单响版，三族共用。开局和天气变化时各响一次。变天前 10 秒保留文字预警，右上角显示数值与悬停说明。提示音遵循静音、暂停、终局和遇袭警报优先规则。保留旧副官语音文件作制作记录，天气事件不再调用。

## 本地试玩

- `PLACEHOLDER_SC2` 取本地参考库的 `参考/天气提示音试听/01-SC2-ReminderPing.wav`。该文件保留 `UI_ReminderPing.wav` 第一声，时长 1.72 秒，增益 +9 dB，末尾 0.12 秒淡出。构建直接读取选定的 WAV，不再加工。
- 运行 `npm run build` 时，[本地构建适配](../../../../build.mjs)仅为 [sfx-weather.ts](../../../../src/presentation/sc2/packs/sfx-weather.ts) 的天气音使用该录音，仍使用 `weather_alert` 事件。运行时无需访问参考目录。
- 01 仅作本地临时占位。参考库不进入源码导出。缺少该文件、指定其他输出目录或使用 Web 二进制构建时，沿用随包的 A。正式版本需按[占位资产手册](../../../../docs/Classic-Reference-Assets.md)替换。

## 备用素材

- A 来自 Kenney 的 [Interface Sounds](https://github.com/Calinou/kenney-interface-sounds)，原件为 [question_003.wav](https://github.com/Calinou/kenney-interface-sounds/blob/master/addons/kenney_interface_sounds/question_003.wav)，随包的 [CC0 声明](LICENSE.txt)保留在本目录。使用 75% 速度、降低 8 dB 后约 0.45 秒。
- 对比文件位于 `out/weather-alerts/ABCD.wav`，其中 A 保留为回退音。B 为同一包的 `confirmation_004.wav`，80% 速度、降低 6 dB。C 来自 rubberduck 的 [50 Sci-Fi SFX](https://github.com/novincode/atomcut-library/blob/main/packs/opengameart-50-cc0-sci-fi-sfx/pack.json) 中的 `beep-02.m4a`，CC0，80% 速度、提高 1 dB。D 为 Kenney 同一包的 `glass_004.wav`，75% 速度、降低 5 dB。

## 重建备用音 A

从 Kenney 包中取出原件，使用以下命令生成本目录的 `radar.wav`。项目根目录执行 `npm run build`，由 [sfx-weather.ts](../../../../src/presentation/sc2/packs/sfx-weather.ts) 打包。游戏不访问外部网站。

```sh
ffmpeg -n -i question_003.wav -af 'asetrate=33075,aresample=44100,volume=-8dB' radar.wav
```
