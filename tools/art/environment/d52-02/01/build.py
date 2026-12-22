"""Build the original D52-02 study in Blender. No game, browser or network."""
from pathlib import Path
import sys, argparse, math
sys.dont_write_bytecode=True
src=Path(__file__).resolve().parent
sys.path.insert(0,str(src))
import bpy
from mathutils import Vector
import roots,slate

ap=argparse.ArgumentParser()
ap.add_argument('--out',type=Path,default=roots.card/'gray-01')
ap.add_argument('--size',type=int,default=1440)
ap.add_argument('--samples',type=int,default=14)
ap.add_argument('--save',action='store_true')
ap.add_argument('views',nargs='*')
args=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
out=args.out.resolve()
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=args.samples
scene.cycles.max_bounces=3
scene.cycles.use_denoising=True
scene.render.resolution_percentage=100
scene.render.resolution_x=args.size
scene.render.resolution_y=round(args.size/1.5)
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Diffuse sky')
scene.world.color=(.208,.216,.23)
scene.render.film_transparent=False
scene.unit_settings.system='NONE'
scene.render.threads_mode='FIXED'
scene.render.threads=10

def pos(x,y,z):
    return Vector((x,-z,y))
def select(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True);bpy.context.view_layer.objects.active=ob
def put(name,collection,data):
    ob=bpy.data.objects.new(name,data)
    collection.objects.link(ob)
    return ob
def group(name):
    collection=bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    return collection
def clay(name,value):
    m=bpy.data.materials.new(name)
    if m.node_tree is None:m.use_nodes=True
    v=(value,value,value,1.)
    m.diffuse_color=v
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=v
    bs.inputs['Roughness'].default_value=.81
    return m
def model(name,v,f,mat):
    me=bpy.data.meshes.new(name)
    me.from_pydata([(x,-z,y) for x,y,z in v],[],[tuple(face) for face in f])
    me.materials.append(mat);me.update()
    ob=put(name,forms,me)
    select(ob)
    return ob
def apply(obj,mod):
    select(obj);bpy.ops.object.modifier_apply(modifier=mod.name)

forms=group('D52-02  |  Separate parts')
studio=group('Studio  |  Not exported')
pins=group('Landmarks  |  06b')
v,f=roots.sculpt()
wood=model('B_Buttress',v,f,clay('Clay - root',.388))
# Fuse touching ridges and remove small internal faces in a single blockout.
wood.data.remesh_voxel_size=.245
wood.data.remesh_voxel_adaptivity=0
bpy.ops.object.voxel_remesh()
s=wood.modifiers.new('Flow','SMOOTH');s.factor=.63;s.iterations=5;apply(wood,s)
mod=wood.modifiers.new('Sculpt reduction','DECIMATE');mod.ratio=.099
apply(wood,mod)
for face in wood.data.polygons:face.use_smooth=True
# Lock the interface cap and pressure pads on their analytical planes.
for v in wood.data.vertices:
    if v.co.z<.25:v.co.z=0.
    if v.co.z>99.7:v.co.z=100.
wood.data.update()
rock=model('A_Slate',*slate.form(),clay('Clay - slate',.216))
b=rock.modifiers.new('Joint facets','DECIMATE');b.ratio=.148;apply(rock,b)
for obj in (wood,rock):
    obj['asset']='D52-02'
    obj['purpose']='Adjustable blockout only, O=100'
    obj['axes']='06b artist X/Y/Z = Blender X/Z/-Y'
    print(obj.name, len(obj.data.vertices),'vertices',sum(len(f.vertices)-2 for f in obj.data.polygons),'triangles')
for name in ['O','K','S','F','L','R','T']:
    pin=put(name,pins,None)
    pin.empty_display_type='SPHERE';pin.empty_display_size=.86
    pin.location=pos(*roots.guides[name]);pin.show_name=True
pins.hide_viewport=True;pins.hide_render=True
# Optional soft selections. All topology remains editable without applying a rig.
for tag,radius in [('K',15.),('S',12.),('F',14.),('L',12.),('R',10.),('T',7.)]:
    around=wood.vertex_groups.new(name='Guide_'+tag)
    origin=pos(*roots.guides[tag])
    bins=[[] for _ in range(32)]
    for vert in wood.data.vertices:
        d=(vert.co-origin).length/radius
        if d<1:bins[int(31*d)].append(vert.index)
    for idx,items in enumerate(bins):
        if items:around.add(items,1.-idx/32.,'REPLACE')
# Large softboxes preserve the shadow under the root without painted contact.
def point(ob,p): ob.rotation_euler=(p-ob.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,location,diam,energy,rgb):
    data=bpy.data.lights.new(name,type='AREA')
    data.energy=energy;data.shape='DISK';data.size=diam;data.color=rgb
    ob=put(name,studio,data);ob.location=pos(*location);point(ob,pos(9,42,14))
lamp('North',(-103,189,87),79,468000,(1.,.957,.9))
lamp('Fill',(125,85,135),137,128000,(.9,.96,1.))
lamp('Contour',(76,161,-97),96,511000,(.93,.97,1.))
cam=put('Review',studio,bpy.data.cameras.new('Review'))
scene.camera=cam
cam.data.type='ORTHO';cam.data.clip_start=.4;cam.data.clip_end=3000
cam.data.sensor_fit='HORIZONTAL'
bpy.ops.mesh.primitive_plane_add(size=5000,location=(0,0,-4.56))
floor=bpy.context.object;floor.name='Studio ground'
for coll in list(floor.users_collection):coll.objects.unlink(floor)
studio.objects.link(floor)
floor.data.materials.append(clay('Ground',.155))
# Azimuth to viewer from +Z. Left side for Z to the right of the section.
main=((14,46,9),.85,15.6,196)
views={
    'assembly':main,'root':main,'rock':main,
    'heel':((57,11,28),20,7,55),
    'front':((14,47,9),0,0,193),
    'root-front':((14,47,9),0,0,193),
    'back':((14,47,9),180,0,193),
    'flank':((14,47,9),-90,0,193),
    'top':((14,47,9),0,89.999,159),
    'bottom':((14,47,9),0,-89.999,159),
    'field':((14,44,8),-8,40.1,208),
    'angle':((14,44,11),35,18,211)
}
lamp('Underside',(36,-116,71),116,332000,(1,1,.98))
under=bpy.data.objects['Underside']
def pose(key):
    under.hide_render=key!='bottom'
    target,az,el,span=views[key]
    a,e=map(math.radians,(az,el))
    cam.data.ortho_scale=span
    aim=pos(*target)
    cam.location=aim+pos(math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e))*450
    point(cam,aim)
    wood.hide_render=key=='rock'
    rock.hide_render=key in ('root','root-front','back','top','bottom','flank')
    floor.hide_render=key not in ('rock','assembly','field','angle','heel')
    scene.render.filepath=str(out/(key+'.png'))
pose('assembly')
if args.save:
    bpy.context.preferences.filepaths.save_version=0
    select(rock);wood.select_set(True)
    # Editing stays on two separate objects, with no studio meshes in the GLB.
    bpy.ops.export_scene.gltf(filepath=str(out/'D52-02.glb'),export_format='GLB',use_selection=True,
        export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
    bpy.ops.object.select_all(action='DESELECT')
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            v=area.spaces.active
            v.overlay.show_overlays=False
            v.shading.color_type='MATERIAL'
            v.shading.show_cavity=True;v.shading.cavity_type='WORLD'
            v.region_3d.view_distance=158;v.region_3d.view_location=pos(14,46,9)
            v.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            v.region_3d.view_perspective='ORTHO'
    studio.hide_viewport=True
    scene.render.filepath='//assembly-preview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'D52-02.blend'),compress=True)
    studio.hide_viewport=False
for view in args.views:
    if view=="sections":
        import section
        section.make(out,wood,rock,roots.guides)
        continue
    pose(view)
    bpy.ops.render.render(write_still=True)

