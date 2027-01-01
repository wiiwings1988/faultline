"""Conservative visibility decisions for the static M3 scenery pass."""
from functools import lru_cache
from xml.etree import ElementTree as ET

import source_io as io

GEOMETRY_VISIBLE = 0x80000000  # MAT_ v17+
UNLIT_EFFECT = 0x10 | 0x20 | 0x40 | 0x80  # unshaded, no cast, hit or receive


def image(mat, slot):
    layer = io.mesh.conv.layer_first(mat, slot + 'Layer')
    return layer.imagePath if layer and layer.imagePath else ''


def named_surface(model, mi, mat):
    """A name containing 'shadow' can identify a surface family.

    Only opt in an opaque, visible, directly referenced standard material.
    Shadow decals, unlit masks and composites do not satisfy this predicate.
    """
    if model.materialReferences[mi].materialType != 1 or mat.blendMode != 0 or mat.flags & 0x10:
        return False
    if mat.structureDescription.structureVersion < 17 or not mat.flags & GEOMETRY_VISIBLE:
        return False
    diffuse, normal = image(mat, 'diffuse'), image(mat, 'normal')
    return bool(diffuse and normal and diffuse != normal and
                any(image(mat, k) for k in ('specular', 'gloss', 'emissive')))


def light_volume(model, mi, mat):
    # A separate additive fog/light region on a lit model is not a solid
    # surface. Preserve all other regions, including the emissive lamp body.
    # Additive screens and fire also use those flags. Require the asset's
    # own explicit light-volume label before deferring the region.
    label = ''.join(c for c in mat.name.casefold() if c.isalpha())
    return (label in ('light', 'spotlight', 'lightcone', 'lightbeam', 'lightvolume')
            and mat.blendMode == 3 and mat.flags & UNLIT_EFFECT == UNLIT_EFFECT
            and model.materialReferences[mi].materialType == 1
            and bool(getattr(model, 'lights', []))
            and all(image(mat, k) for k in ('diffuse', 'emissive', 'alphaMask'))
            and not any(image(mat, k) for k in ('normal', 'specular', 'gloss'))
            and any(other.blendMode == 0 and image(other, 'normal')
                    for other in model.standardMaterials))


@lru_cache(None)
def helper_actors():
    # A helper alias alone is not an invisibility instruction. Keep only
    # actors explicitly playing Work outside the editor and unmodified heirs.
    root = io.ROOT / '参考/sc2-placeholder/raw/mods'
    records = {}
    for path in sorted(root.glob('*.sc2mod/base.sc2data/gamedata/actordata.xml')):
        for actor in ET.parse(path).iter('CActorDoodad'):
            if actor.get('id'):
                records.setdefault(actor.get('id'), []).append(actor)
    result = {}
    for name in records:
        key, seen = name, set()
        while key not in seen and len(records.get(key, [])) == 1:
            seen.add(key)
            actor = records[key][0]
            if actor.find("Aliases[@value='_EditorHelper']") is not None and any(
                    event.get('Terms') == 'ActorCreation; !IsInEditor'
                    and event.get('Send') == 'AnimPlay Work Work PlayForever'
                    for event in actor.findall('On')):
                footprint = actor.find('Footprint')
                result[name] = (key, footprint.get('value') if footprint is not None else None)
                break
            if len(actor):
                break
            key = actor.get('parent')
    return result


def hidden_helper(typ, model):
    """Confirm Work hides every otherwise-visible mesh using its M3 flags.

    In a static pass these untextured editor surfaces must not be rendered
    as opaque rectangles. Physical footprints are recorded, never modified.
    """
    if typ not in helper_actors() or not model.divisions:
        return False
    if any(image(mat, k) for mat in model.standardMaterials
           for k in ('diffuse', 'normal', 'emissive', 'emissive2')):
        return False
    hidden = set()
    for seq in model.sequenceTransformationCollections:
        if seq.name != 'Stand Work_full':
            continue
        for ident, ref in zip(seq.animIds, seq.animRefs, strict=True):
            if ref >> 16 == 11:  # SDFG boolean track
                track = seq.sdfg[ref & 0xffff]
                if len(track.keys) and not any(track.keys):
                    hidden.add(ident)
    if not hidden:
        return False
    covered = False
    for batch in model.divisions[0].objects:
        ref = model.materialReferences[batch.materialReferenceIndex]
        if ref.materialType != 1:
            return False
        mat = model.standardMaterials[ref.materialIndex]
        if mat.structureDescription.structureVersion < 17:
            return False
        if mat.flags & GEOMETRY_VISIBLE:
            # BAT_.unknown2 indexes the animated visibility bone on these helpers.
            index = batch.unknown2
            if not 0 <= index < len(model.bones) or model.bones[index].ar1.header.animId not in hidden:
                return False
            covered = True
    return covered
