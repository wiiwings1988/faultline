"""Project the local PLACEHOLDER_SC2 autocast art for the HUD."""

from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / '参考'
OUTPUT = ROOT / 'assets/hud/autocast'
SC2_SHEET = 'mods/core.sc2mod/base.sc2assets/assets/textures/protossautocast8x4.dds'
BUTTONS = {
    'medivac_heal': 'btn-ability-terran-heal-color',
    'sentinel_missile': 'btn-command-attack',
    'immortal_barrier': 'btn-ability-protoss-invulnerabilityshield',
    'sap_structure': 'btn-ability-zerg-attackstructure-color',
    'burrow_down': 'btn-ability-zerg-burrow-color',
    'burrow_up': 'btn-ability-zerg-upburrow-color',
}


def extract(archive, paths, destination):
    request = destination / (archive + '.txt')
    request.write_text('\n'.join(paths) + '\n')
    subprocess.run([REFERENCE / 'tools/casc_tool', 'batch', REFERENCE / archive,
                    request, destination], check=True)


def animation(name, frames, duration):
    bounds = [round(i * duration / len(frames)) for i in range(len(frames) + 1)]
    durations = [end - start for start, end in zip(bounds, bounds[1:])]
    frames[0].save(OUTPUT / name, 'WEBP', save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, lossless=True, method=6)


def starcraft(path):
    with Image.open(path) as source:
        sheet = source.convert('RGBA')
    width, height = sheet.size
    if width % 8 or height % 4:
        raise ValueError('Unexpected StarCraft II autocast texture dimensions')
    w, h = width // 8, height // 4
    frames = [sheet.crop((x*w, y*h, (x+1)*w, (y+1)*h)) for y in range(4) for x in range(8)]
    animation('sc2.webp', frames, 1000)


def main():
    buttons = OUTPUT / 'sc2-buttons'
    buttons.mkdir(parents=True, exist_ok=True)
    for name, stem in BUTTONS.items():
        original = REFERENCE / 'sc2-placeholder/png/textures' / (stem + '.png')
        (buttons / (name + '.png')).write_bytes(original.read_bytes())
    with TemporaryDirectory() as storage:
        folder = Path(storage)
        extract('sc2-casc', [SC2_SHEET], folder)
        starcraft(folder / SC2_SHEET)


if __name__ == '__main__':
    main()
