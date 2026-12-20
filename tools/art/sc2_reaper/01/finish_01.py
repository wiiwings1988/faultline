"""Shared 01K / 01L surface palette, assembly batching and lights."""
from pathlib import Path
import sys, math, bpy
from mathutils import Vector as V, Quaternion
from collections import defaultdict
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import wing_01k as wing

paints={
    'iron':('948F87',.468,.952), 'steel':('B2A99A',.401,.930),
    'light':('C4BCB1',.452,.72), 'dark':('545961',.448,.86),
    'rubber':('272B30',.690,.470), 'edge':('D4D5D3',.325,.951),
    'brass':('D6985D',.395,.905), 'black':('1A1B20',.730,.38),
    'amber':('FFBA3E',.32,.22),'orange':('FC811C',.43,.51),
    'white':('FFECCB',.43,.46),'team':('1265FF',.403,.415),'teamDark':('123699',.48,.45)}
def rgb(color):
    def chan(i):
        x=int(color[i:i+2],16)/255
        return ((x+.055)/1.055)**2.4 if x>.04045 else x/12.92
    return (chan(0),chan(2),chan(4),1.)
def setup(k):
    hexcol,r,m=paints[k]
    mat=bpy.data.materials.new('01K.'+k);mat.use_nodes=True
    mat.diffuse_color=rgb(hexcol)
    p=mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=mat.diffuse_color
    p.inputs['Roughness'].default_value=r;p.inputs['Metallic'].default_value=m
    if k=='amber':
        p.inputs['Emission Color'].default_value=rgb('FF9709')
        p.inputs['Emission Strength'].default_value=2
    return mat
mats={}
def new_paints():
    mats.clear();mats.update({k:setup(k)for k in paints})
    return mats
def finish(k,red=False):
    if k=='amber':return
    mat=mats[k];nodes=mat.node_tree.nodes;link=mat.node_tree.links.new
    shader=nodes.get('Principled BSDF')
    def node(name,x,y):
        n=nodes.new('ShaderNode'+name);n.location=(x,y);return n
    coord=node('TexCoord',-1050,0)
    broad=node('TexNoise',-810,75);broad.inputs['Scale'].default_value=.058
    broad.inputs['Detail'].default_value=5.0;broad.inputs['Roughness'].default_value=.66
    fine=node('TexNoise',-810,-275);fine.inputs['Scale'].default_value=.72
    fine.inputs['Detail'].default_value=2.6
    heat=node('ValToRGB',-480,275)
    mix=node('ValToRGB',-450,-45)
    link(coord.outputs['Object'],broad.inputs['Vector'])
    link(coord.outputs['Object'],fine.inputs['Vector'])
    link(broad.outputs['Fac'],heat.inputs['Fac']);link(fine.outputs['Fac'],mix.inputs['Fac'])
    for i,gain in enumerate([.61,1.27]):
        e=heat.color_ramp.elements[i];e.position=[.26,.72][i]
        e.color=tuple(c*gain for c in mat.diffuse_color[:3])+(1,)
        rough=paints[k][1]+[-.11,.09][i]
        mix.color_ramp.elements[i].color=(rough,rough,rough,1)
    link(heat.outputs['Color'],shader.inputs['Base Color']);link(mix.outputs['Color'],shader.inputs['Roughness'])
    bump=node('Bump',-235,-385)
    bump.inputs['Strength'].default_value=.12 if k in ['iron','dark','steel'] else .072
    bump.inputs['Distance'].default_value=.21
    link(fine.outputs['Fac'],bump.inputs['Height'])
    link(bump.outputs['Normal'],shader.inputs['Normal'])
# Merge fixed shell details in the same pivot basis. The controls and moving
# mechanisms keep separate transforms. Bevels become regular mesh geometry.
def group_hardware():
    sc=bpy.context.scene
    groups=defaultdict(list)
    for o in list(sc.objects):
        if o.type=='MESH' and o.parent and not o.children:groups[o.parent].append(o)
    dep=bpy.context.evaluated_depsgraph_get()
    for parent,group in groups.items():
        if len(group)==1 and not group[0].modifiers:continue
        v=[];faces=[];slots=[];indices=[]
        for o in group:
            ev=o.evaluated_get(dep);mesh=ev.to_mesh()
            basis=o.matrix_local.copy()
            start=len(v)
            v.extend(basis@a.co for a in mesh.vertices)
            for f in mesh.polygons:
                # The evaluated slots belong to a disposable depsgraph copy.
                m=o.data.materials[f.material_index]
                if m not in slots:slots.append(m)
                faces.append(tuple(start+i for i in f.vertices));indices.append(slots.index(m))
            ev.to_mesh_clear()
        data=bpy.data.meshes.new(parent.name+' / skin')
        data.from_pydata(v,[],faces)
        for s in slots:data.materials.append(s)
        data.polygons.foreach_set('material_index',indices);data.update()
        wing.part(data.name,parent,data=data)
        for o in group:bpy.data.objects.remove(o,do_unlink=True)
def colorway(red):
    for key,alt in [('team','FF3419'),('teamDark','A3190C')]:
        m=mats[key]
        ramp=next(n for n in m.node_tree.nodes if n.type=='VALTORGB'and n.location.y>0)
        base=rgb(alt if red else paints[key][0])
        for e,gain in zip(ramp.color_ramp.elements,[.61,1.27]):e.color=tuple(c*gain for c in base[:3])+(1,)
def aim(o,target):o.rotation_euler=(V(target)-o.location).to_track_quat('-Z','Y').to_euler()
def lights(target):
    sc=bpy.context.scene
    for name,pos,c,w,h,power in [
        ('Key',(-2.8,-4.1,5.5),(1,.88,.75),3.1,2.3,750),
        ('Softbox',(4.4,-3.1,4.7),(.79,.88,1),3.5,2.1,580),
        ('Rim',(2,3.8,5.3),(.65,.79,1),3,1.05,1265),
        ('Copper',(-2.7,3,1.1),(1,.68,.4),2.2,1.5,480),
        ('Bounce',(1.5,-4.5,1.0),(1,.90,.78),3,.65,133)]:
        d=bpy.data.lights.new(name,'AREA');d.shape='RECTANGLE'
        d.size=w;d.size_y=h;d.energy=power;d.color=c
        lamp=wing.part(name,None,pos,d);aim(lamp,target)
    cam=wing.part('Assembly study',None,data=bpy.data.cameras.new('Ortho'))
    sc.camera=cam;cam.data.type='ORTHO';cam.data.sensor_fit='HORIZONTAL'
    bg=bpy.data.materials.new('Studio / gradient');bg.use_nodes=True
    n=bg.node_tree.nodes;l=bg.node_tree.links.new
    geom=n.new('ShaderNodeTexCoord');grad=n.new('ShaderNodeVectorMath');grad.operation='LENGTH'
    l(geom.outputs['Object'],grad.inputs[0])
    ramp=n.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].color=(.14,.187,.272,1);ramp.color_ramp.elements[1].color=(.015,.026,.049,1)
    l(grad.outputs['Value'],ramp.inputs[0])
    em=n.new('ShaderNodeEmission');l(ramp.outputs[0],em.inputs[0]);l(em.outputs[0],n.get('Material Output').inputs[0])
    m=bpy.data.meshes.new('Studio seamless');m.from_pydata([(-3,-3,0),(3,-3,0),(3,3,0),(-3,3,0)],[],[(0,1,2,3)]);m.materials.append(bg)
    back=wing.part('Backdrop',cam,(0,0,-20),m);back.visible_shadow=False;back.visible_diffuse=False;back.visible_glossy=False
    return cam,back
