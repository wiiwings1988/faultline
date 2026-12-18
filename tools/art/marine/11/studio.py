"""Produce the component elevations, front portrait and reverse-angle plates.
Read the actual GLB. No game runtime or test harness is involved.
"""
from pathlib import Path
import sys,math
import bpy
from mathutils import Matrix,Vector

base=Path(__file__).resolve().parents[4]
assets=base/'assets/units/marine/11'
plates=base/'docs/units/marine'
mode='Arm' if '--parts' in sys.argv else 'High'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
if '--field' not in sys.argv:
    bpy.ops.import_scene.gltf(filepath=str(assets/('Marine-11-'+mode+'.glb')))
scene.render.engine='CYCLES'
scene.cycles.samples=20
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
world=scene.world=bpy.data.worlds.new('Foundry')
world.use_nodes=True
back=world.node_tree.nodes.get('Background')
back.inputs[0].default_value=(.30,.33,.39,1)
back.inputs[1].default_value=.65
target=Vector((0,0,1.188))

def point(obj,goal):
    obj.rotation_euler=(goal-obj.location).to_track_quat('-Z','Y').to_euler()

def soft(name,location,power,tint,w,h):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=power
    light.color=tint
    light.shape='RECTANGLE';light.size=w;light.size_y=h
    obj=bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location=location
    point(obj,target)
    if name in ('Upper','Bounce'):obj.visible_glossy=False

soft('Upper',(-3.1,-2.5,5.9),429,(1,.91,.81),3.6,.68)
soft('Key',(2.7,-1.4,4.4),213,(1,.94,.84),1.25,.88)
soft('Rim',(-2.4,2.7,3.65),520,(.64,.78,1),3.1,1.38)
soft('Edge',(4.6,.9,2.1),118,(1,.72,.49),1.5,.24)
soft('Front',(-2.3,-3.6,1.2),100,(1,.86,.72),2.4,1.5)
soft('Bounce',(.4,-4.6,1.95),148,(.86,.92,1),2.3,2.1)
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
cam.data.clip_end=900

wall=None
def expose(name,angle,elevation,width,resolution,focus=target):
    if wall is not None: wall.rotation_euler.z=angle
    cam.data.ortho_scale=width
    # Near a level elevation even the bottom orthographic ray needs to
    # originate above the sweep. The focal scale is independent of distance.
    distance=36 if 0<elevation<.04 else 8
    cam.location=focus+Vector((distance*math.sin(angle),-distance*math.cos(angle),distance*math.tan(elevation)))
    point(cam,focus)
    scene.render.resolution_x,scene.render.resolution_y=resolution
    scene.render.filepath=str(plates/('Marine-11-'+name+'.png'))
    bpy.ops.render.render(write_still=True)

def background(warm=False):
    global wall
    profile=[(-22.,-.001),(2.4,-.001)]
    for i in range(1,41):
        a=math.pi*.5*i/40
        profile.append((2.4+1.7*math.sin(a),1.699-1.7*math.cos(a)))
    profile.append((4.1,17))
    geom=bpy.data.meshes.new('Sweep')
    geom.from_pydata([(x,y,z) for y,z in profile for x in [-30.,30.]],[],
                     [(i,i+1,i+3,i+2) for i in range(0,len(profile)*2-2,2)])
    for face in geom.polygons:face.use_smooth=True
    ground=wall=bpy.data.objects.new('Sweep',geom)
    scene.collection.objects.link(ground)
    mat=bpy.data.materials.new('Deck');mat.use_nodes=True
    deck=mat.node_tree.nodes.get('Principled BSDF')
    deck.inputs['Base Color'].default_value=(.019,.025,.031,1) if not warm else (.4,.38,.35,1)
    deck.inputs['Roughness'].default_value=.84
    deck.inputs['Specular IOR Level'].default_value=.1
    deck.inputs['Emission Color'].default_value=(.014,.019,.028,1)
    deck.inputs['Emission Strength'].default_value=.65
    ground.data.materials.append(mat)

def components():
    # The first three columns are the same curved shield, rotated to show
    # its outer surface, inner receiver and thickness. The last two are the
    # intermediate bracket and the cuff on the actual line of assembly.
    roots={name:bpy.data.objects[name] for name in ('L1','L2','L3')}
    grouped={}
    for name,obj in roots.items():
        meshes=[o for o in [obj,*obj.children_recursive] if o.type=='MESH']
        grouped[name]=[(o,o.matrix_world.copy()) for o in meshes]
        for mesh in meshes: mesh.hide_render=True
    def place(name,azimuth,elev,x,z):
        def axis(prop):
            x,y,z=roots[name][prop]
            return Vector((x,-z,y)).normalized()
        out=axis('assemblyNormal')
        up=-axis('assemblyDown')
        rotation=Matrix.Rotation(azimuth,4,'Z')@Matrix((up.cross(out),-out,up)).to_4x4()
        rotation=Matrix.Rotation(elev,4,'X')@rotation
        copies=[]
        points=[]
        for obj,original in grouped[name]:
            clone=obj.copy()
            clone.parent=None
            clone.hide_render=False
            scene.collection.objects.link(clone)
            clone.matrix_world=rotation@original
            points.extend([clone.matrix_world@vertex.co for vertex in obj.data.vertices])
            copies.append(clone)
        center=Vector([(min(p[i] for p in points)+max(p[i] for p in points))*.5 for i in range(3)])
        for obj in copies: obj.location+=Vector((x,0,z))-center
    place('L3',0,0,-.86,1.188)
    place('L3',math.pi,0,-.386,1.188)
    place('L3',math.pi/2,0,-.032,1.188)
    place('L2',-.65,.15,.25,1.14)
    place('L1',-.59,.13,.733,1.16)
    # A matte backing card leaves a small shadow under the assembled parts.
    bpy.ops.mesh.primitive_plane_add(size=20,location=(0,.46,1.188),rotation=(math.pi/2,0,0))
    card=bpy.context.object
    mat=bpy.data.materials.new('Board');mat.use_nodes=True
    deck=mat.node_tree.nodes.get('Principled BSDF')
    deck.inputs['Base Color'].default_value=(.44,.436,.408,1)
    deck.inputs['Roughness'].default_value=1
    deck.inputs['Emission Color'].default_value=(.525,.497,.454,1)
    deck.inputs['Emission Strength'].default_value=.74
    card.data.materials.append(mat)
    expose('Parts',0,0,2.265,(2038,942))

def team_pair():
    """One GLB and one studio. Only change the marked base colour factor.
    The transient second import avoids depending on Blender shader-node names.
    """
    import json,struct,tempfile
    angle=.37
    shift=Vector((math.cos(angle),math.sin(angle),0))*1.16
    blue=[o for o in scene.objects if o.type=='MESH' and not o.parent and o!=wall]
    for obj in blue:obj.location-=shift
    original=(assets/'Marine-11-High.glb').read_bytes()
    end=20+struct.unpack_from('<I',original,12)[0]
    model=json.loads(original[20:end])
    def linear(byte):
        v=byte/255
        return ((v+.055)/1.055)**2.4 if v>.04045 else v/12.92
    team,=[m for m in model['materials'] if m.get('extras',{}).get('playerColor') is True]
    team['pbrMetallicRoughness']['baseColorFactor']=[linear(x) for x in (255,52,25)]+[1.]
    data=json.dumps(model,separators=(',',':')).encode()
    data+=b' '*(-len(data)%4)
    header=struct.pack('<4sIII4s',b'glTF',2,20+len(data)+len(original)-end,len(data),b'JSON')
    before=set(scene.objects)
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'red.glb'
        path.write_bytes(header+data+original[end:])
        bpy.ops.import_scene.gltf(filepath=str(path))
    for obj in set(scene.objects)-before:
        if not obj.parent:obj.location+=shift
    expose('Teams',angle,.146,4.94,(2200,1210))


if '--field' in sys.argv:
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).parent))
    from field_studio import pair
    background()
    pair(assets,expose)
elif mode=='Arm':
    components()
elif '--teams' in sys.argv:
    background()
    team_pair()
else:
    background()
    if '--assembly' not in sys.argv:
        expose('Front',0,.015,2.53,(1440,1440))
        expose('Guard',1.065,.142,2.74,(1320,1320))
    if '--all' in sys.argv or '--assembly' in sys.argv:
        expose('Profile',math.pi/2,.015,2.76,(1216,1216))
        for label in ('L2','L3'):
            obj=bpy.data.objects[label]
            for item in [obj,*obj.children_recursive]:item.hide_render=True
        expose('Bare',1.065,.142,2.74,(1320,1320))
        for label in ('L2','L3'):
            obj=bpy.data.objects[label]
            for item in [obj,*obj.children_recursive]:item.hide_render=False
    if '--all' in sys.argv:
        expose('Field',-.59,math.radians(40),3.24,(1152,1152))
        expose('Rear',math.pi+.58,math.radians(40),3.18,(1152,1152))
        team_pair()
