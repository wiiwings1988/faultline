"""Compile non-visual, per-cell terrain properties for the local map reader.

No map is opened. Only the two numeric table members of each terrain family
are consulted. No terrain artwork, decoration geometry or scripts are used.
"""
from pathlib import Path
import runpy
import struct
import zlib


ROOT = Path(__file__).resolve().parents[4]
KIT = ROOT / 'experiments' / 'lost-temple-hd'
ARCHIVES = KIT / 'reference' / 'source'
OUTPUT = ROOT / 'assets' / 'environment' / 'map-logic' / '01' / 'terrain.bin'

# Use only the archive reader. Neither the asset export nor the reference
# image generation entry point in that tool is called.
read_member = runpy.run_path(str(KIT / 'tools' / 'import-assets.py'))['read_mpq']
TERRAIN = ('badlands', 'platform', 'install', 'ashworld',
           'jungle', 'desert', 'ice', 'twilight')
TILES = 1 << 15
CELLS = 16
MISSING = 255

# Only colourless terrain classes can be inferred here. Space, interior void
# and lava are deliberately not labelled as liquid water. Ice uses distinct
# low and raised basin classes, with snow traversable in place of class 5.
WATER = {0: (5,), 4: (5,), 5: (5,), 6: (9, 13), 7: (5,)}
SHORE = {0: (35,), 4: (35,), 5: (35,), 6: (29, 30), 7: (35,)}


def rows(name, suffix, fmt):
    key = 'tileset\\' + name + '.' + suffix
    for archive in ('patch_rt.mpq', 'BrooDat.mpq', 'StarDat.mpq'):
        blob = read_member(ARCHIVES / archive, key)
        if blob is not None:
            return list(struct.iter_unpack(fmt, blob))
    raise FileNotFoundError(key)


def encode(value, basin):
    # Bit 0 is authoritative for navigation, including narrow walkable
    # strips in mixed coast tiles. High ground wins if both bits are set.
    level = 2 if value & 4 else 1 if value & 2 else 0
    return (value & 0x19) | (level << 1) | (0 if value & 1 else basin)


def build():
    lookup = bytearray([MISSING]) * (len(TERRAIN) * TILES * CELLS)
    for era, name in enumerate(TERRAIN):
        groups = rows(name, 'cv5', '<26H')
        flags = rows(name, 'vf4', '<16H')
        if len(groups) * 16 > TILES:
            raise ValueError(f'{name} exceeds the tile address range')
        for group, row in enumerate(groups):
            code = row[0]
            basin = 0
            # Groups starting at 1024 use the doodad record format. Their
            # type words do not describe terrain, but physics flags do.
            if group < 1024:
                if code in WATER.get(era, ()):
                    basin = 32
                elif code in SHORE.get(era, ()):
                    basin = 64
            for variant, ref in enumerate(row[10:26]):
                if ref >= len(flags):
                    continue
                start = (era * TILES + group * 16 + variant) * CELLS
                lookup[start:start + CELLS] = bytes(encode(v, basin) for v in flags[ref])
        print(f'{era} {name} · {len(groups)} groups')
    payload = zlib.compress(lookup, level=9)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(payload)
    print(f'{OUTPUT.relative_to(ROOT)} · {len(lookup)} → {len(payload)} bytes')


if __name__ == '__main__':
    build()
