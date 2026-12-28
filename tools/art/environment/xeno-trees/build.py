"""Offline StarCraft-style alien harvestable xeno-tree authoring.
Reuses Faultline's procedural PBR flora pipeline (kit, grain, weathering)
to build three distinct arborescent xeno-flora species (XT-01..XT-03) with
Y=0 ground contact and unit-normalized ~3.35 height for HarvestForest instancing.
"""
import sys
sys.dont_write_bytecode = True
from pathlib import Path
import json, math, struct
import numpy as np

HERE = Path(__file__).resolve().parent
NATURE_DIR = HERE.parent / 'atlas' / 'nature'
sys.path.insert(0, str(NATURE_DIR))

import kit
from kit import C, V, X, Y, Z, O, PI, TAU, sin, cos, ray, unit, lerp, R, Model, FINISH, bake, weather
from strata import crater
from relics import cup

TARGET = HERE.parents[3] / 'assets' / 'environment' / 'xeno-trees' / '01' / 'xeno-trees.glb'


def build_umbrella_fungus(g: Model):
    """XT-01 星穹伞菌树: buttressed chitin-slate trunk branching into tiered
    pleated bioluminescent umbrella-medusa domes with glowing cyan spore nodes."""
    slate_dark = C('272338')
    slate_mid = C('3c495e')
    slate_top = C('5d7d82')
    cap_under = C('593a4c')
    cap_rim = C('8c7c68')
    cap_teal = C('2e7478')
    cap_crest = C('4fa39a')
    spore_cyan = C('95f5dc')

    # 5 arched alien buttress claw-roots gripping the ground around r ~ 13..17
    for i in range(5):
        a = i * TAU / 5 + R(-0.14, 0.14)
        d = ray(a)
        side = ray(a + PI / 2)
        root_pts = [
            V(0, 15, 0) + d * 2.5,
            d * 8.5 + side * R(-1.8, 1.8) + Y * 8.0,
            d * 13.5 + side * R(-2.2, 2.2) + Y * 2.2,
            d * 16.5 + Y * (-2.2),
        ]
        g.sweep(root_pts, [3.8, 2.9, 1.9, 0.65],
                [slate_mid, slate_dark * 1.15, slate_dark, slate_dark * 0.8],
                'hive', 6, flute=0.14)

    # Sinuous fluted primary trunk rising to main umbrella dome
    trunk = [
        V(0, -2.2, 0),
        V(0.8, 12, -0.6),
        V(2.4, 26, 1.2),
        V(1.2, 41, 1.8),
        V(-1.4, 55, 0.4),
    ]
    g.sweep(trunk, [6.6, 5.1, 4.3, 3.8, 5.2],
            [slate_dark, slate_mid, slate_mid * 1.08, slate_top, cap_under * 1.2],
            'hive', 7, flute=0.16, twist=0.08)

    # Dorsal chitin collar rings along main trunk
    for y_h, sc in [(16, 5.3), (30, 4.6), (44, 4.2)]:
        t = y_h / 55.0
        idx = min(3, int(t * 4))
        p = lerp(trunk[idx], trunk[idx + 1], (t * 4) - idx)
        g.pod(p, (sc * 1.08, 1.7, sc * 1.02), slate_top * 0.92, 'hive', 7, 3)

    def umbrella_dome(top_pos, radius, tilt_dir, spore_rings=True):
        cap_profile = [
            (0.20, -4.6, cap_under * 0.85),
            (0.76, -1.8, cap_under * 1.15),
            (1.00, -0.4, cap_rim),
            (0.96, 1.8, cap_crest * 0.92),
            (0.66, radius * 0.42, cap_teal),
            (0.35, radius * 0.62, cap_crest),
            (0.10, radius * 0.72, spore_cyan * 0.85),
        ]
        rows = crater(g, top_pos, radius, cap_profile, 1.0, 'wax', 12, variation=0.055)
        # Underside gill ribs
        for i in range(0, 12, 2):
            g.sweep([top_pos - Y * 4.2, rows[1, i], rows[2, i]],
                    [0.75, 0.82, 0.34], cap_rim * 1.08, 'wax', 3, cap=False)
        # Bioluminescent dorsal spore pustules + apical vent
        if spore_rings:
            for i in range(0, 12, 2):
                g.pod(rows[4, i] + Y * 0.4, (radius * 0.085, radius * 0.075, radius * 0.095),
                      spore_cyan, 'lumen', 5, 3)
            g.pod(top_pos + Y * (radius * 0.69), (radius * 0.17, radius * 0.13, radius * 0.17),
                  spore_cyan, 'lumen', 6, 3, axis=unit(Y + tilt_dir * 0.15))

    # Main upper umbrella canopy
    umbrella_dome(trunk[-1], 21.5, V(-0.12, 1, 0.04), True)

    # Two asymmetric secondary boughs with sub-canopies
    boughs = [
        (V(1.8, 25, 0.8), V(14.5, 42, -7.5), 13.5),
        (V(1.5, 33, 1.4), V(-13.5, 47, 8.5), 12.2),
    ]
    for start, tip, rad in boughs:
        mid = lerp(start, tip, 0.52) + V(0, -2.5, 0)
        g.sweep([start, mid, tip], [3.2, 2.4, 3.4],
                [slate_mid, slate_top, cap_under * 1.15], 'hive', 6, flute=0.14)
        umbrella_dome(tip, rad, unit(tip - start), True)

    # Basal juvenile spore-buds at root hollows
    for i in range(3):
        a = i * TAU / 3 + 0.55
        p = ray(a) * R(8.5, 11.5)
        g.pod(p + Y * 3.2, (2.6, 3.6, 2.6), cap_teal * 0.95, 'wax', 6, 4)
        g.pod(p + Y * 6.2, (1.2, 0.9, 1.2), spore_cyan, 'lumen', 5, 4)


def build_bladder_tendril_tree(g: Model):
    """XT-02 虫巢囊冠树: three braided chitin tendrils spiraling up into bulbous
    ribbed xeno-pods with glowing amber meridian veins and open spore orifices."""
    chitin_dark = C('2e1b29')
    chitin_mid = C('5c2f3e')
    chitin_warm = C('8c4a3c')
    sac_body = C('c4683b')
    sac_tip = C('e2954e')
    amber_glow = C('ffc159')

    # 3 braided helical tendril trunks twisting around central bio-core
    for s in range(3):
        phase = s * TAU / 3
        pts = []
        rads = []
        cols = []
        steps = 9
        for k in range(steps):
            t = k / (steps - 1)
            ang = phase + t * 2.55
            spread = (1.0 - t) * 7.8 + 2.4 + sin(t * PI) * 2.0
            y = -2.2 + t * 44.0
            pts.append(ray(ang) * spread + Y * y)
            rads.append(lerp(3.9, 2.3, t))
            cols.append(lerp(chitin_dark, chitin_warm, t * 0.85))
        g.sweep(pts, rads, cols, 'hive', 7, flute=0.14, twist=0.06)

    # Central glowing amber bio-heart nestled inside the braided cage
    g.pod(V(0, 21, 0), (3.4, 8.5, 3.4), amber_glow, 'amber', 7, 5)

    # Basal thorn-bracts flaring from root ring
    for i in range(6):
        a = i * TAU / 6 + 0.3
        d = ray(a)
        g.sweep([d * 6.5 - Y * 1.5, d * 11.5 + Y * 5.0, d * 14.2 + Y * 12.0],
                [2.8, 1.8, 0.25], [chitin_dark, chitin_mid, chitin_warm],
                'hive', 5, squash=0.62)

    def spore_bladder(origin, tip, width, height):
        axis = unit(tip - origin)
        mid = lerp(origin, tip, 0.55) + V(0, 2.0, 0)
        g.sweep([origin, mid, tip], [2.9, 2.2, width * 0.42],
                [chitin_mid, chitin_warm, sac_body * 0.9], 'hive', 6, flute=0.12, cap=False)
        sac_center = tip + axis * (height * 0.62)
        skin = g.pod(sac_center, (width, height, width * 0.94), sac_body, 'wax', 8, 6,
                     axis=axis, pinch=0.24)
        # 4 glowing amber meridian ribs hugging the sac
        for idx in (0, 2, 4, 6):
            g.sweep(skin[:, idx], np.linspace(1.05, 0.32, 6), amber_glow, 'amber', 3, cap=False)
        # Apical spore valve crater
        orifice = sac_center + axis * (height * 0.94)
        cup(g, orifice, axis, width * 0.36, width * 0.34,
            [(-1.6, 1.0, 0.85), (1.1, 1.12, 1.15), (1.4, 0.68, 0.72), (0.2, 0.45, 0.35)],
            sac_tip, 'wax', n=7)
        g.pod(orifice + axis * 0.4, (width * 0.19, width * 0.12, width * 0.19),
              amber_glow, 'amber', 5, 3, axis=axis)
        # Calyx claw-sepals cradling the bladder base
        perp = unit(np.cross(axis, X if abs(axis[0]) < 0.85 else Z))
        perp2 = np.cross(axis, perp)
        for c_i in range(4):
            ca = c_i * TAU / 4 + 0.4
            cd = perp * cos(ca) + perp2 * sin(ca)
            g.sweep([tip - axis * 1.2, tip + cd * (width * 0.88) + axis * (height * 0.25),
                     tip + cd * (width * 1.06) + axis * (height * 0.68)],
                    [1.55, 1.05, 0.22], [chitin_mid, chitin_warm, chitin_dark], 'hive', 4, cap=False)

    # Crown of 4 asymmetric ribbed xeno-pods (1 tall central alpha + 3 radial pods)
    hub = V(0, 40, 0)
    spore_bladder(hub, V(0.5, 49, -0.5), 9.6, 12.8)
    pod_specs = [
        (V(11.5, 43, 5.5), 7.8, 10.2),
        (V(-10.8, 41, 6.8), 7.4, 9.8),
        (V(-1.5, 44, -12.2), 7.6, 10.0),
    ]
    for target, w, h in pod_specs:
        spore_bladder(hub - Y * 3.5, target, w, h)


def build_coral_carapace_tree(g: Model):
    """XT-03 晶簇棱冠树: segmented exoskeletal carapace trunk branching into
    sweeping xeno-coral antler boughs, pleated membrane fans, and glowing azure nodes."""
    bark_base = C('23283d')
    bark_mid = C('364763')
    coral_plum = C('5d3b66')
    coral_teal = C('3b7a8c')
    frond_indigo = C('43628a')
    lumen_sky = C('84ebff')

    # Root talons
    for i in range(5):
        a = i * TAU / 5 + 0.22
        d = ray(a)
        g.sweep([V(0, 12, 0) + d * 3.0, d * 10.2 + Y * 4.5, d * 15.0 - Y * 2.2],
                [3.6, 2.3, 0.55], [bark_mid, bark_base, bark_base * 0.8], 'hive', 6, flute=0.12)

    # Segmented armoured primary trunk
    trunk = [V(0, -2.2, 0), V(-1.0, 14, 0.8), V(0.6, 28, -0.8), V(0, 39, 0)]
    g.sweep(trunk, [6.4, 5.2, 4.4, 4.0],
            [bark_base, bark_mid, coral_plum, coral_teal], 'hive', 7, flute=0.18, twist=0.1)

    # Overlapping carapace dorsal plates wrapping the trunk
    for k in range(4):
        y = 7.0 + k * 7.8
        ang = k * 1.65
        d = ray(ang)
        g.pod(V(0, y, 0) + d * 1.4, (5.8 - k * 0.35, 2.5, 5.2 - k * 0.3),
              lerp(bark_mid, coral_plum, k / 3.0), 'hive', 7, 4, axis=unit(Y + d * 0.25))

    def coral_bough(start, dir_vec, length, radius, depth):
        axis = unit(dir_vec)
        perp = unit(np.cross(axis, Y if abs(axis[1]) < 0.92 else X))
        mid = start + axis * (length * 0.52) + perp * (length * 0.1)
        tip = start + axis * length
        c0 = coral_plum if depth == 2 else coral_teal
        c1 = coral_teal if depth == 2 else frond_indigo * 1.25
        g.sweep([start, mid, tip], [radius, radius * 0.82, radius * 0.62],
                [c0, lerp(c0, c1, 0.5), c1], 'hive', 5, flute=0.1, cap=False)
        g.pod(tip, (radius * 0.85, radius * 0.95, radius * 0.85), c1, 'wax', 5, 3, axis=axis)

        if depth > 0:
            # Split into twin antler sub-branches + sweeping pleated xeno-fin
            b1 = unit(axis * 0.72 + perp * 0.52 + Y * 0.32)
            b2 = unit(axis * 0.68 - perp * 0.48 + Y * 0.38)
            coral_bough(tip, b1, length * 0.72, radius * 0.70, depth - 1)
            coral_bough(mid, b2, length * 0.66, radius * 0.62, depth - 1)
            # Sweeping alien membrane fin along outer curve
            fin_tip = tip + perp * (radius * 2.6) + Y * (radius * 1.4)
            g.sweep([mid, lerp(tip, fin_tip, 0.55), fin_tip],
                    [radius * 0.65, radius * 1.35, 0.28],
                    [coral_plum, coral_teal * 1.15, lumen_sky * 0.75],
                    'wax', 4, squash=0.28, cap=False)
        else:
            # Glowing bioluminescent polyp crown at branch terminus
            g.pod(tip + axis * (radius * 0.75),
                  (radius * 0.78, radius * 1.05, radius * 0.78),
                  lumen_sky, 'lumen', 5, 3, axis=axis)

    # 5 primary crown boughs radiating into a full alien coral-arbor canopy
    hub = trunk[-1]
    crown_dirs = [
        (V(0.72, 0.74, 0.25), 21.0, 3.3),
        (V(-0.68, 0.76, 0.34), 20.0, 3.2),
        (V(0.18, 0.78, -0.74), 20.5, 3.2),
        (V(-0.32, 0.82, -0.58), 18.5, 2.9),
        (V(0.12, 0.94, 0.46), 19.5, 3.1),
    ]
    for d_vec, length, rad in crown_dirs:
        coral_bough(hub - Y * 2.5, d_vec, length, rad, 2)


class XenoTreeGlb:
    """Packs XT-01..XT-03 normalized to Y>=0 (with slight buried root collar)
    and ~3.35 model units tall so HarvestForest's s=19..25 yields ~64..84u world trees."""
    def __init__(self):
        self.data = bytearray()
        self.materials = {}
        self.surface = {}
        self.doc = {k: [] for k in ('accessors', 'bufferViews', 'materials', 'textures', 'images', 'meshes', 'nodes')}
        self.doc.update(
            asset={'version': '2.0', 'generator': 'Faultline / Xeno Trees 01'},
            scene=0,
            scenes=[{'nodes': []}],
            samplers=[{'wrapS': 10497, 'wrapT': 10497, 'magFilter': 9729, 'minFilter': 9987}],
        )

    def add(self, k, value):
        dst = self.doc[k]
        dst.append(value)
        return len(dst) - 1

    def segment(self, buf, **kw):
        start = len(self.data)
        self.data.extend(buf)
        self.data.extend(bytes(-len(buf) % 4))
        return self.add('bufferViews', dict(buffer=0, byteOffset=start, byteLength=len(buf), **kw))

    def texture(self, name, raw):
        im = self.add('images', dict(name=name, bufferView=self.segment(raw), mimeType='image/jpeg'))
        return self.add('textures', dict(source=im, sampler=0))

    def finish(self, mat):
        if mat in self.materials:
            return self.materials[mat]
        surf, rough, metal, gain, glow = FINISH[mat]
        if surf not in self.surface:
            self.surface[surf] = [self.texture(surf + '_' + name, b)
                                  for name, b in zip(('albedo', 'normal', 'orm'), bake(surf))]
        alb, nor, orm = self.surface[surf]
        pbr = dict(baseColorTexture=dict(index=alb), metallicFactor=metal,
                   roughnessFactor=rough, metallicRoughnessTexture=dict(index=orm))
        info = dict(name='XenoTree_' + mat, pbrMetallicRoughness=pbr, doubleSided=True,
                    normalTexture=dict(index=nor, scale=gain),
                    occlusionTexture=dict(index=orm, strength=0.76))
        if glow:
            # Moderate emissive gain so selection & Undead blight instanceColor remain crisp
            toned = [round(c * 0.55, 3) for c in glow]
            info.update(emissiveFactor=toned, emissiveTexture=dict(index=alb))
        idx = self.materials[mat] = self.add('materials', info)
        return idx

    def attr(self, arr, fmt, kind, **kw):
        a = np.asarray(arr, dtype=fmt)
        view = self.segment(a.tobytes(), target=34963 if kind == 'SCALAR' else 34962)
        return self.add('accessors', dict(
            bufferView=view,
            componentType={'<f4': 5126, '<u2': 5123, 'u1': 5121}[fmt],
            count=len(a),
            type=kind,
            **kw,
        ))

    def emit(self, model: Model, title: str, target_height: float):
        parts = {mat: model.arrays(mat) for mat in model.parts}
        whole = np.concatenate([v[0] for v in parts.values()])
        lo, hi = whole.min(0), whole.max(0)
        weather(parts, lo, hi)
        # Center X/Z at trunk origin (0, 0), shift Y so bottom sits at 0
        offset = V(0.0, lo[1], 0.0)
        span_y = max(hi[1] - lo[1], 1e-4)
        factor = target_height / span_y
        root = self.add('nodes', dict(name=model.key, children=[], extras={'nameZH': title}))
        self.doc['scenes'][0]['nodes'].append(root)
        total_faces = 0
        for mat, (p, n, uv, c, f) in parts.items():
            p_scaled = ((p - offset) * factor).astype('<f4')
            color = np.column_stack((c, np.ones(len(p_scaled))))
            attrs = dict(
                POSITION=self.attr(p_scaled, '<f4', 'VEC3',
                                   min=p_scaled.min(0).tolist(), max=p_scaled.max(0).tolist()),
                NORMAL=self.attr(n, '<f4', 'VEC3'),
                TEXCOORD_0=self.attr(uv, '<f4', 'VEC2'),
                COLOR_0=self.attr(np.rint(color * 255), 'u1', 'VEC4', normalized=True),
            )
            prim = dict(attributes=attrs, indices=self.attr(f.ravel(), '<u2', 'SCALAR'),
                        material=self.finish(mat))
            mesh_idx = self.add('meshes', dict(name=f'{model.key}_{mat}', primitives=[prim]))
            node_idx = self.add('nodes', dict(name=f'{model.key}_{mat}', mesh=mesh_idx))
            self.doc['nodes'][root]['children'].append(node_idx)
            total_faces += len(f)
        dims = np.round((hi - lo) * factor, 2)
        print(f'{model.key} ({title}): {total_faces} tris, {len(parts)} mats, size={dims.tolist()}')

    def save(self, path: Path):
        self.doc['buffers'] = [dict(byteLength=len(self.data))]
        meta = json.dumps(self.doc, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()
        meta += b' ' * (-len(meta) % 4)
        data = struct.pack('<4s4I', b'glTF', 2, 28 + len(meta) + len(self.data), len(meta), 0x4E4F534A)
        data += meta + struct.pack('<2I', len(self.data), 0x004E4942) + self.data
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix('.glb.tmp')
        tmp.write_bytes(data)
        tmp.replace(path)
        print(f'Wrote {path} ({len(data) // 1024} KB)')


SPECIES = [
    ('XT-01', '星穹伞菌树', 3.42, build_umbrella_fungus),
    ('XT-02', '虫巢囊冠树', 3.28, build_bladder_tendril_tree),
    ('XT-03', '晶簇棱冠树', 3.48, build_coral_carapace_tree),
]


def main():
    glb = XenoTreeGlb()
    for idx, (code, title, h, fn) in enumerate(SPECIES, start=1):
        # Model expects Dxx-yy numeric seed convention; map XT-0k -> D91-0k seed then rename key
        m = Model(f'D91-0{idx}')
        m.key = code
        fn(m)
        glb.emit(m, title, h)
    glb.save(TARGET)


if __name__ == '__main__':
    main()
