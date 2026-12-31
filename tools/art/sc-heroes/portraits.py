"""PLACEHOLDER_SC2. Offline campaign HUD models. The only inputs are the supplied local assets."""
import json
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/art/hud/portraits'))
import pack
from pack import adapter

# Camera rigs are independent resources for the two Swarm conversations.
# All material conversion goes through the same HUD packer as the melee units.
RIGS = {
    'marshal': ('raynormarineportrait', 'raynormarineportrait_requiredanims'),
    'bastion': ('tychusportrait', 'tychusportrait_requiredanims'),
    'shade': ('novaportrait', 'novaportrait_requiredanims'),
    'cinder': ('arcturusportrait', 'arcturusportrait_requiredanims'),
    'ram': ('smx1_primalzergcommandert1_requiredanims_portrait', None),
    'thorn': ('kerriganportrait', None),
    'matron': ('smx1_zagara', None, 'smx1_zagara_background_portrait'),
    'mind': ('smx1_evolutionmaster', 'smx1_evolutionmaster_requiredanims_portrait',
             'smx1_evolutionmaster_background_portrait'),
    'vow': ('smx2_artanis_t1', 'smx2_artanis_t1_requiredanims'),
    'flicker': ('zeratulportrait', 'zeratulportrait_requiredanims'),
    'oracle': ('tassadarportrait', None),
    'weaver': ('smx2_fenix', 'smx2_fenix_requiredanims'),
}
DEST = ROOT / 'assets/placeholder-sc2/crosscraft/radio'
adapter.CACHE_DIR = ROOT / '.work/sc-hero-media/raw'
adapter.CACHE_DIR.mkdir(parents=True, exist_ok=True)
DEST.mkdir(parents=True, exist_ok=True)


def camera_from_background(doc, scene):
    # In the campaign a camera-only actor and a second character actor share
    # model space. Import the camera joint without importing background planes.
    cam = scene.cameras[0]
    b = scene.bones[cam.boneIndex]
    if b.parent != -1:
        raise ValueError('Expected the campaign portrait camera in model space')
    root = doc['nodes'][0]
    joint = len(doc['nodes'])
    root.setdefault('children', []).append(joint)
    doc['nodes'].append(dict(name='HeroPort', translation=adapter.convert_vec3_m3_to_gltf(b.location.initValue),
                             rotation=adapter.convert_quat_m3_to_gltf(b.rotation.initValue),
                             scale=adapter.convert_scale_m3_to_gltf(b.scale.initValue)))
    # append_camera addresses the joint by M3 slot. Bind the detached camera
    # only for this lookup. The skin remains exclusively the character's.
    skin = doc['skins'][0]
    saved = skin['joints']
    skin['joints'] = [joint] * (cam.boneIndex + 1)
    pack.append_camera(doc, scene)
    skin['joints'] = saved


def build(key, files, resolver):
    path, motion, *scene = files
    model = adapter.m3.loadModel(str(path))
    name = 'scx_hero_' + key
    target = adapter.CACHE_DIR / (name + '.glb')
    adapter.convert_m3_file_to_glb(path, name, target, resolver, None, exposure=1.12,
                                   m3a_path=motion, anim_filter={'portrait', 'stand', 'talk'}, max_tex_size=512)
    raw = target.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    if scene:
        camera_from_background(doc, adapter.m3.loadModel(str(scene[0])))
    else:
        pack.append_camera(doc, model)
    # Campaign rigs distinguish portrait poses from full-body idle cycles.
    clips = doc.get('animations', [])
    selected = []
    for pose in ('Stand', 'Talk'):
        matches = [a for a in clips if re.fullmatch('Portrait ' + pose + r'( \d+)?', a['name'], re.I)]
        if not matches:
            matches = [a for a in clips if re.fullmatch(pose + r'( \d+)?', a['name'], re.I)]
        if not matches and pose == 'Talk':
            matches = [a for a in clips if a['name'].startswith(('Talk ', 'Stand Talk'))]
        for idx, clip in enumerate(matches[:2]):
            clip['name'] = pose + (' 01' if idx else '')
            selected.append(clip)
    if not selected or selected[0]['name'] != 'Stand':
        raise ValueError(f'{name} needs a portrait idle pose')
    doc['animations'] = selected
    data = pack.compact(doc, memoryview(raw)[28 + size:], name, model, resolver)
    pack.write(DEST / (name + '.glb'), data)
    script = (f'// PLACEHOLDER_SC2: {name} campaign HUD\n'
              f"import bytes from '../../../../assets/placeholder-sc2/crosscraft/radio/{name}.glb'\n"
              'export default bytes\n')
    pack.write(pack.PACKS / f'radio-{name}.ts', script.encode())
    print(name, len(data), [a['name'] for a in selected], flush=True)


def main():
    for field in adapter.m3.structures['VOL_'].getVersion(0).fields:
        if field.name in ('unknown2', 'unknown3'):
            field.expectedValue = None
    resolver = adapter.CascAssetResolver()
    wanted = sys.argv[1:] or list(RIGS)
    def asset(stem):
        if not stem:
            return None
        name = stem + ('.m3a' if stem.endswith(('requiredanims', 'portraitanims'))
                       or stem == 'smx1_evolutionmaster_requiredanims_portrait' else '.m3')
        return next(p for p in resolver.by_filename[name] if '/portraits/' in p or '/storymodecharacters/' in p)
    paths = {k: [asset(s) for s in RIGS[k]] for k in wanted}
    sources = resolver.ensure_extracted([p for series in paths.values() for p in series if p])
    textures = set()
    for series in paths.values():
        model = adapter.m3.loadModel(str(sources[series[0]]))
        for mat in model.standardMaterials:
            for field in ('diffuseLayer', 'normalLayer', 'specularLayer', 'emissiveLayer', 'emissive2Layer', 'alphaMaskLayer'):
                layer = adapter.layer_first(mat, field)
                if layer:
                    path = resolver.resolve_texture_casc(layer.imagePath)
                    if path:
                        textures.add(path)
    resolver.ensure_extracted(sorted(textures))
    for key, series in paths.items():
        build(key, [sources[p] if p else None for p in series], resolver)


if __name__ == '__main__':
    main()
