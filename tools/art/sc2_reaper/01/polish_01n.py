"""Render actual field-geometry pairs at identical cycle phases. No client capture."""
import bpy,math,sys,subprocess,tempfile
from mathutils import Vector as V
from pathlib import Path
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here))
import finish_01 as lights
dest=here.parents[3]/'docs/units/sc2_reaper'
for pose in (sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['Fire','Stride','Step','Ready']):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='CYCLES';sc.cycles.samples=8;sc.cycles.max_bounces=4;sc.cycles.use_denoising=True
    sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
    sc.view_settings.exposure=-.16
    sc.world=bpy.data.worlds.new('Bench');sc.world.color=(.33,.38,.45)
    with tempfile.TemporaryDirectory() as d:
        f=Path(d)/'pair.glb'
        subprocess.run(['node',str(here/'field-plate-01m.mjs'),str(f),pose],check=True)
        bpy.ops.import_scene.gltf(filepath=str(f))
    cam,bg=lights.lights((0,0,1.18));bg.hide_render=True
    for ob in sc.objects:
        if ob.type=='LIGHT':
            power=ob.data.energy/(ob.location-V((0,0,1.18))).length_squared
            ob.data.type='SUN';ob.data.energy=power*.235;ob.data.angle=.19
    bpy.ops.mesh.primitive_plane_add(size=180,location=(0,0,-.004))
    mat=bpy.data.materials.new('Slate');mat.use_nodes=True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.038,.057,.084,1)
    bpy.context.object.data.materials.append(mat)
    b=math.radians(16 if pose!='Ready' else 29)
    aim=V((0,0,1.11))
    cam.location=aim+V((0,-math.cos(b),math.sin(b)))*15
    lights.aim(cam,aim);cam.data.ortho_scale=5.04
    sc.render.resolution_x=1430;sc.render.resolution_y=858;sc.render.resolution_percentage=100
    for side,label in [(-1,'01M   /   SC2'),(1,'01N   /   REFINED')]:
        ft=bpy.data.curves.new('Caption',type='FONT')
        ft.body=label;ft.align_x='CENTER';ft.size=.092
        o=bpy.data.objects.new('Title',ft);sc.collection.objects.link(o)
        o.parent=cam;o.location=(side*1.19,1.30,-1);o.visible_shadow=False
        ink=bpy.data.materials.new('Title');ink.use_nodes=True
        n=ink.node_tree.nodes;em=n.new('ShaderNodeEmission')
        em.inputs['Color'].default_value=(.44,1,.91,1) if side>0 else (.97,.92,.79,1)
        em.inputs['Strength'].default_value=2.1
        ink.node_tree.links.new(em.outputs[0],n.get('Material Output').inputs[0])
        ft.materials.append(ink)
    sc.render.filepath=str(dest/('Reaper-01N-'+pose+'.png'))
    bpy.ops.render.render(write_still=True)
