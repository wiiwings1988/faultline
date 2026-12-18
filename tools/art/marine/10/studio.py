"""Render the authored high model in Blender, without the game or a browser."""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

project=Path(__file__).resolve().parents[4]
art=project/'docs/units/marine'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
bpy.ops.import_scene.gltf(filepath=str(project/'assets/units/marine/10/Marine-10-High.glb'))
scene.render.engine='CYCLES'
scene.cycles.samples=28
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
world=scene.world=bpy.data.worlds.new('Foundry')
world.use_nodes=True
back=world.node_tree.nodes.get('Background')
back.inputs[0].default_value=(.287,.314,.354,1)
back.inputs[1].default_value=.6
target=Vector((0,0,(889-470.5)/370))
def point(obj,goal):
    obj.rotation_euler=(goal-obj.location).to_track_quat('-Z','Y').to_euler()
def soft(name,location,power,tint,w,h):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=power
    light.color=tint
    light.shape='RECTANGLE';light.size=w;light.size_y=h
    obj=bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location=location
    point(obj,target)
    if name in ('Upper strip','Fill'):obj.visible_glossy=False
soft('Upper strip',(-3.1,-2.5,5.9),379,(1,.90,.76),3.6,.68)
soft('Steel sky',(2.7,-1.4,4.4),211,(1,.94,.84),1.2,.83)
soft('Rim',(-2.4,2.7,3.65),494,(.64,.78,1),3.1,1.32)
soft('Horizon',(4.6,.9,2.1),105,(1,.72,.49),1.5,.24)
soft('Floor bounce',(-2.3,-3.6,1.2),105,(1,.85,.74),2.4,1.4)
soft('Fill',(.4,-4.6,1.95),95,(.86,.92,1),2.2,2.1)
bpy.ops.mesh.primitive_plane_add(size=180,location=(0,0,-.002))
ground=bpy.context.object
mat=bpy.data.materials.new('Deck')
mat.use_nodes=True
deck=mat.node_tree.nodes.get('Principled BSDF')
deck.inputs['Base Color'].default_value=(.008,.013,.019,1)
deck.inputs['Roughness'].default_value=.84
deck.inputs['Specular IOR Level'].default_value=.1
deck.inputs['Emission Color'].default_value=(.016,.024,.035,1)
deck.inputs['Emission Strength'].default_value=.72
ground.data.materials.append(mat)
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
def expose(name,angle,elevation,width,resolution):
    cam.data.ortho_scale=width
    cam.location=target+Vector((8*math.sin(angle),-8*math.cos(angle),8*math.tan(elevation)))
    point(cam,target)
    scene.render.resolution_x,scene.render.resolution_y=resolution
    scene.render.filepath=str(art/('Marine-10-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
if '--reverse' not in sys.argv:
    expose('Front',0,math.atan(.082),1030/370,(1545,1412))
if '--views' in sys.argv or '--reverse' in sys.argv:
    expose('Field',-.17,math.radians(40),3.18,(1120,1120))
    expose('Rear',math.pi+.77,math.radians(33),3.25,(1120,1120))
