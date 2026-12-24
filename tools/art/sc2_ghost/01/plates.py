"""Offline full-suit assembly plates and HUD art. No game launch."""
import bpy,sys,math
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from field import paints,point,stage,sample,Lower,Fitting,V,DEST,ROOT,NAME

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
mat=paints()
fit=Fitting(mat);legs=Lower(fit,mat);cam=stage(scene)
scene.render.image_settings.compression=60
scene.cycles.samples=8
doc=ROOT/'docs/units/sc2_ghost'
def plate(path,clip,u,focus,angle,elev,span,w,h):
    sample(fit,legs,clip,u)
    a,e=map(math.radians,(angle,elev))
    cam.data.ortho_scale=span
    cam.location=V(focus)+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*6
    point(cam,focus)
    scene.render.resolution_x=w;scene.render.resolution_y=h
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)

if '--motion' in sys.argv:
    # Artist's full-body turn sheet in motion, independent of the game renderer.
    # Hold the floor and crop steady where each foot plants.
    from motion import smooth
    from subprocess import run
    scene.cycles.samples=4
    path=ROOT/'.work/ghost-01/full'
    path.mkdir(parents=True,exist_ok=True)
    for frame in range(192):
        t=frame/24
        if t<.96:clip,u='Walk',(t/.64)%1
        elif t<1.7:clip,u='Raise',smooth(.96,1.40,t)
        elif t<3.2:clip,u='Deploy',(t-1.70)/1.5
        elif t<6.2:clip,u='Traverse',.5+.45*math.sin((t-3.2)*math.pi/1.5)
        elif t<7.2:clip,u='Pack',t-6.20
        else:clip,u='Stand',(t-7.2)/2
        weight=smooth(1.7,3.2,t)-smooth(6.2,7.2,t)
        focus=(-.10+.14*weight,.035,.84-.54*weight)
        a=31-20*smooth(.8,3.18,t) if t<3.2 else 130+32*smooth(3.2,6.2,t)
        plate(path/('%04d.png'%frame),clip,u,focus,a,11+12*weight,3.49-.50*weight,1024,576)
    run(['ffmpeg','-v','error','-nostdin','-y','-framerate','24','-i',str(path/'%04d.png'),
         '-frames:v','192','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
         str(doc/(NAME+'-Full.mp4'))],check=True)
elif '--art' in sys.argv:
    scene.render.film_transparent=True
    scene.render.image_settings.color_mode='RGBA'
    scene.cycles.samples=16
    bpy.data.objects['Studio • ground'].hide_render=True
    plate(DEST/(NAME+'-Icon.png'),'Stand',0,(-.207,-.025,1.468),129,9,.355,256,256)
    for m in mat.values():
        tree=m.node_tree;nodes=tree.nodes;wire=nodes.new('ShaderNodeLayerWeight')
        col=nodes.new('ShaderNodeValToRGB')
        col.color_ramp.elements[0].position=.035;col.color_ramp.elements[0].color=(.84,1.,.72,1)
        col.color_ramp.elements[1].position=.85;col.color_ramp.elements[1].color=(.015,.09,.04,1)
        tree.links.new(wire.outputs['Facing'],col.inputs[0])
        emit=nodes.new('ShaderNodeEmission')
        tree.links.new(col.outputs[0],emit.inputs[0])
        tree.links.new(emit.outputs[0],nodes.get('Material Output').inputs['Surface'])
    plate(DEST/(NAME+'-Wire.png'),'Stand',0,(-.20,.08,.824),88,8,1.78,256,256)
else:
    plate(doc/(NAME+'-Full.png'),'Stand',0,(-.125,.049,.843),125,15,1.96,1120,1280)
    plate(doc/(NAME+'-Full-Prone.png'),'Prone',.25,(.008,.025,.23),38,21,2.85,1440,780)
    plate(doc/(NAME+'-Run.png'),'Walk',.21,(-.13,0,.78),64,12,2.08,1100,1100)
    plate(doc/(NAME+'-Landing.png'),'Deploy',.69,(-.03,0,.37),140,12,2.41,1180,696)
