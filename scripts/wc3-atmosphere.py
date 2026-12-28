"""PLACEHOLDER_WC3. Local ambient texture pages, including the torch
and bubble sheets referenced by the user-provided HD emitter packages."""
import base64
import json
import io
from pathlib import Path
import runpy
from PIL import Image

tools = runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
root = tools['CACHE']
sheets = {
    'flame': ('fx/flipbooks/fb_whisp_fire_8x8', 8, 8),
    'smoke': ('fx/flipbooks/fb_smokeblur_bw_8x8', 8, 8),
    'ember': ('fx/flare/flareamber_bw_4x2', 4, 2),
    'glow': ('fx/flare/flaresimple02_bw', 1, 1),
    'bubble': ('fx/flipbooks/fb_bubble_bw_2x2', 2, 2),
    'ring': ('fx/shockwave/energyringblur_bw', 1, 1),
    'mist': ('cloudsingle', 1, 1),
    'spray': ('fx/smoke/smoke_wispy_soft_2x2', 2, 2)
}
keys = ['war3.w3mod:_hd.w3mod:textures/' + line[0] + '.dds' for line in sheets.values()]
files = tools['PrivateResolver']().ensure_extracted(keys)
size = 512
atlas = Image.new('RGBA', (4*size, 2*size))
pages = {}
for i, (name, (_, columns, rows)) in enumerate(sheets.items()):
    with Image.open(files[keys[i]]) as source:
        sprite = source.convert('RGBA')
    if name == 'bubble':
        alpha = sprite.convert('L')
        sprite = Image.new('RGBA', sprite.size, 'white')
        sprite.putalpha(alpha)
    atlas.paste(sprite.resize((size, size), Image.Resampling.LANCZOS), (i%4*size, i//4*size))
    pages[name] = [i, columns, rows]
buf = io.BytesIO()
atlas.save(buf, format='WEBP', quality=92)
payload = dict(pages=pages, url='data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode())
work = root/'atmosphere.tmp'
work.write_text(json.dumps(payload))
work.replace(root/'atmosphere.json')

