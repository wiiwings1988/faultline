"""Compare the actual authored GLBs in a neutral offline light rig at 40 degrees.
Run with blender --factory-startup --background --python-exit-code 1 --python tools/art/human/lineup.py
"""
from pathlib import Path
import bpy
import json
import math
import struct
import subprocess
import tempfile
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / 'docs/units'
MODELS = [
    ('medic/01/Medic-01C-Low.glb', -4.88, 14),
    ('marine/12/Marine-12-B2.glb', -1.73, 14),
    ('firebat/07/Firebat-07-Low.glb', 1.66, 13),
    ('sc2_scv/01/SCV-01-Low.glb', 5.04, 12.6),
]


def linear(rgb):
    def channel(byte):
        c = byte / 255.0
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return [channel(n) for n in bytes.fromhex(rgb)]


def prepare(asset, path, red):
    src = ROOT / 'assets/units' / asset
    if asset.startswith('medic/'):
        subprocess.run(['node', str(ROOT / 'tools/art/medic/01/pose.mjs'), str(src),
                        'Stand', '.01', str(path), 'red' if red else 'blue'], cwd=ROOT, check=True)
        return
    raw = src.read_bytes()
    end = 20 + struct.unpack_from('<I', raw, 12)[0]
    gltf = json.loads(raw[20:end])
    # Use the exported rest poses. Approximate the game-only team/metal
    # response without overriding any of the newly authored plate colours.
    gltf.pop('animations', None)
    for material in gltf['materials']:
        paint = material['name']
        pbr = material['pbrMetallicRoughness']
        if asset.startswith('marine/'):
            if red and material.get('extras', {}).get('playerColor'):
                pbr['baseColorFactor'] = linear('E43724') + [1]
            continue
        if paint == 'cast':
            pbr['baseColorFactor'] = linear('948F87') + [1]
        pbr['metallicFactor'] = pbr.get('metallicFactor', 1) * .72
        if paint == 'team' or 'heat' in paint:
            tint = linear('FF3419' if red else '1265FF')
            pbr['baseColorFactor'] = tint + [1]
            material['emissiveFactor'] = [v * (.18 if paint == 'team' else 1) for v in tint]
    head = json.dumps(gltf, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    path.write_bytes(raw[:8] + struct.pack('<II', 20+len(head)+len(raw)-end, len(head))
                     + b'JSON' + head + raw[end:])


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()


def render(red, temp):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.seed = 21
    scene.cycles.max_bounces = 4
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 2256
    scene.render.resolution_y = 648
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Dome')
    scene.world.color = (.26,.30,.38)
    for i, (pos, col, w, h, power) in enumerate([
        ((-5,-9,13),(1,.95,.9),19,7,4400), ((6,-3,9),(.8,.9,1),14,7,2100),
        ((0,6,8),(.77,.88,1),16,3,2760), ((-6,-4,4),(1,.79,.54),12,2,550)]):
        light = bpy.data.lights.new('Studio'+str(i), 'AREA')
        light.shape='RECTANGLE'
        light.size=w
        light.size_y=h
        light.color=col
        light.energy=power
        lamp = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(lamp)
        lamp.location = pos
        aim(lamp, (0,0,1))
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.005))
    deck = bpy.context.object
    paint = bpy.data.materials.new('Mineral grey')
    paint.use_nodes = True
    bs=paint.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(.038,.048,.062,1)
    bs.inputs['Roughness'].default_value=.81
    deck.data.materials.append(paint)
    bpy.ops.object.camera_add()
    cam=scene.camera=bpy.context.object
    cam.data.type='ORTHO'
    cam.data.ortho_scale=13.95
    cam.data.sensor_fit='HORIZONTAL'
    target=Vector((0,-.03,1.25))
    cam.location=target+Vector((0,-math.cos(.70),math.sin(.70)))*35
    aim(cam,target)
    for i,(asset,x,scale) in enumerate(MODELS):
        path = temp / f'unit-{i}.glb'
        prepare(asset, path, red)
        previous = set(scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(path))
        transform = Matrix.Translation((x,0,0)) @ Matrix.Rotation(math.radians(154 if red else -20),4,'Z') @ Matrix.Scale(scale/14,4)
        for obj in set(scene.objects) - previous:
            if obj.parent is None:
                obj.matrix_world=transform @ obj.matrix_world
    scene.render.filepath=str(DEST / ('Human-Paint-Red.png' if red else 'Human-Paint-Blue.png'))
    bpy.ops.render.render(write_still=True)


with tempfile.TemporaryDirectory() as folder:
    for red in (False, True):
        render(red, Path(folder))
