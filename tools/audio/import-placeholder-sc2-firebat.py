#!/usr/bin/env python3
"""PLACEHOLDER_SC2: Extract and transcode temporary Firebat Mandarin voice lines from local sc2-casc.

Strictly for local development prototyping as authorized by the producer.
Before formal release, replace with original Faultline recordings and remove:
  - assets/placeholder-sc2/
  - src/presentation/voice/placeholder-sc2-firebat.ts
  - tools/audio/import-placeholder-sc2-firebat.py
"""

import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASC_DIR = ROOT / "参考/sc2-casc"
CASC_TOOL = ROOT / "参考/tools/casc_tool"
OUT_DIR = ROOT / "assets/placeholder-sc2/units/firebat/voice/zh"

CLIPS = (
    ("ready-01", "firebat_ready00.ogg"),
    ("select-01", "firebat_what02.ogg"),
    ("select-02", "firebat_what03.ogg"),
    ("select-03", "firebat_what00.ogg"),
    ("select-04", "firebat_what05.ogg"),
    ("repeat-01", "firebat_pissed00.ogg"),
    ("repeat-02", "firebat_pissed03.ogg"),
    ("move-01", "firebat_yes03.ogg"),
    ("move-02", "firebat_yes04.ogg"),
    ("move-03", "firebat_yes00.ogg"),
    ("move-04", "firebat_yes06.ogg"),
    ("hold-01", "firebat_what01.ogg"),
    ("attack-01", "firebat_attack00.ogg"),
    ("attack-02", "firebat_attack04.ogg"),
    ("attack-03", "firebat_attack02.ogg"),
    ("attack-04", "firebat_attack03.ogg"),
    ("skillStart-01", "firebat_yes01.ogg"),
    ("skillStart-02", "firebat_attack01.ogg"),
    ("skillStart-03", "firebat_attack05.ogg"),
    ("skillPeak-01", "firebat_yes02.ogg"),
    ("skillExhausted-01", "firebat_help00.ogg"),
    ("skillReady-01", "firebat_what04.ogg"),
    ("death-01", "firebat_death05.wav"),
    ("death-02", "firebat_death03.wav"),
    ("burnt-01", "firebat_death01.wav"),
    ("burnt-02", "firebat_death02.wav"),
    ("exploded-01", "firebat_death04.wav"),
)

SUBPATH = Path(
    "campaigns/liberty.sc2campaign/zhtw.sc2assets/localizeddata/sounds/terranvo/campaignunits/firebat"
)


def main() -> None:
    if not CASC_DIR.is_dir() or not CASC_TOOL.is_file():
        raise SystemExit("缺少本地 参考/sc2-casc 或 参考/tools/casc_tool，无法重建临时占位语音。")
    if not shutil.which("ffmpeg"):
        raise SystemExit("缺少 ffmpeg，无法转码浏览器兼容的单声道 MP3。")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="faultline-fb-vo-") as tmp:
        subprocess.run(
            [str(CASC_TOOL), "extract", str(CASC_DIR), "*campaignunits*firebat*", tmp],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        src_dir = Path(tmp) / SUBPATH
        total_bytes = 0
        for target_stem, source_name in CLIPS:
            src = src_dir / source_name
            if not src.is_file():
                raise FileNotFoundError(f"未找到提取音频: {src}")
            dst = OUT_DIR / f"{target_stem}.mp3"
            # PLACEHOLDER_SC2: Convert Ogg Vorbis & IMA ADPCM WAV to universally supported
            # 44.1 kHz mono 64 kbps MP3, attenuated -5 dB to sit cleanly with heat.mjs.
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
                    "volume=-5dB",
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

    print(f"PLACEHOLDER_SC2 Firebat voice pack ready: {len(CLIPS)} clips, {total_bytes / 1024:.1f} KB -> {OUT_DIR}")


if __name__ == "__main__":
    main()
