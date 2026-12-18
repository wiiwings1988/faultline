"""Two pose controllers on the actual Firebat 07 Low, one studio.

blender --factory-startup --background --python-exit-code 1 --python tools/art/firebat/08/plate.py
"""
import bpy
from mathutils import Matrix, Vector
from pathlib import Path
import json
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
COMMAND = ['node', str(HERE/'plate.mjs')]


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()


def studio(scene, spec):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = spec['width']
    scene.render.resolution_y = spec['height']
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Hangar')
    scene.world.color = (.20, .23, .29)
    for name, pos, tint, w, h, power in [
        ('Key', (-4.6,-6.2,7.1), (1,.91,.83), 6.7,2.3,1540),
        ('Rim', (4.,2.1,5.), (.79,.84,1), 5.2,1.7,1120),
        ('Fill', (3.9,-4.7,4.), (.82,.90,1), 5.4,3.4,790),
        ('Bay', (-3,1.5,5.8), (.85,.89,1), 3.8,1.35,784),
        ('Bounce', (0,-4,1.05), (1,.79,.64), 8.3,.63,141)
    ]:
        lamp = bpy.data.lights.new(name, 'AREA')
        lamp.energy = power
        lamp.color = tint
        lamp.shape = 'RECTANGLE'
        lamp.size, lamp.size_y = w, h
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = pos
        aim(obj, (0.,0.,1.36))
    # Horizontal projection makes Y=0 unambiguous at any depth. Draw that
    # datum behind the character in the layout. A floor mesh would conceal
    # the part of a tread that dips below the plane.
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.ortho_scale = spec['span']
    return cam


def expose(scene, camera, path, spec):
    for column in spec['columns']:
        target = Vector((column['cx'],0.,spec['cy']))
        camera.location = target+Vector((0.,-22.,0.))
        aim(camera, target)
        for shot in column['poses']:
            stem = path/shot['name']
            before = set(scene.objects)
            bpy.ops.import_scene.gltf(filepath=str(stem.with_suffix('.glb')))
            objects = set(scene.objects)-before
            # The only stage transform is rotation about the original Y-up
            # asset's vertical axis. No root, ankle or sole offsets.
            rot = Matrix.Rotation(-shot['yaw'], 4, 'Z')
            for obj in objects:
                if obj.parent is None:
                    obj.matrix_world = rot @ obj.matrix_world
            scene.render.filepath = str(stem.with_suffix('.png'))
            bpy.ops.render.render(write_still=True)
            for obj in objects:
                bpy.data.objects.remove(obj, do_unlink=True)


def main():
    with tempfile.TemporaryDirectory(prefix='firebat-pose-') as folder:
        spec = json.loads(subprocess.check_output(COMMAND+[folder], cwd=ROOT))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        camera = studio(scene, spec)
        expose(scene, camera, Path(folder), spec)
        subprocess.run(COMMAND+['--publish', folder], cwd=ROOT,
                       input=json.dumps(spec).encode('utf8'), check=True)


if __name__ == '__main__':
    main()
