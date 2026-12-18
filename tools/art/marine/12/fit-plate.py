"""Local, same-pose Marine 12 B/B2 contact sheets.

blender --factory-startup --background --python-exit-code 1 --python tools/art/marine/12/fit-plate.py

The SC2 source supplies joints only. Temporary scene instances are discarded
on exit. The only deliverables are the Fit and Poses PNGs of the custom suits.
"""
from pathlib import Path
import json
import math
import struct
import subprocess
import tempfile

import bpy
from mathutils import Matrix, Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
NODE = ['node', str(HERE/'fit-plate.mjs')]


def pose_instance(scene, raw, pose, path):
    """Retain the complete B or B2 mesh, bind matrices and material layers."""
    end = 20 + struct.unpack_from('<I', raw, 12)[0]
    model = json.loads(raw[20:end])
    for node in model['nodes']:
        if node.get('name') in pose:
            node.update(pose[node['name']])
    data = json.dumps(model, separators=(',', ':')).encode('utf8')
    data += b' '*(-len(data) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 20+len(data)+len(raw)-end,
                         len(data), b'JSON')
    path.write_bytes(header+data+raw[end:])
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objects = set(scene.objects)-before
    roots = [(o, o.matrix_world.copy()) for o in objects if o.parent is None]
    meshes = [o for o in objects if o.type == 'MESH']
    return roots, meshes


def aim(obj, target):
    obj.rotation_euler = (target-obj.location).to_track_quat('-Z', 'Y').to_euler()


def studio(scene):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.cycles.seed = 12
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Foundry')
    scene.world.color = (.195, .22, .27)
    # Every exposure has one suit at the scene origin. Avoid mutual shadows
    # and changes in light falloff from lining up several suits in one render.
    for name, pos, tint, w, h, energy in [
        ('Key', (-4.2,-4,6.6), (1,.91,.80), 5.3,1.6,1260),
        ('Edge', (3.7,1.6,4.9), (.59,.73,1), 4.4,1.5,945),
        ('Fill', (3.6,-4.3,3.2), (.85,.92,1), 3.4,3.1,552),
        ('Roof', (-2.7,1.4,5.4), (.81,.88,1), 3.3,.81,610),
        ('Bounce', (0,-4,.95), (1,.75,.54), 6.9,.42,102)]:
        light = bpy.data.lights.new(name, 'AREA')
        light.energy = energy
        light.color = tint
        light.shape = 'RECTANGLE'
        light.size = w
        light.size_y = h
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = pos
        aim(obj, Vector((0,0,1.14)))

    # A continuous sweep keeps a background behind the true zero-elevation
    # side camera as well as beneath the 40 degree views.
    section = [(-30., 0.)]
    for i in range(33):
        a = (math.pi/2)*i/32
        section.append((2.2+3.8*math.sin(a), 3.8*(1-math.cos(a))))
    section.append((6., 16.))
    vertices = [(x,y,z) for y,z in section for x in (-30.,30.)]
    faces = [(i,i+1,i+3,i+2) for i in range(0,len(vertices)-2,2)]
    backdrop = bpy.data.meshes.new('Sweep')
    backdrop.from_pydata(vertices, [], faces)
    for face in backdrop.polygons:
        face.use_smooth = True
    deck = bpy.data.objects.new('Sweep', backdrop)
    scene.collection.objects.link(deck)
    mat = bpy.data.materials.new('Blue-grey floor')
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (.046,.060,.091,1)
    shader.inputs['Roughness'].default_value = .90
    shader.inputs['Emission Color'].default_value = (.019,.025,.037,1)
    shader.inputs['Emission Strength'].default_value = .92
    deck.data.materials.append(mat)

    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.sensor_fit = 'HORIZONTAL'
    return camera, deck


def shoot(scene, camera, deck, variants, name, window, folder):
    active = (name, window['clip'])
    for group, (roots, meshes) in variants.items():
        for obj in meshes:
            obj.hide_render = group != active
    # Rotate the stage around the bind origin, never a bone. In the original
    # Blender conversion +Z glTF is -Y, so the camera looks in from -Y.
    rotation = Matrix.Rotation(-window['az'], 4, 'Z')
    for obj, rest in variants[active][0]:
        obj.matrix_world = rotation @ rest
    el = window['el']
    # x/y specify the centre of the *union* in camera space. In particular,
    # B2 is never re-centred or rescaled to match B's projected height.
    target = Vector((window['x'], window['y']*math.sin(el), window['y']*math.cos(el)))
    camera.location = target + Vector((0., -18*math.cos(el), 18*math.sin(el)))
    aim(camera, target)
    camera.data.ortho_scale = window['span']
    # If the incoming pose dips below the studio floor, lower the cyclorama
    # for the entire sheet. Never push a foot or the root out of the floor.
    deck.location.z = window["floor"] if el > 0 else window["floor"] - .32
    scene.render.resolution_x = window['w']
    scene.render.resolution_y = window['h']
    scene.render.filepath = str(folder/(name+'-'+window['name']+'.png'))
    bpy.ops.render.render(write_still=True)


def main():
    study = json.loads(subprocess.check_output(NODE, cwd=ROOT))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    camera, deck = studio(scene)
    with tempfile.TemporaryDirectory(prefix='marine12-fit-') as directory:
        folder = Path(directory)
        variants = {}
        for name, path in study['files'].items():
            raw = (ROOT/path).read_bytes()
            for clip, pose in study['poses'][name].items():
                variants[name,clip] = pose_instance(scene, raw, pose, folder/(name+'-'+clip+'.glb'))
        for window in study['cameras']:
            for name in study['files']:
                if name == 'B' and window['name'] not in ('hero','right','field'):
                    continue
                shoot(scene, camera, deck, variants, name, window, folder)
        subprocess.run(NODE+['--publish', str(folder)], check=True, cwd=ROOT)


if __name__ == '__main__':
    main()
