"""Render authored views, independent of the main game."""
import bpy, math, subprocess, sys, tempfile
from mathutils import Matrix, Vector
from pathlib import Path
here=Path(__file__).resolve().parent
root=here.parents[3]
dest=root/'docs/units/medic'
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
views={
 'Portrait':('Stand',.01,18,8,1.05,.03,256,256),
 'Lineup':('Stand',.01,0,40,9.05,.13,1920,900),
 'Low':('Stand',.01,17,8,2.63,.0,1152,1152),
 'Face':('Stand',.01,22,3,.94,.035,928,796),
 'Walk':('Walk',.17,25,14,3.02,.0,1080,956),
 'Field':('Spell',.30,29,40,3.00,.18,1200,1056),
 'Rear':('Stand',.01,-153,40,2.93,.0,1120,946),
 'Front':('Stand',.01,0,0,2.63,.0,934,934),
 'Right':('Stand',.01,-90,0,2.63,.0,934,934),
 'Left':('Stand',.01,90,0,2.63,.0,934,934),
 'Back':('Stand',.01,180,0,2.63,.0,934,934),
 'Top':('Stand',.01,0,89.999,2.63,.0,934,934),
 'Spell':('Spell',.30,65,9,3.03,.25,1152,1056),
}
def aim(obj,target):
 obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def studio(key):
 clip,t,yaw,tilt,span,depth,w,h=views[key]
 bpy.ops.wm.read_factory_settings(use_empty=True)
 scene=bpy.context.scene
 with tempfile.TemporaryDirectory() as d:
  tmp=Path(d)/'frame.glb'
  paint={'Rear':'red'}.get(key,'blue')
  subprocess.run(['node',str(here/'pose.mjs'),str(root/'assets/units/medic/01/Medic-01C-Low.glb'),clip,str(t),str(tmp),paint],check=True)
  bpy.ops.import_scene.gltf(filepath=str(tmp))
  if key=='Lineup':
   def place(objects,x,scale):
    transform=Matrix.Translation((x,0,0)) @ Matrix.Rotation(math.radians(-19),4,'Z') @ Matrix.Scale(scale,4)
    for obj in objects:
     if obj.parent is None:obj.matrix_world=transform@obj.matrix_world
   place(set(scene.objects),0,1)
   for x,scale,asset in [
     (-2.50,1,'assets/units/marine/12/Marine-12-B2.glb'),
     (2.47,13/14,'assets/units/firebat/07/Firebat-07-Low.glb')]:
    original=set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(root/asset))
    place(set(scene.objects)-original,x,scale)
 scene.render.engine='CYCLES'
 scene.cycles.samples=12
 scene.cycles.max_bounces=4
 scene.cycles.use_denoising=True
 scene.render.resolution_percentage=100
 scene.render.resolution_x=w
 scene.render.resolution_y=h
 scene.render.image_settings.file_format='PNG'
 scene.view_settings.view_transform='AgX'
 scene.view_settings.look='AgX - Medium High Contrast'
 scene.world=bpy.data.worlds.new('Foundry')
 scene.world.color=(.24,.285,.36)
 for name,pos,c,width,height,power in [
  ('softbox',(-4.4,-5.1,7.3),(1,.92,.8),5,3,1040),
  ('fill',(5,-4,3.9),(.8,.91,1),3.8,4,649),
  ('rim',(4,3.8,6.7),(.61,.78,1),4.5,1.75,1300),
  ('bay',(-3.8,2.9,3.8),(1,.64,.32),3.5,1.9,560),
  ('edge',(-1,-5,2.0),(1,.87,.73),3,.65,102)]:
  lamp=bpy.data.lights.new(name,'AREA');lamp.shape='RECTANGLE'
  lamp.size=width;lamp.size_y=height;lamp.energy=power;lamp.color=c
  ob=bpy.data.objects.new(name,lamp);scene.collection.objects.link(ob)
  ob.location=pos;aim(ob,(0,0,1.33))
 bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.003))
 floor=bpy.context.object
 if tilt==0:floor.hide_render=True
 if key=='Portrait':
  floor.hide_render=True
  scene.render.film_transparent=True
 mat=bpy.data.materials.new('deck');mat.use_nodes=True
 bsdf=mat.node_tree.nodes.get('Principled BSDF')
 bsdf.inputs['Base Color'].default_value=(.027,.046,.073,1)
 bsdf.inputs['Roughness'].default_value=.84
 floor.data.materials.append(mat)
 bpy.ops.object.camera_add()
 cam=scene.camera=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=span
 cam.data.sensor_fit='HORIZONTAL'
 a=math.radians(yaw);b=math.radians(tilt)
 target=Vector((-.036,-depth,{'Portrait':1.80,'Face':1.977,'Lineup':1.47}.get(key,1.095)))
 cam.location=target+Vector((math.cos(b)*math.sin(a),-math.cos(a)*math.cos(b),math.sin(b)))*32
 aim(cam,target)
 scene.render.filepath=str(root/'assets/units/medic/01/portrait.png' if key=='Portrait' else dest/('Medic-01C-'+key+'.png'))
 bpy.ops.render.render(write_still=True)
for key in args or views:studio(key)
