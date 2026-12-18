"""Blender: local PLACEHOLDER_SC2 structure studies for design review only."""
import bpy,math,subprocess,json
from mathutils import Vector
from pathlib import Path
from collections import Counter
base=Path(__file__).resolve().parents[4]
here=Path(__file__).resolve().parent
dest=base/'.work/marine12/hero'
dest.mkdir(exist_ok=True,parents=True)
data=json.loads(subprocess.check_output(['node',str(here/'structure.mjs')],cwd=base))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=8
scene.cycles.use_denoising=True
scene.cycles.max_bounces=3
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Sky')
scene.world.color=(.32,.35,.4)
def coord(p):return Vector((p[0],-p[2],p[1]))
def make(name,hexcode,metal=0,rough=.65):
    rgb=tuple(((x/255+.055)/1.055)**2.4 for x in bytes.fromhex(hexcode))
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    bsdf=mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(*rgb,1)
    bsdf.inputs['Metallic'].default_value=metal
    bsdf.inputs['Roughness'].default_value=rough
    return mat
palette={'body':make('plates','99a5ad'),'arm':make('pauldron','29549b',.19,.46),'head':make('visor','ecad37',.51,.32),'gun':make('rifle','687984',.4,.48),'seal':make('seal','505e69'),'shield':make('shield','314c73',.21,.55),'lower':make('leg','84929c')}
ids=list(palette)
for i,part in enumerate(data['parts']):
    pts=list(map(coord,part['points']))
    mesh=bpy.data.meshes.new('Part')
    mesh.from_pydata(pts,[],part['faces'])
    obj=bpy.data.objects.new('shield' if i==0 else 'suit',mesh)
    scene.collection.objects.link(obj)
    for m in palette.values():mesh.materials.append(m)
    # Split disconnected surfaces by rest-pose component size for gun/hand.
    for f in mesh.polygons:
        b=Counter(part['region'][k] for k in f.vertices).most_common(1)[0][0]
        p=f.center
        label='body'
        if i==0:label='shield'
        elif b=='BoneHead':label='head'
        elif b.startswith(('BoneArm','BoneShoulder')):label='arm'
        elif b=='BoneHandR':label='gun'
        elif b.startswith('BoneHand'):label='seal'
        elif b.startswith(('BoneLeg','BoneCalf','BoneFoot')):label='lower'
        f.material_index=ids.index(label)
target=Vector((.13,-.22,1.22))
def look(o):
    o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
for name,where,color,w,power in [('Key',(-3,-4,5.4),(1,.95,.88),3.1,560),('Fill',(3.6,-2.4,3.8),(.74,.85,1),3.7,280),('Edge',(1.4,2.6,4.8),(.82,.94,1),2.3,650)]:
    light=bpy.data.lights.new(name,'AREA');light.color=color;light.energy=power;light.shape='DISK';light.size=w
    obj=bpy.data.objects.new(name,light);scene.collection.objects.link(obj);obj.location=where;look(obj)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.008))
floor=bpy.context.object
floor.data.materials.append(make('Paper','d4d7d8'))
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object;cam.data.type='ORTHO'
cam.data.ortho_scale=2.93
scene.render.resolution_percentage=100
scene.render.resolution_x=scene.render.resolution_y=1200
for name,angle,el in [('Hero',.39,.135),('Front',0,.02),('Profile',-math.pi/2,.04),('Back',math.pi+.32,.16)]:
    cam.location=target+Vector((30*math.sin(angle),-30*math.cos(angle),30*math.tan(el)))
    look(cam)
    scene.render.filepath=str(dest/('Marine-12-Reference-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
