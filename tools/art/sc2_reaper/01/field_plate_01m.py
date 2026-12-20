"""Actual field geometry in three poses, not a gameplay capture."""
import bpy,math,sys,subprocess,tempfile
from mathutils import Matrix as M,Vector as V
from pathlib import Path
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here))
import finish_01 as lights
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=10;sc.cycles.max_bounces=4;sc.cycles.use_denoising=True
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=-.28
sc.world=bpy.data.worlds.new('Foundry');sc.world.color=(.23,.27,.33)
with tempfile.TemporaryDirectory() as d:
    f=Path(d)/'field.glb'
    subprocess.run(['node',str(here/'field-plate-01m.mjs'),str(f)],check=True)
    bpy.ops.import_scene.gltf(filepath=str(f))
cam,bg=lights.lights((0,0,1.18));bg.hide_render=True
bpy.ops.mesh.primitive_plane_add(size=180,location=(0,0,-.004))
mat=bpy.data.materials.new('Floor');mat.use_nodes=True
p=mat.node_tree.nodes.get('Principled BSDF')
p.inputs['Base Color'].default_value=(.037,.056,.086,1);p.inputs['Roughness'].default_value=.84
bpy.context.object.data.materials.append(mat)
dest=here.parents[3]/'docs/units/sc2_reaper'
for name,el,w,h in [('Formation',40,1630,712),('AtScale',40,292,127)]:
    aim=V((0,0,.94));b=math.radians(el)
    cam.location=aim+V((0,-math.cos(b),math.sin(b)))*15
    lights.aim(cam,aim);cam.data.ortho_scale=7.3
    sc.render.resolution_x=w;sc.render.resolution_y=h;sc.render.resolution_percentage=100
    sc.render.filepath=str(dest/('Reaper-01M-Field-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
