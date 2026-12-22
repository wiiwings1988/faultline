"""Offline, geometry-derived review plates. Run with Blender -b -P studio.py -- edges ..."""
import bpy,sys,math,json
from mathutils import Vector,Matrix
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[4]
ART=ROOT/'docs/maps/terrain-art'
SRC=ROOT/'assets/environment/atlas/01'
DEST=ART/'atlas-01/renders'
DEST.mkdir(exist_ok=True,parents=True)
CAT=json.loads((ART/'production/catalog.json').read_text())
keys=[k for g in CAT for k in g['variants']]

def lamp(location,energy,color,diameter):
    l=bpy.data.lights.new('Key','SUN')
    l.color=color;l.energy=energy;l.angle=diameter
    obj=bpy.data.objects.new('Key',l)
    bpy.context.scene.collection.objects.link(obj)
    obj.rotation_euler=Vector([-v for v in location]).to_track_quat('-Z','Y').to_euler()

def scene_setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.samples=6
    sc.cycles.use_denoising=True
    sc.cycles.max_bounces=3
    sc.cycles.diffuse_bounces=2
    sc.cycles.glossy_bounces=2
    sc.render.threads_mode='FIXED';sc.render.threads=7
    sc.render.resolution_percentage=100
    sc.render.resolution_x=2048;sc.render.resolution_y=1260
    sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=95
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    sc.view_settings.exposure=.25
    sc.world=bpy.data.worlds.new('Studio world')
    sc.world.use_nodes=True
    sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.48,.54,.62,1)
    sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.72
    lamp((-3,-4,7),3.8,(1.,.91,.78),.22)
    lamp((3,4,2.5),2.05,(.57,.78,1.),.24)
    cd=bpy.data.cameras.new('Survey');cd.type='ORTHO';cd.ortho_scale=960
    cd.clip_end=8000
    cam=bpy.data.objects.new('Camera',cd);sc.collection.objects.link(cam)
    sc.camera=cam
    cam.rotation_euler=(math.radians(49.9),0,0)
    cam.location=cam.rotation_euler.to_matrix()@Vector((0,0,2500))
    bpy.ops.mesh.primitive_plane_add(size=4600,location=(0,0,-.3))
    mat=bpy.data.materials.new('Neutral matte')
    mat.use_nodes=True
    finish=mat.node_tree.nodes.get('Principled BSDF')
    finish.inputs['Roughness'].default_value=1.
    finish.inputs['Base Color'].default_value=(.8,.8,.8,1.)
    bpy.context.object.data.materials.append(mat)
    return sc,finish

def imported(name,path):
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path),import_pack_images=False)
    items=set(bpy.data.objects)-before
    return items

def paint(key,index,images):
    mat=bpy.data.materials.new(key);mat.use_nodes=True
    nodes=mat.node_tree.nodes;link=mat.node_tree.links.new
    bs=nodes.get('Principled BSDF')
    channels=[]
    for im in images:
        tex=nodes.new('ShaderNodeTexImage');tex.image=im
        channels.append(tex.outputs['Color'])
    link(channels[0],bs.inputs['Base Color'])
    nm=nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.86
    # The textures use tangent V in the direction of positive game Z.
    reverse=nodes.new('ShaderNodeVectorMath');reverse.operation='MULTIPLY_ADD'
    reverse.inputs[1].default_value=(1,-1,1);reverse.inputs[2].default_value=(0,1,0)
    link(channels[1],reverse.inputs[0]);link(reverse.outputs[0],nm.inputs['Color']);link(nm.outputs[0],bs.inputs['Normal'])
    split=nodes.new('ShaderNodeSeparateColor');link(channels[2],split.inputs[0])
    link(split.outputs[0],bs.inputs['Roughness']);link(split.outputs[1],bs.inputs['Metallic'])
    link(channels[0],bs.inputs['Emission Color']);link(split.outputs[2],bs.inputs['Emission Strength'])
    bpy.ops.mesh.primitive_plane_add(size=130)
    obj=bpy.context.object;obj.name=key;obj.data.materials.append(mat)
    for d in obj.data.uv_layers[0].data:
        u,v=d.uv
        d.uv=((index%6+(8+496*u)/512)/6,1-(index//6+(8+496*(1-v))/512)/6)
    solid=obj.modifiers.new('Section','SOLIDIFY');solid.thickness=4
    bevel=obj.modifiers.new('Rim','BEVEL');bevel.width=.54;bevel.segments=2
    return [obj]

def load(batch):
    if batch=='surfaces':
        images=[bpy.data.images.load(str(SRC/('surface-'+k+'.jpg'))) for k in ['color','normal','mask']]
        for im in images[1:]:im.colorspace_settings.name='Non-Color'
        return {k:paint(k,i,images) for i,k in enumerate(sorted(k for k in keys if k.startswith('G')))}
    objects=imported(batch,SRC/(batch+'.glb'))
    grouped={}
    for item in objects:
        if item.name in keys:
            grouped[item.name]=[o for o in [item,*item.children_recursive] if o.type=='MESH']
    if batch=='edges':
        grouped['D52-02']=[o for o in imported('tree',SRC.parents[1]/'terrain-lab/01/tree.glb') if o.type=='MESH']
    return grouped

def compose(batch):
    scene,finish=scene_setup()
    grouped=load(batch)
    bpy.context.view_layer.update()
    matrices={}
    for k,objects in grouped.items():
        for o in objects:
            matrices[o]=o.matrix_world.copy()
    for o,m in matrices.items():o.parent=None;o.matrix_world=m;o.hide_render=True
    ordering=sorted(grouped,key=lambda k:(k[0]=='D',k))
    angle=math.radians(40.1)
    co,si=math.cos(angle),math.sin(angle)
    for i,key in enumerate(ordering):
        parts=grouped[key]
        local=[]
        yaw=math.radians(-17 if batch!='surfaces' else -9)
        rot=Matrix.Rotation(yaw,4,'Z')
        for o in parts:
            raw=np.empty((len(o.data.vertices),3),'f')
            o.data.vertices.foreach_get('co',raw.ravel())
            m=np.asarray(rot@matrices[o]);local.append(raw@m[:3,:3].T+m[:3,3])
        p=np.vstack(local);marg=0 if batch!='surfaces' else 4.
        u=p[:,0];v=p[:,1]*si+p[:,2]*co
        scale=min(197/max(np.ptp(u),1.),151/max(np.ptp(v),1.))
        center=-360+240*(i%4)
        up=196.875*(1-(i//4)%3)
        x=center-(u.min()+u.max())*.5*scale
        z=(-p[:,2].min()+marg)*scale
        y=(up-(v.max()+v.min())*.5*scale-z*co)/si
        trans=Matrix.Translation((x,y,z))@Matrix.Scale(scale,4)@rot
        for o in parts:o.matrix_world=trans@matrices[o]
    print('Studio',batch,ordering,flush=True)
    for start in range(0,len(ordering),12):
        group=ordering[start:start+12]
        for key in group:
            for obj in grouped[key]:obj.hide_render=False
        for mode in ['pbr','clay']:
            if mode=='clay' and batch=='surfaces':continue
            if mode=='pbr' and '--clay-only' in sys.argv:continue
            finish.inputs['Base Color'].default_value=(.8,.8,.8,1.) if mode=='pbr' else (.055,.075,.094,1.)
            if mode=='clay':
                clay=bpy.data.materials.new('Limestone')
                clay.use_nodes=True
                clay.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.43,.47,.48,1.)
                for key in group:
                    for obj in grouped[key]:
                        for slot in obj.material_slots:
                            slot.link='OBJECT';slot.material=clay
            scene.cycles.samples=6 if mode=='pbr' else 4
            name=f'{batch}-{start//12+1:02d}-{mode}.jpg'
            scene.render.filepath=str(DEST/name)
            bpy.ops.render.render(write_still=True)
            print('Sheet',name,group,flush=True)
        for key in group:
            for obj in grouped[key]:obj.hide_render=True
    (DEST/(batch+'.json')).write_text(json.dumps(ordering,indent=2)+'\n')

if __name__=='__main__':
    for batch in sys.argv[sys.argv.index('--')+1:]:
        if batch!='--clay-only':compose(batch)
