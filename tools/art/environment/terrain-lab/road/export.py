"""Bake the original Industrial-Corridor-01 into the terrain lab's Three.js GLB."""
from pathlib import Path
import sys

import bmesh
import bpy
import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
ART = ROOT / 'tools/art/environment'
sys.path[:0] = [str(ART / 'industrial-corridor/01'), str(ART / 'd52-02/02')]
import finishes
import paving
import wall
from stone import fade

SOURCE = ROOT / 'docs/maps/terrain-art/sets/industrial-corridor/01/Industrial-Corridor-01.blend'
TARGET = ROOT / 'assets/environment/terrain-lab/01/road.glb'
X, Y = 229, 224  # In the source's Z-up coordinates. Y becomes -Z in glTF.


def trim(obj, name):
    """Remove the offline camera overscan. Close the cut through each plate."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Insets and scratches are nearly flush with steel. Gutter ribs run
    # between two solid rails, so their end caps cannot be seen.
    if name in ('Bolt sockets', 'Surface nicks'):
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < .99], context='FACES')
    elif name in ('D22-03 Steel grate', 'Drain hardware', 'E07-02 Armoured rails'):
        grate = name == 'D22-03 Steel grate'
        buried = [f for f in bm.faces if f.normal.z < -.99 or (grate and abs(f.normal.x) > .99)]
        bmesh.ops.delete(bm, geom=buried, context='FACES')
    for point, normal in [((X, 0, 0), (1, 0, 0)), ((0, Y, 0), (0, 1, 0)),
                          ((0, -Y, 0), (0, -1, 0))]:
        split = bmesh.ops.bisect_plane(
            bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=.00001,
            plane_co=point, plane_no=normal, clear_outer=True)
        edges = [e for e in split['geom_cut'] if isinstance(e, bmesh.types.BMEdge)
                 and e.is_valid and e.is_boundary]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges)
    # Split the door sills, rails and markings at the same stations before
    # bending them to the kerb. A long triangle would bury the trim.
    if name in ('Base and open channels', 'G11-01 Apron', 'E07-02 Armoured rails', 'Bolt sockets'):
        for x in (-49., -46., -43., -40., -37.65):
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=.00001,
                                   plane_co=(x, 0, 0), plane_no=(1, 0, 0))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


class RoadBatch(paving.Set):
    """Keep the chamfered silhouettes. The grates don't need 640 bevels."""

    def emit(self, group, name, size=0):
        bevel = {'G06-01 Road cassettes': size, 'G11-01 Apron': .07}.get(name, 0)
        obj = super().emit(group, name, bevel)
        trim(obj, name)
        # The two door thresholds climb from the foot of the wall to
        # the kerb using the same shoulder profile as labVertex().
        if name != 'D09-03 Shadow gravel':
            for vertex in obj.data.vertices:
                u = max(0., min(1., (-vertex.co.x - 37.65) / (49 - 37.65)))
                vertex.co.z -= 1.34 * u*u*(3.-2.*u)
        obj.data.update()
        return obj


class FoundryBatch(wall._Batch):
    def pipe(self, points, r, k, n=12):
        super().pipe(points, r, k, min(n, 10))

    def drum(self, x, y, levels, k, n=20, phase=0):
        super().drum(x, y, levels, k, min(n, 16), phase)

    def finish(self, name, col, palette, bevel):
        return super().finish(name, col, palette, bevel if name.endswith('load_bearing') else 0)


def wind_field():
    """Anchor coarse cells under the paving. Transfer finer crests into tangent space."""
    def axis(bounds):
        return np.concatenate([np.linspace(a, b, int(np.ceil((b-a)/3.2)), endpoint=False)
                               for a, b in zip(bounds, bounds[1:])] + [[bounds[-1]]])

    xs = axis([-X, -164, -88, -70, -36.35, 36.35, 39, 53, 82, 135, X])
    ys = axis([-Y, -51, -37, -18, -15, 25, 31, 78, 118, 119, 201, Y])
    x, y = np.meshgrid(xs, ys)
    z = sum(finishes.drifting(x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1))/9
    z = -.1 + (z + .1) * fade(0, 15, np.minimum(X-np.abs(x), Y-np.abs(y)))
    # Return the former platform to wind-scoured ground, retaining its
    # level walking surface and feathering into the deeper drifts.
    bench = np.maximum.reduce((
        np.minimum.reduce((x-52, y+52, 121-y)),
        np.minimum.reduce((x-37.65, y+17, 121-y)),
        np.minimum.reduce((x-81, y-121, 203-y))))
    z = -.1+(z+.1)*(1.-.95*fade(-7.,1.,bench))
    wall = fade(-6.,3.,np.minimum.reduce((x+170,-37.65-x,y+54,90-y)))
    z = np.minimum(z, -.12 - 1.36*wall*fade(37.65,49.,-x))
    xc, yc = np.meshgrid((xs[1:] + xs[:-1])*.5, (ys[1:] + ys[:-1])*.5)
    # Each mask ends just inside the corresponding solid, never at its visible edge.
    omit = (np.abs(xc) < 36.35) | ((xc > 53) & (xc < 135) & (yc > -51) & (yc < 31))
    omit |= (xc > 39) & (xc < 53) & (yc > -15) & (yc < 25)
    omit |= (xc < -70) & (xc > -164) & (yc > -18) & (yc < 78)
    omit |= (xc < -88) & (xc > -164) & (yc > -37) & (yc < -18)
    ids = np.arange(x.size).reshape(x.shape)
    quads = np.stack([ids[:-1,:-1], ids[:-1,1:], ids[1:,1:], ids[1:,:-1]], axis=2)
    used, remap = np.unique(quads[~omit], return_inverse=True)
    xyz = np.stack([x,y,z], axis=2).reshape(-1,3)[used]
    wind = paving.mesh(bpy.context.scene.collection, 'Wind', xyz.tolist(),
                       remap.reshape(-1,4).tolist(), [bpy.data.materials['Industrial / powder']], smooth=True)

    def height(u, v):
        i = np.clip(np.searchsorted(xs, u)-1, 0, len(xs)-2)
        j = np.clip(np.searchsorted(ys, v)-1, 0, len(ys)-2)
        a = np.clip((u-xs[i])/(xs[i+1]-xs[i]), 0, 1)
        b = np.clip((v-ys[j])/(ys[j+1]-ys[j]), 0, 1)
        return (z[j,i]*(1-a)+z[j,i+1]*a)*(1-b) + (z[j+1,i]*(1-a)+z[j+1,i+1]*a)*b

    return wind, height


def bake_crest(image, height):
    n = image.size[0]
    pitch = 486./n
    axis = (np.arange(n, dtype='f')+.5)*pitch-243
    detail = np.empty((n,n), 'f')
    for row in range(0, n, 64):
        u,v = np.meshgrid(axis, axis[row:row+64])
        blend = fade(0, 15, np.minimum(X-np.abs(u), Y-np.abs(v)))
        detail[row:row+64] = -.1 + blend*(finishes.drifting(u,v)+.1) - height(u,v)
    dv, du = np.gradient(detail, pitch)
    pixels = np.empty((n,n,4), 'f')
    image.pixels.foreach_get(pixels.ravel())
    normals = pixels[:,:,:3]*2-1
    normals[:,:,0] -= du
    normals[:,:,1] -= dv
    pixels[:,:,:3] = normals / np.linalg.norm(normals, axis=2, keepdims=True)*.5+.5
    image.pixels.foreach_set(pixels.ravel())
    image.update()


def gravel(group, height):
    """Keep the larger stones at their original sites on the new macro relief."""
    class Stones(paving.Set):
        def box(self, x, y, dx, dy, lo, hi, paint, cut=0, a=0):
            if dx < 1.50 or (x < -37 and (-55 < y < -19 or 28 < y < 58)):
                return
            dz = height(x, y) - (lo+.62)
            super().box(x, y, dx, dy, lo+dz-.15, hi+dz, paint, cut, a)

    paving.Set = Stones
    obj = paving.debris(group)
    # The five stone tints use identical metal/roughness. A single vertex
    # colour stream keeps the optional stones to one primitive.
    mesh = obj.data
    color = mesh.color_attributes.new(name='Stone', type='BYTE_COLOR', domain='CORNER')
    rgba = [mat.diffuse_color[:] for mat in mesh.materials]
    for polygon in mesh.polygons:
        for index in polygon.loop_indices:
            color.data[index].color = rgba[polygon.material_index]
    mat = finishes.material('Gravel', [255,255,255], .87, .02)
    tree = mat.node_tree
    attribute = tree.nodes.new('ShaderNodeVertexColor')
    attribute.layer_name = color.name
    tree.links.new(attribute.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
    mesh.materials.clear()
    mesh.materials.append(mat)
    obj.name = 'Gravel'
    return obj


def maps(height):
    for image in bpy.data.images:
        if not image.packed_file:
            continue
        name = image.name
        if name.startswith(('road-', 'powder-')):
            size = 512 if '-orm' in name else 1024
        elif name.startswith('Foundry pigment'):
            size = 256
        else:
            size = 128
        image.scale(size, size)
        if name == 'powder-normal.png':
            bake_crest(image, height)
        image.pack()
    # Blender's bump node uses a pigment image as a scalar height. Exporting
    # the very same RGB directly as tangent-space normal turns steel sideways.
    for material in bpy.data.materials:
        if material.name.startswith('Foundry / '):
            tree = material.node_tree
            for link in list(tree.nodes['Principled BSDF'].inputs['Normal'].links):
                tree.links.remove(link)


def merge(name, *objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    obj = objects[0]
    bpy.context.view_layer.objects.active = obj
    if len(objects) > 1:
        bpy.ops.object.join()
    obj.name = name
    return obj


def export(objects):
    bpy.ops.object.select_all(action='DESELECT')
    total = 0
    for obj in objects:
        obj.select_set(True)
        mesh = obj.data
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.triangulate(bm, faces=[face for face in bm.faces if len(face.verts)>4],
                              ngon_method='EAR_CLIP')
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        tris = len(mesh.loop_triangles)
        total += tris
        bounds = np.array([obj.matrix_world @ v.co for v in mesh.vertices])[:,[0,2,1]]
        bounds[:,2] *= -1
        print(obj.name, tris, 'triangles  XYZ', bounds.min(0).round(2), bounds.max(0).round(2))
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(filepath=str(TARGET), export_format='GLB', use_selection=True,
                              export_yup=True, export_animations=False, export_lights=False,
                              export_cameras=False, export_tangents=False, export_image_format='JPEG',
                              export_jpeg_quality=86, export_image_quality=86)
    print(TARGET.name, total, 'triangles,', TARGET.stat().st_size, 'bytes')


def main():
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False, use_scripts=False)
    group = bpy.context.scene.collection
    # Reuse the source generators in this one-off Blender process. Slabs,
    # winding, UV projections, materials and individual pipe routes stay authored.
    paving.Set = RoadBatch
    wall._Batch = FoundryBatch
    wall._palette = lambda: {m.name.split(' / ')[1]: m for m in bpy.data.materials
                              if m.name.startswith('Foundry / ')}
    carrier, plates, apron, rails, teeth, drains, bolts, scuffs = paving.causeway(
        group, bpy.data.materials['Industrial / road'], lab=True)
    structure, reinforcement, fittings, mains = wall.create(group)
    wind, height = wind_field()
    maps(height)
    src = bpy.data.objects
    export([merge('Road', carrier, plates, rails, teeth, drains), merge('Apron', apron), wind,
            gravel(group, height),
            merge('Fasteners', bolts, scuffs), merge('Foundry', structure, reinforcement, mains),
            merge('Fittings', fittings),
            merge('Shaft', src['E08-03 / Flange'], src['E08-03 / Inner structure'],
                  src['E08-03 / Service loop']),
            merge('Jib', src['E08-03 / Jib and hoist'])])


if __name__ == '__main__':
    main()
