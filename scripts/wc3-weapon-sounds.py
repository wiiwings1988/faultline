#!/usr/bin/env python3
"""PLACEHOLDER_WC3. Offline weapon & impact SFX builder for Demon Hunter dual blades and 4-race P0 attacks.

Reads the supplied local WC3 CASC index/archive read-only, extracts only the required non-music,
non-dialogue weapon SFX into .work/wc-p0-1228/audio-cache/, trims leading/trailing dead silence
with click-free micro-fades, encodes browser-decodable mono MP3 data URIs, and writes
.work/wc-p0-1228/sounds.json. Never writes to shared reference directories.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import base64
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "参考"
CASC_DIR = REF / "wc3-casc"
CASC_TOOL = REF / "tools/casc_tool"
CASC_LIST = REF / "wc3-placeholder/data/casc_all_files.txt"
READONLY_RAW_DIRS = (
    REF / "wc3-placeholder/raw",
    ROOT / ".work/wc3/raw",
)

OUT_DIR = ROOT / ".work/wc-p0-1228"
CACHE_DIR = OUT_DIR / "audio-cache"
RAW_CACHE = CACHE_DIR / "raw"
MP3_CACHE = CACHE_DIR / "mp3"
OUT_JSON = OUT_DIR / "sounds.json"

SAMPLE_RATE = 44100
MP3_BITRATE = "80k"

# Authoritative WC3 non-music, non-dialogue weapon & surface impact SFX selections.
# The two non-verbal KDH efforts are authored animation events, kept
# separate from air sweeps and the four material contacts. No dialogue.
WEAPON_SOUND_SPECS: dict[str, list[tuple[str, float]]] = {
    # (casc_lower_path, max_duration_sec)
    "edem1": [("war3.w3mod:units/nightelf/herodemonhunter/herodemonhunterattack1.flac", 0.9)],
    "edem2": [("war3.w3mod:units/nightelf/herodemonhunter/herodemonhunterattack2.flac", 0.94)],
    "acidLaunch": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilelaunch1.flac", 0.69),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilelaunch2.flac", 0.69),
    ],
    "blade1": [
        ("war3.w3mod:units/orc/heroblademaster/heroblademasterattack1.flac", 0.75),
        ("war3.w3mod:units/nightelf/herowarden/wardenattackeffort1.flac", 0.60),
    ],
    "blade2": [
        ("war3.w3mod:units/orc/heroblademaster/heroblademasterattack2.flac", 0.75),
        ("war3.w3mod:units/demon/heropitlord/heropitlordattack1.flac", 0.65),
    ],
    "axe": [
        ("war3.w3mod:units/orc/herotaurenchieftain/herotaurenchieftainattack1.flac", 0.75),
        ("war3.w3mod:units/orc/herotaurenchieftain/herotaurenchieftainattack3.flac", 0.70),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/axe/axemissilelaunch1.flac", 0.70),
    ],
    "claw": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/harpymissile/harpymissilelaunch1.flac", 0.55),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/harpymissile/harpymissilelaunch2.flac", 0.55),
    ],
    # A short mechanical release only. The heavier hit is a later event.
    "drop": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/cannontowermissile/cannontowermissilelaunch1.flac", 0.26),
    ],
    "bomb": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/mortar/mortarimpact.flac", 1.15),
        ("war3.w3mod:abilities/spells/human/fragmentationshards/fragbombs.flac", 1.10),
    ],
    "acid": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilehit1.flac", 0.90),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/chimaeraacidmissile/chimaeraalternatemissilehit2.flac", 0.90),
        ("war3.w3mod:abilities/spells/nightelf/corrosivebreath/corrosivebreathmissiletarget1.flac", 0.95),
    ],
    "lightning": [
        ("war3.w3mod:_hd.w3mod:abilities/spells/orc/lightningbolt/lightningbolt.flac", 1.20),
        ("war3.w3mod:abilities/weapons/farseermissile/farseermissile.flac", 0.95),
    ],
    "glaive": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/sentinelmissile/huntressmissilelaunch.flac", 0.70),
    ],
    "pierce": [
        ("war3.w3mod:_hd.w3mod:abilities/weapons/gryphonridermissile/gryphonridermissilelaunch1.flac", 0.80),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/gryphonridermissile/gryphonridermissilelaunch2.flac", 0.80),
        ("war3.w3mod:_hd.w3mod:abilities/weapons/gryphonridermissile/gryphonridermissilelaunch3.flac", 0.85),
    ],
    "metal": [
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicemetal1.flac", 0.85),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicemetal2.flac", 0.85),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicemetal3.flac", 0.85),
    ],
    "stone": [
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicestone1.flac", 0.95),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicestone2.flac", 0.95),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicestone3.flac", 0.95),
    ],
    "wood": [
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicewood1.flac", 0.90),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicewood2.flac", 0.90),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavyslicewood3.flac", 0.90),
    ],
    "flesh": [
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavysliceflesh1.flac", 0.85),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavysliceflesh2.flac", 0.85),
        ("war3.w3mod:_hd.w3mod:sound/units/combat/metalheavysliceflesh3.flac", 0.85),
    ],
}


def load_casc_case_map() -> dict[str, str]:
    if not CASC_LIST.is_file():
        raise FileNotFoundError(f"Missing CASC file index: {CASC_LIST}")
    by_lower: dict[str, str] = {}
    for line in CASC_LIST.read_text(errors="replace").splitlines():
        if not line or line.endswith(" [unavailable]"):
            continue
        parts = line.strip().split(None, 1)
        if len(parts) == 2:
            by_lower[parts[1].lower()] = parts[1]
    return by_lower


def ensure_private_extracted(casc_paths: list[str]) -> dict[str, Path]:
    RAW_CACHE.mkdir(parents=True, exist_ok=True)
    found: dict[str, Path] = {}
    for key in casc_paths:
        if "_locales/" in key.lower() or "music/" in key.lower() or "dialogue/" in key.lower():
            raise ValueError(f"Forbidden music/locale/dialogue path: {key}")
        for ro_dir in READONLY_RAW_DIRS:
            candidate = ro_dir / key
            if candidate.is_file():
                found[key] = candidate
                break
        else:
            cached = RAW_CACHE / key
            if cached.is_file():
                found[key] = cached

    missing = sorted(set(casc_paths) - found.keys())
    if missing:
        if not CASC_DIR.is_dir() or not CASC_TOOL.is_file():
            raise FileNotFoundError("Missing local WC3 CASC archive or casc_tool for extraction")
        with TemporaryDirectory(dir=CACHE_DIR) as temp:
            temp_dir = Path(temp)
            req = temp_dir / "requests.txt"
            req.write_text("\n".join(missing) + "\n", encoding="utf-8")
            subprocess.run(
                [str(CASC_TOOL), "batch", str(CASC_DIR), str(req), str(temp_dir)],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            for key in missing:
                extracted = temp_dir / key
                if extracted.is_file():
                    dest = RAW_CACHE / key
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    extracted.replace(dest)
                    found[key] = dest
    return found


def trim_and_encode_mp3(src_flac: Path, dst_mp3: Path, max_dur_sec: float) -> tuple[bytes, dict]:
    raw_pcm = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-i",
            str(src_flac),
            "-f",
            "f32le",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-",
        ]
    )
    samples = np.frombuffer(raw_pcm, dtype=np.float32).copy()
    if samples.size == 0:
        raise ValueError(f"Decoded empty audio from {src_flac}")

    raw_dur = samples.size / float(SAMPLE_RATE)
    peak = float(np.max(np.abs(samples)))
    if peak < 1e-4:
        raise ValueError(f"Silent audio asset rejected: {src_flac}")

    # Compute 10 ms short-time RMS envelope so isolated pre-rustles/post-clicks never
    # leave hundreds of ms of leading/trailing dead air, while preserving soft air transients.
    win = max(1, int(0.010 * SAMPLE_RATE))
    kernel = np.ones(win, dtype=np.float32) / float(win)
    rms_env = np.sqrt(np.convolve(samples * samples, kernel, mode="same"))
    max_rms = float(np.max(rms_env))
    if max_rms < 1e-5:
        raise ValueError(f"Near-silent RMS envelope rejected: {src_flac}")

    core_frames = np.where(rms_env >= max_rms * 0.14)[0]
    if core_frames.size == 0:
        raise ValueError(f"No core onset above RMS threshold in {src_flac}")

    first_core = int(core_frames[0])
    back_limit = max(0, first_core - int(0.045 * SAMPLE_RATE))
    onset_idx = first_core
    floor_rms = max(0.0025, max_rms * 0.025)
    while onset_idx > back_limit and rms_env[onset_idx] > floor_rms:
        onset_idx -= 1
    start_idx = max(0, onset_idx - int(0.004 * SAMPLE_RATE))

    # Walk forward from the final substantive energy frame (>= 6% max_rms) through natural decay.
    tail_cores = np.where(rms_env[start_idx:] >= max_rms * 0.06)[0]
    last_core = start_idx + (int(tail_cores[-1]) if tail_cores.size else int(core_frames[-1]) - start_idx)
    fwd_limit = min(samples.size - 1, last_core + int(0.45 * SAMPLE_RATE))
    tail_idx = last_core
    tail_floor = max(0.0018, max_rms * 0.012)
    while tail_idx < fwd_limit and rms_env[tail_idx] > tail_floor:
        tail_idx += 1
    post_pad = int(0.022 * SAMPLE_RATE)
    max_samples = int(round(max_dur_sec * SAMPLE_RATE))
    end_idx = min(samples.size, tail_idx + post_pad, start_idx + max_samples)
    was_capped = (start_idx + max_samples) < min(samples.size, tail_idx + post_pad)

    clip = samples[start_idx:end_idx].copy()
    if clip.size < int(0.06 * SAMPLE_RATE):
        raise ValueError(f"Trimmed clip unexpectedly short ({clip.size} samples): {src_flac}")

    # Gentle loudness alignment for quiet raw swing files without boosting noise excessively or clipping.
    clip_peak = float(np.max(np.abs(clip)))
    target_peak = 0.86
    gain = min(2.8, target_peak / clip_peak) if clip_peak < target_peak else (0.90 / clip_peak if clip_peak > 0.90 else 1.0)
    clip *= gain

    # Click-free 3 ms fade-in and smooth cosine fade-out (45 ms if capped, 14 ms otherwise).
    fade_in_n = min(int(0.003 * SAMPLE_RATE), clip.size // 4)
    if fade_in_n > 1:
        clip[:fade_in_n] *= np.linspace(0.0, 1.0, fade_in_n, dtype=np.float32)
    fade_out_sec = 0.048 if was_capped else 0.014
    fade_out_n = min(int(fade_out_sec * SAMPLE_RATE), clip.size // 3)
    if fade_out_n > 1:
        t = np.linspace(0.0, np.pi, fade_out_n, dtype=np.float32)
        clip[-fade_out_n:] *= 0.5 * (1.0 + np.cos(t))

    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    tmp_mp3 = dst_mp3.with_suffix(".tmp.mp3")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-map_metadata",
            "-1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            MP3_BITRATE,
            str(tmp_mp3),
        ],
        input=clip.astype(np.float32).tobytes(),
        check=True,
    )
    tmp_mp3.replace(dst_mp3)
    mp3_bytes = dst_mp3.read_bytes()

    # Verify browser-decodable MP3 stream integrity via round-trip decode.
    verify_pcm = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-i",
            str(dst_mp3),
            "-f",
            "f32le",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-",
        ]
    )
    v_arr = np.frombuffer(verify_pcm, dtype=np.float32)
    if v_arr.size < int(0.06 * SAMPLE_RATE) or not np.isfinite(v_arr).all() or float(np.max(np.abs(v_arr))) < 0.1:
        raise RuntimeError(f"Round-trip decode validation failed for {dst_mp3}")

    stats = {
        "rawDurMs": round(raw_dur * 1000),
        "trimLeadMs": round(start_idx * 1000 / SAMPLE_RATE),
        "outDurMs": round(clip.size * 1000 / SAMPLE_RATE),
        "mp3Bytes": len(mp3_bytes),
    }
    return mp3_bytes, stats


def build_weapon_sounds() -> dict:
    by_lower = load_casc_case_map()
    resolved_specs: dict[str, list[tuple[str, float]]] = {}
    all_casc_paths: list[str] = []

    for key, entries in WEAPON_SOUND_SPECS.items():
        group: list[tuple[str, float]] = []
        for low_path, max_dur in entries:
            exact = by_lower.get(low_path.lower())
            if exact:
                group.append((exact, max_dur))
                all_casc_paths.append(exact)
        if group:
            resolved_specs[key] = group

    extracted = ensure_private_extracted(all_casc_paths)

    sounds: dict[str, list[str]] = {}
    sources: dict[str, list[str]] = {}
    summary_rows: list[str] = []
    total_mp3_bytes = 0

    for key, entries in resolved_specs.items():
        uris: list[str] = []
        srcs: list[str] = []
        for idx, (casc_path, max_dur) in enumerate(entries, start=1):
            flac_file = extracted.get(casc_path)
            if flac_file is None or not flac_file.is_file():
                continue
            mp3_file = MP3_CACHE / f"{key}-{idx:02d}.mp3"
            mp3_bytes, st = trim_and_encode_mp3(flac_file, mp3_file, max_dur)
            uri = "data:audio/mpeg;base64," + base64.b64encode(mp3_bytes).decode("ascii")
            uris.append(uri)
            srcs.append(casc_path)
            total_mp3_bytes += st["mp3Bytes"]
            summary_rows.append(
                f"  {key}-{idx:02d}: {casc_path} "
                f"(lead -{st['trimLeadMs']}ms, {st['rawDurMs']}ms -> {st['outDurMs']}ms, {st['mp3Bytes']} B)"
            )
        if uris:
            sounds[key] = uris
            sources[key] = srcs

    payload = {
        "version": 1,
        "sounds": sounds,
        "sources": sources,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_json = OUT_JSON.with_suffix(".json.tmp")
    tmp_json.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp_json.replace(OUT_JSON)

    print(
        f"PLACEHOLDER_WC3 weapon sounds: {len(sounds)} categories, "
        f"{sum(len(v) for v in sounds.values())} clips, "
        f"raw MP3 {total_mp3_bytes / 1024:.1f} KB, JSON {OUT_JSON.stat().st_size / 1024:.1f} KB"
    )
    for row in summary_rows:
        print(row)
    return payload


if __name__ == "__main__":
    build_weapon_sounds()
