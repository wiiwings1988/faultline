"""Original industrial road and sunken service court. No game or third-party assets."""
from pathlib import Path
import sys,argparse,math
sys.dont_write_bytecode=True
src=Path(__file__).resolve().parent
sys.path[:0]=[str(src),str(src.parents[1]/'d52-02/02')]
import bpy,bmesh
from mathutils import Vector as V
import paving,pit,wall,finishes

args=argparse.ArgumentParser()
args.add_argument('--work',type=Path,required=True)
args.add_argument('--out',type=Path,default=src.parents[4]/'docs/maps/terrain-art/sets/industrial-corridor/01')
args.add_argument('--size',type=int,default=1248)
args.add_argument('--maps',type=int,default=1536)
args.add_argument('--samples',type=int,default=8)
args.add_argument('--save',action='store_true')
args.add_argument('views',nargs='+')
opts=args.parse_args(sys.argv[sys.argv.index('--')+1:])
folder=opts.out.resolve()
folder.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=opts.samples
scene.cycles.max_bounces=4;scene.cycles.use_denoising=True
scene.render.resolution_percentage=100
scene.render.threads_mode='FIXED';scene.render.threads=10
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Cloud bank')
scene.world.color=(.168,.203,.295)
def group(name):
    g=bpy.data.collections.new(name);scene.collection.children.link(g)
    return g
def put(label,g,data):
    ob=bpy.data.objects.new(label,data);g.objects.link(ob);return ob
def orient(ob,p):ob.rotation_euler=(V(p)-ob.location).to_track_quat('-Z','Y').to_euler()
road=paving.causeway(group('G06  |  Industrial paving'),finishes.surface(opts.work,opts.maps,finishes.metal))
drift=paving.aeolian(group('G22  |  Pale drifts'),finishes.surface(opts.work,opts.maps,finishes.frost))
road.append(paving.debris(group('D09  |  Wind drift gravel')))
shaft=pit.create(group('E08  |  Maintenance shaft'))
building=wall.create(group('E06  |  Refinery wall'))
for lamp in shaft:
    if lamp.type=='LIGHT':lamp.data.energy*=1.8
rig=group('Rig  |  Presentation only')
key=bpy.data.lights.new('Crisp silver key','SUN');key.energy=2.47;key.angle=math.radians(5.5)
key.color=(1,.964,.92)
sun=put(key.name,rig,key);sun.location=(-86,213,181);orient(sun,(0,0,0))
for name,p,size,energy,c in [
 ('West bank',(-119,-68,147),124,224000,(.72,.80,1.)),
 ('Apron fill',(134,-150,185),185,225000,(.65,.77,1.)),
 ('Kick',(-108,118,143),132,281000,(.69,.815,1.))]:
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.energy=energy;lamp.color=c;lamp.shape='DISK';lamp.size=size
    ob=put(name,rig,lamp);ob.location=p;orient(ob,(0,0,0))
cam=scene.camera=put('Yard view',rig,bpy.data.cameras.new('Orthographic'))
cam.data.type='ORTHO';cam.data.clip_start=.4;cam.data.clip_end=2200;cam.data.sensor_fit='HORIZONTAL'
views={
 'road':((6,5,1),36.5,40.1,315,1.73),
 'study':((17,-7,1),34,40.1,277,1.62),
 'shaft':((94,-10,-6),36.5,47,128,1.50),
 'grate':((-32,3,0),40,38,93,1.64),
 'wall':((-91,-10,16),31,30,148,1.5),
 'plan':((3,5,0),.01,89.99,330,1.66),
 'close-road':((5,-7,2),33,41,277,1.58),
 'plates':((11,-6,.3),39,28,173,1.69),
}
def pose(label):
    target,a,b,w,ratio=views[label]
    vx,vy=math.radians(a),math.radians(b)
    cam.location=V(target)+V((math.sin(vx)*math.cos(vy),-math.cos(vx)*math.cos(vy),math.sin(vy)))*522
    orient(cam,target);cam.data.ortho_scale=w
    scene.render.resolution_x=opts.size;scene.render.resolution_y=round(opts.size/ratio)
    scene.render.filepath=str(folder/(label+'.png'))

def publish():
    pose('road')
    selection=road+[drift]+[ob for ob in shaft+building if ob.type=='MESH']
    bpy.ops.object.select_all(action='DESELECT')
    copies={}
    try:
        for ob in selection:
            ob.select_set(True)
            if not any(len(p.vertices)>4 for p in ob.data.polygons):continue
            original=ob.data
            me=original.copy();bm=bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4],ngon_method='EAR_CLIP')
            bm.to_mesh(me);bm.free();me.update()
            copies[ob]=original;ob.data=me
        bpy.context.view_layer.objects.active=road[1]
        bpy.ops.export_scene.gltf(filepath=str(folder/'Industrial-Corridor-01.glb'),export_format='GLB',
            use_selection=True,export_yup=True,export_animations=False,export_lights=False,
            export_cameras=False,export_tangents=True,export_image_format='AUTO')
    finally:
        for ob,original in copies.items():
            tmp=ob.data;ob.data=original;bpy.data.meshes.remove(tmp)
    bpy.ops.object.select_all(action='DESELECT')
    for window in bpy.context.screen.areas:
        if window.type=='VIEW_3D':
            view=window.spaces.active
            view.overlay.show_overlays=False
            view.shading.type='MATERIAL'
            view.shading.use_scene_lights=True
            view.shading.use_scene_world=True
            view.region_3d.view_location=V(views['road'][0])
            view.region_3d.view_distance=277
            view.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            view.region_3d.view_perspective='CAMERA'
            view.region_3d.view_camera_zoom=6.
    bpy.context.preferences.filepaths.save_version=0
    scene.render.filepath='//Preview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/'Industrial-Corridor-01.blend'),compress=True)
if opts.save:publish()
for label in opts.views:
    if label=='clay':
        pose('road')
        neutral=finishes.material('Unpainted assembly',[134,137,143],.83,0.)
        bpy.context.view_layer.material_override=neutral
        scene.render.filepath=str(folder/'clay.png')
        for ob in shaft:
            if ob.type=='LIGHT':ob.hide_render=True
    else:pose(label)
    bpy.ops.render.render(write_still=True)
    if label=='clay':
        bpy.context.view_layer.material_override=None
        for ob in shaft:
            if ob.type=='LIGHT':ob.hide_render=False

