"""Make Firebat audition reels offline. Usage: python3 mix.py <directory>."""

import argparse
import json
import math
import random
import subprocess
import sys
import wave
from array import array
from pathlib import Path

RATE = 48000
LINES = ("push", "vent", "heat")
PCM = ["-f", "f32le", "-ar", str(RATE), "-ac", "1"]
HELMET = (
    "highpass=f=112,equalizer=f=215:t=q:w=1:g=1.8,"
    "equalizer=f=580:t=q:w=1.1:g=-1.5,equalizer=f=2350:t=q:w=1:g=2,"
    "lowpass=f=5200,acompressor=threshold=0.11:ratio=2.5:attack=5:release=85,"
    "aecho=0.9:1:5.3|9.7:0.072|0.036"
)


def ffmpeg(*args, data=None, log="error"):
    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-loglevel", log, *args],
        input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    if proc.returncode:
        raise RuntimeError(proc.stderr.decode(errors="replace"))
    return proc


def prepare(path):
    # Keep quiet breaths and pauses inside a take. Remove only boundary silence.
    pcm = ffmpeg("-i", str(path), "-map", "0:a:0", *PCM, "pipe:1").stdout
    samples = array("f", pcm)
    edge = RATE // 100
    first = next((i for i, x in enumerate(samples) if abs(x) > .0015), None)
    if first is None:
        raise ValueError(f"Silent take: {path}")
    last = next(i for i, x in enumerate(reversed(samples)) if abs(x) > .0015)
    samples = samples[max(0, first - edge):len(samples) - max(0, last - edge)]
    fade = min(RATE // 250, len(samples) // 2)
    for i in range(fade):
        samples[i] *= i / fade
        samples[-i - 1] *= i / fade
    return samples


def level(samples, target=-19):
    # Pad only the EBU R128 measurement to cover the shortest interjections.
    # Use a constant gain on the actual take so dry vocal dynamics survive.
    meter = ffmpeg(*PCM, "-i", "pipe:0", "-af",
                   f"apad=whole_len={RATE // 2},loudnorm=print_format=json",
                   "-f", "null", "-", data=samples.tobytes(), log="info")
    log = meter.stderr.decode(errors="replace")
    stats = json.loads(log[log.rindex("{"):log.rindex("}") + 1])
    loudness, peak = float(stats["input_i"]), float(stats["input_tp"])
    if not (math.isfinite(loudness) and math.isfinite(peak)):
        raise ValueError("No measurable voice in take")
    gain = 10 ** (min(target - loudness, -2 - peak) / 20)
    return array("f", (x * gain for x in samples))


def comms(dry, system):
    filters = "highpass=f=165,lowpass=f=6700" if system else HELMET
    pcm = ffmpeg(*PCM, "-i", "pipe:0", "-af", filters, *PCM, "pipe:1",
                 data=dry.tobytes()).stdout
    wet = level(array("f", pcm), -21 if system else -19)
    if not system:
        # A brief radio contact at the opening, no ambient noise under speech.
        rng = random.Random(7)
        length = min(len(wet), round(.018 * RATE))
        for i in range(length):
            wet[i] += .024 * rng.uniform(-1, 1) * (1 - i / length) ** 3
    return wet


def pcm16(samples):
    return array("h", (max(-32768, min(32767, round(x * 32767))) for x in samples)).tobytes()


def write(path, frames):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes(frames)


def gap(seconds):
    return bytes(round(seconds * RATE) * 2)


def reel(clips, order):
    groups = []
    for line in LINES:
        responses = gap(.42).join(clips[f"{take}-{line}"] for take in order)
        if line == "heat" and "system" in clips:
            responses = clips["system"] + gap(.35) + responses
        groups.append(responses)
    return gap(.15) + gap(.85).join(groups) + gap(.25)


def main(root):
    if sys.byteorder != "little":
        raise RuntimeError("Little-endian PCM required")
    names = [f"{take}-{line}" for take in "AB" for line in LINES]
    if (root / "raw/system.wav").is_file():
        names.append("system")
    dry, helmet = {}, {}
    for name in names:
        voice = level(prepare(root / "raw" / f"{name}.wav"))
        dry[name] = pcm16(voice)
        helmet[name] = pcm16(comms(voice, name == "system"))
    for folder, clips in (("dry", dry), ("helmet", helmet)):
        for name, frames in clips.items():
            write(root / folder / f"{name}.wav", frames)
    for take in ("A", "B", "AB"):
        write(root / f"Firebat-Doubao-{take}.wav", reel(helmet, take))
    write(root / "Firebat-Doubao-Dry.wav", reel(dry, "AB"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Audition directory containing raw/")
    main(parser.parse_args().directory)
