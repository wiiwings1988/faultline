"""Orthographic design plates for the 01M native-track fitting."""
from pathlib import Path
import bpy,sys,subprocess,tempfile,json,math
from mathutils import Vector as V
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here))
import finish_01 as lights
dest=here.parents[3]/'docs/units/sc2_reaper'
views={
 'Stand':('Stand',0,153,13,(0,0,.98),2.65),
 'Run':('Walk',.333,138,15,(0,0,1),2.95),
 'Shoot':('Attack',.175,152,12,(0,0,.98),2.78),
 'Spell':('Spell',.198,110,12,(0,0,1.08),3.12),
 'Jump':('Jump',.2,154,17,(0,0,1),3.54),
 'Idle':('Fidget',1.12,30,15,(0,0,.99),2.73),
 'Fall':('Death',.33,138,19,(0,0,.99),3.66),
 'Silent':('Death Silentkill',2.65,153,23,(0,0,.56),3.70),
 'Field':('Walk',.333,141,40,(0,0,.98),2.9)}
args=sys.argv[sys.argv.index('--')+1:]if '--' in sys.argv else list(views)
views.update(JumpPair=('Jump',50/60-.633,158,16,(0,0,1.62),7.55),
             RunPair=('Walk',20/60,138,15,(0,0,1),5.5))
with tempfile.TemporaryDirectory() as d:
    def path(k):return str(Path(d)/(k+'.glb'))
    def export(frames,variant):
        if frames:subprocess.run(['node',str(here/'plate-01m.mjs'),json.dumps(frames),variant],check=True)
    export([(path(k),*views[k][:2])for k in args if not k.endswith('Pair')],'01M')
    pairs=[k for k in args if k.endswith('Pair')]
    export([(path(k),*views[k][:2])for k in pairs],'package')
    export([(path(k+'-L'),views[k][0].lower(),50/60 if k=='JumpPair' else 20/60)for k in pairs],'01L')
    for k in args:
        name,t,az,el,target,span=views[k]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc=bpy.context.scene
        sc.render.engine='CYCLES';sc.cycles.samples=7;sc.cycles.max_bounces=4;sc.cycles.use_denoising=True
        sc.render.resolution_x=1016;sc.render.resolution_y=1056;sc.render.resolution_percentage=100
        sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=-.56
        sc.world=bpy.data.worlds.new('Foundry');sc.world.color=(.225,.267,.32)
        from mathutils import Matrix as M
        if k in pairs:
            sc.render.resolution_x=1650;sc.render.resolution_y=900
        right=V((math.cos(math.radians(az)),math.sin(math.radians(az)),0))
        pair_offsets=[(k+'-L',-.16),(k,.254)] if k=='JumpPair' else [(k+'-L',-.222),(k,.244)]
        for item,shift in (pair_offsets if k in pairs else [(k,0)]):
            existing=set(sc.objects)
            bpy.ops.import_scene.gltf(filepath=path(item))
            for ob in set(sc.objects)-existing:
                ob.rotation_mode='QUATERNION'
                ob.matrix_world=M.Translation(right*(shift*span))@M.Rotation(math.pi,4,'Z')@ob.matrix_world
        cam,back=lights.lights((0,0,1.48));back.hide_render=True
        bpy.ops.mesh.primitive_plane_add(size=240,location=(0,0,-.004))
        floor=bpy.context.object
        mat=bpy.data.materials.new('Floor');mat.use_nodes=True
        shader=mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value=(.026,.044,.075,1);shader.inputs['Roughness'].default_value=.78
        floor.data.materials.append(mat)
        a,b=math.radians(az),math.radians(el)
        cam.location=V(target)+V((math.sin(a)*math.cos(b),-math.cos(a)*math.cos(b),math.sin(b)))*13
        lights.aim(cam,target);cam.data.ortho_scale=span
        if k in pairs:
            # Place two identical suits on one stage. Directional sources keep
            # the illumination constant across both positions.
            for ob in sc.objects:
                if ob.type=='LIGHT':
                    strength=ob.data.energy/(ob.location-V((0,0,1.48))).length_squared
                    ob.data.type='SUN';ob.data.energy=strength*.19;ob.data.angle=.27
            for (item,shift),caption in zip(pair_offsets,['01L  /  '+name.lower(),'01M  /  SC2  '+name]):
                font=bpy.data.curves.new('Label',type='FONT')
                font.body=caption;font.align_x='CENTER';font.size=.018*span
                ob=bpy.data.objects.new('Clip',font);sc.collection.objects.link(ob)
                ob.parent=cam;ob.location=(shift*span,.231*span,-1)
                ob.visible_shadow=False
                surface=bpy.data.materials.new('Ink');surface.use_nodes=True
                ink=surface.node_tree.nodes.new('ShaderNodeEmission')
                ink.inputs['Color'].default_value=(.56,1,.95,1) if item==k else (.95,.94,1,1)
                ink.inputs['Strength'].default_value=2.1
                surface.node_tree.links.new(ink.outputs[0],surface.node_tree.nodes.get('Material Output').inputs[0])
                font.materials.append(surface)
        sc.render.filepath=str(dest/('Reaper-01M-'+k+'.png'))
        bpy.ops.render.render(write_still=True)
