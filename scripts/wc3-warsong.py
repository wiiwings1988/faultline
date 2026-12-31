"""PLACEHOLDER_WC3. Private Barrens set for the orc versus room."""
import runpy
from pathlib import Path

if __name__ == '__main__':
    build = runpy.run_path(str(Path(__file__).with_name('wc3-terrace.py')))['main']
    plain = 'doodads/barrens/'
    build({
        'banner': 'doodads/lordaeronsummer/props/bannerorc/bannerorc0',
        'brazier': 'doodads/ashenvale/props/skullbrazier/skullbrazier',
        'totem': plain+'props/taurentotem/taurentotem0',
        'bones': plain+'props/barrens_bones/barrens_bones2',
        'ribs': plain+'props/barrens_bones/barrens_bones6',
        'trophy': plain+'props/barrens_bones/barrens_bones1',
        'gate': plain+'terrain/orgrimmargate_completed/orgrimmargate_completed',
        'tower': plain+'terrain/orgrimmartower_completed/orgrimmartower_completed',
        'wall': plain+'terrain/orgrimmarwallsegment_completed/orgrimmarwallsegment_completed',
        'mesa': plain+'rocks/barrens_spires/barrens_spires2',
        'butte': plain+'rocks/barrens_spires/barrens_spires3',
        'arch': plain+'structures/brockarch/brockarch',
        'rock': plain+'rocks/barrens_rocks/barrens_rocks1',
        'grass': plain+'plants/barrenstallgrass/barrenstallgrass0',
        'thorn': plain+'plants/barrensthorns/barrensthorns1',
    }, 'warsong', dye=(.72,.085,.043), size=768)
