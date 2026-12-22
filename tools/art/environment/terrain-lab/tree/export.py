"""Derive the static D52-02 battlefield mesh from the packed V03 Blender source."""
from pathlib import Path
import json
import struct
import tempfile

import bmesh
import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
SOURCE = ROOT / 'docs/maps/terrain-art/cards/D52-02/assembly-03/D52-02-v03.blend'
OUTPUT = ROOT / 'assets/environment/terrain-lab/01'

# Split the central part from the optional neighbouring walls. Leave trial
# ground, lights and unrelated plants in the authoring file.
BUDGET = {
    'A_Slate': 6200,
    'B_Buttress': 10200,
    'C_Rootlets': 2450,
    'D3_Scree': 1900,
    'D52_UpperBoughs': 4250,
    'E03_West': 6500,
    'E03_East': 8300,
    'E03_Stones': 1250,
}
LEAVES = ('D1_Ferns', 'D2_Understory', 'D4_Creepers', 'D52_Crown', 'E03_Sprays')


def seam_edges(slab):
    """Use the same two end caps as ridge.py::seam in the V03 study."""
    borders = {}
    for sign, name in ((-1, 'E03_West'), (1, 'E03_East')):
        face = max((f for f in slab.polygons if sign * f.normal.x > .94), key=lambda f: f.area)
        contour = [tuple(slab.vertices[i].co) for i in face.vertices]
        borders[name] = {frozenset((a,b)) for a,b in zip(contour, contour[1:] + contour[:1])}
    borders['A_Slate'] = borders['E03_West'] | borders['E03_East']
    return borders


def reduce_solid(obj, limit, seam):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4],
                          ngon_method='EAR_CLIP')
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    modifier = obj.modifiers.new('Battlefield', 'DECIMATE')
    modifier.ratio = min(1., limit / len(mesh.loop_triangles))
    modifier.use_collapse_triangulate = True
    if seam:
        pinned = set().union(*seam)
        border = obj.vertex_groups.new(name='Locked rim')
        border.add([v.index for v in mesh.vertices if tuple(v.co) in pinned], 1., 'REPLACE')
        modifier.vertex_group = border.name
        modifier.invert_vertex_group = True
        modifier.vertex_group_factor = 1000
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    # Tiny closed chips and twig ends can collapse to coincident faces.
    # Keep only the valid faces of each remaining component.
    obj.data.validate()
    obj.data.update()
    if seam:
        points = [tuple(v.co) for v in obj.data.vertices]
        missing = seam.difference(frozenset((points[a], points[b])) for a,b in obj.data.edge_keys)
        if missing:
            raise ValueError(f'{obj.name} lost {len(missing)} of {len(seam)} seam edges')
        print(obj.name, len(seam), 'pinned seam edges')


def array(source, name, width, dtype=np.float32):
    data = np.empty((len(source), width), dtype=dtype)
    source.foreach_get(name, data.ravel())
    return data


def low_leaves(obj):
    """Retain each blade's own pigment, orientation and attachment point."""
    src = obj.data
    coords = array(src.vertices, 'co', 3)
    pigment = src.color_attributes.active_color
    color = array(pigment.data, 'color', 4)
    triangles = []
    if obj.name == 'D52_Crown':
        # canopy.py::_leaf has 11 points per leaf. The longest blades
        # retain a folded midrib. Keep every base and hanging tip.
        lengths = np.linalg.norm(coords[10::11] - coords[::11], axis=1)
        median = np.median(lengths)
        for i in range(0, len(coords), 11):
            # Compensate for the narrower taper at base and tip.
            coords[i+4:i+7:2] += .17 * (coords[i+4:i+7:2] - coords[i+5])
            if lengths[i // 11] < median:
                triangles.extend(((i, i+4, i+6), (i+4, i+10, i+6)))
            else:
                triangles.extend(((i, i+4, i+5), (i, i+5, i+6),
                                  (i+4, i+10, i+5), (i+5, i+10, i+6)))
    else:
        # brush.py::blade has five rows of three points. Tubes laid out
        # between blades are the curved stems of the compound ferns.
        quads = array(src.polygons, 'vertices', 4, np.int32)
        k = 0
        fern_blades = 0
        while k < len(quads):
            a, i = map(int, quads[k, :2])
            if a < i:
                # Cull only the smallest ground blades, keeping some short
                # leaves in each clump. Fern pairs always remain intact.
                i = a
                if (fern_blades > 0 or i % 2 == 0 or
                        np.linalg.norm(coords[i+13] - coords[i+1]) > 2.65):
                    coords[i+6:i+9:2] += .17 * (coords[i+6:i+9:2] - coords[i+7])
                    triangles.extend(((i+1, i+8, i+6), (i+6, i+8, i+13)))
                k += 8
                fern_blades = max(0, fern_blades - 1)
                continue
            # A tube's first quad closes a ring, its first index is the
            # last point on that ring. Reuse the original centerline.
            start = k
            while k < len(quads) and quads[k, 0] > quads[k, 1]:
                k += 4
            fern_blades = 2 * ((k-start)//4 - 1) + 1
            rings = [*range(i, i+k-start, 12), i+k-start]
            for r in rings:
                # Convert each square cross section to a triangle.
                coords[r+2] = (coords[r+2] + coords[r+3]) * .5
            for r, s in zip(rings, rings[1:]):
                for j in range(3):
                    n = (j+1) % 3
                    triangles.extend(((r+j, r+n, s+n), (r+j, s+n, s+j)))

    # Reindex all blades of each layer into one smooth mesh/draw.
    used, indices = np.unique(np.ravel(triangles), return_inverse=True)
    dest = bpy.data.meshes.new(obj.name + ' field')
    dest.from_pydata(coords[used].tolist(), [], indices.reshape(-1, 3).tolist())
    dest.polygons.foreach_set('use_smooth', np.ones(len(triangles), bool))
    ca = dest.color_attributes.new(name=pigment.name, type='FLOAT_COLOR', domain='POINT')
    ca.data.foreach_set('color', color[used].ravel())
    dest.color_attributes.active_color = ca
    if src.uv_layers.active:
        # UVs in brush.py are properties of individual blade vertices.
        uv = np.empty((len(coords), 2), np.float32)
        uv[array(src.loops, 'vertex_index', 1, np.int32).ravel()] = array(src.uv_layers.active.data, 'uv', 2)
        layer = dest.uv_layers.new(name=src.uv_layers.active.name)
        layer.data.foreach_set('uv', uv[np.ravel(triangles)].ravel())
    dest.materials.append(src.materials[0])
    dest.update()
    obj.data = dest


def field_materials(objects):
    # The ground layers share their vein texture. glTF applies
    # COLOR_0 to baseColor but not to emission or sheen. Avoid adding
    # white veins to green blades, rely on the stage's common lighting.
    leaf = objects['D1_Ferns'].data.materials[0]
    shader = leaf.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Strength'].default_value = 0
    shader.inputs['Sheen Weight'].default_value = 0
    for name in ('D2_Understory', 'D4_Creepers', 'E03_Sprays'):
        objects[name].data.materials[0] = leaf
    for obj in objects.values():
        for node in obj.data.materials[0].node_tree.nodes:
            if node.type != 'TEX_IMAGE' or not node.image:
                continue
            image = node.image
            limit = {'B_Buttress': 1024, 'A_Slate': 1024, 'D52_UpperBoughs': 512,
                     'E03_West': 768, 'E03_East': 768}.get(obj.name, 256)
            if '-orm' in image.name:
                limit = min(limit, 512)
            if max(image.size) > limit:
                scale = limit / max(image.size)
                image.scale(*(max(1, round(size * scale)) for size in image.size))


def export_part(objects, filename, wings):
    for name, obj in objects.items():
        obj.select_set(name.startswith('E03_') == wings)
    output = OUTPUT / filename
    with tempfile.TemporaryDirectory(dir=HERE) as temp:
        path = Path(temp) / filename
        bpy.ops.export_scene.gltf(
            filepath=str(path), export_format='GLB', use_selection=True,
            export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
            export_animations=False, export_cameras=False, export_lights=False,
            # GLTFLoader's standard materials use UV derivatives for tangent
            # space when TANGENT is omitted. Keep the normal maps and UVs.
            export_tangents=False, export_image_format='JPEG', export_image_quality=83)
        with path.open('rb') as file:
            file.seek(12)
            info = json.loads(file.read(struct.unpack('<II', file.read(8))[0]))
        total = 0
        for node in info['nodes']:
            p = info['meshes'][node['mesh']]['primitives'][0]
            count = info['accessors'][p['indices']]['count'] // 3
            a = info['accessors'][p['attributes']['POSITION']]
            total += count
            print(node['name'], count, 'triangles,', a['count'], 'vertices,',
                  np.round(a['min'], 2), np.round(a['max'], 2), list(p['attributes']))
        for image in info['images']:
            print(image['name'], image['mimeType'], info['bufferViews'][image['bufferView']]['byteLength'])
        path.replace(output)
        print(output, total, 'triangles,', output.stat().st_size, 'bytes')


def export():
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False)
    bpy.ops.object.select_all(action='DESELECT')
    objects = {name: bpy.data.objects[name] for name in (*BUDGET, *LEAVES)}
    borders = seam_edges(objects['A_Slate'].data)
    for name, obj in objects.items():
        obj.select_set(True)
        if name in BUDGET:
            reduce_solid(obj, BUDGET[name], borders.get(name))
        elif name != 'D4_Creepers':
            low_leaves(obj)
    field_materials(objects)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    export_part(objects, 'tree.glb', wings=False)
    export_part(objects, 'wings.glb', wings=True)


if __name__ == '__main__':
    export()
