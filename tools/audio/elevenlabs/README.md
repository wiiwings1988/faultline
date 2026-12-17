# ElevenLabs 音频资产制作

独立 Node.js 命令行工具。仅在制作配音、武器/环境音效时请求 ElevenLabs；不修改游戏运行时、现有音频逻辑、构建或 npm 依赖。生成的 MP3 可以后续离线加工、由游戏本地播放。

## 一次性配置（制作人操作）

1. 在 [ElevenLabs API Keys](https://elevenlabs.io/app/developers/api-keys) 创建专用 Key。建议开启 **Restrict Key**，仅授予 Voices 读取、Text to Speech、Sound Effects 等所需权限，并限制 credits 用量。若使用原创音色设计及保存，还需对应的 Voice Design / Voices 写入权限。
2. 在本机终端执行以下命令。不要在命令末尾附加 Key；`-w` 作为最后一个参数触发安全的交互式输入。

   ```sh
   /usr/bin/security add-generic-password -a elevenlabs -s faultline.elevenlabs -w
   ```

   在系统交互提示中输入 Key。不要将 Key 填入聊天、Shell 命令行参数、工程文件或浏览器代码。如果已有同名钥匙串项目，先在「钥匙串访问」确认和管理原有凭据，不直接覆盖。工具首次读取时，macOS 可能弹出钥匙串访问授权；只在确认是本工具调用时允许。
3. 也支持由可信秘密管理器在执行时注入 `ELEVENLABS_API_KEY`，优先于 macOS Keychain。工具不会显示、导出或写入 Key。

## 使用（在工程根目录运行）

需要 Node.js 24+（沿用本工程版本），联网请求 ElevenLabs；无需 SDK 安装。下面均为示例，未执行，不会自行发起生成或扣费。

```sh
# 查询可用音色；不合成音频
node tools/audio/elevenlabs/generate.mjs voices --search 'Mandarin'

# 下一页（使用上次返回的 next_page_token）
node tools/audio/elevenlabs/generate.mjs voices --page-token '<PAGE_TOKEN>'

# 设计原创音色（仅生成候选，不保存至账户）；指定一个新目录
node tools/audio/elevenlabs/generate.mjs design --description 'Natural Mandarin speaking veteran industrial rescue leader, low and slightly raspy, restrained, clear, no effects' --out-dir 'tmp/elevenlabs/original-voice-01'

# 制作人听样后，仅保存选中的 generated_voice_id（来自 previews.json）
node tools/audio/elevenlabs/generate.mjs save-voice --name 'Rescue Leader' --description 'Natural Mandarin speaking veteran industrial rescue leader, low and clear, dry voice' --generated-voice-id '<GENERATED_VOICE_ID>' --confirm

# 配音：将 VOICE_ID 替换为账户中有权使用的真实音色 ID
node tools/audio/elevenlabs/generate.mjs tts --voice-id '<VOICE_ID>' --text '都站我后头。' --out 'tmp/elevenlabs/voice-sample.mp3'

# 原创音效
node tools/audio/elevenlabs/generate.mjs sfx --text 'Heavy sci-fi industrial cooling valve releases a short burst of steam, isolated, no music' --duration 2 --out 'tmp/elevenlabs/valve-sample.mp3'
```

`--help` 查看参数。默认语音模型为 `eleven_multilingual_v2`（支持中文），音效模型为 `eleven_text_to_sound_v3`，Voice Design 模型为 `eleven_ttv_v3`；可以通过 `--model` 改为账户可用的其他对应模型。声音使用 MP3 44.1 kHz / 128 kbps。音效支持 `--duration`（0.5–30 秒）、`--prompt-influence`（0–1）、`--loop`。已有输出文件不会被覆盖，生成失败不会自动重试。Voice Design 指定 `--text` 时须 100–1000 字符，不指定则由服务生成试听文字；每轮 DAW 前的试听可用不同目录保留，失败后可能留下空目录或部分文件。`design` 保存分离的试听 MP3 与仅含选择所需 ID/元数据的 `previews.json`；`save-voice` 必须明确 `--confirm`，会在 ElevenLabs 账户创建音色并返回正式 `voice_id`。

制作建议：先将候选音频输出到 `tmp/elevenlabs/`，制作人确认后再整理干声和后期版并纳入正式资产。请使用有权授权的、原创或合法许可的音色；不克隆未经授权的原作角色或演员声音。生成试听/语音/音效可能消耗服务 credits；保存音色可能占用账户音色配额。当前未进行真实 API 请求、生成验证或游戏测试。

## 官方 API 依据

- [Voices / List voices](https://elevenlabs.io/docs/api-reference/voices/search)：`GET /v2/voices`
- [Text to Voice / Design](https://elevenlabs.io/docs/api-reference/text-to-voice/design)：`POST /v1/text-to-voice/design`
- [Text to Voice / Create](https://elevenlabs.io/docs/api-reference/text-to-voice/create)：`POST /v1/text-to-voice`
- [Text to Speech](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)：`POST /v1/text-to-speech/:voice_id`
- [Sound Effects](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert)：`POST /v1/sound-generation`
- [Authentication](https://elevenlabs.io/docs/api-reference/authentication)：`xi-api-key` 请求头
