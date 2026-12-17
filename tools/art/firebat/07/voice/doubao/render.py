"""Render one Firebat audition session via Volcengine Speech, then mix locally."""

import argparse
import base64
import json
import os
import sys
import uuid
import wave
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

import mix


ENDPOINT = "https://openspeech.bytedance.com/api/v3/tts/unidirectional"
RATE = 24000
SCORE = Path(__file__).with_name("takes.json")


class NoRedirect(HTTPRedirectHandler):
    """Never carry the service header to a different endpoint."""

    def redirect_request(self, *args):
        return None


def takes(score):
    for version in "AB":
        for name, line in score["lines"].items():
            yield f"{version}-{name}", score["speaker"], line["text"], score["role"] + line[version]
    system = score["system"]
    yield "system", system["speaker"], system["text"], system["direction"]


def synthesize(speaker, text, direction):
    key = os.getenv("DOUBAO_TTS_API_KEY") or os.getenv("VOLCENGINE_TTS_API_KEY")
    if not key:
        raise RuntimeError("没有可用的火山语音 API 配置。请通过本机环境注入 DOUBAO_TTS_API_KEY。")
    request = Request(ENDPOINT, headers={
        "Content-Type": "application/json",
        "X-Api-Key": key,
        "X-Api-Resource-Id": "seed-tts-2.0",
        "X-Api-Request-Id": str(uuid.uuid4()),
    }, data=json.dumps({
        "user": {"uid": "firebat-07-audition"},
        "req_params": {
            "text": text,
            "speaker": speaker,
            "audio_params": {"format": "pcm", "sample_rate": RATE},
            "additions": json.dumps({"context_texts": [direction]}, ensure_ascii=False),
        },
    }, ensure_ascii=False).encode())
    pcm = bytearray()
    with build_opener(NoRedirect).open(request, timeout=45) as stream:
        for line in stream:
            line = line.strip()
            if line.startswith(b"data:"):
                line = line[5:].strip()
            if not line or line.startswith((b":", b"event:")):
                continue
            if line == b"[DONE]":
                break
            event = json.loads(line)
            code = event.get("code")
            if code not in (0, 20000000):
                raise RuntimeError(f"豆包语音合成未完成，服务状态码 {code}")
            if event.get("data"):
                pcm.extend(base64.b64decode(event["data"], validate=True))
            if code == 20000000:
                break
    if not pcm or len(pcm) % 2:
        raise RuntimeError("豆包没有返回完整的 PCM 音频。")
    return pcm


def render(root):
    score = json.loads(SCORE.read_text(encoding="utf-8"))
    pending = [(name, args) for name, *args in takes(score)
               if not (root / "raw" / f"{name}.wav").exists()]
    manifest = root / "takes.json"
    if manifest.exists() and json.loads(manifest.read_text(encoding="utf-8")) != score:
        raise RuntimeError("这轮的台词或音色已经变更，请选择新的输出目录。")
    if not manifest.exists() and (root / "raw").exists() and any((root / "raw").iterdir()):
        raise RuntimeError("已有外部录音。请用 mix.py 直接处理，或另选空目录。")
    for name, args in pending:
        print(f"合成 {name}", flush=True)
        pcm = synthesize(*args)
        target = root / "raw" / f"{name}.wav"
        target.parent.mkdir(parents=True, exist_ok=True)
        if not manifest.exists():
            manifest.write_text(SCORE.read_text(encoding="utf-8"), encoding="utf-8")
        temp = target.with_suffix(".part")
        with wave.open(str(temp), "wb") as out:
            out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            out.writeframes(pcm)
        temp.replace(target)
    mix.main(root)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Output directory for a single audition")
    try:
        render(parser.parse_args().directory)
    except HTTPError as error:
        sys.exit(f"火山语音服务返回 HTTP {error.code}，已保留完成的录音。")
    except (URLError, TimeoutError, ConnectionError):
        sys.exit("无法连接火山语音服务，已保留完成的录音。")
    except (RuntimeError, ValueError) as error:
        sys.exit(str(error))
