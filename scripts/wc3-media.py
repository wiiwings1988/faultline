"""Developers' local-only Warcraft III portrait and enUS response indexes."""
from pathlib import Path
import base64
from collections import defaultdict
import importlib.util
import io
import json
import re
import sys
from PIL import Image

sys.dont_write_bytecode = True
model_spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(model_spec)
model_spec.loader.exec_module(models)
catalog = models.catalog
MEDIA = models.CACHE / "media.json"
CLIPS = {"ready": "ready", "what": "select", "yes": "move", "yesattack": "attack",
         "warcry": "attack", "pissed": "repeat", "death": "death"}


def sound_sets(resolver):
    sets = defaultdict(lambda: defaultdict(list))
    for path in resolver.by_lower:
        if "_teen.w3mod" in path:
            continue
        if "_locales/" in path and "_locales/enus.w3mod:" not in path:
            continue
        match = re.search(r":units/[^/]+/([^/]+)/[^/]*?(yesattack|what|yes|warcry|ready|pissed|death)\d*\.flac$", path)
        if match:
            folder, event = match.groups()
            sets[folder][CLIPS[event]].append(resolver.by_lower[path])
    return sets


def audio(units):
    resolver = models.PrivateResolver()
    sets = sound_sets(resolver)
    voices = {}
    requests = set()
    for code, u in units.items():
        if u["isStructure"]:
            continue
        asset = u["assets"]
        voice = (asset["unitSoundSet"] or "").lower()
        model = asset["modelHdMdxCasc"].split("/")[-2]
        available = sets.get(voice) or sets.get(model) or {}
        chosen = {}
        for cue, sources in available.items():
            # Prioritize dubbed Reforged takes. Non-verbal responses often only
            # exist in the language-neutral base archive.
            ordered = sorted(sources, key=lambda src: ("_hd.w3mod" not in src, "yesattack" not in src, src))
            chosen[cue] = ordered[:2]
            requests.update(chosen[cue])
        if code == "hmil":
            asset = units["hpea"]["assets"]
        if "select" not in chosen:
            for event, paths in asset["soundsEn"].items():
                if event == "attack":
                    event = "yesattack"
                if event in CLIPS and CLIPS[event] not in chosen:
                    chosen[CLIPS[event]] = [p.removeprefix("raw/") for p in paths[:2]]
                    requests.update(chosen[CLIPS[event]])
        if chosen:
            voices[catalog.kind(code)] = chosen
    if len(voices) < 60:
        raise RuntimeError("Unexpectedly incomplete WC3 unit response inventory")
    found = resolver.ensure_extracted(requests)
    if requests - found.keys():
        raise RuntimeError("Missing WC3 responses: " + str(requests - found.keys()))
    for cues in voices.values():
        for cue, clips in cues.items():
            cues[cue] = [str(found[path].relative_to(models.ROOT)) if found[path].is_relative_to(models.ROOT)
                         else "参考/wc3-placeholder/raw/" + path for path in clips]
    return voices


def portraits(units):
    icons = {}
    rows = list(units.values())
    for table in ("abilities", "items", "upgrades"):
        rows.extend(catalog.read_table(table + "_stats"))
    for row in rows:
        source = row["assets"].get("iconHd") or row["assets"].get("iconSd")
        if not source:
            continue
        png = Image.open(catalog.SOURCE.parent / source).convert("RGBA")
        png.thumbnail((88, 88), Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        png.save(encoded, format="WEBP", quality=86)
        icons[row["id"]] = "data:image/webp;base64," + base64.b64encode(encoded.getvalue()).decode()
    return icons


def main():
    models.CACHE.mkdir(exist_ok=True, parents=True)
    units = catalog.melee_units()
    voices = audio(units)
    icons = portraits(units)
    print(f"PLACEHOLDER_WC3: {len(icons)} HUD icons, {len(voices)} unit audio sets")
    temporary = MEDIA.with_suffix(".tmp")
    temporary.write_text(json.dumps(dict(icons=icons, voices=voices), separators=(",", ":")))
    temporary.replace(MEDIA)


if __name__ == "__main__":
    main()
