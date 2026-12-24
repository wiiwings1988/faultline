"""Bake the 01A field asset directly from the fitting and its leg extensions.
One rigid skin. This module has no dependency on reference games or gameplay code.
"""
from pathlib import Path
import sys, json, struct, re, zlib, math, random
import bpy, bmesh
from mathutils import Vector as V, Matrix, Quaternion as Q
from math import pi, sin, cos
HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
from studio import paints,stage,point
from motion import Fitting,rz,ry,rx,mix,smooth,clamp
from lower import Lower
ROOT=HERE.parents[3]
DEST=ROOT/'assets/units/sc2_ghost/01'
NAME='Ghost-01A'
P=Matrix(((0,1,0),(0,0,1),(1,0,0))).to_quaternion()
META=dict(unit='metre',heightAxis='+Y',faceAxis='+Z',level='Low',teamChannels=['team'],variant='01A')
CLIPS={'Stand':(2,36),'Walk':(.64,24),'Raise':(.32,12),'Attack':(.42,16),
       'Deploy':(1.5,45),'Prone':(2,32),'Traverse':(1,16),'Shift':(.5,16),'Pack':(1,36)}

def name(s):return re.sub('[^a-zA-Z0-9]+','_',s)
def sample(fit,legs,clip,phase):
    step=phase*2*pi
    walk=clip=='Walk'
    t={'Stand':0,'Walk':0,'Raise':.18+phase*.87,'Attack':1.05+phase*.42,
       'Deploy':1.62+phase*2.42,'Prone':4.05,'Shift':4.05,'Traverse':4.05,'Pack':7.66+phase*2.44}[clip]
    breath=sin(step) if clip in ('Stand','Prone') else 0
    fit.pose(t,field=True,breathing=breath,aim_degrees=12*phase-6 if clip=='Traverse' else 0.,
             lift=sin(pi*phase)**2 if clip=='Shift' else 0)
    if walk:
        pivot=fit.chest.location.copy()
        heading=rz(4*cos(step))@ry(7)
        delta=V((.01*sin(step*2),.021*sin(step),-.055-.019*sin(2*step+.25)))
        for k,o in fit.bones.items():
            if k.startswith('C'):continue
            o.location=pivot+delta+heading@(o.location-pivot)
            o.rotation_quaternion=heading@o.rotation_quaternion
    legs.pose(t,1. if walk else 0.,phase if walk else 0.)
    return t

def palette_png(kind,n=128):
    def chunk(tag,b):
        return struct.pack('>I',len(b))+tag+b+struct.pack('>I',zlib.crc32(tag+b))
    rng=random.Random(127)
    out=bytearray()
    for y in range(n):
        out.append(0)
        for x in range(n):
            d=rng.randrange(-6,7);fine=math.sin(2*pi*(17*x+13*y)/n)
            if kind=='albedo':rgb=(248+d,248+d,248+d)
            elif kind=='normal':rgb=(128+d,128+int(5*fine),254)
            else:rgb=(255,240+d,245)
            out.extend(rgb)
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+
        chunk(b'IDAT',zlib.compress(out,9))+chunk(b'IEND',b''))

class GLB:
    def __init__(self):
        self.data=bytearray()
        self.g=dict(asset=dict(version='2.0',generator='Faultline | 01A field rig',
           copyright='Original model. Torso motion cues from CMU Graphics Lab, NSF EIA-0196217, BVH conversion Bruce Hahne.'),
           scene=0,scenes=[dict(nodes=[0])],nodes=[dict(name='Ghost01A',children=[],extras=dict(META))],
           meshes=[],skins=[],materials=[],textures=[],images=[],animations=[],bufferViews=[],accessors=[])
    def block(self,data):
        while len(self.data)%4:self.data.append(0)
        items=self.g['bufferViews'];items.append(dict(buffer=0,byteOffset=len(self.data),byteLength=len(data)))
        self.data.extend(data)
        return len(items)-1
    def accessor(self,data,dtype,code='f',span=False):
        from array import array
        width={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[dtype]
        flat=array(code,(x for v in data for x in v)) if width>1 else array(code,data)
        target=dict(bufferView=self.block(flat.tobytes()),componentType={'f':5126,'B':5121,'I':5125,'H':5123}[code],
                    count=len(data),type=dtype)
        if span:
            target['min']=[min(flat[k::width]) for k in range(width)]
            target['max']=[max(flat[k::width]) for k in range(width)]
        self.g['accessors'].append(target)
        return len(self.g['accessors'])-1
    def save(self):
        for i,k in enumerate(('albedo','orm','normal')):
            self.g['images'].append(dict(name='01A '+k,mimeType='image/png',bufferView=self.block(palette_png(k))))
            self.g['textures'].append(dict(source=i))
        self.g['materials'].append(dict(name='team',doubleSided=True,
            pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicRoughnessTexture=dict(index=1)),
            normalTexture=dict(index=2,scale=.43)))
        while len(self.data)%4:self.data.append(0)
        self.g['buffers']=[dict(byteLength=len(self.data))]
        body=json.dumps(self.g,separators=(',',':')).encode()
        body+=b' '*((-len(body))%4)
        pack=struct.pack
        path=DEST/(NAME+'-Low.glb')
        path.write_bytes(pack('<4sII',b'glTF',2,len(body)+len(self.data)+28)+pack('<I4s',len(body),b'JSON')+
                         body+pack('<I4s',len(self.data),b'BIN\0')+self.data)
        print('Wrote',path,path.stat().st_size)

def model(fit,legs):
    gl=GLB();g=gl.g;nodes=g['nodes']
    sample(fit,legs,'Stand',0)
    bpy.context.view_layer.update()
    # Origin at midpoint of the soles. Translation is the same on every animation frame.
    joints=list(fit.bones.items())
    feet=[obj for k,node in joints if k.startswith(('C3','C2')) for obj in node.children if obj.type=='MESH']
    low=min((obj.matrix_world@v.co).z for obj in feet for v in obj.data.vertices)
    offset=V((.32,0,-low))
    bind={};inv=[];names={}
    def trs(node):
        r=P@node.rotation_quaternion@P.inverted()
        return (list(P@(node.location+offset)),[r.x,r.y,r.z,r.w],[node.scale.y,node.scale.z,node.scale.x])
    for k,o in joints:
        p,r,s=trs(o);key=name(k)
        m=Matrix.LocRotScale(V(p),Q((r[3],*r[:3])),V(s))
        bind[k]=m;inv.append([v for col in m.inverted().col for v in col])
        names[k]=len(nodes)
        nodes[0]['children'].append(len(nodes));nodes.append(dict(name=key,translation=p,rotation=r,scale=s))
    for joint,key,xyz in [('G1 Optical carrier','GhostMuzzle',(1.29,0,.014)),('B1 Head','GhostHead',(.0,0,.117)),
                          ('B2 Chest','GhostChest',(.07,0,-.092))]:
        nodes[names[joint]].setdefault('children',[]).append(len(nodes))
        nodes.append(dict(name=key,translation=list(P@V(xyz)),extras={'fxDirection':[0,0,1]}))
    g['skins'].append(dict(joints=list(names.values()),inverseBindMatrices=gl.accessor(inv,'MAT4'),skeleton=0))
    verts=[];normal=[];paint=[];uv=[];coat=[];ids=[];opened=[];indices=[];lookup={}
    triByGroup={}
    for slot,(k,o) in enumerate(joints):
        mat=bind[k];nmat=mat.to_3x3().inverted().transposed()
        for shape in o.children:
            if shape.type!='MESH':continue
            # The low shell retains designed bevel strips. Skip offline bevel multipliers.
            data=shape.data
            # Preserve crest, apertures, grip morph and sole contact patches.
            # Reduce each moving shell in isolation to keep its own skin index.
            ratio={'B1 Collar':.32,'B1 Head':.74,'B2 Chest':.55,'B3 Glove.R':.39,
                   'A1 Mantle':.58}.get(k,.45 if k.startswith('B3') else 1)
            if ratio<1 and not data.shape_keys:
                for m in list(shape.modifiers):
                    if m.type!='SOLIDIFY':shape.modifiers.remove(m)
                dec=shape.modifiers.new('Field shell','DECIMATE')
                dec.ratio=ratio
                dec.use_collapse_triangulate=True
                data=shape.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            data.calc_loop_triangles()
            sk=data.shape_keys
            for tri in data.loop_triangles:
                material=data.materials[tri.material_index]
                tag=material.name
                rgb=material.diffuse_color[:3]
                layer=1 if tag=='blue' else 2 if tag=='amber' else 0
                param=(material.roughness,material.metallic,layer,.78 if tag=='weave' else .35)
                face=tri.normal
                if face.length<.1:continue
                worldNormal=(nmat@(P@face)).normalized()
                axes=sorted(range(3),key=lambda i:abs(face[i]))[:2]
                for idx in tri.vertices:
                    key=(slot,shape.name,idx,tri.material_index,tuple(round(v,3) for v in face))
                    if key not in lookup:
                        lookup[key]=len(verts)
                        v=data.vertices[idx].co
                        world=mat@(P@v)
                        verts.append(tuple(world));normal.append(tuple(worldNormal));ids.append((slot,0,0,0))
                        uv.append((v[axes[0]]*2.72,v[axes[1]]*2.72))
                        shade=.93+.055*worldNormal.y+.015*sin(idx*.65)
                        paint.append(tuple(x*shade for x in rgb))
                        coat.append(param)
                        delta=sk.key_blocks[1].data[idx].co-v if sk else V()
                        opened.append(tuple(mat.to_3x3()@(P@delta)))
                    indices.append(lookup[key])
                triByGroup[k[:1]]=1+triByGroup.get(k[:1],0)
    attr=dict(POSITION=gl.accessor(verts,'VEC3',span=True),NORMAL=gl.accessor(normal,'VEC3'),
        COLOR_0=gl.accessor(paint,'VEC3'),TEXCOORD_0=gl.accessor(uv,'VEC2'),
        _COAT=gl.accessor(coat,'VEC4'),JOINTS_0=gl.accessor(ids,'VEC4','B'),
        WEIGHTS_0=gl.accessor([(1,0,0,0)]*len(ids),'VEC4'))
    primitive=dict(attributes=attr,material=0,indices=gl.accessor(indices,'SCALAR','H' if len(verts)<65536 else 'I'),
                   targets=[dict(POSITION=gl.accessor(opened,'VEC3',span=True))])
    g['meshes'].append(dict(primitives=[primitive],weights=[0.],extras=dict(targetNames=['OpenPalm'])))
    nodes[0]['children'].append(len(nodes));nodes.append(dict(mesh=0,skin=0,name='GhostSkin'))
    for key,(length,num) in CLIPS.items():
        samplers=[];channels=[]
        frames={k:[[],[],[]] for k,_ in joints}
        palms=[]
        for i in range(num+1):
            sample(fit,legs,key,i/num)
            palms.append(round(fit.open_hand.value,5))
            for k,c in joints:
                p,r,s=trs(c)
                data=frames[k]
                if i and sum(a*b for a,b in zip(r,data[1][-1]))<0:r=[-x for x in r]
                for a,v in zip(data,(p,r,s)):a.append(v)
        times=gl.accessor([length*i/num for i in range(num+1)],'SCALAR',span=True)
        for k,data in frames.items():
            for a,path,dtype in zip(data,['translation','rotation','scale'],['VEC3','VEC4','VEC3']):
                if path=='scale' and k!='B1 Collar':continue
                channels.append(dict(sampler=len(samplers),target=dict(node=names[k],path=path)))
                samplers.append(dict(input=times,output=gl.accessor(a,dtype),interpolation='LINEAR'))
        g['animations'].append(dict(name=key,channels=channels,samplers=samplers))
        if max(palms)>0:nodes[0]['extras'].setdefault('palm',{})[key]=palms
    bounds=g['accessors'][attr['POSITION']]
    print('Ghost field',len(verts),'vertices',len(indices)//3,'triangles',triByGroup)
    print('bounds',bounds['min'],bounds['max'])
    gl.save()
    spec=ROOT/'src/units/ghost.spec.json'
    if spec.is_file():
        catalog=json.loads(spec.read_text())
        catalog['model']['bounds']={'min':[round(x,5) if i!=1 else 0 for i,x in enumerate(bounds['min'])],
               'max':[round(x,5) for x in bounds['max']],'tolerance':.0001}
        catalog['model']['clips']={k:round(v[0],5) for k,v in CLIPS.items()}
        catalog['runtime']['triangles']=len(indices)//3
        spec.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n')

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    DEST.mkdir(exist_ok=True,parents=True)
    mat=paints(); fit=Fitting(mat);legs=Lower(fit,mat)
    model(fit,legs)
if __name__=='__main__':main()
