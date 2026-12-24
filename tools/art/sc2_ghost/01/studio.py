"""Blender 5.2 • local component reel and editable animation, no game or browser."""
from pathlib import Path
import bpy, sys, os, math, argparse
from mathutils import Vector as V
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from motion import Fitting,COUNT,fps,smooth,clamp,mix
from limbs import ROOT
OUT=ROOT/'output'/'Ghost-01A'
WORK=ROOT/'.work/ghost-01'
DOC=ROOT/'docs/units/sc2_ghost'
def rgb(hex):
    h=bytes.fromhex(hex)
    return tuple(((k/255+.055)/1.055)**2.4 if k>10 else k/3294.6 for k in h)+(1,)
def shader(name,c,rough,metal):
    m=bpy.data.materials.new(name);m.diffuse_color=rgb(c);m.metallic=metal;m.roughness=rough
    if m.node_tree is None:m.use_nodes=True
    tree=m.node_tree
    shader=tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=m.diffuse_color
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    if name=='amber':
        shader.inputs['Emission Color'].default_value=rgb('ff860e')
        shader.inputs['Emission Strength'].default_value=.32
        shader.inputs['Coat Weight'].default_value=.52
    if name in ['iron','blue','ivory','weave','cloth','steel']:
        tex=tree.nodes.new('ShaderNodeTexCoord');tex.location=(-790,210)
        noise=tree.nodes.new('ShaderNodeTexNoise');noise.location=(-540,210)
        noise.inputs['Scale'].default_value=285 if name=='weave' else 122
        noise.inputs['Detail'].default_value=2.1
        bump=tree.nodes.new('ShaderNodeBump');bump.location=(-240,-94)
        bump.inputs['Strength'].default_value=.43 if name=='weave' else .19
        bump.inputs['Distance'].default_value=.0026 if name=='weave' else .0008
        tree.links.new(tex.outputs['Object'],noise.inputs['Vector'])
        tree.links.new(noise.outputs['Fac'],bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'],shader.inputs['Normal'])
    return m
def paints():
    return {k:shader(k,*v) for k,v in {
        'cloth':('393945',.78,.085),'weave':('3f4149',.93,.02),'rubber':('252731',.67,.1),
        'iron':('525565',.49,.61),'steel':('72747b',.48,.71),'edge':('c8c5ba',.33,.76),
        'ivory':('deceba',.48,.35),'blue':('2859a4',.42,.44),'amber':('ce7a0e',.26,.36),
        'black':('151823',.59,.11),'brass':('b39363',.39,.69),
    }.items()}

def point(o,p):o.rotation_euler=(V(p)-o.location).to_track_quat('-Z','Y').to_euler()
def soft(scene,name,xyz,power,color,w,h):
    l=bpy.data.lights.new(name,'AREA')
    l.energy=power;l.color=color;l.shape='RECTANGLE';l.size=w;l.size_y=h
    o=bpy.data.objects.new(name,l);scene.collection.objects.link(o)
    o.location=xyz;point(o,(.2,0,.49))
def stage(scene):
    scene.render.engine='CYCLES'
    scene.cycles.samples=6
    scene.cycles.max_bounces=3
    scene.view_settings.exposure=-.43
    scene.cycles.use_denoising=True
    scene.cycles.use_adaptive_sampling=False
    scene.render.use_persistent_data=True
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.world=bpy.data.worlds.new('Warm slate studio')
    scene.world.color=(.24,.27,.32)
    scene.render.fps=fps
    scene.frame_start=1;scene.frame_end=COUNT
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.compression=8
    soft(scene,'Softbox',(2.3,-3.1,4.1),343,(1,.89,.73),3.4,1.9)
    soft(scene,'Cold rim',(-2,1.9,3.1),430,(.64,.80,1),2.3,.58)
    soft(scene,'Skylight',(-.8,-1,5.7),359,(1,.99,.98),2.9,1.2)
    soft(scene,'Reflector',(2.8,1.8,1.6),189,(.78,.89,1),2.4,1.5)
    soft(scene,'Strip',(-2,-2.8,.65),103,(1,.76,.58),1.6,.24)
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.0003))
    ground=bpy.context.object; ground.name='Studio • ground'
    grid=shader('Surface','45515e',.86,.07)
    ground.data.materials.append(grid)
    ns=grid.node_tree.nodes;ln=grid.node_tree.links.new
    tex=ns.new('ShaderNodeTexCoord')
    coords=ns.new('ShaderNodeSeparateXYZ')
    ln(tex.outputs['Object'],coords.inputs[0])
    def calc(op,x,k):
        node=ns.new('ShaderNodeMath');node.operation=op
        ln(x,node.inputs[0])
        if isinstance(k,float):node.inputs[1].default_value=k
        else:ln(k,node.inputs[1])
        return node.outputs[0]
    def axis(v):return calc('LESS_THAN',calc('ABSOLUTE',calc('SINE',calc('MULTIPLY',v,math.pi/.125),0.),0.),.020)
    mask=calc('MAXIMUM',axis(coords.outputs[0]),axis(coords.outputs[1]))
    sh=ns.get('Principled BSDF')
    blend=ns.new('ShaderNodeMixRGB')
    blend.inputs[1].default_value=rgb('435261');blend.inputs[2].default_value=rgb('596776')
    ln(mask,blend.inputs[0]);ln(blend.outputs[0],sh.inputs['Base Color'])

    bpy.ops.object.camera_add()
    cam=scene.camera=bpy.context.object
    cam.data.type='ORTHO';cam.data.clip_end=200
    for n,f in [('CARRY',1),('SHOULDER',26),('133_02',40),('CONTACT',82),('SETTLED',98),('FOLLOW',113),('RESET SUPPORT',145),('READY',163),('140_02',190),('CARRY',245)]:
        scene.timeline_markers.new(n,frame=f)
    return cam

def camera(cam,fit,t,shot='movie'):
    chest=fit.chest.location.copy()
    visor=fit.head.location.copy()
    z=chest.z
    if shot=='movie':
        if t<1.62:
            a=54-19*t;e=10;w=2.15
        elif t<4.2:
            a=15-12*smooth(1.62,4,t);e=10;w=2.05
        elif t<5.86:
            a=140-10*(t-4.2);e=19;w=1.92
        elif t<7.88:
            a=185-19*(t-5.86);e=40;w=2.15
        else:a=150+8*(t-7.88);e=12;w=2.26
    else:
        a,e,w={'profile':(0,8,2.03),'prone':(33,16,1.99),'front':(140,22,1.93),'back':(-47,37,2.04),'face':(34,10,1.08),'grip':(156,12,1.09),'over':(0,81,2.06),'wide':(0,8,2.55)}[shot]
    # Keep the cropped torso and moving apparatus in view. A static tripod shot during aim.
    aim=V((mix(.404,.30,clamp((z-.25)/1.10)), -.076, z-.113))
    if z<.67:aim.z=mix(.23,.57,clamp((z-.25)/.42))
    if shot in ('face','grip'):aim=visor+V((.16,0,-.09))
    if shot=='back':aim.x=.26
    if shot=='front' and z>1.15:
        aim.z-=.075; w=2.39
    if shot=='movie' and t>7.87:
        aim.z-=.09*smooth(9.4,10.0,t)
    if shot=='movie' and 1.62<=t<4.2:
        aim.z-=.10*(1-smooth(1.7,2.9,t))
    if shot=='movie' and t<1.62:
        aim.z-=.077*(1-smooth(.2,1.0,t))
    if shot=='movie' and (t<1.62 or t>7.87):
        aim.x=mix(.415,.235,clamp((z-.25)/1.1))
    a,e=math.radians(a),math.radians(e)
    cam.data.ortho_scale=w
    cam.location=aim+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*6
    point(cam,aim)

def export_assembly(fit):
    """The working .blend retains modifiers. Apply rigid bevels only to the portable copy."""
    bpy.ops.object.select_all(action='DESELECT')
    deps=bpy.context.evaluated_depsgraph_get()
    for node in fit.bones.values():
        node.select_set(True)
        for mesh in node.children:
            mesh.select_set(True)
            if mesh.type!='MESH' or not mesh.modifiers:continue
            if not mesh.data.shape_keys:
                baked=bpy.data.meshes.new_from_object(mesh.evaluated_get(deps),depsgraph=deps)
                mesh.data=baked
            mesh.modifiers.clear()
    # GLB has a portable metal/roughness fallback. Cloth detail stays in Blender.
    for m in bpy.data.materials:
        if not m.node_tree:continue
        sh=m.node_tree.nodes.get('Principled BSDF')
        if sh:
            for l in list(sh.inputs['Normal'].links):m.node_tree.links.remove(l)
    bpy.context.view_layer.objects.active=fit.chest
    bpy.ops.export_scene.gltf(filepath=str(OUT/'Ghost-01A-Upper.glb'),export_format='GLB',
        use_selection=True,export_apply=False,export_animations=True,export_morph=True,
        export_animation_mode='SCENE',export_anim_scene_split_object=False,export_frame_range=True,export_force_sampling=True,
        export_extras=True,export_nla_strips_merged_animation_name='Ghost 01A • field fitting')

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--still',nargs='*',default=[])
    ap.add_argument('--width',type=int,default=1104)
    ap.add_argument('--samples',type=int,default=5)
    ap.add_argument('--bake',action='store_true')
    ap.add_argument('--reel',action='store_true')
    ap.add_argument('--cuts',nargs='+',help='Optional inclusive frame ranges, e.g. 66-97 185-216')
    ap.add_argument('--folder',default=str(WORK))
    args=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    folder=Path(args.folder);folder.mkdir(exist_ok=True,parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    fit=Fitting(paints())
    cam=stage(sc)
    sc.render.resolution_x=args.width;sc.render.resolution_y=round(args.width*9/32)*2
    sc.cycles.samples=args.samples
    def paint(f,view,path):
        sc.frame_set(f)
        t=(f-1)/fps;fit.pose(t);camera(cam,fit,t,view)
        sc.render.filepath=str(path)
        bpy.ops.render.render(write_still=True)
    for spec in args.still:
        f,view=spec.split(':')
        paint(int(f),view,folder/('Ghost-01A-%s-%s.png'%(view,f)))
    if args.reel:
        for cut in (args.cuts or [f'1-{COUNT}']):
            start,end=map(int,cut.split('-'))
            for f in range(start,end+1):
                paint(f,'movie',folder/('%04d.png'%f))
    if args.bake:
        OUT.mkdir(parents=True,exist_ok=True)
        fit.bake()
        cam.rotation_mode='XYZ'
        for f in range(1,COUNT+1):
            t=(f-1)/fps
            fit.pose(t);camera(cam,fit,t)
            for p in ['location','rotation_euler']:cam.keyframe_insert(data_path=p,frame=f)
            cam.data.keyframe_insert(data_path='ortho_scale',frame=f)
        for a in bpy.data.actions:
            for layer in a.layers:
                for strip in layer.strips:
                    for batch in strip.channelbags:
                        for curve in batch.fcurves:
                            for pt in curve.keyframe_points:pt.interpolation='LINEAR'
        sc['origin']='CMU Graphics Lab #133_02 and #140_02 • NSF EIA-0196217 • upper body timing only'
        sc['subject']='01A | Original upper-body and two-point support study | 24 fps'
        sc.name='Ghost 01A • upper fitting'
        note=bpy.data.texts.new('01A • 试装说明')
        note.write('仅上半身和双脚架的离线试装。用时间轴查看，起始姿态在第 1 帧。\n'
                   '40–78 帧接入 133_02 的俯身曲线，190–241 帧接入 140_02 的起身曲线。\n'
                   '手臂、左手换撑、双脚架和跟瞄动作在本作独立解算。\n'
                   '可编辑部件的变换与掌形已烘焙。重算见 tools/art/sc2_ghost/01。\n'
                   'The data used in this project was obtained from mocap.cs.cmu.edu. '
                   'The database was created with funding from NSF EIA-0196217.\n'
                   'MotionBuilder BVH conversion by Bruce Hahne.')
        sc.frame_set(108)
        bpy.ops.object.select_all(action='DESELECT')
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.overlay.show_overlays=False
                space.shading.color_type='MATERIAL'
                space.shading.show_cavity=True
                space.region_3d.view_perspective='CAMERA'
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Ghost-01A-Upper.blend'),compress=True)
        export_assembly(fit)
if __name__=='__main__':main()
