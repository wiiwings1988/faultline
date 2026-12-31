"""PLACEHOLDER_SC2. Transcode local campaign art to standalone HUD PNGs."""
from pathlib import Path
import subprocess
from io import BytesIO
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / '参考/tools'))
import m3_to_glb as adapter

DEST = ROOT / 'assets/placeholder-sc2/crosscraft/hud'
DEST.mkdir(parents=True, exist_ok=True)
adapter.CACHE_DIR = ROOT / '.work/sc-hero-media/raw'
adapter.CACHE_DIR.mkdir(parents=True, exist_ok=True)
# Portrait fallback, production tile and field status wire. Campaign Zagara
# uses ExpeditionQueenLevel2; Abathur is generated separately from his mesh.
ACTORS = {
    'marshal': ('raynormarineportrait', 'btn-hero-raynor', 'terran-marine-raynor'),
    'bastion': ('tychusportrait', 'btn-unit-terran-marinetychus', 'terran-marine-tychus'),
    'shade': ('novaportrait', 'btn-unit-terran-nova', 'terran-nova'),
    'cinder': ('arcturusportrait', 'arcturusportrait_static', 'terran-militarizedcolonisttransport'),
    'ram': ('smx1_primalzergcommandert1portrait', 'btn-hero-dehaka', 'zerg-dehaka'),
    'thorn': ('smx1_kerriganinfestedportrait', 'btn-hero-kerriganqueenofblades', 'zerg-kerrigan'),
    'matron': ('smx1_zagaraportrait', 'btn-unit-zerg-broodqueen', 'zerg-expeditionqueenlevel2'),
    'mind': ('smx1_evolutionmasterportrait', 'smx1_evolutionmasterportrait_static', None),
    'vow': ('artanisex2portrait', 'btn-hero-artanis', 'protoss-artanis'),
    'flicker': ('zeratulportrait', 'btn-unit-protoss-zeratul', 'protoss-zeratul'),
    'oracle': ('tassadarportrait', 'btn-unit-protoss-tassadar', 'protoss-tassadar'),
    'weaver': ('fenixportrait', 'btn-hero-fenix', 'protoss-fenix'),
}
# Reuse the actual action button where present. Choose a visually related
# campaign pictogram for a newly adapted, passive or co-op ability.
SKILLS = {
    'marshal': ['terran-penetratorround', 'terran-chronoriftdevice', 'terran-battlefieldawareness', 'btn-hero-hyperion'],
    'bastion': ['terran-tychustossgrenade', 'terran-weaponsfree', 'terran-haleoflead', 'btn-unit-terran-odin'],
    'shade': ['terran-snipe', 'terran-domination', 'terran-nova-permacloak', 'terran-nuclearstrike'],
    'cinder': ['btn-unit-terran-marinemercenary', 'terran-bombardmentstrike', 'terran-setrallypoint', 'terran-psidisruption'],
    'ram': ['zerg-drag', 'zerg-rapidregeneration', 'zerg-dehakacliffjump', 'zerg-dehakaspawn'],
    'thorn': ['kerrigan-leapingstrike', 'kerrigan-crushinggrip', 'kerrigan-fury', 'kerrigan-apocalypse'],
    'matron': ['kerrigan-broodlingnest', 'zerg-transfusion', 'btn-building-zerg-creeptumor', 'zerg-deeptunnel'],
    'mind': ['zerg-armoraura', 'btn-building-zerg-banelingnest', 'zerg-carrybiomass', 'btn-unit-zerg-brutalisk'],
    'vow': ['protoss-lightningdash', 'protoss-astralwind', 'protoss-forceofwill', 'protoss-resurgence'],
    'flicker': ['protoss-blink-zeratul', 'protoss-shadowblade', 'protoss-permanentlycloaked_zeratul', 'protoss-voidprison'],
    'oracle': ['protoss-psistorm', 'protoss-hallucination', 'protoss-feedback', 'spearofadun-solarlance'],
    'weaver': ['protoss-thunderouscharge', 'protoss-whirlwindfenix', 'protoss-shieldcapacitor', 'protoss-dragoonchassis'],
}
EXTRA = {
    'scx_bastion_oq': 'btn-techupgrade-terran-250mmbombardment',
    'scx_weaver_dq': 'btn-ability-protoss-phasecannon',
    'scx_weaver_dw': 'btn-ability-protoss-scattercannon',
    'scx_hyperion': 'btn-hero-hyperion',
    'scx_odin': 'btn-unit-terran-odin',
    'scx_dragoon': 'btn-unit-protoss-dragoon-void',
    'scx_brutalisk': 'btn-unit-zerg-brutalisk',
    'scx_leviathan': 'btn-unit-zerg-leviathan',
}
FORMS = dict(odin='terran-odin',dragoon='void-dragoon',brutalisk='zerg-brutalisk',
             leviathan='zerg-leviathan',hyperion='terran-battlecruiserhyperion')


def write(path, data):
    if not path.exists() or path.read_bytes() != data:
        path.write_bytes(data)


def main():
    resolver = adapter.CascAssetResolver()
    groups = dict(heroTiles=EXTRA.copy(), heroPortraits={}, heroWires={})
    for kind, button, wire in [
        ('scx_officer_corps','terran-merccompound','terran-merccompound'),
        ('scx_brood_cradle','zerg-primalhive','zerg-primaltownhall'),
        ('scx_memory_spire','protoss-obelisk','protoss-obelisk'),
    ]:
        groups['heroTiles'][kind] = 'btn-building-' + button
        groups['heroWires'][kind] = 'wireframe-' + wire
    for short, (portrait, button, wire) in ACTORS.items():
        kind = 'scx_hero_' + short
        groups['heroPortraits'][kind] = portrait + '_static'
        groups['heroTiles'][kind] = button
        groups['heroWires'][kind] = 'wireframe-' + wire if wire else None
        for slot, texture in zip('qwer', SKILLS[short], strict=True):
            groups['heroTiles'][f'scx_{short}_{slot}'] = texture if texture.startswith('btn-') else 'btn-ability-' + texture
    for form, wire in FORMS.items():
        groups['heroWires']['scx_' + form] = 'wireframe-' + wire

    assets = {key: resolver.resolve_texture_casc(key + '.dds') for group in groups.values() for key in group.values() if key}
    for key, path in assets.items():
        if not path:
            raise ValueError('Missing local texture ' + key)
    sources = resolver.ensure_extracted(list(assets.values()))
    imports, tables = {}, []
    for name, group in groups.items():
        tables.append(f'export const {name}: Readonly<Record<string, string>> = {{')
        for kind, tex in group.items():
            filename = (tex if tex else 'wire-' + kind) + '.png'
            if filename not in imports:
                imports[filename] = 'art' + str(len(imports))
                if tex:
                    with Image.open(sources[assets[tex]]) as img:
                        # DDS to PNG, preserving alpha and native framing.
                        img.thumbnail((256, 256), Image.Resampling.LANCZOS)
                        image = BytesIO()
                        img.save(image, format='PNG')
                        write(DEST / filename, image.getvalue())
            tables.append(f'  {kind}: {imports[filename]},')
        tables.append('}\n')
    subprocess.run(['node', Path(__file__).with_name('abathur-wire.mjs')], check=True, cwd=ROOT)
    lines = ['// PLACEHOLDER_SC2. Local campaign art from tools/art/sc-heroes/icons.py.']
    lines += [f"import {symbol} from '../../../assets/placeholder-sc2/crosscraft/hud/{file}'" for file, symbol in imports.items()]
    write(ROOT / 'src/presentation/hud/sc-hero-art.generated.ts', '\n'.join(lines + [''] + tables).encode())
    print('Campaign HUD textures:', len(imports), flush=True)


if __name__ == '__main__':
    main()
