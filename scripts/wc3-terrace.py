"""PLACEHOLDER_WC3. Shared static LOD0 kit builder and the Alliance harbour catalogue."""
import gzip
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

source = runpy.run_path(str(Path(__file__).with_name('wc3-commanders.py')))
mdx = source['mdx']
webp = runpy.run_path(str(Path(__file__).with_name('wc3-portraits.py')))['PortraitBuilder']
root = 'war3.w3mod:_hd.w3mod:'
parts = {
    'gateway':'doodads/cityscape/structures/archway1/archway1',
    'column':'doodads/cityscape/structures/city_columnsingle/city_columnsingle',
    'wall':'doodads/cityscape/structures/citylowwall0/citylowwall0',
    'banner':'doodads/cityscape/props/banner_long/banner_long',
    'lamp':'doodads/cityscape/props/crystallamp/crystallamp',
    'tower':'doodads/dalaran/structures/dalaranenclavespire/dalaranenclavespire',
    'villa':'doodads/dalaran/structures/dalaranenclavehouse/dalaranenclavehouse',
    'keep':'doodads/dalaran/structures/dalaranenclavemainstructure/dalaranenclavemainstructure',
    'city':'doodads/dalaran/structures/dalaranbuildinga/dalaranbuildinga',
    'port':'buildings/human/humanshipyard/humanshipyard',
    'ship':'units/creeps/humanbattleship/humanbattleship',
}


def library(files, parts, skins):
    combined = dict(nodesByOid={},geosets=[],geosetAlpha={},textures=[],materials=[],sequences=[])
    for name,path in parts.items():
        model = source['parse_model'](files[root+path+'.mdx'].read_bytes())
        if name in skins:
            # The MDX stores a replaceable ID instead of filenames. Bind
            # the skin before remapping the texture slots into the kit.
            tex_id, prefix = skins[name]
            for layer, suffix in enumerate(('diffuse', 'normal', 'orm')):
                slot = model['textures'][layer]
                if slot['replaceableId'] != tex_id:
                    raise ValueError(f'Unexpected {name} texture slot {layer}')
                slot['path'] = f'{prefix}_{suffix}.dds'
        combined.update(version=model['version'],pivots=model['pivots'][:0])
        offset = len(combined['textures'])
        combined['textures'].extend(model['textures'])
        # Keep hull, rigging, sails and cutouts in their common bind space.
        # Ruin and death layers are mutually exclusive with the intact ship.
        stand = next((seq['startMs'] for seq in model['sequences']
                      if seq['name'].lower().startswith('stand')),0)
        materials = {}
        for i,mesh in enumerate(model['geosets']):
            if mesh['lod'] != 0:
                continue
            alpha = model['geosetAlpha'].get(i,(1,None))
            if mdx.eval_step_alpha_at(*alpha,stand)<.01:
                continue
            slot = mesh['materialId']
            if slot not in materials:
                material = model['materials'][slot]
                for layer in material['layers']:
                    layer['texSlots'] = {k:v+offset for k,v in layer['texSlots'].items()}
                    layer['textureId'] += offset
                materials[slot] = len(combined['materials'])
                combined['materials'].append(material)
            mesh.update(lodName=name,materialId=materials[slot])
            if name=='gateway':
                # Lengthen only the stone shafts; the carved arch, capital
                # and base keep their proportions under the shared lens.
                z = mesh['vertices'][:,2]
                z += 232*np.clip((z-88)/142,0,1)
            combined['geosets'].append(mesh)
    return combined


def main(parts=parts, name="terrace", skins=None, dye=(.13,.32,.78), size=1024):
    resolver = source['field']['PrivateResolver']()
    files = resolver.ensure_extracted([root+path+'.mdx' for path in parts.values()])
    mdx.parse_mdx = lambda _: library(files,parts,skins or {})
    mdx.build_hd_albedo_and_orm = source['surface']
    mdx.GlbBuilder = webp
    dest = source['field']['CACHE']/'commanders'
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as temp:
        glb=Path(temp)/(name+'.glb')
        mdx.convert_mdx_to_glb(files[root+next(iter(parts.values()))+'.mdx'],name,glb,
                               resolver,True,np.array(dye,dtype=np.float32),
                               unit_scale=1,target_lod=0,include_animations=False,max_tex_size=size)
        packed=glb.with_suffix('.gz')
        packed.write_bytes(gzip.compress(glb.read_bytes(),compresslevel=3,mtime=0))
        packed.replace(dest/(name+'.glb.gz'))


if __name__=='__main__':
    main()
