"""Blender batch authoring for the D52-02 second sculpt and material study."""
import sys,math,argparse
from pathlib import Path
sys.dont_write_bytecode=True
src=Path(__file__).resolve().parent
sys.path[:0]=[str(src),str(src.parent/'01')]
import bpy
import numpy as np
from mathutils import Vector
import roots,shape,fibre,section
ap=argparse.ArgumentParser()
ap.add_argument('--out',type=Path,default=roots.card/'material-02')
ap.add_argument('--work',type=Path,required=True)
ap.add_argument('--size',type=int,default=1200)
ap.add_argument('--samples',type=int,default=10)
ap.add_argument('--maps',type=int,default=3072)
ap.add_argument('steps',nargs='+')
args=ap.parse_args(sys.argv[sys.argv.index('--')+1:])
out=args.out.resolve();work=args.work.resolve()
for p in (out,work):p.mkdir(parents=True,exist_ok=True)
def log(*s):print(*s,flush=True)
def load(file):
    global scene,studio,wood,rock,hair,cam
    bpy.ops.wm.open_mainfile(filepath=str(file),load_ui=False)
    scene=bpy.context.scene
    scene.render.threads_mode='FIXED';scene.render.threads=10
    scene.render.resolution_x=args.size
    scene.render.resolution_y=round(args.size*2/3)
    scene.cycles.samples=args.samples
    bpy.context.preferences.filepaths.save_version=0
    studio=bpy.data.collections['Studio  |  Not exported']
    studio.hide_viewport=False
    cam=scene.camera
    wood=bpy.data.objects['B_Buttress'];rock=bpy.data.objects['A_Slate']
    hair=bpy.data.objects.get('C_Rootlets')
def select(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True);bpy.context.view_layer.objects.active=ob
def apply(obj,mod):
    select(obj);bpy.ops.object.modifier_apply(modifier=mod.name)
def save(path):
    studio.hide_viewport=True
    scene.render.filepath='//preview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    studio.hide_viewport=False
def mesh(name,coords,faces,mat):
    me=bpy.data.meshes.new(name)
    me.from_pydata([(x,-z,y) for x,y,z in coords],[],[tuple(f) for f in faces])
    me.materials.append(mat);me.update()
    return me
def form():
    global hair
    v,f=shape.sculpt()
    mat=wood.data.materials[0]
    wood.data=mesh('Twisted buttress 02',v,f,mat)
    select(wood);wood.data.remesh_voxel_size=.188
    wood.data.remesh_voxel_adaptivity=0
    bpy.ops.object.voxel_remesh()
    s=wood.modifiers.new('Flow','SMOOTH');s.factor=.59;s.iterations=4;apply(wood,s)
    mod=wood.modifiers.new('Sculpt reduction','DECIMATE');mod.ratio=.078;apply(wood,mod)
    for v in wood.data.vertices:
        if v.co.z<.18:v.co.z=0.
        if v.co.z>99.8:v.co.z=100.
    wood.data.update()
    import bark,bake
    xyz=bake.gather(wood.data.vertices,'co',3,'f')
    normal=bake.gather(wood.data.vertices,'normal',3,'f')
    shift=bark.carve(xyz[:,[0,2,1]]*[1,1,-1],normal[:,[0,2,1]]*[1,1,-1])
    xyz+=shift[:,None]*normal
    wood.data.vertices.foreach_set('co',xyz.ravel())
    wood.data.update()
    hair=bpy.data.objects.new('C_Rootlets',mesh('Tapered side roots',*fibre.tubes(),mat))
    wood.users_collection[0].objects.link(hair)
    hair.parent=wood
    for ob in [wood,hair]:
        for f in ob.data.polygons:f.use_smooth=True
        ob['asset']='D52-02';ob['purpose']='Root study 02 / unscaled'
    for group in list(wood.vertex_groups):wood.vertex_groups.remove(group)
    for tag,radius in [('K',15.),('S',12.),('F',14.),('L',12.),('R',10.),('T',7.)]:
        group=wood.vertex_groups.new(name='Guide_'+tag)
        origin=pos(*roots.guides[tag])
        bins=[[] for _ in range(32)]
        for v in wood.data.vertices:
            d=(v.co-origin).length/radius
            if d<1:bins[int(31*d)].append(v.index)
        for i,ids in enumerate(bins):
            if ids:group.add(ids,1.-i/32.,'REPLACE')
    log('Sculpt',[(ob.name,len(ob.data.vertices),len(ob.data.polygons)) for ob in [wood,rock,hair]])
def pos(x,y,z):return Vector((x,-z,y))
main=((14,46,9),.85,15.6,196)
views={'assembly':main,'root':main,'rock':main,'core':main,'angle':((14,44,11),35,18,211),
    'field':((14,44,8),-8,40.1,208),'root-front':((14,47,9),0,0,193),
    'heel':((57,11,28),20,7,55),'saddle':((17,56,27),-24,19,59),
    'fork':((24,37,25),12,13,74),'back':((14,47,9),180,0,193)}
def frame(view):
    center,az,el,span=views[view]
    a,e=map(math.radians,(az,el))
    target=pos(*center)
    cam.location=target+pos(math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e))*450
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=span
    wood.hide_render=view=='rock';hair.hide_render=view in ('rock','core')
    rock.hide_render=view in ('root','root-front','back')
    bpy.data.objects['Studio ground'].hide_render=view in ('root','root-front','back')
    bpy.data.objects['Underside'].hide_render=True
def render(view,prefix):
    frame(view);scene.render.filepath=str(out/(prefix+view+'.png'))
    bpy.ops.render.render(write_still=True)
def unwrap(ob):
    select(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72 if ob.name=="A_Slate" else 64),island_margin=.00055 if ob.name=="A_Slate" else .00125,
         area_weight=.15,correct_aspect=False,scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('UV',ob.name,len(ob.data.uv_layers.active.data))
def light():
    # A raking warm key and cool skylight. All illumination is removable.
    def adjust(name,location,size,power,rgb):
        ob=bpy.data.objects[name]
        ob.location=pos(*location)
        ob.rotation_euler=(pos(10,40,14)-ob.location).to_track_quat('-Z','Y').to_euler()
        ob.data.energy=power;ob.data.size=size;ob.data.color=rgb
    scene.world.color=(.151,.178,.217)
    scene.view_settings.look='AgX - Medium High Contrast'
    adjust('North',(-133,155,0),26,1138000,(1,.642,.224))
    adjust('Contour',(52,141,-101),92,173000,(.77,.88,1.))
    adjust('Fill',(81,91,183),135,256000,(.81,.91,1.))
    studio_floor=bpy.data.objects['Studio ground'].data.materials[0]
    shader=studio_floor.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(.011,.013,.015,1)
    shader.inputs['Specular IOR Level'].default_value=.045
    shader.inputs['Roughness'].default_value=.97
    shader.inputs['Emission Color'].default_value=(.021,.020,.022,1)
    shader.inputs['Emission Strength'].default_value=.85
def look(wet):
    import bake
    for ob,kind in zip([rock,wood,hair],['stone','wood','fibre']):
        material=bpy.data.materials.get(kind+(' / rain' if wet else ' / dry'))
        if material is None:material=bake.shader(kind,work/'textures',wet)
        ob.data.materials[0]=material
def publish():
    frame('assembly')
    for wet in (True,False):
        look(wet)
        for ob in (wood,rock,hair):ob.data.materials[0].use_fake_user=True
    select(rock);wood.select_set(True);hair.select_set(True)
    # Keep the editable end caps in Blender. Tangent generation for glTF
    # expects triangles or quads, even on the hidden sides and fibre caps.
    import bmesh
    source={ob:ob.data for ob in (rock,hair)}
    try:
        for ob,original in source.items():
            tmp=original.copy()
            bm=bmesh.new();bm.from_mesh(tmp)
            bmesh.ops.triangulate(bm,faces=[face for face in bm.faces if len(face.verts)>4],ngon_method='EAR_CLIP')
            bm.to_mesh(tmp);bm.free();tmp.update()
            ob.data=tmp
        bpy.ops.export_scene.gltf(filepath=str(out/'D52-02-v02.glb'),export_format='GLB',
            use_selection=True,export_yup=True,export_animations=False,export_cameras=False,
            export_lights=False,export_tangents=True,export_image_format='AUTO')
    finally:
        for ob,original in source.items():
            tmp=ob.data
            if tmp!=original:
                ob.data=original
                bpy.data.meshes.remove(tmp)
    bpy.ops.object.select_all(action='DESELECT')
    for im in bpy.data.images:
        if im.source=='FILE' and not im.packed_file and im.users>0:im.pack()
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            sp=area.spaces.active
            sp.overlay.show_overlays=False
            sp.shading.color_type='TEXTURE'
            sp.shading.show_cavity=True
            sp.region_3d.view_distance=158
            sp.region_3d.view_location=pos(14,46,9)
            sp.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            sp.region_3d.view_perspective='ORTHO'
    save(out/'D52-02-v02.blend')
def run():
    loaded=None
    for step in args.steps:
        if step=='sculpt':
            load(roots.card/'gray-01/D52-02.blend')
            form();frame('assembly');save(work/'sculpt.blend');loaded='sculpt'
        elif step=='uv':
            if loaded!='sculpt':load(work/'sculpt.blend');loaded='sculpt'
            for ob in [wood,rock,hair]:unwrap(ob)
            frame('assembly');save(work/'uv.blend');loaded='uv'
        elif step=='sections' or step.startswith('clay-'):
            if loaded!='sculpt':load(work/'sculpt.blend');loaded='sculpt'
            if step=='sections':section.make(out,wood,rock,roots.guides)
            else:render(step[5:],'clay-')
        elif step in ('wood','stone','fibre'):
            import bake
            if loaded!='uv':load(work/'uv.blend');loaded='uv'
            obj={'wood':wood,'stone':rock,'fibre':hair}[step]
            bake.maps(obj,512 if step=='fibre' else args.maps,work/'textures',step)
        elif step=='save' or step.startswith(('dry-','wet-','sun-')):
            if loaded!='uv' and (loaded!='sun' or step.startswith('dry-')):load(work/'uv.blend');loaded='uv'
            if step=='save':
                light();publish();loaded=None
            else:
                prefix,view=step.split('-',1)
                if prefix!='dry':light();loaded='sun'
                look(prefix=='wet')
                render(view,prefix+'-')
        else: raise ValueError(step)
run()

