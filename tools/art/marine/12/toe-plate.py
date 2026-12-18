"""B2 Walk. Rebuild using Blender from the project root.

blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/toe-plate.py

Temporary data comes from the actual skinned vertices in the local viewer.
The side camera is parallel to the ground and no plane clips the toes.
"""
from pathlib import Path
import json
import subprocess
import tempfile

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
NODE = ['node', str(HERE/'toe-plate.mjs')]


def look(obj, goal):
    obj.rotation_euler = (goal-obj.location).to_track_quat('-Z', 'Y').to_euler()


def studio(scene, meta):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.cycles.seed = 12
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = meta['width']
    scene.render.resolution_y = meta['height']
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Inspection studio')
    scene.world.color = (.195, .22, .27)
    # Keep a single, stationary light rig for every card. Only the camera
    # follows the horizontal travel of the leg. No floor or artificial shadow.
    target = Vector((0., -.34, .43))
    for name, pos, tint, w, h, energy in [
        ('Key', (-3.6,-4.4,5.7), (1,.91,.80), 4.6,1.6,985),
        ('Edge', (3.7,1.8,4.4), (.64,.76,1), 4.2,1.3,732),
        ('Fill', (3.6,-4.3,2.5), (.88,.92,1), 3.5,3.1,485),
        ('Roof', (-2.7,1.4,4.3), (.81,.88,1), 3.3,.81,490),
        ('Bounce', (0,-4,-.55), (1,.80,.66), 5.9,.42,118)]:
        light = bpy.data.lights.new(name, 'AREA')
        light.energy = energy
        light.color = tint
        light.shape = 'RECTANGLE'
        light.size, light.size_y = w, h
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = pos
        look(obj, target)
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.sensor_fit = 'HORIZONTAL'
    camera.data.ortho_scale = meta['width']/meta['pixelsPerMetre']
    return camera


def material(batch, cache):
    key = batch['mat'], batch['metalness'], batch['roughness']
    if key not in cache:
        mat = bpy.data.materials.new(batch['mat'])
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        shader = nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = batch['roughness']
        shader.inputs['Metallic'].default_value = batch['metalness']
        paint = nodes.new('ShaderNodeVertexColor')
        paint.layer_name = 'B2'
        mat.node_tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
        cache[key] = mat
    return cache[key]


def place(scene, batch, sign, cache):
    pts, ix, rgb = batch['positions'], batch['faces'], batch['colors']
    # R: look from -X, so +Z goes right. L: look from +X, so +Z goes left.
    # This is a change of axes with determinant +1. World Y is always kept.
    vertices = [(-sign*pts[i+2], -sign*pts[i], pts[i+1]) for i in range(0, len(pts), 3)]
    faces = list(zip(ix[::3], ix[1::3], ix[2::3]))
    data = bpy.data.meshes.new(batch['mat'])
    data.from_pydata(vertices, [], faces)
    # Preserve the hard-edge splits and rebuild lighting normals after flex.
    for face in data.polygons:
        face.use_smooth = True
    paint = data.color_attributes.new(name='B2', type='FLOAT_COLOR', domain='POINT')
    for i, value in enumerate(paint.data):
        value.color = (*rgb[3*i:3*i+3], 1.)
    data.materials.append(material(batch, cache))
    obj = bpy.data.objects.new(batch['mat'], data)
    scene.collection.objects.link(obj)
    return obj


def main():
    payload = json.loads(subprocess.check_output(NODE, cwd=ROOT))
    meta = payload['meta']
    sign = -1 if meta['side'] == 'R' else 1
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    camera = studio(scene, meta)
    cache = {}
    columns = {row['id']: col for col in meta['columns'] for row in col['rows']}
    with tempfile.TemporaryDirectory(prefix='marine12-toes-') as directory:
        for shot in payload['shots']:
            col = columns[shot['id']]
            objects = [place(scene, mesh, sign, cache) for mesh in shot['meshes']]
            target = Vector((col['cx'], 0., meta['cy']))
            camera.location = target+Vector((0., -8., 0.))
            look(camera, target)
            scene.render.filepath = str(Path(directory)/(shot['id']+'.png'))
            bpy.ops.render.render(write_still=True)
            for obj in objects:
                mesh = obj.data
                bpy.data.objects.remove(obj, do_unlink=True)
                bpy.data.meshes.remove(mesh)
        subprocess.run(NODE+['--compose', directory], input=json.dumps(meta).encode(),
                       cwd=ROOT, check=True)


if __name__ == '__main__':
    main()
