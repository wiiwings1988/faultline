"""D52-02, third pass. Offline studio, Y up in design and Z up in Blender."""
from pathlib import Path
import sys,math,argparse
sys.dont_write_bytecode=True
src=Path(__file__).resolve().parent
sys.path[:0]=[str(src),str(src.parent/'02'),str(src.parent/'01')]
import bpy
from brush import detail,xyz

card=src.parents[4]/'docs/maps/terrain-art/cards/D52-02'
ap=argparse.ArgumentParser()
ap.add_argument('--out',type=Path,default=card/'assembly-03')
ap.add_argument('--work',type=Path,required=True)
ap.add_argument('--size',type=int,default=1050)
ap.add_argument('--samples',type=int,default=7)
ap.add_argument('--fast',action='store_true')
ap.add_argument('--save',action='store_true')
ap.add_argument('views',nargs='+')
args=ap.parse_args(sys.argv[sys.argv.index('--')+1:])
out=args.out.resolve();work=args.work.resolve()
for p in [out,work]:p.mkdir(parents=True,exist_ok=True)
def group(name):
    g=bpy.data.collections.new(name);scene.collection.children.link(g)
    return g
bpy.ops.wm.open_mainfile(filepath=str(card/'material-02/D52-02-v02.blend'),load_ui=False)
scene=bpy.context.scene
studio=bpy.data.collections['Studio  |  Not exported']
studio.hide_viewport=False
bpy.context.preferences.filepaths.save_version=0
scene.render.threads_mode='FIXED';scene.render.threads=10
scene.render.resolution_percentage=100
scene.render.resolution_x=args.size
scene.render.resolution_y=round(args.size*2/3)
scene.cycles.samples=args.samples
cam=scene.camera
rock=bpy.data.objects['A_Slate'];wood=bpy.data.objects['B_Buttress'];hair=bpy.data.objects['C_Rootlets']
core=[rock,wood,hair]
local=detail(group('D  |  Undergrowth and scree'),rock)
print('Dressing',[(ob.name,len(ob.data.polygons)) for ob in local],flush=True)
keys=[key.removeprefix('wet-') for key in args.views]
whole={'tree','field','tree-wide','detail'}
wide={'bare-wide','green-wide','tree-wide','field','detail','bare-field'}
canopy=[];wings=[];garden=[];beds=[]
if args.save or any(k in wide or k=='join' for k in keys):
    import ridge
    wings=ridge.neighbours(rock,group('E03  |  Extension'),work/'banks',768 if args.fast else 2048)
    garden=ridge.edge_plants(wings,group('E03  |  Margin'))
if args.save or any(k in ('field','bare-field') for k in keys):
    import verge
    ctx=group('Field  |  Two terraces')
    beds=verge.ground(ctx,[rock]+wings,work/'ground',1024 if args.fast else 2048)
    beds+=verge.banks(ctx,[rock]+wings,beds)
if args.save or any(k in whole for k in keys):
    import canopy as leaves
    canopy=leaves.create(group('D52  |  Upper tree'))

main=((14,46,9),.85,15.6,196)
sweep=((27,42,8),-8,23.5,464)
views={'fern':main,'base':main,'foot':((-24,10,33),-10,14,75),
       'close':((17,22,27),24,13,131),'bare-wide':sweep,'green-wide':sweep,
       'tree':((-8,91,5),-5,16,344),'tree-wide':((26,82,9),-8,18,466),
       'field':((23,89,5),-6,40.1,358),'detail':((11,66,2),-8,40.1,301),
       'bare-field':((23,89,5),-6,40.1,358),'join':((81,39,16),13,17,174)}
def stage(key):
    center,az,el,span=views[key]
    a,e=map(math.radians,(az,el))
    aim=xyz(center)
    cam.location=aim+xyz((math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)))*750
    cam.rotation_euler=(aim-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=span
    for ob in local:ob.hide_render=key in ['base','bare-wide','bare-field']
    for ob in wings:ob.hide_render=key not in wide and key!='join'
    for ob in garden:ob.hide_render=key not in wide or key in ['bare-wide','bare-field']
    for ob in canopy:ob.hide_render=key not in whole
    for ob in beds:ob.hide_render=key not in ('field','bare-field')
    if key in wide or key in whole or key=='join':
        def lamp(name,place,power,size):
            ob=bpy.data.objects[name]
            ob.location=xyz(place);ob.data.energy=power;ob.data.size=size
            ob.rotation_euler=(xyz((11,67,6))-ob.location).to_track_quat('-Z','Y').to_euler()
        lamp('North',(-211,269,61),2360000,62)
        lamp('Contour',(125,247,-196),621000,124)
        lamp('Fill',(151,151,324),1050000,186)
    else:
        for name in lamps:
            ob=bpy.data.objects[name]
            loc,rot,energy,size=lamps[name]
            ob.location=loc;ob.rotation_euler=rot;ob.data.energy=energy;ob.data.size=size

lamps={ob.name:(ob.location.copy(),ob.rotation_euler.copy(),ob.data.energy,ob.data.size)
       for ob in studio.objects if ob.type=='LIGHT'}

objects=core+local+canopy+wings+garden+beds
dry={ob:ob.data.materials[0] for ob in objects}
rain={}
def weather(wet):
    for ob,mat in dry.items():
        if not wet:
            ob.data.materials[0]=mat
            continue
        if mat not in rain:
            if ob in core:
                damp=bpy.data.materials[mat.name.replace(' / dry',' / rain')]
            else:
                damp=mat.copy();damp.name=mat.name+' / rain'
                bs=damp.node_tree.nodes.get('Principled BSDF')
                for slot,factor in [('Base Color',.71),('Roughness',.815 if ob in beds else .68)]:
                    sock=bs.inputs[slot]
                    if not sock.is_linked:
                        if slot=='Roughness':sock.default_value*=factor
                        continue
                    feed=sock.links[0].from_socket
                    if slot=='Base Color':
                        node=damp.node_tree.nodes.new('ShaderNodeVectorMath')
                        node.operation='SCALE';node.inputs['Scale'].default_value=factor
                    else:
                        node=damp.node_tree.nodes.new('ShaderNodeMath')
                        node.operation='MULTIPLY';node.inputs[1].default_value=factor
                    node.location=(-130,80 if slot=='Base Color' else -180)
                    damp.node_tree.links.new(feed,node.inputs[0])
                    damp.node_tree.links.new(node.outputs[0],sock)
                bs.inputs['Coat Weight'].default_value=.025 if ob in beds else .068
                bs.inputs['Coat Roughness'].default_value=.32
            damp.use_fake_user=True
            rain[mat]=damp
        ob.data.materials[0]=rain[mat]

def publish():
    """Leave neighbours in Blender. The GLB contains only the reusable piece."""
    import bmesh
    weather(True);weather(False)
    stage('tree')
    picked=core+local+canopy
    bpy.ops.object.select_all(action='DESELECT')
    copies={}
    try:
        for ob in picked:
            ob.select_set(True)
            if not any(len(f.vertices)>4 for f in ob.data.polygons):continue
            original=ob.data
            temp=original.copy();bm=bmesh.new();bm.from_mesh(temp)
            bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4],ngon_method='EAR_CLIP')
            bm.to_mesh(temp);bm.free();temp.update()
            copies[ob]=original;ob.data=temp
        bpy.context.view_layer.objects.active=rock
        bpy.ops.export_scene.gltf(filepath=str(out/'D52-02-v03.glb'),export_format='GLB',
            use_selection=True,export_yup=True,export_vertex_color="ACTIVE",export_all_vertex_colors=False,
            export_animations=False,export_cameras=False,
            export_lights=False,export_tangents=True,export_image_format='AUTO')
    finally:
        for ob,original in copies.items():
            temp=ob.data;ob.data=original
            bpy.data.meshes.remove(temp)
    bpy.ops.object.select_all(action='DESELECT')
    for im in bpy.data.images:
        if im.source=='FILE' and not im.packed_file and im.users>0:im.pack()
    stage('field')
    for ob in objects:
        ob['revision']='D52-02 / 03 / studio'
    for area in bpy.context.screen.areas:
        if area.type!='VIEW_3D':continue
        sp=area.spaces.active
        sp.overlay.show_overlays=False
        sp.shading.type='MATERIAL'
        sp.shading.use_scene_lights=True
        sp.shading.use_scene_world=True
        sp.region_3d.view_distance=315
        sp.region_3d.view_location=xyz((23,89,5))
        sp.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
        sp.region_3d.view_perspective='CAMERA'
        sp.region_3d.view_camera_zoom=4
    studio.hide_viewport=True
    scene.render.filepath='//D52-02-preview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'D52-02-v03.blend'),compress=True)
    studio.hide_viewport=False

if args.save:publish()
for key in args.views:
    stage(key.removeprefix('wet-'))
    weather(key.startswith('wet-'))
    scene.render.filepath=str(out/(key+'.png'))
    bpy.ops.render.render(write_still=True)

