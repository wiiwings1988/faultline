"""
Generate bit-exact-skeleton low-poly LOD for Marine-12-B2 (`assets/units/marine/12/Marine-12-B2-Low.glb`).

Reads raw glTF mesh primitives directly from `Marine-12-B2.glb` (bypassing Blender's glTF armature
rescaling), runs Blender's material-delimited Collapse Decimate + 4-bone weight normalization per mesh,
and writes a compact GLB preserving the EXACT original `nodes`, `skins`, `inverseBindMatrices`,
`materials`, and `COLOR_0` linear float RGB vertex colors from `Marine-12-B2.glb`.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/art/marine/12/build-b2-low.py
"""
import json
import os
import struct
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
SRC_GLB = os.path.join(ROOT, "assets/units/marine/12/Marine-12-B2.glb")
OUT_GLB = os.path.join(ROOT, "assets/units/marine/12/Marine-12-B2-Low.glb")
TARGET_RATIO = 0.095  # ~108,158 -> ~10,300 tris

COMP_FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
COMP_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
TYPE_CNT = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2
    jlen, jtype = struct.unpack_from('<II', data, 12)
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, off)
    assert btype == 0x004E4942
    bin_buf = data[off + 8:off + 8 + blen]
    return gltf, bin_buf


def read_accessor(gltf, bin_buf, acc_idx):
    acc = gltf['accessors'][acc_idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    comp = acc['componentType']
    cnt = TYPE_CNT[acc['type']]
    fmt = '<' + COMP_FMT[comp] * cnt
    csize = COMP_SIZE[comp] * cnt
    stride = bv.get('byteStride', csize)
    base = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    norm = acc.get('normalized', False)
    scale = (1.0 / 255.0 if comp == 5121 else 1.0 / 65535.0 if comp == 5123 else 1.0) if norm else 1.0
    out = []
    for i in range(acc['count']):
        vals = struct.unpack_from(fmt, bin_buf, base + i * stride)
        if norm:
            vals = tuple(v * scale for v in vals)
        out.append(vals[0] if cnt == 1 else vals)
    return out


def decimate_gltf_mesh(gltf, bin_buf, mesh_def, joint_count):
    # Combine all primitives of this glTF mesh into one Blender mesh with per-face material slots
    # so Collapse Decimate collapses cleanly across shared edges while respecting material boundaries.
    verts = []
    faces = []
    face_mats = []
    v_colors = []
    v_joints = []
    v_weights = []
    mat_slots = []
    mat_to_slot = {}

    for prim in mesh_def['primitives']:
        mat_idx = prim.get('material', 0)
        if mat_idx not in mat_to_slot:
            mat_to_slot[mat_idx] = len(mat_slots)
            mat_slots.append(mat_idx)
        slot = mat_to_slot[mat_idx]

        pos = read_accessor(gltf, bin_buf, prim['attributes']['POSITION'])
        col = read_accessor(gltf, bin_buf, prim['attributes']['COLOR_0'])
        jnt = read_accessor(gltf, bin_buf, prim['attributes']['JOINTS_0'])
        wgt = read_accessor(gltf, bin_buf, prim['attributes']['WEIGHTS_0'])
        inds = read_accessor(gltf, bin_buf, prim['indices'])

        base = len(verts)
        verts.extend(pos)
        v_colors.extend(col)
        v_joints.extend(jnt)
        v_weights.extend(wgt)
        for i in range(0, len(inds), 3):
            a, b, c = inds[i] + base, inds[i + 1] + base, inds[i + 2] + base
            if a != b and b != c and a != c:
                faces.append((a, b, c))
                face_mats.append(slot)

    orig_tris = len(faces)
    me = bpy.data.meshes.new(mesh_def.get('name', 'mesh'))
    me.from_pydata(verts, [], faces)
    me.update()

    # Assign placeholder material slots so DELIMIT={'MATERIAL'} preserves exact seams
    for slot_i, m_idx in enumerate(mat_slots):
        m_name = f"__slot_{m_idx}"
        bmat = bpy.data.materials.get(m_name) or bpy.data.materials.new(m_name)
        me.materials.append(bmat)
    for poly, slot in zip(me.polygons, face_mats):
        poly.material_index = slot

    # Store COLOR_0 as float point color attribute (interpolated accurately during decimation)
    col_attr = me.color_attributes.new(name='COLOR_0', type='FLOAT_COLOR', domain='POINT')
    for vi, c in enumerate(v_colors):
        col_attr.data[vi].color = (c[0], c[1], c[2], 1.0)

    obj = bpy.data.objects.new(mesh_def.get('name', 'mesh'), me)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    # Create vertex groups 0..joint_count-1 for exact bone indices
    for ji in range(joint_count):
        obj.vertex_groups.new(name=f"J{ji}")
    for vi, (js, ws) in enumerate(zip(v_joints, v_weights)):
        for j, w in zip(js, ws):
            if w > 1e-6:
                obj.vertex_groups[int(j)].add([vi], float(w), 'REPLACE')

    # Merge coincident seam vertices only within identical material? No: weld tiny duplicates before decimate
    # keeps manifold topology while DELIMIT={'MATERIAL'} keeps material borders intact!
    if orig_tris > 140:
        eff_ratio = max(TARGET_RATIO, min(0.32, 130.0 / orig_tris))
        mod = obj.modifiers.new(name='Dec', type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = eff_ratio
        mod.use_collapse_triangulate = True
        mod.delimit = {'MATERIAL'}
        bpy.ops.object.modifier_apply(modifier=mod.name)

    me = obj.data
    me.calc_loop_triangles()
    col_data = me.color_attributes['COLOR_0'].data

    # Extract per-material primitives (flat-or-smooth split normals per loop vertex)
    by_slot = {si: [] for si in range(len(mat_slots))}
    for tri in me.loop_triangles:
        by_slot[tri.material_index].append(tri)

    out_prims = []
    new_tris = 0
    for si, tris in by_slot.items():
        if not tris:
            continue
        p_pos = []
        p_nrm = []
        p_col = []
        p_jnt = []
        p_wgt = []
        p_idx = []
        vmap = {}

        for tri in tris:
            new_tris += 1
            for loop_i, vert_i in zip(tri.loops, tri.vertices):
                v = me.vertices[vert_i]
                n = me.loops[loop_i].normal if hasattr(me.loops[loop_i], 'normal') else v.normal
                # Use smooth vertex normal for crisp curved armor shading
                vn = v.normal
                key = vert_i
                idx = vmap.get(key)
                if idx is None:
                    idx = len(p_pos)
                    vmap[key] = idx
                    p_pos.append((v.co.x, v.co.y, v.co.z))
                    nlen = (vn.x * vn.x + vn.y * vn.y + vn.z * vn.z) ** 0.5
                    if nlen > 1e-8:
                        p_nrm.append((vn.x / nlen, vn.y / nlen, vn.z / nlen))
                    else:
                        p_nrm.append((0.0, 1.0, 0.0))
                    c = col_data[vert_i].color
                    p_col.append((max(0.0, min(1.0, c[0])), max(0.0, min(1.0, c[1])), max(0.0, min(1.0, c[2]))))
                    # Top 4 bone influences, normalized to sum=1.0
                    infs = sorted(((g.group, g.weight) for g in v.groups if g.weight > 1e-6), key=lambda x: -x[1])[:4]
                    if not infs:
                        infs = [(0, 1.0)]
                    wsum = sum(w for _, w in infs) or 1.0
                    js = [0, 0, 0, 0]
                    ws = [0.0, 0.0, 0.0, 0.0]
                    for k, (gi, gw) in enumerate(infs):
                        js[k] = gi
                        ws[k] = gw / wsum
                    p_jnt.append(tuple(js))
                    p_wgt.append(tuple(ws))
                p_idx.append(idx)

        out_prims.append({
            'material': mat_slots[si],
            'pos': p_pos,
            'nrm': p_nrm,
            'col': p_col,
            'jnt': p_jnt,
            'wgt': p_wgt,
            'idx': p_idx,
        })

    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me, do_unlink=True)
    return out_prims, orig_tris, new_tris


def pack_glb(gltf_orig, bin_orig, decimated_meshes):
    buf = bytearray()
    buffer_views = []
    accessors = []

    def add_chunk(raw_bytes, target=None):
        while len(buf) % 4 != 0:
            buf.append(0)
        offset = len(buf)
        buf.extend(raw_bytes)
        bv = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw_bytes)}
        if target is not None:
            bv['target'] = target
        bv_idx = len(buffer_views)
        buffer_views.append(bv)
        return bv_idx

    # 1. Copy original skin inverseBindMatrices byte-for-byte!
    new_skins = []
    for skin in gltf_orig.get('skins', []):
        ns = dict(skin)
        if 'inverseBindMatrices' in skin:
            orig_acc = gltf_orig['accessors'][skin['inverseBindMatrices']]
            orig_bv = gltf_orig['bufferViews'][orig_acc['bufferView']]
            start = orig_bv.get('byteOffset', 0) + orig_acc.get('byteOffset', 0)
            raw = bin_orig[start:start + orig_acc['count'] * 64]
            bv_idx = add_chunk(raw)
            acc_idx = len(accessors)
            accessors.append({
                'bufferView': bv_idx,
                'componentType': 5126,
                'count': orig_acc['count'],
                'type': 'MAT4',
            })
            ns['inverseBindMatrices'] = acc_idx
        new_skins.append(ns)

    # 2. Pack decimated mesh primitives
    new_meshes = []
    for m_def, prims in zip(gltf_orig['meshes'], decimated_meshes):
        new_prims = []
        for pr in prims:
            vcount = len(pr['pos'])
            # POSITION (FLOAT VEC3)
            pos_raw = b''.join(struct.pack('<3f', *v) for v in pr['pos'])
            pos_min = [min(v[k] for v in pr['pos']) for k in range(3)]
            pos_max = [max(v[k] for v in pr['pos']) for k in range(3)]
            pos_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(pos_raw, 34962),
                'componentType': 5126, 'count': vcount, 'type': 'VEC3',
                'min': pos_min, 'max': pos_max,
            })
            # NORMAL (FLOAT VEC3)
            nrm_raw = b''.join(struct.pack('<3f', *v) for v in pr['nrm'])
            nrm_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(nrm_raw, 34962),
                'componentType': 5126, 'count': vcount, 'type': 'VEC3',
            })
            # COLOR_0 (FLOAT VEC3, matching original Marine-12-B2.glb)
            col_raw = b''.join(struct.pack('<3f', *v) for v in pr['col'])
            col_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(col_raw, 34962),
                'componentType': 5126, 'count': vcount, 'type': 'VEC3',
            })
            # JOINTS_0 (UNSIGNED_BYTE VEC4)
            jnt_raw = b''.join(struct.pack('<4B', *v) for v in pr['jnt'])
            jnt_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(jnt_raw, 34962),
                'componentType': 5121, 'count': vcount, 'type': 'VEC4',
            })
            # WEIGHTS_0 (UNSIGNED_BYTE VEC4 normalized, matching original)
            wgt_bytes = bytearray()
            for w in pr['wgt']:
                q = [int(round(x * 255.0)) for x in w]
                diff = 255 - sum(q)
                if diff != 0:
                    best = max(range(4), key=lambda k: q[k])
                    q[best] = max(0, min(255, q[best] + diff))
                wgt_bytes.extend(struct.pack('<4B', *q))
            wgt_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(bytes(wgt_bytes), 34962),
                'componentType': 5121, 'count': vcount, 'type': 'VEC4', 'normalized': True,
            })
            # INDICES (UNSIGNED_SHORT if < 65535 else UNSIGNED_INT)
            use_u16 = vcount < 65535
            idx_raw = b''.join(struct.pack('<H' if use_u16 else '<I', i) for i in pr['idx'])
            idx_acc = len(accessors)
            accessors.append({
                'bufferView': add_chunk(idx_raw, 34963),
                'componentType': 5123 if use_u16 else 5125,
                'count': len(pr['idx']), 'type': 'SCALAR',
            })
            new_prims.append({
                'attributes': {
                    'POSITION': pos_acc,
                    'NORMAL': nrm_acc,
                    'COLOR_0': col_acc,
                    'JOINTS_0': jnt_acc,
                    'WEIGHTS_0': wgt_acc,
                },
                'indices': idx_acc,
                'material': pr['material'],
                'mode': 4,
            })
        new_meshes.append({'name': m_def.get('name', ''), 'primitives': new_prims})

    while len(buf) % 4 != 0:
        buf.append(0)

    out_gltf = {
        'asset': {'version': '2.0', 'generator': 'Faultline build-b2-low.py (exact-bind decimate)'},
        'scene': gltf_orig.get('scene', 0),
        'scenes': gltf_orig['scenes'],
        'nodes': gltf_orig['nodes'],
        'skins': new_skins,
        'materials': gltf_orig['materials'],
        'meshes': new_meshes,
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(buf)}],
    }

    jbytes = json.dumps(out_gltf, separators=(',', ':')).encode('utf-8')
    while len(jbytes) % 4 != 0:
        jbytes += b' '

    total_len = 12 + 8 + len(jbytes) + 8 + len(buf)
    header = struct.pack('<4sII', b'glTF', 2, total_len)
    jchunk = struct.pack('<II', len(jbytes), 0x4E4F534A) + jbytes
    bchunk = struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)
    return header + jchunk + bchunk


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    gltf, bin_buf = load_glb(SRC_GLB)
    joint_count = len(gltf['skins'][0]['joints'])
    decimated = []
    tot_orig = 0
    tot_new = 0
    for m in gltf['meshes']:
        prims, o_t, n_t = decimate_gltf_mesh(gltf, bin_buf, m, joint_count)
        decimated.append(prims)
        tot_orig += o_t
        tot_new += n_t
    glb_bytes = pack_glb(gltf, bin_buf, decimated)
    with open(OUT_GLB, 'wb') as f:
        f.write(glb_bytes)
    print(f"[build-b2-low] {tot_orig} -> {tot_new} tris ({tot_new / max(1, tot_orig) * 100:.1f}%), {len(glb_bytes) / 1024:.1f} KB -> {OUT_GLB}")


if __name__ == '__main__':
    main()
