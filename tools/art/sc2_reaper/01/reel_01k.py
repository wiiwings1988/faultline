"""Offline animation of the actual 01K Blender assembly, no game or browser capture."""
import bpy, math, subprocess, tempfile, os, sys
from pathlib import Path
from mathutils import Vector
from math import sin, cos, radians
folder=Path(bpy.data.filepath).parent
sc=bpy.context.scene
cam=sc.camera
bg=bpy.data.objects['Backdrop']
sc.render.resolution_x=900;sc.render.resolution_y=900
sc.render.resolution_percentage=100
sc.cycles.samples=3;sc.cycles.max_bounces=2;sc.cycles.use_denoising=True
sc.render.use_persistent_data=True
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.compression=15
def ease(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
def tween(a,b,t):
    return [x+(y-x)*ease(t) for x,y in zip(a,b)]
def shot(f):
    folded=(34,13,151,-110,563,923)
    reach=(78,11,126,-57,651,1220)
    wide=(11,25,427,-89,881,1360)
    if f<19:
        return tween(wide,(33,24,415,-131,856,1350),(f-1)/18)
    if f<65:
        return tween((58,23,352,-168,559,778),(19,34,513,-196,539,972),(f-19)/46)
    if f<87:
        return tween((147,33,718,-96,578,660),(159,29,720,-80,574,568),(f-65)/22)
    if f<137:
        v=tween((-8,24,425,-80,878,1378),(2,18,420,-80,884,1410),(f-87)/49)
        # Follow the outer feather as the pilot banks. The camera clears the
        # full tilted span and returns to the shoulder before the fold.
        bank=ease((f-87)/23)-ease((f-110)/27)
        return [v[0],v[1],v[2]-105*bank,v[3],v[4]+114*bank,v[5]+214*bank]
    if f<193:
        return tween((2,18,420,-80,884,1410),folded,(f-156)/35)
    if f<238:
        return reach
    return tween((29,12,190,-102,607,1130),wide,(f-238)/26)
def frame(f):
    sc.frame_set(f)
    yaw,pitch,x,y,z,span=shot(f)
    a,b=map(radians,(yaw,pitch))
    center=Vector((x,y,z))*.002
    cam.location=center+Vector((sin(a)*cos(b),-cos(a)*cos(b),sin(b)))*11
    cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=span*.002
    bg.scale=(span*.0017,)*3
    bg.location.x=-.12*span*.002;bg.location.y=.1*span*.002
if '--' in sys.argv:
    # Render a specific cut into a separate working directory.
    a,b,d=sys.argv[sys.argv.index('--')+1:]
    for f in range(int(a),int(b)+1):
        frame(f)
        sc.render.filepath=str(Path(d).resolve()/('%04d.png'%((f-188)%288)))
        bpy.ops.render.render(write_still=True)
else:
  with tempfile.TemporaryDirectory(prefix='01k-',dir=folder) as d:
    for idx,f in enumerate([*range(188,289),*range(1,188)]):
        frame(f)
        sc.render.filepath=str(Path(d)/('%04d.png'%idx))
        bpy.ops.render.render(write_still=True)
    # Encode only the frames from this take. Keep the previous reel until encoding succeeds.
    path=Path(d)/'right.mp4'
    subprocess.run(['ffmpeg','-v','error','-framerate','24','-i',str(Path(d)/'%04d.png'),
        '-c:v','libx264','-preset','medium','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(path)],check=True)
    os.replace(path,folder/'Reaper-01K-Right.mp4')
