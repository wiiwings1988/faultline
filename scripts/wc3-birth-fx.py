"""PLACEHOLDER_WC3. Read the supplied birth emitter tracks and texture bindings.

PKB files are used only as a manifest of the original texture paths. The
renderer reproduces the billboards itself and never loads the effect programs.
"""
import base64
import json
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / '.work/wc3/birth-fx'
HD = 'war3.w3mod:_hd.w3mod:'
BUILDINGS = HD + 'buildings/undead/'
MODELS = {
    'base': 'ubirth/ubirth', 'unpl': 'necropolis/necropolisbirth',
    'unp1': 'necropolis/hallsofthedeadbirth', 'unp2': 'necropolis/blackcitadelbirth',
    'hall': 'necropolis/necropolis', 'tower': 'ziggurat/ziggurat', 'mine': 'hauntedmine/hauntedmine',
}
# Atlas positions in 96px tiles. Keep the 8x8 arrays intact at 24px per frame.
SHEETS = {
    'liquid': ('flipbooks/fb_liquid_bw_8x8', 0, 0, 8, 8),
    'mist': ('flipbooks/fb_smokeblur_bw_8x8', 2, 0, 8, 8),
    'whisp': ('flipbooks/fb_whisp_bw_8x8', 4, 0, 8, 8),
    'flame': ('flipbooks/fb_whisp_fireundead_8x8', 0, 2, 8, 8),
    'spark': ('flare/flareamber_bw_4x2', 2, 2, 4, 2),
    'spike': ('gradient/spikebeam_green', 4, 2, 1, 1),
    'beam': ('gradient/softbeam_green', 5, 2, 1, 1),
    'ray': ('gradient/softbeam_bw', 2, 3, 1, 1),
    'spiral': ('swirl/tornado2b_green', 3, 3, 1, 1),
    'wave': ('shockwave/cleanwavesoft01_bw', 4, 3, 1, 1),
    'ring': ('flare/flarering_green', 5, 3, 1, 1),
    'green': ('flare/flaresimple_green', 0, 4, 1, 1),
    'point': ('flare/flaresimple01_bw', 1, 4, 1, 1),
    'glow': ('flare/flaresimple02_bw', 2, 4, 1, 1),
    'halo': ('flare/flaresimple_bw', 3, 4, 1, 1),
}


def extract(folder, paths):
    manifest = folder / 'files.txt'
    manifest.write_text('\n'.join(sorted(set(paths))) + '\n')
    subprocess.run([ROOT/'参考/tools/casc_tool', 'batch', ROOT/'参考/wc3-casc', manifest, folder],
                   check=True, stdout=subprocess.DEVNULL)


def model(path):
    blob = path.read_bytes()
    if blob[:4] != b'MDLX':
        raise ValueError(f'Invalid MDX {path}')
    chunks = {}
    offset = 4
    while offset < len(blob):
        tag, size = struct.unpack_from('<4sI', blob, offset)
        offset += 8
        chunks[tag] = blob[offset:offset+size]
        offset += size
    return chunks


def nodes(chunks, tag=b'CORN'):
    blob = chunks[tag]
    offset = 0
    start = 8 if tag == b'CORN' else 4
    records = {}
    while offset < len(blob):
        size, = struct.unpack_from('<I', blob, offset)
        if size < 96 or offset + size > len(blob):
            raise ValueError(f'Invalid {tag} record')
        record = blob[offset:offset+size]
        name = record[start:start+80].split(b'\0')[0].decode()
        records[name] = record
        offset += size + (8 if tag == b'BONE' else 0)
    return records


def keys(record, tag, channels=1, component=0, scale=1):
    """The field consumes scalar tracks in native clip milliseconds."""
    i = record.index(tag)
    count, mode, sequence = struct.unpack_from('<IIi', record, i+4)
    if mode not in (0, 1) or sequence != -1:
        raise ValueError(f'Unexpected interpolation for {tag}')
    out = []
    for n in range(count):
        offset = i + 16 + n * (channels + 1) * 4
        frame, = struct.unpack_from('<I', record, offset)
        value, = struct.unpack_from('<f', record, offset + (1 + component) * 4)
        out.extend([frame, round(value * scale, 6)])
    return out


def pivot(chunks, node, start=8):
    index, = struct.unpack_from('<I', node, start+80)
    x, y, z = struct.unpack_from('<3f', chunks[b'PIVT'], index*12)
    return [round(v*.375, 5) for v in (y, z, x)]


def graph(node):
    size, = struct.unpack_from('<I', node, 4)
    offset = 4 + size + 32
    path = node[offset:offset+260].split(b'\0')[0].decode().lower()
    return HD + path.removesuffix('.pkfx') + '.pkb'


def portal(chunks, emitters):
    bones = nodes(chunks, b'BONE')
    return dict(center=pivot(chunks, bones['vfx_PortalDarkBase_bind_jnt'], 4),
                lift=keys(bones['buildup_root_bind_jnt'], b'KGTR', 3, 2, .375),
                ring=keys(emitters['PortalLoop_UBirth'], b'KPPE'),
                column=keys(emitters['PillarOfLight_UBirth'], b'KPPE'),
                second=keys(emitters['SecondPillar_UBirth'], b'KPPE'))


def upgrades(chunks, emitters, hall_origin):
    points = []
    for suffix in ('', '1', '2'):
        emitter = emitters['Necropolis_Splash' + suffix]
        points.append(pivot(chunks, emitter))
    top = emitters['Necropolis_Tower']
    sources = [hall_origin]
    if 'Necropolis_Upgrade' in emitters:
        sources.append(pivot(chunks, emitters['Necropolis_Upgrade']))
    return dict(top=pivot(chunks, top), lift=keys(top, b'KGTR', 3, 2, .375),
                splashes=points, fires=sources)


def birth_alpha(chunks, material_id):
    offset = 0
    for _ in range(material_id):
        offset += struct.unpack_from('<I', chunks[b'MTLS'], offset)[0]
    size, = struct.unpack_from('<I', chunks[b'MTLS'], offset)
    alpha = keys(chunks[b'MTLS'][offset:offset+size], b'KMTA')
    return alpha[:alpha[::2].index(60000)*2+2]


def mine_glow(chunks, emitter):
    # The mine's root and BirthLink are at the origin. The two ancestors of
    # HauntedMine_Glow hold constant translation keys throughout Birth.
    point = pivot(chunks, emitter)
    bones = nodes(chunks, b'BONE')
    for name in ('base_bind_jnt', 'crystal_bind_jnt'):
        for i, channel in enumerate((1, 2, 0)):
            point[i] += keys(bones[name], b'KGTR', 3, channel, .375)[1]
    return dict(point=point, alpha=birth_alpha(chunks, 4))


def atlas(folder, graphs):
    # Fixed-size RGBA bytes let the prewarm path upload everything at once,
    # without creating ImageBitmap promises on the first construction frame.
    tile = 96
    atlas = Image.new('RGBA', (6*tile, 5*tile))
    pages = {}
    manifest = b'\n'.join((folder/g).read_bytes().lower() for g in graphs)
    for name, (path, x, y, cols, rows) in SHEETS.items():
        if ('_hd.w3mod/textures/fx/' + path + '.tif').encode() not in manifest:
            raise ValueError(f'Missing birth texture reference {path}')
        w = (2 if cols > 1 else 1) * tile
        h = (2 if rows == 8 else 1) * tile
        with Image.open(folder/(HD + 'textures/fx/' + path + '.dds')) as image:
            page = image.convert('RGBA').resize((w, h), Image.Resampling.LANCZOS)
        atlas.paste(page, (x*tile, y*tile))
        pages[name] = [x*tile, y*tile, w//cols, h//rows, cols, rows]
    return dict(width=atlas.width, height=atlas.height, pages=pages,
                rgba=base64.b64encode(atlas.tobytes()).decode())


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUTPUT) as tmp:
        folder = Path(tmp)
        files = {k: BUILDINGS + value + '.mdx' for k, value in MODELS.items()}
        extract(folder, files.values())
        chunks = {k: model(folder/path) for k, path in files.items()}
        emitters = {k: nodes(data) for k, data in chunks.items()}
        graphs = {graph(node) for code in ('base', 'unpl', 'unp1', 'unp2')
                  for node in emitters[code].values()}
        main_fx = emitters['hall']['Necropolis_Upgrade']
        graphs.add(graph(main_fx))
        mine_fx = emitters['mine']['HauntedMine_Glow']
        graphs.add(graph(mine_fx))
        extract(folder, [*graphs, *(HD + 'textures/fx/'+s[0]+'.dds' for s in SHEETS.values())])
        result = atlas(folder, graphs)
        for key in ('base', 'unpl'):
            result[key] = portal(chunks[key], emitters[key])
        for key in ('unp1', 'unp2'):
            result[key] = upgrades(chunks[key], emitters[key], pivot(chunks['hall'], main_fx))
        # The ziggurat Birth Upgrade clips deliberately do not use the
        # Stand/Attack magic or the initial construction portal.
        seq = chunks['tower'][b'SEQS']
        for i in range(0, len(seq), 132):
            if not seq[i:i+80].startswith(b'Birth Upgrade'):
                continue
            start, end = struct.unpack_from('<II', seq, i+80)
            for node in emitters['tower'].values():
                values = keys(node, b'KPPV')
                if any(v for ms, v in zip(values[::2], values[1::2]) if start <= ms <= end):
                    raise ValueError('Ziggurat upgrade effect binding changed')
        # The main body's water mesh appears only in the last seconds.
        result['unpl']['splash'] = pivot(chunks['hall'], emitters['hall']['Necropolis_Splash'])
        result['unpl']['water'] = birth_alpha(chunks['hall'], 2)
        result['mine'] = mine_glow(chunks['mine'], mine_fx)
        output = folder / 'index.json'
        output.write_text(json.dumps(result, separators=(',', ':'), allow_nan=False))
        output.replace(OUTPUT/'index.json')
        print(f'PLACEHOLDER_WC3 · undead construction · {len(graphs)} effect references, {len(SHEETS)} textures')


if __name__ == '__main__':
    main()
