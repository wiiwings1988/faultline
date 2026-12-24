"""PLACEHOLDER_SC2. Field PBR bake on the two portrait-specific UV layouts."""
from io import BytesIO
from pathlib import Path
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'sc2'))
import upgrade_pbr_materials as field
import m3_to_glb as adapter

SURFACES = {'hydraliskportrait': ('zerg', 'BodyTeeth'), 'zealotportrait': ('protoss', '24 - Default')}


def team_mask(race, color):
    # Neither facial atlas has a native team layer. Use only the dorsal
    # scutes or the existing lapis inlays, never the mouth or the face.
    red, green, blue = np.asarray(color, dtype=np.float32).transpose(2, 0, 1) / 255.
    u, v = np.meshgrid(np.linspace(0, 1, color.width), np.linspace(0, 1, color.height))
    def ramp(x, a, b):
        t = np.clip((x-a)/(b-a), 0., 1.)
        return t*t*(3.-2.*t)
    if race == 'protoss':
        inlay = ramp(blue - red, .105, .24) * ramp(blue - green, .035, .13)
        return inlay * (1.-ramp(blue,.77,.99))
    # Folded symmetrical crown, tapering towards the lower jaw.
    strip = np.interp(v,[0,.09,.21,.30,.40,.46],[.018,.035,.067,.049,.019,.0])
    edge = ramp(strip-u,-.005,.009) * (1.-ramp(v,.335,.439))
    return edge * (.42+.49*ramp(red,.19,.54))


def encode(image, jpeg=False):
    out = BytesIO()
    if jpeg:
        image.convert('RGB').save(out, format='JPEG', quality=96, subsampling=0)
    else:
        image.save(out, format='PNG')
    return out.getvalue()


def apply(key, model, doc, data, resolver):
    race, name = SURFACES[key]
    mat = next(m for m in doc['materials'] if m['name'] == name)
    m3 = next(m for m in model.standardMaterials if m.name == name)
    pbr = mat['pbrMetallicRoughness']
    def source(attr):
        layer = adapter.layer_first(m3, attr)
        if layer.uvSource != 0:
            raise ValueError('Expected UV0 for ' + attr)
        return adapter.CACHE_DIR / resolver.resolve_texture_casc(layer.imagePath), layer.colorChannelSetting
    diffuse, _ = source('diffuseLayer')
    normal, _ = source('normalLayer')
    spec, channel = source('specularLayer')
    spec_mult = float(m3.specMult or 1.)
    # The hydralisk stores its specular mask in diffuse A. Feed plain RGB
    # into the field albedo path to keep it from interpreting A as team dye.
    color = Image.open(diffuse).convert('RGB')
    albedo = adapter.CACHE_DIR / (key + '-color.png')
    color.save(albedo)
    base, orm, wet = field.build_coupled_base_and_mr(
        albedo, None, spec, normal, 0, 0, channel, spec_mult, m3.specularity, 0, 0, race, mat_name=name)
    highlight, tint, strength = field.build_specular_color_rgba_png(
        spec, channel, spec_mult, race, bio_wet_mask=wet,
        evio_mask_path=spec if race == 'protoss' else None)
    materials = Image.open(BytesIO(orm)).convert('RGBA')
    mask = Image.fromarray(np.rint(team_mask(race,color)*255.).astype('uint8'))
    # Keep the ORM channels intact even when browser decoders premultiply.
    materials.putalpha(mask.resize(materials.size, Image.Resampling.BOX).point(lambda v:255-v//2))
    def image(ref):
        return doc['images'][doc['textures'][ref['index']]['source']]
    def replace(ref, block, mime):
        slot = image(ref)
        slot['mimeType'] = mime
        view = doc['bufferViews'][slot['bufferView']]
        view.update(byteOffset=len(data), byteLength=len(block))
        data.extend(block)
        data.extend(bytes(-len(data)%4))
    base_ref = pbr['baseColorTexture']
    mr_ref = pbr['metallicRoughnessTexture']
    replace(base_ref, encode(Image.open(BytesIO(base[0])), True), 'image/jpeg')
    replace(mr_ref, encode(materials), 'image/png')
    replace(mat['normalTexture'], encode(Image.open(BytesIO(field.build_pbr_normal_png(normal))), True), 'image/jpeg')
    mat['occlusionTexture'] = {**mr_ref, 'strength': .85}
    pbr.update(roughnessFactor=1., metallicFactor=1.)
    mat['normalTexture']['scale'] = 1.28 if race == 'zerg' else 1.08
    if mat.get('emissiveTexture'):
        emissive, _ = source('emissiveLayer')
        replace(mat['emissiveTexture'], encode(Image.open(emissive).convert('RGB')), 'image/png')
    index = len(doc['textures'])
    doc['textures'].append(dict(sampler=0, source=len(doc['images'])))
    doc['images'].append(dict(name=key+'_specular', bufferView=len(doc['bufferViews'])))
    doc['bufferViews'].append({'buffer':0})
    replace({'index':index}, highlight,'image/png')
    doc.setdefault('extensionsUsed',[]).append('KHR_materials_specular')
    mat.setdefault('extensions',{})['KHR_materials_specular'] = {
        'specularFactor':strength,'specularColorFactor':tint,'specularColorTexture':{'index':index}}
    mat.setdefault('extras',{})['radioSurface'] = race
    count = field._inject_m3_vertex_tangents(model,doc,data,doc['bufferViews'])
    if count != len(doc['meshes'][0]['primitives']):
        raise ValueError('Incomplete tangent basis in '+key)
