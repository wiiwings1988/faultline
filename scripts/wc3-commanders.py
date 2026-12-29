"""PLACEHOLDER_WC3. Private, close-up idle rigs for the four versus rooms."""
import gzip
import io
import runpy
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

field = runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
mdx = field['mdx']
parse_model = mdx.parse_mdx
pack_surface = mdx.build_hd_albedo_and_orm


def stand_only(raw):
    model = parse_model(raw)
    # Retain Stand 1 for the converter's default visibility, plus the upright
    # cinematic stance where available. Both use the model's original bones.
    model['sequences'] = [s for s in model['sequences']
                          if s['name'].lower() in ('stand 1', 'cinematic standard one')]
    if not model['sequences']:
        raise ValueError('Missing Stand 1 in commander rig')
    return model


def neckline(mesh):
    # The Hjai torso and the gold lip share main_geo but occupy separate
    # UV islands. Keep that distinction through the two refinement passes.
    x, y, z = mesh['vertices'].T
    u, v = mesh['uvs'].T
    return ((v > .78) & (u > .42) & (u < .85) & (x > 1) &
            (abs(y) < 9.2) & (z > 74) & (z < 85.6))


def refine_neckline(mesh):
    # Only split edges with BOTH ends in the patch. An adjoining triangle
    # then has either one split edge or all three, with no hanging vertices.
    patch = neckline(mesh)
    faces = mesh['indices'].reshape(-1, 3)
    count = patch[faces].sum(axis=1)
    if not np.any(count >= 2):
        return
    splits = {}
    def midpoint(a, b):
        return splits.setdefault((min(a,b), max(a,b)), len(patch)+len(splits))

    new_faces = []
    for face in faces[count >= 2]:
        a, b, c = face
        if not patch[a]:
            a, b, c = b, c, a
        elif not patch[b]:
            a, b, c = c, a, b
        ab = midpoint(a,b)
        if not patch[c]:
            new_faces.extend(((a,ab,c), (ab,b,c)))
        else:
            bc, ca = midpoint(b,c), midpoint(c,a)
            new_faces.extend(((a,ab,ca), (ab,b,bc), (ca,bc,c), (ab,bc,ca)))
    mesh['indices'] = np.vstack((faces[count < 2], new_faces)).astype(faces.dtype).ravel()
    pairs = np.array(list(splits))
    for key in ('vertices', 'uvs', 'normals'):
        values = mesh[key]
        mesh[key] = np.vstack((values, values[pairs].mean(axis=1)))
    # Merge influences by bone ID, not by the order of the four slots.
    joints, weights = mesh['skinJoints'], mesh['skinWeights']
    mix = np.zeros((len(pairs), int(joints.max())+1), dtype=weights.dtype)
    np.add.at(mix, (np.arange(len(pairs))[:,None,None], joints[pairs]), weights[pairs])
    ids = np.argsort(-mix, axis=1)[:,:4]
    w = np.take_along_axis(mix, ids, axis=1)
    mesh['skinJoints'] = np.vstack((joints, ids.astype(joints.dtype)))
    mesh['skinWeights'] = np.vstack((weights, w*255/np.maximum(1,w.sum(axis=1,keepdims=True))))


def mage_armour(raw):
    """Fit the bodice, upper torso and mantle separately in bind space."""
    model = stand_only(raw)

    def ramp(v, lo, hi):
        t = np.clip((v-lo)/(hi-lo), 0, 1)
        return t*t*(3-2*t)

    def fit(points, skin, mantle):
        # +X forward, +Y lateral, +Z up. Use the original continuous
        # profile from the clavicles down to the bodice. The upper edge
        # slopes down towards the centre, keeping the outer corners high.
        x, y, z = points.T
        side = abs(y)
        front = (1-ramp(side, 7.8, 13.5))*ramp(x, .8, 5.8)
        cup = ramp(z, 68, 74)*(1-ramp(z, 79, 85.2))
        depth = front*cup*(.46*np.maximum(x-1.8, 0) + .78*ramp(side, .35, 3.35))
        centre = 1-ramp(side, .25, 6.6)
        drop = (.93+1.36*centre)*ramp(z, 69, 79)*(1-ramp(z, 79.5, 83.8))*front
        spread = ramp(z, 67, 73)*(1-ramp(z, 80, 85))*ramp(x+depth, 1.1, 7.8)
        width = .225*y*(1-ramp(side, 7.2, 15.8))*spread

        # Take up just the space inside the rolled lip. The broad falloff
        # follows the existing slope, without a second peak above the rim.
        edge = ramp(z, 77.4, 80.4)*(1-ramp(z, 80.4, 84.4))
        lining = skin*edge*front*(1-ramp(side, 5.1, 8.1))
        depth += lining*(.74+.72*ramp(side, 0, 2.8))
        width -= .25*y*lining*(1-ramp(side, .1, 3.6))

        # Round the exposed upper contour over a broad span. Taper both
        # offsets before the clasp and the lower edge hidden by the plate.
        upper = skin*ramp(x, 1.9, 4.6)*ramp(z, 78.6, 80.9)*(1-ramp(z, 80.9, 84.1))
        arc = upper*(.18+.82*ramp(side, 0, 3.6))*(1-ramp(side, 4.2, 7.65))
        depth += .92*arc
        drop -= .36*arc
        width += .036*y*arc
        if mantle:
            collar = ramp(z, 79.5, 81.65)*(1-ramp(z, 82.2, 85.6))*ramp(x, 2.1, 5)
            drop -= .76*collar
            depth += .84*collar
        return np.column_stack((x+depth, y+width, z-drop))

    for mesh in model['geosets']:
        if mesh['lod'] != 0 or not mesh['lodName'].endswith((':main_geo', ':cape_geo', ':hair_geo')):
            continue
        mantle = not mesh['lodName'].endswith(':main_geo')
        if not mantle:
            refine_neckline(mesh)
            refine_neckline(mesh)
        skin = False if mantle else neckline(mesh)
        v = mesh['vertices'].astype(np.float64)
        # Preserve the original hard edges and UV splits on the armour.
        def shape(points):
            return fit(points, skin, mantle)
        jac = np.stack([(shape(v+e)-shape(v-e))/.002 for e in np.eye(3)*.001],axis=1)
        normals = np.linalg.solve(jac,mesh['normals'][...,None])[...,0]
        vertices = shape(v)
        if np.any(skin):
            # Use the actual curvature of the refined surface for lighting.
            faces = mesh['indices'].reshape(-1,3)
            a,b,c = vertices[faces].transpose(1,0,2)
            area = np.cross(b-a,c-a)
            smooth = np.zeros_like(normals)
            np.add.at(smooth,faces,area[:,None,:])
            valid = skin & (np.linalg.norm(smooth,axis=1)>1e-8)
            normals[valid] = smooth[valid]
        normals /= np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-8)
        mesh['vertices'] = vertices.astype(np.float32)
        mesh['normals'] = normals.astype(np.float32)
    return model


def surface(diffuse, orm, mode, dye, size):
    # In this room the faction dye is fixed. The reference converter applies
    # the mask to albedo, then resizes RGB alone. Resampling an RGBA ORM would
    # premultiply all three data channels by the team mask (usually zero).
    albedo, packed, alpha, cutoff = pack_surface(diffuse, orm, mode, dye, size)
    if packed is None:
        raise ValueError(f'Missing ORM for {diffuse.name}')
    with Image.open(io.BytesIO(packed)) as image:
        # A few sheets (blood mage body, warden cloth) omit occlusion.
        # Zero everywhere would suppress *all* indirect diffuse light.
        if image.getextrema()[0] == (0, 0):
            _, roughness, metalness = image.split()
            out = io.BytesIO()
            Image.merge('RGB', (Image.new('L', image.size, 255), roughness, metalness)).save(out, 'PNG')
            packed = out.getvalue()
    return albedo, packed, alpha, cutoff


def throne_model(resolver):
    throne = runpy.run_path(str(Path(__file__).with_name('wc3-throne.py')))
    files = resolver.ensure_extracted([throne['KNIGHT'],throne['THRONE']])
    seat = parse_model(files[throne['THRONE']].read_bytes())
    mdx.parse_mdx = lambda raw: throne['assemble'](parse_model(raw),seat)
    return files[throne['KNIGHT']]


def main():
    mdx.build_hd_albedo_and_orm = surface
    resolver = field['PrivateResolver']()
    # The versus cast can include campaign-only models such as Jaina. Read
    # exact, case-sensitive IDs without adding a hero to the melee roster.
    units = resolver.units_exact
    dest = field['CACHE'] / 'commanders'
    dest.mkdir(parents=True, exist_ok=True)
    for key in sys.argv[1:]:
        code, tint, *variant = key.split('-')
        if code == 'Udea' and variant == ['throne']:
            model = throne_model(resolver)
        else:
            mdx.parse_mdx = mage_armour if code == 'Hjai' else stand_only
            source = units[code]['assets']['modelHdMdxCasc']
            model = resolver.ensure_extracted([source])[source]
        dye = np.array(list(bytes.fromhex(tint)), dtype=np.float32) / 255
        with TemporaryDirectory(dir=dest) as temp:
            glb = Path(temp) / (code + '.glb')
            mdx.convert_mdx_to_glb(model, code, glb, resolver, True, dye,
                                   unit_scale=.375, target_lod=0, max_tex_size=1536)
            packed = glb.with_suffix('.gz')
            packed.write_bytes(gzip.compress(glb.read_bytes(), compresslevel=3, mtime=0))
            packed.replace(dest / (key + '.glb.gz'))


if __name__ == '__main__':
    main()
