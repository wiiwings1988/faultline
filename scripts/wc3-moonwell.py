"""PLACEHOLDER_WC3. Private Ashenvale kit for the night elf versus room."""
import runpy
from pathlib import Path

if __name__ == '__main__':
    build = runpy.run_path(str(Path(__file__).with_name('wc3-terrace.py')))['main']
    grove = 'doodads/ashenvale/'
    build({
        'moonwell': 'buildings/nightelf/moonwell/moonwell',
        'tree': grove+'plants/ashencanopytree/ashencanopytree0',
        'fern': grove+'plants/ashenbush0/ashenbush0',
        'sentinel': grove+'props/sentinelstatue/sentinelstatue',
        'keeper': grove+'props/keeperstatue/keeperstatue',
        'obelisk': grove+'props/ashenbrokenobilisk/ashenbrokenobilisk0',
        'rubble': grove+'structures/ashenrubble/ashenrubble0',
        'pillar': grove+'structures/ashenbrokencolumn/ashenbrokencolumn0',
        'basalt': grove+'rocks/ashenrock/ashenrock1',
    }, 'moonwell', skins={
        # ATtc in the supplied DestructableSkin data. Both live geosets
        # use these three slots and the model's own cutout material.
        'tree': (32, 'ReplaceableTextures/AshenvaleTree/AshenCanopyTree'),
    })
