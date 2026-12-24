"""Blender costume studies. Use the showcase cloth and 01A assembly in the same coordinate space."""
import bpy,sys,json,subprocess,math
from pathlib import Path
import numpy as np
from mathutils import Vector as V
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
sys.dont_write_bytecode=True
from field import ROOT,Fitting,Lower,paints,sample,stage,point,P
from run import Run,SOURCE
folder=ROOT/'.work/ghost-01/cape'
folder.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
mat=paints()
fit=Fitting(mat)
legs=Lower(fit,mat)
run=Run(fit,legs,SOURCE,long_stride=True)
# The dynamic pattern replaces A1 only, keeping its animated seam.
for o in fit.cape.children:o.hide_render=True
from standing import Standing
attack=Standing(fit,legs)
def pose(key,frame):
    if key=='run':run.pose(frame)
    elif key=='Standing':attack.pose(.65)
    else:sample(fit,legs,key,0)
def trs(n):
    q=P@n.rotation_quaternion@P.inverted()
    return [list(P@(n.location+V((.32,0,0)))),[q.x,q.y,q.z,q.w]]
frames=[]
stills={}
for key in ['Stand','run','Standing','Prone']:
    for i in range(270 if key=='run' else 50):
        moving=key=='run'
        f=i%90
        pose(key,f)
        label=key+str(f) if (moving and i>=180 and f in (0,10,20,30,40,50,60,70,80)) or (not moving and i==49) else ''
        if label:stills[label]=(key,f)
        frames.append(dict(key=key,time=f/120,duration=.75,phase=f/90 if moving else 0,flow=int(moving),
                           anchor=trs(fit.cape),chest=trs(fit.chest),save=label))
(folder/'poses.json').write_text(json.dumps(frames))
subprocess.run(['node',str(HERE/'cape-geometry.mjs'),str(folder)],check=True)
data=json.loads((folder/'cloth.json').read_text())
cloth=bpy.data.materials.new('Twill')
cloth.use_nodes=True
tree=cloth.node_tree
sh=tree.nodes.get('Principled BSDF');sh.inputs['Roughness'].default_value=.91
tex=tree.nodes.new('ShaderNodeTexImage')
image=bpy.data.images.new('Weave',width=data['width'],height=data['height'],float_buffer=True)
image.colorspace_settings.name='Non-Color'
image.pixels.foreach_set(((np.fromfile(folder/'weave.raw',dtype=np.uint8).astype(np.float32)/255+.055)/1.055)**2.4)
image.update()
tex.image=image
tree.links.new(tex.outputs['Color'],sh.inputs['Base Color'])
def points(values):
    return [P.inverted()@V(values[i:i+3])-V((.32,0,0)) for i in range(0,len(values),3)]
mesh=bpy.data.meshes.new('Half cape')
idx=data['faces']
mesh.from_pydata(points(next(iter(data['poses'].values()))),[],[idx[i:i+3] for i in range(0,len(idx),3)])
uv=mesh.uv_layers.new()
for face in mesh.polygons:
    face.use_smooth=True
    for l in face.loop_indices:
        k=mesh.loops[l].vertex_index*2
        uv.data[l].uv=data['uv'][k:k+2]
mesh.materials.append(cloth)
obj=bpy.data.objects.new('Half cape',mesh)
bpy.context.collection.objects.link(obj)
sc=bpy.context.scene
cam=stage(sc)
sc.render.resolution_x=734;sc.render.resolution_y=626;sc.cycles.samples=5
for key,values in data['poses'].items():
    pose(*stills[key])
    for v,p in zip(mesh.vertices,points(values)):v.co=p
    mesh.update()
    prone=key.startswith('Prone')
    if prone: angles=[(-131,20),(126,26)]
    elif key in ('run0','Stand49','Standing49'):angles=[(85,9),(113,15),(138,22),(-137,19)]
    elif key in ('run30','run60'):angles=[(-137,19),(0,9),(97,14)]
    else:angles=[(113,16)]
    for angle,elev in angles:
        a,e=map(math.radians,(angle,elev))
        focus=V((-.04,.02,.29) if prone else (-.11,.06,.811))
        cam.location=focus+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*6
        point(cam,focus)
        cam.data.ortho_scale=2.96 if prone else 2.60 if not angle else 2.26
        sc.render.filepath=str(folder/f'{key}_{angle}.png')
        bpy.ops.render.render(write_still=True)
