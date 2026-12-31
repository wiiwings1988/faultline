"""Local-only WC3 command-art supplement (PLACEHOLDER_WC3).

The standard media projection reads ability Art. Researchart and Unart are
separate fields in the same installed asset record. Only encode the images
needed by the command deck; the model, wireframe and audio packs are independent.
"""
import base64
import io
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "参考/wc3-placeholder"
OUT = ROOT / ".work/wc3/command-icons.json"

# These passive spells are learned by clicking Researchart. Art names point
# to passive-button files omitted by the command-button index.
PASSIVE_LEARN = (
    "AEev", "AEah", "AEar", "AHab", "AHbh", "AHad", "ANdb", "ANca",
    "AOcr", "AOae", "AOre", "AUts", "AUau", "AUav",
)
# Use the original reverse command where supplied by our extracted material.
REVERSE = (
    "Aro1", "Aatp", "Ahrp", "Aren", "Adef", "Acpf", "Abur", "Abu2",
    "Abu3", "Astn", "Abrf", "Arav", "AEim", "ANms", "ANrg", "Amil",
    # Autocast skills with a distinct Unart. Some use the same underlying Art
    # for both commands, so the command deck still supplies its own indicator.
    "Avng", "Afzy", "ACbb", "ACsw", "Apsh", "Asps", "Ahea", "Ainf", "Aslo",
    "Ablo", "Acrs", "Afae", "Afa2", "Aweb", "Aadm", "Arpl", "Arpm",
    "Ambt", "Afak", "Arai", "Anh1", "Anh2",
)
COMMANDS = {
    "build-human": "btnhumanbuild",
    "build-elf": "btnnightelfbuild",
    "build-undead": "btnscourgebuild",
    "return-cargo": "btnreturngoods",
    "unload": "btnunload",
    "pages": "btnspellbookbls",
    "move": "btnmove",
    "stop": "btnstop",
    "hold": "btnholdposition",
    "patrol": "btnpatrol",
    "advance": "btnattack",
    "cancel": "btncancel",
    "rally-wc_human": "btnrallypoint",
    "rally-wc_orc": "btnorcrallypoint",
    "rally-wc_nightelf": "btnrallypointnightelf",
    "rally-wc_undead": "btnrallypointundead",
}


def source_icon(stem):
    for tier in ("hd", "sd"):
        source = SOURCE / f"png/icons_{tier}/{stem.lower()}.png"
        if source.is_file():
            return source
    return None


def encode(source):
    with Image.open(source) as image:
        rgba = image.convert("RGBA")
        rgba.thumbnail((88, 88), Image.Resampling.LANCZOS)
        buffer = io.BytesIO()
        rgba.save(buffer, format="WEBP", quality=86)
        return "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode()


def extract_missing(stems, temp):
    """Request just command textures, isolated from the shared raw cache."""
    index = SOURCE / "data/casc_all_files.txt"
    archive = ROOT / "参考/wc3-casc"
    tool = ROOT / "参考/tools/casc_tool"
    if not index.is_file() or not archive.is_dir() or not tool.is_file():
        return {}
    available = {line.strip().split(maxsplit=1)[-1].lower()
                 for line in index.read_text(errors="replace").splitlines() if line.strip()}
    paths = {}
    for stem in stems:
        for tier in ("_hd.w3mod:", ""):
            candidate = f"war3.w3mod:{tier}replaceabletextures/commandbuttons/{stem.lower()}.dds"
            if candidate in available:
                paths[stem] = candidate
                break
    if not paths:
        return {}
    request = temp / "command-icons.txt"
    request.write_text("\n".join(sorted(set(paths.values()))) + "\n")
    subprocess.run([tool, "batch", archive, request, temp], check=True,
                   stdout=subprocess.DEVNULL)
    return {stem: temp / path for stem, path in paths.items() if (temp / path).is_file()}


def read_skin():
    skin = SOURCE / "raw/war3.w3mod:units/abilityskin.txt"
    if not skin.is_file():
        return {}
    result = {}
    for code, body in re.findall(r"^\[(\w+)\][ \t]*\r?\n(.*?)(?=^\[|\Z)",
                                 skin.read_text(errors="replace"), re.M | re.S):
        fields = {}
        for key, path in re.findall(r"^(Researchart|Unart)=([^\r\n]+)", body, re.I | re.M):
            fields[key.lower()] = path.rsplit("\\", 1)[-1].rsplit(".", 1)[0]
        result[code] = fields
    return result


def main():
    skin = read_skin()
    requests = {code: skin.get(code, {}).get("researchart", "") for code in PASSIVE_LEARN}
    requests.update({"wc_action:reverse:" + code: skin.get(code, {}).get("unart", "")
                     for code in REVERSE})
    requests.update({"wc_action:" + key: stem for key, stem in COMMANDS.items()})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    icons = {}
    with TemporaryDirectory(dir=OUT.parent) as directory:
        extracted = extract_missing({stem for stem in requests.values() if stem and not source_icon(stem)},
                                    Path(directory))
        for key, stem in requests.items():
            source = source_icon(stem) or extracted.get(stem)
            if source:
                icons[key] = encode(source)
    temporary = OUT.with_suffix(".tmp")
    temporary.write_text(json.dumps({"version": 1, "icons": icons}, separators=(",", ":")))
    temporary.replace(OUT)
    print(f"PLACEHOLDER_WC3: {len(icons)} supplementary command icons")


if __name__ == "__main__":
    main()
