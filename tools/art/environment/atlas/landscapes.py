"""Art-direction compositions. Use actual glTF forms and the three atlases.
The common section is for art review only. No map or game code is read here.
"""
from pathlib import Path
from mathutils import Matrix,Vector
import sys,math,random,bpy
import numpy as np
sys.path.insert(0,str(Path(__file__).parent))
sys.dont_write_bytecode=True
from studio import scene_setup,load,paint,imported,ART,SRC,keys
dest=ART/'atlas-01/landscapes'
dest.mkdir(exist_ok=True,parents=True)
SAMPLES={
 'badlands':('G01-01','G05-02','G03-01','D01-01 D14-03 D08-02 D04-02 D14-01 D01-03','D07-03 D07-01 D09-03 D06-01 D14-04','D12-01 D12-02'),
 'orbital':('G09-01','G10-01','G08-01','D38-02 D41-01 E09-02 D39-03 D40-01 D41-02','D42-02 D36-02 D34-01 D37-02 D51-01','E10-02 D42-01'),
 'facility':('G06-02','G11-02','G14-01','E06-02 D37-01 D32-02 D34-03 D51-02 D45-02','D36-02 D34-01 D39-02 D22-02 D43-03','E06-01 D34-02'),
 'volcanic':('G16-01','G17-01','G15-01','D11-03 D10-01 D11-02 D11-01 D15-02 D08-02','D09-01 D09-02 D11-01 D08-04 D05-03','D11-01 D08-04'),
 'jungle':('G18-01','G23-01','G03-02','D52-02 D02-02 D26-01 D02-01 D27-03 D02-03','D06-03 D06-02 D07-02 D06-01 D09-01','D12-01 D12-02'),
 'desert':('G22-01','G23-01','G24-01','D10-03 D05-02 D08-02 D10-02 D14-03 D04-02','D05-01 D05-03 D09-03 D07-03 D14-04','D09-02 D08-03'),
 'glacier':('G26-01','G25-01','G25-01','D03-01 D03-03 D13-03 D03-02 D13-02 D03-01','D03-03 D13-02 D13-01 D13-03 D09-01','D13-02 D13-03'),
 'twilight':('G28-01','G27-01','G27-01','D29-01 D26-01 D28-02 D29-03 D16-02 D27-03','D16-02 D16-03 D16-01 D26-03 D07-02','D16-01 D10-02'),
}
sc,_=scene_setup()
bpy.data.objects.remove(bpy.context.object,do_unlink=True)
sc.render.resolution_x=1440;sc.render.resolution_y=848;sc.cycles.samples=8
sc.camera.data.ortho_scale=660
sc.view_settings.exposure=-.27
groups={}
for batch in ('edges','structures','nature'):groups.update(load(batch))
for part in imported('wings',SRC.parents[1]/'terrain-lab/01/wings.glb'):
    if part.type!='MESH':continue
    # Bend the field version's exposed caps into the hillside in Blender
    # coordinates, while preserving the two original attachment loops.
    for v in part.data.vertices:
        x,y,z=v.co
        t=max(0.,min(1.,((-x if x<0 else x-64)-110)/68))
        v.co.y+=26*t*t
        v.co.z-=t*t*(.62*z+21)
    part.data.update()
    groups['D52-02'].append(part)
bpy.context.view_layer.update()
library={}
for k,parts in groups.items():
    library[k]=[]
    for o in parts:
        m=o.matrix_world.copy()
        o.hide_render=True
        library[k].append((o,m))
images=[bpy.data.images.load(str(SRC/('surface-'+k+'.jpg'))) for k in ('color','normal','mask')]
for im in images[1:]:im.colorspace_settings.name='Non-Color'
surface_ids=sorted(k for k in keys if k.startswith('G'))
materials={}
def material(key):
    if key not in materials:
        index=surface_ids.index(key)
        sample=paint(key,index,images)[0]
        mat=sample.data.materials[0]
        bpy.data.objects.remove(sample,do_unlink=True)
        mats=mat.node_tree
        # Keep the UVs continuous across cell borders. Wrap before applying
        # the atlas offset so coordinates never cross into a neighbouring tile.
        uv=mats.nodes.new('ShaderNodeTexCoord')
        wrap=mats.nodes.new('ShaderNodeVectorMath');wrap.operation='FRACTION'
        mats.links.new(uv.outputs['UV'],wrap.inputs[0])
        remap=mats.nodes.new('ShaderNodeVectorMath');remap.operation='MULTIPLY_ADD'
        remap.inputs[1].default_value=(496/3072,496/3072,0)
        remap.inputs[2].default_value=((index%6*512+8)/3072,1-((index//6+1)*512-8)/3072,0)
        mats.links.new(wrap.outputs[0],remap.inputs[0])
        for n in list(mats.nodes):
            if n.type=='TEX_IMAGE':mats.links.new(remap.outputs[0],n.inputs[0])
        materials[key]=mat
    return materials[key]

def substrate(k):
    # A softer second material breaks up weathering across the open centre.
    second={'G16-01':'G17-01','G22-01':'G21-01','G26-01':'G26-02',
            'G18-01':'G01-01','G28-01':'G27-01','G01-01':'G05-01'}.get(k)
    if not second:return material(k)
    m=bpy.data.materials.new('Bed / '+k);m.use_nodes=True
    tree=m.node_tree
    output=tree.nodes.get('Material Output')
    blend=tree.nodes.new('ShaderNodeMixShader')
    for i,key in enumerate([k,second]):
        src=material(key).node_tree
        copies={}
        for n in src.nodes:
            if n.type=='OUTPUT_MATERIAL':continue
            duplicate=tree.nodes.new(n.bl_idname)
            if n.type=='TEX_IMAGE':duplicate.image=n.image
            if n.type=='VECT_MATH':duplicate.operation=n.operation
            for j,socket in enumerate(n.inputs):
                if hasattr(socket,'default_value'):duplicate.inputs[j].default_value=socket.default_value
            copies[n.name]=duplicate
        for edge in src.links:
            if edge.to_node.type=='OUTPUT_MATERIAL':continue
            a,b=copies[edge.from_node.name],copies[edge.to_node.name]
            tree.links.new(a.outputs[list(edge.from_node.outputs).index(edge.from_socket)],
                           b.inputs[list(edge.to_node.inputs).index(edge.to_socket)])
        tree.links.new(copies['Principled BSDF'].outputs[0],blend.inputs[i+1])
    tex=tree.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value=4.
    tex.inputs['Detail'].default_value=7
    ramp=tree.nodes.new('ShaderNodeValToRGB')
    lo,hi={'G16-01':(.32,.53),'G18-01':(.48,.72),'G28-01':(.45,.59)}.get(k,(.46,.67))
    ramp.color_ramp.elements[0].position=lo
    ramp.color_ramp.elements[1].position=hi
    tree.links.new(tex.outputs[0],ramp.inputs[0])
    tree.links.new(ramp.outputs[0],blend.inputs[0])
    tree.links.new(blend.outputs[0],output.inputs[0])
    return m

def mesh(label,pos,coords,k,flip=False):
    m=bpy.data.meshes.new(label)
    height,width=pos.shape[:2]
    idx=(np.arange(height-1)[:,None]*width+np.arange(width-1)).ravel()
    faces=(idx[:,None]+[0,1,width+1,width])
    if flip:faces=faces[:,::-1]
    m.from_pydata(pos.reshape(-1,3).tolist(),[],faces.tolist())
    tex=m.uv_layers.new(name='World')
    tex.data.foreach_set('uv',coords.reshape(-1,2)[faces.ravel()].astype('f').ravel())
    m.materials.append(substrate(k) if label=='bed' else material(k))
    m.polygons.foreach_set('use_smooth',np.ones(len(m.polygons),bool))
    o=bpy.data.objects.new(label,m);sc.collection.objects.link(o)
    objects.append(o)
def lip(x):
    if engineered:return .28*x-164
    return -175+.28*x+15*np.sin(x*.032)+8*np.cos(x*.045)+5*np.sin(x*.16)
def soil(x,y):
    if engineered:return x*0.
    return 3.4*np.sin(x*.029+y*.007)+1.42*np.cos(y*.05+x*.032)+1.3*np.sin(x*.061-y*.037)+.56*np.cos(x*.15+y*.17)
def base(land,rock,water):
    x,t=np.meshgrid(np.linspace(-380,380,212),np.linspace(0,1,165))
    y=lip(x)+t*(442-lip(x));h=soil(x,y)
    u=x/323+.093*np.sin(y/66);v=y/323+.14*np.cos((x+y)/74)
    if engineered:u=(x*.8-y*.6)/185;v=(x*.6+y*.8)/185
    mesh('bed',np.stack((x,y,h),2),np.stack((u,v),2),land)
    x,t=np.meshgrid(np.linspace(-380,380,212),np.linspace(0,1,19))
    h=soil(x,lip(x))*(1-t)-54*t
    f=0 if engineered else (3*np.sin(25*t+.08*x)+8*np.sin(t*10+x*.044)+4*np.cos(x*.21))*np.sin(np.pi*t)
    y=lip(x)-t*9+f
    mesh('edge',np.stack((x,y,h),2),np.stack((x/181,h/157),2),rock,True)
    x,y=np.meshgrid(np.linspace(-450,450,51),np.linspace(-456,457,58))
    h=x*0.-38
    mesh('channel',np.stack((x,y,h),2),np.stack((x/560,y/560),2),water)

def place(k,x,y,width,angle,low=False):
    parts=library[k]
    rot=Matrix.Rotation(angle,4,'Z')
    pts=[(rot@mat)@Vector(v) for ob,mat in parts for v in ob.bound_box]
    bb=np.array(pts)
    dim=np.ptp(bb,axis=0)
    ratio=width/max(dim)
    center=(np.max(bb,axis=0)+np.min(bb,axis=0))*.5
    z=(-38 if low else soil(x,y))-np.min(bb[:,2])*ratio-width*(.07 if low else .02)
    if k=='D52-02':z=soil(x,y)
    transform=Matrix.Translation((x-center[0]*ratio,y-center[1]*ratio,z))@Matrix.Scale(ratio,4)@rot
    for ob,mat in parts:
        clone=ob.copy();clone.parent=None;clone.hide_render=False
        sc.collection.objects.link(clone);clone.matrix_world=transform@mat;objects.append(clone)

for ix,(name,(land,rock,water,major,minor,shore)) in enumerate(SAMPLES.items()):
    if len(sys.argv[sys.argv.index('--')+1:]) and name not in sys.argv:continue
    objects=[]
    engineered=name in ('orbital','facility')
    random.seed(512+ix)
    uniform=random.uniform
    base(land,rock,water)
    main=major.split()
    cluster=minor.split()
    hue={'twilight':(.35,.25,.6),'volcanic':(.40,.28,.27),'orbital':(.26,.43,.69),
         'facility':(.34,.41,.48),'glacier':(.6,.73,1.),'desert':(.68,.50,.38)}
    sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(*hue.get(name,(.48,.54,.62)),1)
    sc.view_settings.exposure={'twilight':-.97,'volcanic':-.86,'glacier':-.55,'facility':-.66}.get(name,-.27)
    for i,(x,y,w,a) in enumerate([(-190,83,168,-.29),(-286,151,98,.27),(-45,205,103,-.24),(194,133,151,.5),(-244,-104,94,-.3),(282,30,105,.13)]):
        if main[i]=='D52-02':x,y,w,a=-163,44,350,-.09
        place(main[i],x,y,w,a)
    for i in range(52 if not engineered else 21):
        x=uniform(-356,348);y=uniform(-269,315)
        if y<lip(x)+23 or (x*.77)**2+(y*.94)**2<120**2:continue
        place(random.choice(cluster),x,y,uniform(16,51),uniform(-2.1,2.1))
    if engineered:
        for x in range(-350,376,90):
            place('E09-01' if name=='orbital' else 'D49-01',x,lip(x)+8,103,.273)
    for i in range(65 if not engineered else 0):
        x=uniform(-333,324);y=lip(x)+uniform(8,32)
        place(random.choice(cluster),x,y,uniform(7,27),uniform(-2.5,2.5))
    for i in range(17 if not engineered else 0):
        x=uniform(-326,328)
        place(random.choice(shore.split()),x,lip(x)-uniform(20,151),uniform(18,71),uniform(0,3),True)
    sc.render.filepath=str(dest/(name+'.jpg'))
    bpy.ops.render.render(write_still=True)
    print('Rendered',name,flush=True)
    for o in objects:bpy.data.objects.remove(o,do_unlink=True)
