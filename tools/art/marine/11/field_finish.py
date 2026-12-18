"""Human industrial finishes for the two Marine 11 field LODs.

The sculpt carries an sRGB pigment and a scalar relief/occlusion term baked
together in linear COLOR_0. Separate those while part names still exist.
Do this *after* simplification so no paint decision can change topology.
"""
import numpy as np
from finish11 import coats, linear, srgb

# Official in-match Firebat 07 inputs (docs/units/Human-Materials.md).
# sRGB, metalness, roughness, tangent normal strength.
surfaces={
    'team':  ('ffffff',.43,.470,.92),
    'cast':  ('948f87',.952,.468,1.25),
    'tile':  ('555965',.83,.494,.75),
    'dark':  ('545961',.86,.448,.77),
    'steel': ('b2a99a',.93,.401,.52),
    'edge':  ('d4d5d3',.951,.325,.46),
    'bronze':('b08053',.84,.431,.66),
    'black': ('272b30',.47,.690,.32),
    'recess':('1a1b20',.38,.730,.46),
}
weapon={'Stock','Shroud','Receiver','Magazine','Sight','Muzzle'}
hard_shell={'Corselet','Abdomen','M11_Pelvis','M11_Belt','ThermalPack','Gorget','Visor'}


def surface_name(part,mat):
    if mat=='blue': return 'team'
    if mat=='navy': return 'tile'
    if mat=='bore': return 'recess'
    if mat=='bright': return 'edge'
    if mat=='brass': return 'bronze'
    if mat=='steel': return 'steel'
    if mat=='iron':
        # Retain a dark receiver under a brighter steel barrel jacket.
        if part in weapon: return 'dark' if part in ('Stock','Receiver','Sight') else 'tile'
        return 'cast'
    if mat=='black':
        return 'dark' if part in hard_shell else 'black'
    # Preserve the optical coating, ivory inserts and flexible seals.
    return None


def field_finish(part,mat,color):
    key=surface_name(part,mat)
    if key is None:
        return color,coats[mat][1:]
    base,*params=surfaces[key]
    target=np.frombuffer(bytes.fromhex(base),np.uint8)/255.
    old=np.full(3,.688) if mat=='blue' else srgb(mat)
    encoded=np.where(color<=.0031308,color*12.92,1.055*color**(1/2.4)-.055)
    # Recover the original scalar in the same domain as finish11.pigment.
    # Apply it in linear space like the Firebat's vertex accessibility. The
    # darker recesses keep their AO, without baking a second gamma curve.
    relief=(encoded@old)/(old@old)
    if key=='team':
        light=np.clip(relief,0,1)**.82
    elif key in ('black','recess'):
        light=np.clip(relief,0,1.1)**1.8
    else:
        light=np.clip(relief,0,1.16)**1.12
    return np.clip(light[:,None]*linear(target),0,1),params
