"""Compose real meshes at the same world scale, with the saved studio and poses."""
from pathlib import Path
from math import radians,sin,cos
import bpy
from mathutils import Matrix as M,Vector as V
sc=bpy.context.scene
cam=sc.camera
art=Path(__file__).resolve().parents[4]/'docs/units/sc2_reaper'
source=[o for o in bpy.data.objects['Reaper01L'].children_recursive if o.type=='MESH']
for o in source:o.hide_render=True
sc.render.resolution_percentage=100
def render(name,actors,az,el,centre,span,w,h):
    objects=[]
    for key,idx,x,y,yaw in actors:
        sc.frame_set(sc.timeline_markers[key].frame+idx)
        transform=M.Translation((x,y,0))@M.Rotation(radians(yaw),4,'Z')
        for part in source:
            item=bpy.data.objects.new('Cast',part.data)
            sc.collection.objects.link(item)
            item.matrix_world=transform@part.matrix_world
            objects.append(item)
    a=radians(az);b=radians(el)
    target=V(centre)
    cam.location=target+V((sin(a)*cos(b),-cos(a)*cos(b),sin(b)))*18
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=span
    sc.render.resolution_x=w;sc.render.resolution_y=h
    sc.render.filepath=str(art/('Reaper-01L-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
    for o in objects:bpy.data.objects.remove(o,do_unlink=True)
render('Modes',[('stand',0,2.07,0,-24),('hover',0,-.94,0,-12)],180,13,(0,0,1.72),6.29,1880,1220)
render('Formation',[('intercept',60,x,y,0) for x,y in [(0,1.78),(2.34,-1.42),(-2.34,-1.42)]],160,40,(0,0,1.56),10.48,1520,1030)
render('Size',[('stand',0,3.89,0,0),('hover',4,1.05,0,0),('intercept',60,-3.05,0,0)],180,40,(0,0,1.61),11.28,452,164)
