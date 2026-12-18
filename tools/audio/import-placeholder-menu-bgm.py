#!/usr/bin/env python3
"""
PLACEHOLDER_SC1 / PLACEHOLDER_SC2: Extract and master 5 weather-paired Main Menu
BGM tracks from local SC1/SC2 reference archives into loudness-matched (-16.5 LUFS),
loop-smoothed stereo MP3s, and emit 5 individual on-demand lazy chunks:
  - src/presentation/sc2/packs/bgm-clear.ts  (晴天 <- Terran One)
  - src/presentation/sc2/packs/bgm-rain.ts   (雷雨 <- Wings of Liberty Main Theme)
  - src/presentation/sc2/packs/bgm-snow.ts   (降雪 <- Brood War Terran Four)
  - src/presentation/sc2/packs/bgm-wind.ts   (阵风 <- Terran Three)
  - src/presentation/sc2/packs/bgm-sand.ts   (沙尘 <- Heaven's Devils / Terran SC2-01)

Each track is isolated in its own lazy chunk so initial startup JS gains 0 KB
and entering Main Menu only loads the single active weather's track.
All generated files are temporary development placeholders and must be replaced
with original music before public release.
"""
from __future__ import annotations

import os
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SC2_CASC = ROOT / "参考" / "sc2-casc"
CASC_TOOL = ROOT / "参考" / "tools" / "casc_tool"
FFMPEG = pathlib.Path("/opt/homebrew/bin/ffmpeg")

OUT_ASSET_DIR = ROOT / "assets" / "placeholder-sc2" / "bgm"
OUT_PACK_DIR = ROOT / "src" / "presentation" / "sc2" / "packs"

DURATION_SEC = 120.0
FADE_IN_SEC = 0.9
FADE_OUT_SEC = 2.8

# (weather_id, casc_mask, casc_rel_path, trim_start_sec, placeholder_tag, label)
WEATHER_TRACKS: list[tuple[str, str, str, float, str, str]] = [
    (
        "clear",
        "*assets/music/sc1_terran1.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/music/sc1_terran1.ogg",
        0.0,
        "PLACEHOLDER_SC1",
        "拓荒星穹 (Terran One)",
    ),
    (
        "rain",
        "*assets/music/battlenet_musicwithendfade.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/music/battlenet_musicwithendfade.ogg",
        0.45,
        "PLACEHOLDER_SC2",
        "雷霆战云 (Wings of Liberty)",
    ),
    (
        "snow",
        "*assets/music/sc1_terran4.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/music/sc1_terran4.ogg",
        0.0,
        "PLACEHOLDER_SC1",
        "凛冬孤军 (Brood War Terran Four)",
    ),
    (
        "wind",
        "*assets/music/sc1_terran3.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/music/sc1_terran3.ogg",
        0.0,
        "PLACEHOLDER_SC1",
        "疾风铁骑 (Terran Three)",
    ),
    (
        "sand",
        "*assets/music/terransc2-01.ogg",
        "mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-01.ogg",
        0.42,
        "PLACEHOLDER_SC2",
        "荒漠游骑 (Heaven's Devils)",
    ),
]


def main() -> None:
    OUT_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PACK_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="sc_menu_bgm_") as tmp:
        tmp_path = pathlib.Path(tmp)
        for _, mask, _, _, _, _ in WEATHER_TRACKS:
            subprocess.run(
                [str(CASC_TOOL), "extract", str(SC2_CASC), mask, str(tmp_path)],
                check=True,
                stdout=subprocess.DEVNULL,
            )

        extracted: dict[str, pathlib.Path] = {}
        for root_dir, _, files in os.walk(tmp_path):
            for fname in files:
                full = pathlib.Path(root_dir) / fname
                extracted[full.relative_to(tmp_path).as_posix().lower()] = full

        total_bytes = 0
        for weather, _, rel, trim_start, tag, label in WEATHER_TRACKS:
            src = extracted.get(rel.lower())
            if not src:
                raise FileNotFoundError(f"Missing extracted music track: {rel}")
            mp3_name = f"bgm_{weather}.mp3"
            dst_mp3 = OUT_ASSET_DIR / mp3_name
            fade_out_start = DURATION_SEC - FADE_OUT_SEC
            af_chain = (
                f"loudnorm=I=-16.5:TP=-1.5:LRA=11,"
                f"afade=t=in:st=0:d={FADE_IN_SEC:.2f},"
                f"afade=t=out:st={fade_out_start:.2f}:d={FADE_OUT_SEC:.2f}"
            )
            cmd = [
                str(FFMPEG),
                "-y",
                "-v",
                "error",
                "-ss",
                f"{trim_start:.2f}",
                "-t",
                f"{DURATION_SEC:.2f}",
                "-i",
                str(src),
                "-af",
                af_chain,
                "-ac",
                "2",
                "-ar",
                "44100",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "96k",
                str(dst_mp3),
            ]
            subprocess.run(cmd, check=True)
            size = dst_mp3.stat().st_size
            total_bytes += size

            pack_ts = OUT_PACK_DIR / f"bgm-{weather}.ts"
            pack_ts.write_text(
                f"// {tag}: Lazy Main Menu BGM chunk for '{weather}' weather — {label}\n"
                f"import track from '../../../../assets/placeholder-sc2/bgm/{mp3_name}'\n\n"
                f"export default {{ bgm: [track] }}\n",
                encoding="utf-8",
            )
            print(f"  [{weather:5s}] {label:34s} -> {size / 1024:6.1f} KB ({pack_ts.name})")

        print(f"Done: 5 individual lazy BGM packs ({total_bytes / 1024 / 1024:.2f} MB total on disk, 0 KB eager).")


if __name__ == "__main__":
    main()
