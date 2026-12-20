"""Build 01L in Blender. The poses drive both preview stills and the GLB."""
import bpy,sys,math
from pathlib import Path
from mathutils import Vector as V
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
import rig_01l as rig,finish_01 as studio
from wing_01k import ROOT,part
args=sys.argv[sys.argv.index('--')+1:]if '--'in sys.argv else []
out=ROOT/'output/Reaper-01';dest=ROOT/'docs/units/sc2_reaper'
glb=ROOT/'assets/showcase/reaper/Reaper-01L.glb'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=9
sc.cycles.max_bounces=4
sc.cycles.use_denoising=True
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.fps=30
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=-.56
sc.world=bpy.data.worlds.new('Foundry / studio')
sc.world.color=(.225,.267,.32)
mats=studio.new_paints()
root=part('Reaper01L',None)
pose=rig.build(mats,root)
root.scale=(.002,)*3
pose('stand',0)
studio.group_hardware()
if 'asset' in args:
    from bake_01l import bake
    glb.parent.mkdir(parents=True,exist_ok=True)
    starts=bake(sc,root,pose,rig.duration,glb)
for key in mats:studio.finish(key)
cam,back=studio.lights((0,0,1.48))
back.hide_render=True
mesh=bpy.data.meshes.new('Platform')
mesh.from_pydata([(-120,-120,0),(120,-120,0),(120,120,0),(-120,120,0)],[],[(0,1,2,3)])
floor=part('Platform',None,(0,0,-.004),mesh)
mat=bpy.data.materials.new('Gunmetal background');mat.use_nodes=True
bsdf=mat.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value=(.026,.044,.075,1)
bsdf.inputs['Roughness'].default_value=.78
floor.data.materials.append(mat)
views={
 'Stand':('stand',0,152,12,(0,0,480),1110,1100,1240),
 'Back':('stand',0,12,12,(0,-70,467),1090,1100,1240),
 'Side':('walk',10,96,9,(0,-30,500),1320,1200,1152),
 'Run':('walk',7,139,18,(0,0,496),1400,1260,1120),
 'Attack':('attack',4,147,14,(0,40,496),1240,1200,1192),
 'KD8':('spell',6,119,9,(0,-18,637),1410,1200,1210),
 'Jump':('jump',33,143,24,(0,-41,955),2320,1560,1430),
 'Hover':('hover',8,160,16,(0,-39,997),2290,1680,1480),
 'Rear':('hover',8,-3,22,(0,-59,1040),2280,1660,1430),
 'Intercept':('intercept',60,15,32,(0,-37,1007),2350,1660,1450),
 'Salvo':('intercept',60,164,24,(0,-58,1030),2240,1660,1430),
 'Recall':('recall',29,36,27,(0,-51,995),2620,1550,1440),
 'Dive':('strafe',5,142,34,(0,-83,1020),2390,1680,1500,True),
 'Helmet':('hover',7,154,8,(20,60,1278),450,1152,920),
 'Field':('stand',8,141,40,(0,-29,455),1270,1232,1120),
 'Over':('hover',8,-40,40,(0,-52,1030),2410,1580,1450,True),
}
def shot(key,i,az,el,target,span,w,h,red=False):
    if 'asset' in args:sc.frame_set(starts[key]+i)
    else:pose(key,i)
    studio.colorway(red)
    a,b=map(math.radians,(az,el))
    target=V(target)*.002
    cam.location=target+V((math.sin(a)*math.cos(b),-math.cos(a)*math.cos(b),math.sin(b)))*13
    studio.aim(cam,target)
    cam.data.ortho_scale=span*.002
    back.scale=(span*.00165,)*3
    sc.render.resolution_x=w;sc.render.resolution_y=h
if 'asset'in args:
    shot(*views['Salvo'])
    sc.render.filepath='//Reaper-01L-'
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type=='VIEW_3D':
            area.spaces.active.overlay.show_overlays=False
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.shading.color_type='MATERIAL'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Reaper-01L.blend'),compress=True)
for key in args:
    if key=='asset':continue
    shot(*views[key])
    sc.render.filepath=str(dest/('Reaper-01L-'+key+'.png'))
    bpy.ops.render.render(write_still=True)
