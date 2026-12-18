#!/usr/bin/env python3
"""PLACEHOLDER_SC1: Transcode temporary StarCraft 1 Firebat classic voice lines from sc1-placeholder.

Strictly for local development prototyping as authorized by the producer.
Before formal release, replace with original Faultline recordings and remove:
  - assets/placeholder-sc1/
  - src/presentation/voice/placeholder-sc1-firebat.ts
  - tools/audio/import-placeholder-sc1-firebat.py
"""

import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MPQ_TOOL = ROOT / "参考/tools/mpq_tool"
MPQ_DIR = ROOT / "experiments/lost-temple-hd/reference/source"
SRC_DIR = ROOT / "参考/sc1-placeholder/raw/sound/terran/firebat"
OUT_DIR = ROOT / "assets/placeholder-sc1/units/firebat/voice/en"

CLIPS = (
    ("ready-01", "tfbrdy00.wav"),           # "Need a light?"
    ("select-01", "tfbwht01.wav"),          # "Yes?"
    ("select-02", "tfbwht02.wav"),          # "You got my attention."
    ("select-03", "tfbwht00.wav"),          # "Fire it up!"
    ("select-04", "tfbwht03.wav"),          # "Wanna turn up the heat?"
    ("repeat-01", "tfbpss02.wav"),          # "I love the smell of napalm."
    ("repeat-02", "tfbpss04.wav"),          # "You tryin' to get invited to my next barbecue?"
    ("repeat-03", "tfbpss05.wav"),          # "Got any questions about propane?"
    ("repeat-04", "tfbpss06.wav"),          # "...Or propane accessories?"
    ("move-01", "tfbyes00.wav"),            # "Naturally."
    ("move-02", "tfbyes02.wav"),            # "You got it."
    ("move-03", "tfbyes01.wav"),            # "Slammin'!"
    ("attack-01", "tfbyes03.wav"),          # "Let's burn!"
    ("skillPeak-01", "tfbpss01.wav"),       # "Ahh, that's what I thought!"
    ("skillExhausted-01", "tfbpss00.wav"),  # "Is something burning?"
    ("skillReady-01", "tfbpss03.wav"),      # "Nothin' like a good smoke."
    ("death-01", "tfbdth00.wav"),
    ("death-02", "tfbdth02.wav"),
    ("burnt-01", "tfbdth01.wav"),
)


def ensure_decoded_pcm() -> None:
    sample = SRC_DIR / "tfbrdy00.wav"
    if sample.is_file() and sample.stat().st_size < 50000 and MPQ_TOOL.is_file() and MPQ_DIR.is_dir():
        subprocess.run(
            [str(MPQ_TOOL), "repair-sounds", str(MPQ_DIR), str(SRC_DIR.parents[1])],
            check=True,
        )


def main() -> None:
    if not SRC_DIR.is_dir():
        raise SystemExit(f"缺少本地 1 代参考语音目录: {SRC_DIR}")
    if not shutil.which("ffmpeg"):
        raise SystemExit("缺少 ffmpeg，无法转码浏览器兼容的单声道 MP3。")

    ensure_decoded_pcm()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    for target_stem, source_name in CLIPS:
        src = SRC_DIR / source_name
        if not src.is_file():
            raise FileNotFoundError(f"未找到 1 代火蝠音频: {src}")
        dst = OUT_DIR / f"{target_stem}.mp3"
        # PLACEHOLDER_SC1: Convert 22.05 kHz 16-bit PCM WAV to universally supported
        # 44.1 kHz mono 64 kbps MP3, attenuated -4.5 dB to match SC2 pack and heat.mjs.
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(src),
                "-af",
                "volume=-4.5dB",
                "-ac",
                "1",
                "-ar",
                "44100",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "64k",
                str(dst),
            ],
            check=True,
        )
        total_bytes += dst.stat().st_size

    print(f"PLACEHOLDER_SC1 Firebat voice pack ready: {len(CLIPS)} clips, {total_bytes / 1024:.1f} KB -> {OUT_DIR}")


if __name__ == "__main__":
    main()
