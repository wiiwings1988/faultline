"""Project the local PLACEHOLDER_WC3 and PLACEHOLDER_SC2 autocast art for the HUD."""

from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / '参考'
OUTPUT = ROOT / 'assets/hud/autocast'
SC2_SHEET = 'mods/core.sc2mod/base.sc2assets/assets/textures/protossautocast8x4.dds'
WC3_MODEL = 'war3.w3mod:ui/feedback/autocast/ui-modalbuttonon.mdx'
WC3_TEXTURE = 'war3.w3mod:_hd.w3mod:textures/herolevel-particle.dds'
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
    # Respect each frame grid's total duration despite integer container delays.
    bounds = [round(i * duration / len(frames)) for i in range(len(frames) + 1)]
    durations = [end - start for start, end in zip(bounds, bounds[1:])]
    frames[0].save(OUTPUT / name, 'WEBP', save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, lossless=True, method=6)


def starcraft(path):
    # GameButton.AutoCastImage: 8 columns, 32 frames, 1000 milliseconds.
    with Image.open(path) as source:
        sheet = source.convert('RGBA')
    width, height = sheet.size
    if width % 8 or height % 4:
        raise ValueError('Unexpected StarCraft II autocast texture dimensions')
    w, h = width // 8, height // 4
    frames = [sheet.crop((x*w, y*h, (x+1)*w, (y+1)*h)) for y in range(4) for x in range(8)]
    animation('sc2.webp', frames, 1000)


def model_chunks(model):
    if model[:4] != b'MDLX':
        raise ValueError('Expected the Warcraft III autocast MDX')
    chunks = {}
    pos = 4
    while pos < len(model):
        tag, size = struct.unpack_from('<4sI', model, pos)
        end = pos + 8 + size
        if end > len(model):
            raise ValueError('Truncated autocast MDX')
        chunks[tag] = model[pos+8:end]
        pos = end
    return chunks


def emitter_records(chunks):
    # This screen-plane effect has four unparented, linear PRE2 emitters.
    pivots = list(struct.iter_unpack('<3f', chunks[b'PIVT']))
    blob = chunks[b'PRE2']
    pos = 0
    while pos < len(blob):
        length, node_length = struct.unpack_from('<II', blob, pos)
        offset = pos + 4 + node_length
        ident, parent, flags = struct.unpack_from('<IiI', blob, pos+88)
        if parent != -1 or flags & 0x80000:
            raise ValueError('Expected detached screen-plane particles')
        transform = blob.index(b'KGTR', pos, offset) + 4
        count, method, sequence = struct.unpack_from('<IIi', blob, transform)
        if method != 1 or sequence != -1:
            raise ValueError('Expected linear PRE2 position track')
        keys = [struct.unpack_from('<I3f', blob, transform+12+16*i) for i in range(count)]
        _, variance, spread, _, life, rate, width, height = struct.unpack_from('<8f', blob, offset)
        mode, rows, cols, tail, _, split = struct.unpack_from('<4I2f', blob, offset+32)
        if (mode, rows, cols, tail) != (1, 1, 1, 2) or variance or spread or width or height:
            raise ValueError('Expected additive one-cell screen-plane particles')
        color = np.array(struct.unpack_from('<9f', blob, offset+56)).reshape(3, 3)
        alpha = np.array(tuple(blob[offset+92:offset+95])) / 255
        sizes = np.array(struct.unpack_from('<3f', blob, offset+95))
        x, y, _ = pivots[ident]
        yield {
            'times': [t for t, _, _, _ in keys],
            'xs': [x+dx for _, dx, _, _ in keys],
            'ys': [y+dy for _, _, dy, _ in keys],
            'life': life, 'rate': rate, 'stages': [0, split, 1],
            'color': color, 'alpha': alpha, 'sizes': sizes,
        }
        pos += length


def warcraft(model_path, texture_path):
    chunks = model_chunks(model_path.read_bytes())
    first, last = struct.unpack_from('<II', chunks[b'SEQS'], 80)
    duration = last - first
    # CommandButtonTemplate in commandbar.fdf is a .039 native square.
    side, button = 96, .039
    margin = button * .10
    pixels = side / (button + 2*margin)
    emitters = list(emitter_records(chunks))
    with Image.open(texture_path) as source:
        texture = source.convert('RGBA')
    sprites = {}
    frames = []
    frame_count = round(duration * .03)
    for frame in range(frame_count):
        now = frame * duration / frame_count
        light = np.zeros((side, side, 3))
        for emitter in emitters:
            lived = emitter['life'] * 1000
            interval = 1000 / emitter['rate']
            births = np.arange(0, duration, interval)
            ages = (now - births) % duration
            active = ages < lived
            births, ages = births[active], ages[active] / lived
            xs = np.interp(first + births, emitter['times'], emitter['xs'])
            ys = np.interp(first + births, emitter['times'], emitter['ys'])
            stages = emitter['stages']
            sizes = np.interp(ages, stages, emitter['sizes']) * pixels * 2
            opacity = np.interp(ages, stages, emitter['alpha'])
            rgb = np.array([np.interp(ages, stages, c) for c in emitter['color'].T]).T
            for x, y, size, alpha, color in zip(xs, ys, sizes, opacity, rgb):
                size = max(1, round(size))
                if size not in sprites:
                    rgba = np.asarray(texture.resize((size, size), Image.Resampling.LANCZOS)) / 255
                    sprites[size] = rgba[:, :, :3] * rgba[:, :, 3:4]
                # The native model travels in the XY plane. PRE2 speed is
                # normal to that plane and leaves the screen-space path intact.
                ox = round((x + margin) * pixels - size/2)
                oy = round((button - y + margin) * pixels - size/2)
                x0, y0, x1, y1 = max(ox, 0), max(oy, 0), min(ox+size, side), min(oy+size, side)
                sprite = sprites[size][y0-oy:y1-oy, x0-ox:x1-ox]
                light[y0:y1, x0:x1] += sprite * color * alpha
        light = np.minimum(light, 1)
        # Encode additive light as straight alpha for CSS plus-lighter.
        alpha = light.max(axis=2, keepdims=True)
        rgb = np.divide(light, alpha, out=np.zeros_like(light), where=alpha > 0)
        rgba = np.rint(np.concatenate([rgb, alpha], axis=2) * 255).astype(np.uint8)
        frames.append(Image.fromarray(rgba))
    animation('wc3.webp', frames, duration)


def main():
    buttons = OUTPUT / 'sc2-buttons'
    buttons.mkdir(parents=True, exist_ok=True)
    for name, stem in BUTTONS.items():
        original = REFERENCE / 'sc2-placeholder/png/textures' / (stem + '.png')
        (buttons / (name + '.png')).write_bytes(original.read_bytes())
    with TemporaryDirectory() as storage:
        folder = Path(storage)
        extract('sc2-casc', [SC2_SHEET], folder)
        extract('wc3-casc', [WC3_MODEL, WC3_TEXTURE], folder)
        starcraft(folder / SC2_SHEET)
        warcraft(folder / WC3_MODEL, folder / WC3_TEXTURE)


if __name__ == '__main__':
    main()
