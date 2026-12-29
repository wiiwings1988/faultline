"""Local PLACEHOLDER_WC3 scenery library for the versus stage only."""
import gzip
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory

source = runpy.run_path(str(Path(__file__).with_name('wc3-commanders.py')))
mdx = source['mdx']
root = 'war3.w3mod:_hd.w3mod:doodads/icecrown/'
parts = {
    **{f'glacier{i}':f'rocks/glacier/glacier{i}' for i in (0,1,3,4)},
    **{f'crystal{i}':f'terrain/clearicerock/clearicerock{i}' for i in (0,1,2)},
    'block':'rocks/iceblock/iceblock2',
}


def library(files):
    # The rest pose is static. Keep one LOD and one set of PBR maps per
    # atlas. Give each source its own mesh for instancing and individual scale.
    merged = dict(nodesByOid={},geosets=[],geosetAlpha={},textures=[],materials=[],sequences=[])
    indices = {}
    for name,relative in parts.items():
        data = source['parse_model'](files[root+relative+'.mdx'].read_bytes())
        merged.update(version=data['version'],pivots=data['pivots'][:0])
        mesh = next(g for g in data['geosets'] if g['lod']==0)
        material = data['materials'][mesh['materialId']]
        layer = material['layers'][0]
        key = tuple(data['textures'][layer['texSlots'][slot]]['path'] for slot in range(4))
        if key not in indices:
            indices[key] = len(merged['materials'])
            offset = len(merged['textures'])
            layer['texSlots'] = {slot:i+offset for slot,i in layer['texSlots'].items()}
            layer['textureId'] += offset
            merged['materials'].append(material)
            merged['textures'].extend(data['textures'])
        mesh.update(lodName=name,materialId=indices[key])
        merged['geosets'].append(mesh)
    return merged


def main():
    resolver = source['field']['PrivateResolver']()
    files = resolver.ensure_extracted([root+path+'.mdx' for path in parts.values()])
    mdx.parse_mdx = lambda _: library(files)
    mdx.build_hd_albedo_and_orm = source['surface']
    dest = source['field']['CACHE']/'commanders'
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as temp:
        glb = Path(temp)/'icecrown.glb'
        mdx.convert_mdx_to_glb(files[root+parts['glacier0']+'.mdx'], 'icecrown', glb,
                               resolver, True, None, unit_scale=1, target_lod=0,
                               include_animations=False, max_tex_size=1024)
        packed = glb.with_suffix('.gz')
        packed.write_bytes(gzip.compress(glb.read_bytes(),compresslevel=3,mtime=0))
        packed.replace(dest/'icecrown.glb.gz')


if __name__ == '__main__':
    main()
