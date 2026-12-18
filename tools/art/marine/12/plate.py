"""Offline still for the producer. Arrange three poses of the actual B asset."""
from pathlib import Path
import json, struct, subprocess, tempfile, math
import bpy
from mathutils import Matrix,Vector

here=Path(__file__).resolve().parent
root=here.parents[3]
source=json.loads(subprocess.check_output(['node',here/'plate.mjs'],cwd=root))
raw=(root/source['path']).read_bytes()
end=20+struct.unpack_from('<I',raw,12)[0]
output=root/'docs/units/marine/Marine-12-B-Poses.png'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.resolution_percentage=100
scene.render.resolution_x,scene.render.resolution_y=2180,898
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Hangar')
scene.world.color=(.195,.22,.27)

def place(i,x,angle):
    # Replace the local joint transforms in a temporary instance only.
    model=json.loads(raw[20:end])
    for node in model['nodes']:
        if node['name'] in source['poses'][i]:
            node.update(source['poses'][i][node['name']])
    data=json.dumps(model,separators=(',',':')).encode()
    data+=b' '*(-len(data)%4)
    header=struct.pack('<4sIII4s',b'glTF',2,20+len(data)+len(raw)-end,len(data),b'JSON')
    before=set(scene.objects)
    with tempfile.TemporaryDirectory() as folder:
        temp=Path(folder)/'B.glb'
        temp.write_bytes(header+data+raw[end:])
        bpy.ops.import_scene.gltf(filepath=str(temp))
    transform=Matrix.Translation((x,0,0))@Matrix.Rotation(-angle,4,'Z')
    for obj in set(scene.objects)-before:
        if not obj.parent:
            obj.matrix_world=transform@obj.matrix_world

place(0,-2.30,.39)
place(1,-.03,.81)
place(2,2.23,-.99)
target=Vector((0,0,1.14))
def look(obj):
    obj.rotation_euler=(target-obj.location).to_track_quat('-Z','Y').to_euler()

for name,xyz,tint,w,h,energy in [
    ('Key',(-4.2,-4,6.6),(1,.91,.80),5.3,1.6,1260),
    ('Edge',(3.7,1.6,4.9),(.59,.73,1),4.4,1.5,945),
    ('Fill',(3.6,-4.3,3.2),(.85,.92,1),3.4,3.1,552),
    ('Roof',(-2.7,1.4,5.4),(.81,.88,1),3.3,.81,610),
    ('Bounce',(0,-4,.95),(1,.75,.54),6.9,.42,102)]:
    light=bpy.data.lights.new(name,'AREA')
    light.energy=energy
    light.color=tint
    light.shape='RECTANGLE'
    light.size=w
    light.size_y=h
    obj=bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location=xyz
    look(obj)
bpy.ops.mesh.primitive_plane_add(size=180,location=(0,0,-.004))
ground=bpy.context.object
mat=bpy.data.materials.new('Deck')
mat.use_nodes=True
shader=mat.node_tree.nodes.get('Principled BSDF')
shader.inputs['Base Color'].default_value=(.053,.070,.10,1)
shader.inputs['Roughness'].default_value=.86
shader.inputs['Emission Color'].default_value=(.019,.025,.037,1)
shader.inputs['Emission Strength'].default_value=.92
ground.data.materials.append(mat)
bpy.ops.object.camera_add(location=(0,-18,1.14+18*math.tan(.135)))
camera=scene.camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.ortho_scale=6.76
look(camera)
scene.render.filepath=str(output)
bpy.ops.render.render(write_still=True)
