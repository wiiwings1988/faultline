"""Build or render an authored component study. Does not read or start the game."""
from pathlib import Path
import sys, math, bpy
from mathutils import Vector as V, Quaternion
from collections import defaultdict
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import wing_01k as wing

args=sys.argv[sys.argv.index('--')+1:]if '--' in sys.argv else []
OUT=wing.ROOT/'output/Reaper-01'
DOC=wing.ROOT/'docs/units/sc2_reaper'
OUT.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.frame_start=1;sc.frame_end=288;sc.render.fps=24
sc.render.engine='CYCLES'
sc.cycles.samples=9
sc.cycles.max_bounces=4
sc.cycles.use_denoising=True
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=-.56
sc.world=bpy.data.worlds.new('Foundry / vault')
sc.world.color=(.23,.27,.33)
from finish_01 import group_hardware,new_paints,finish,lights,colorway,aim
mats=new_paints()
root=wing.part('01K / right study',None)
pose=wing.build(mats,root)
root.scale=(.002,)*3
pose(1)

group_hardware()
def animate():
    controls=[o for o in sc.objects if o.type=='EMPTY' and o!=root]
    for o in controls:o.empty_display_size=6;o.hide_render=True
    curves={}
    for f in range(1,289):
        pose(f)
        for o in controls:
            for attr in ['location','rotation_quaternion'if o.rotation_mode=='QUATERNION' else 'rotation_euler','scale']:
                seq=curves.setdefault((o,attr),[])
                v=getattr(o,attr).copy()
                if seq and attr=='rotation_quaternion' and v.dot(seq[-1])<0:v.negate()
                seq.append(v)
    for (o,attr),seq in curves.items():
        if all(v==seq[0]for v in seq):continue
        for f,v in enumerate(seq,1):
            setattr(o,attr,v);o.keyframe_insert(data_path=attr,frame=f)
    for action in bpy.data.actions:
        for layer in action.layers:
            for strip in layer.strips:
                for chan in strip.channelbags:
                    for fc in chan.fcurves:
                        for k in fc.keyframe_points:k.interpolation='LINEAR'
    for frame,key in [(1,'01 Hover'),(17,'02 Unlock'),(34,'03 Axial exit'),(51,'04 Tip fan'),(76,'05 Intercept'),(86,'06 Disengage'),(115,'07 Align'),(133,'08 Dock'),(188,'09 Stowed'),(207,'10 Hand clearance'),(238,'11 Unfold')]:
        sc.timeline_markers.new(key,frame=frame)
    sc.frame_set(1)
if 'asset' in args:
    animate()
    # Map Blender +Y forward to the project's glTF +Z forward.
    root.rotation_euler.z=math.pi
    bpy.ops.export_scene.gltf(filepath=str(OUT/'Reaper-01K-Right.glb'),export_format='GLB',
        export_animations=True,export_frame_range=True,export_animation_mode='ACTIVE_ACTIONS',
        export_nla_strips_merged_animation_name='01K_WingAssembly',
        export_force_sampling=True,export_yup=True,export_cameras=False,export_lights=False)
    root.rotation_euler.z=0
for key in mats:finish(key)
cam,back=lights((.79,-.3,1.64))
def shot(t,yaw,tilt,target,span,width,height,red=False):
    if 'asset' in args:sc.frame_set(t)
    else:pose(t)
    colorway(red)
    sc.render.resolution_x=width;sc.render.resolution_y=height
    a,b=map(math.radians,(yaw,tilt));ctr=V(target)*.002
    cam.location=ctr+V((math.sin(a)*math.cos(b),-math.cos(a)*math.cos(b),math.sin(b)))*11
    aim(cam,ctr)
    cam.data.ortho_scale=span*.002
    back.scale=(span*.0017,)*3
    back.location.x=-.12*span*.002;back.location.y=.10*span*.002
views={
 'Parked':(192,0,0,(172,-125,561),606,840,1162),
 'Side':(192,90,0,(152,-128,561),606,840,1162),
 'Inside':(192,-90,0,(152,-128,561),606,840,1162),
 'Plate':(192,180,0,(172,-125,561),606,840,1162),
 'Top':(76,180,89.999,(435,-104,813),1150,1380,648),
 'Below':(76,0,-89.999,(435,-104,813),1150,1380,648),
 'Seat':(127,43,25,(342,-177,546),526,954,803),
 'Extending':(265,34,21,(388,-92,743),1210,1080,1040),
 'Deploy':(77,10,20,(431,-89,899),1340,1440,1320),
 'Fold':(192,33,12,(151,-110,567),871,1160,1160),
 'Outer':(192,105,13,(133,-102,570),884,1160,1160),
 'Lift':(1,-8,26,(413,-96,904),1330,1392,1320),
 'Reach':(210,62,11,(126,-73,655),1250,1184,1184),
 'Arc':(206,85,7,(126,-33,643),1192,1184,1184),
 'Spin':(45,47,29,(375,-165,532),853,1260,972),
 'Front':(76,152,27,(422,-95,881),1410,1440,1320,True),
 'Crest':(189,116,10,(158,0,749),300,1080,900),
 'Stamp':(1,4,6,(650,-150,1117),503,1080,750),
 'Cannon':(77,146,33,(835,-80,577),330,1152,840),
}
if 'asset' in args:
    shot(*views['Lift'])
    sc.render.filepath='//Reaper-01K-'
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type=='VIEW_3D':
            area.spaces.active.overlay.show_overlays=False
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.shading.color_type='MATERIAL'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Reaper-01K-Right.blend'),compress=True)
for key in args:
    if key not in views:continue
    shot(*views[key])
    sc.render.filepath=str(DOC/('Reaper-01K-'+key+'.png'))
    bpy.ops.render.render(write_still=True)
