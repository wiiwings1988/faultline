# 战场天气副官播报 01（已停用）

2026-12-25，制作人否定本版录音。当前试玩使用[通用天气提示音](../../environment/weather-alert/01/README.md)。以下保留历史制作记录，原配音不再按种族或语言加载。

[主对战天气](../../../docs/Faultline-Terrain-Weather.md#battle-weather)在开局和天气实际变化时通知玩家。变天前 10 秒的预警只显示文字。不同天气强度下的具体移速修正由右上角显示。

人族与虫族各使用一套经制作人同意保存的原创 Sound 音色，中英文共用各自的音色。录音经过分句剪辑和响度调整，人族用通信滤波，虫族用降调和短延迟。已单独听过素材和剪辑结果，个别中文发音带口音。局内音量、与战斗警告的衔接和实际听感尚未验收。神族音色未能保存，尚无神族天气录音，游戏保留文字提示。

[播报选择](../../../src/platform/weather-advisor.ts)读取本方种族、配音语言和实际天气，使用 `weather_` 开头的片段名。已有普通副官警报继续使用原包。三个种族均不借用其他种族的播报。小雨和大雨按这一场的峰值区分，降雨时地面的实际减速取决于当前雨量。残雪遇小雨单独播报，避免误报恢复原速。

## 神族待录台词

下表为拟稿。每种语言各九条，左列为片段名，均未实装录音。

| 片段 | 中文 | English |
| --- | --- | --- |
| clear | 天空晴朗。舰队顺风航行更快。 | Clear skies. Our fleet moves faster with the wind. |
| drizzle | 小雨。地面部队可照常前进。 | Light rain. Our warriors can march at full speed. |
| rain | 大雨来临。地面部队的脚步将放缓。 | Heavy rain will slow our ground forces. |
| snow | 降雪。积雪会拖慢行军，菌毯上可免受影响。 | Snowfall. Our warriors move more slowly on snow, but not on creep. |
| sand | 风沙来袭。地面部队行进受阻。 | A dust storm is slowing our ground forces. |
| wind | 阵风。舰队顺风加速，逆风减速。 | Strong winds. Our fleet gains speed downwind and loses speed upwind. |
| thaw | 天空放晴。积雪消融后，部队恢复原速。 | Clear skies. Ground speed returns as the snow melts. |
| shift | 风向已变。调整航向，借风加速。 | The wind has shifted. Turn with it to gain speed. |
| sleet | 雨势微弱，残雪仍在拖慢行军。 | Light rain. The remaining snow still slows our warriors. |

## 维护

- 运行资源为 `zh/`、`en/` 中按阵营存放的单声道 MP3。离线构建通过 `src/presentation/sc2/packs/advisor-<lang>-<race>-weather.ts` 装入，按当前种族和语言加载。
- [剪辑脚本](../../../tools/audio/weather-advisor.py)从本机私有 `.work/weather-advisor/` 的原始 WAV 剪辑并生成上述四份包。仅重建音频时需要原始录音和 FFmpeg，普通游戏构建直接使用入库 MP3。原始 WAV 和配套 DAT 不进运行包。
- 神族录音齐备后，按相同键名增加对应语言的分包，另行评审语音接入方式，并同步调整[覆盖用例](../../../tests/environment-weather-advisor.test.mjs)。
