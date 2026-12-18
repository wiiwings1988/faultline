"""Build both animated S01 tactical LODs from the approved assembly GLB.
Keep the inspection sculpt independent, with its detachable arm and 2K maps.
"""
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

here=Path(__file__).resolve().parent
sys.path.insert(1,str(here.parent/'10'))
from sculpt import unit
from export import GLB
from field_shoulders import shoulders
from finish11 import Finish, slots, png, linear, srgb
from field_finish import field_finish, surfaces

dest=here.parents[3]/'assets/units/marine/11'
# Share the face budget by silhouette, not the tessellation of the sculpt.
weights={'Mantle_L':1080,'Mantle_R':945,'L1':465,'L2':76,'L3':446,'R1':460,
         'UpperArmL':228,'UpperArmR':228,'TriggerGlove':452,'SupportGlove':452,
         'Stock':163,'Shroud':394,'Receiver':145,'Magazine':182,'Sight':93,'Muzzle':223,
         'M11_Pelvis':185,'M11_Belt':240,'ThermalPack':492,'PackBridgeL':301,
         'PackBridgeR':301,'Abdomen':164,'Corselet':898,'Visor':1030,
         'HelmetSeat':105,'Gorget':335}
for suffix in ['L','R']:
    for part,w in [('Boot',490),('Gaiter',270),('Knee',435),('Thigh',267)]:
        weights['M11_'+part+'_'+suffix]=w
# Preserve the names the terrain and overhead displays use to locate the
# skull, load-bearing chest, and soles. The exported transforms are unchanged.
names={'BoneSpine02':'Chassis','BoneHead':'Helmet','BoneFootL':'Boot_L','BoneFootR':'Boot_R'}


def source():
    raw=(dest/'Marine-11-High.glb').read_bytes()
    end=20+struct.unpack_from('<I',raw,12)[0]
    gltf=json.loads(raw[20:end])
    def read(i,width):
        a=gltf['accessors'][i]
        view=gltf['bufferViews'][a['bufferView']]
        dt={5125:'<u4',5126:'<f4'}[a['componentType']]
        offset=end+8+view.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(raw,dt,a['count']*width,offset).reshape(-1,width)
    records=[]
    for mesh in gltf['meshes']:
        name=mesh['name']
        for prim in mesh['primitives']:
            mat=gltf['materials'][prim['material']]['name']
            if mat=='nick':continue
            if mat=='team':mat='blue'
            a=prim['attributes']
            p=read(a['POSITION'],3).astype(float)*370
            n=read(a['NORMAL'],3)
            c=read(a['COLOR_0'],3)
            f=read(prim['indices'],1).astype(np.int32).reshape(-1,3)
            records.append((name,mat,p,n,c,f))
    return records


def shells(records):
    # Weld coincident points across hard normals, UV charts and material
    # boundaries. Small bolts and paint fragments remain in the baked maps.
    out={'parts':list(weights)}
    for part,w in weights.items():
        rows=[r for r in records if r[0]==part]
        offsets=np.cumsum([0]+[len(r[2]) for r in rows[:-1]])
        pos=np.vstack([r[2] for r in rows])
        tri=np.vstack([r[5]+offset for r,offset in zip(rows,offsets)])
        label=np.concatenate([np.full(len(r[5]),slots[r[1]],np.int32) for r in rows])
        _,keep,ix=np.unique(pos.round(3),axis=0,return_index=True,return_inverse=True)
        pos=pos[keep]
        tri=ix.ravel()[tri]
        a,b,c=tri.T
        valid=(a!=b)&(b!=c)&(c!=a)
        tri,label=tri[valid],label[valid]
        edges=tri[:,[0,1,1,2]].reshape(-1,2)
        graph=coo_matrix((np.ones(len(edges),'B'),edges.T),shape=(len(pos),)*2)
        count,group=connected_components(graph,directed=False)
        lo=np.full((count,3),np.inf)
        hi=-lo
        np.minimum.at(lo,group,pos)
        np.maximum.at(hi,group,pos)
        # Keep the six individual plates of the small shoulder crest.
        limit=8 if part=='Mantle_L' else 13
        mask=np.linalg.norm(hi-lo,axis=1)[group[tri[:,0]]]>limit
        used,index=np.unique(tri[mask].ravel(),return_inverse=True)
        out[part+'p']=pos[used]
        out[part+'f']=index.reshape(-1,3)
        out[part+'m']=label[mask]
        budget=[round(n*w/sum(weights.values())) for n in (13550,61500)]
        if part.startswith('M11_Knee_'):budget[0]+=154
        if part=='Visor':budget[0]+=108
        out[part+'budget']=budget
    return out


def reduce_shells(records,folder):
    np.savez(folder/'shells.npz',**shells(records))
    subprocess.run(['blender','--factory-startup','--background','--python-exit-code','1',
                    '--python',str(here/'reduce.py'),'--',str(folder)],check=True)
    return np.load(folder/'reduced.npz')


def transfer(records,model,level):
    # Transfer normals from the correct side of the original bevel. Searching
    # by position alone can give the gold dome a dark crease at its seal.
    custom=shoulders() if level=='Low' else {}
    for name,mat,orig,norm,rgb,_ in records:
        if level=='Low' and name.startswith('Mantle_'):
            if (name,mat) in custom:
                p,n,_,f=custom[name,mat]
                _,nearest=cKDTree(orig).query(p)
                yield name,mat,p,n,rgb[nearest],f
            continue
        key=level+name
        f=model[key+'f'][model[key+'m']==slots[mat]]
        if not len(f):continue
        p=model[key+'p'][f].astype(float)
        cross=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0])
        valid=np.linalg.norm(cross,axis=1)>1e-7
        if not np.any(valid):continue
        face=unit(cross[valid])
        p=p[valid].reshape(-1,3)
        flat=np.repeat(face,3,0)
        tree=cKDTree(np.c_[orig,12*norm])
        _,idx=tree.query(np.c_[p,12*flat])
        normal=norm[idx].astype(float)
        smooth=(normal*flat).sum(1)>.71
        normal[~smooth]=flat[~smooth]
        paint=rgb[idx]
        # Merge corners only when their material and shading agree.
        packed=np.column_stack([p,normal,paint])
        _,sel,faces=np.unique(packed.round(5),axis=0,return_index=True,return_inverse=True)
        yield name,mat,p[sel],normal[sel],paint[sel],faces.reshape(-1,3)


def texture_set(finish):
    grain,orm,normal=finish.maps
    def pixels(raw):
        return np.array(Image.open(io.BytesIO(raw)).resize((1024,1024),Image.Resampling.LANCZOS),dtype='f')
    detail=pixels(orm)
    # Put the strongest contrast on scuffs. Contact occlusion is already
    # present in vertex colours and should not swamp the broad steel faces.
    base=235+.76*(pixels(grain)-228)+.36*(detail[:,:,0]-237)
    # R stores exposed-metal coverage in the field shader only. The
    # original 2K inspection map still carries its occlusion in R.
    wear=finish.enamel_wear.reshape(1024,2,1024,2).mean(axis=(1,3))
    detail[:,:,0]=255*wear
    return (png(np.repeat(base[:,:,None],3,axis=2)),png(detail),png(pixels(normal)))


class Field(GLB):
    def __init__(self,profile,finish,textures,level):
        super().__init__()
        self.finish=finish
        self.obj['asset']['generator']='Faultline | Marine 11 | field'
        self.obj['scenes'][0]={'name':'S01','nodes':[0]}
        self.obj['animations']=[]
        self.bind={}
        self.joints={}
        for label,buf in zip(['Ceramic','Metal-Rough','Surface'],textures):
            self.texture(buf,label)
        for label in ['plating','team','gold']:
            brdf={'metallicFactor':.57,'roughnessFactor':.55}
            mat={'name':label,'doubleSided':True,'pbrMetallicRoughness':brdf}
            if label=='gold':
                brdf.update(metallicFactor=.78,roughnessFactor=.244)
                mat['emissiveFactor']=[.011,.003,.0003]
            else:
                brdf.update(baseColorTexture={'index':0},metallicRoughnessTexture={'index':1})
                mat['normalTexture']={'index':2,'scale':.54}
            if label=='team':
                _,metal,rough,strength=surfaces['team']
                brdf.update(baseColorFactor=[*linear(srgb('blue')).tolist(),1.],
                            metallicFactor=metal,roughnessFactor=rough)
                mat['normalTexture']['scale']=strength
                mat['extras']={'playerColor':True}
            self.materials[label]=len(self.obj['materials'])
            self.obj['materials'].append(mat)
        for joint in profile['joints']:
            name=joint['name']
            self.joints[name]=len(self.obj['nodes'])
            node={'name':names.get(name,name),'translation':joint['translation'],'rotation':joint['rotation']}
            if name=='Root':
                node['extras']={'asset':'Marine 11','level':level,'unit':'metre',
                                'faceAxis':'+Z','heightAxis':'+Y','teamChannels':['team']}
            if name.startswith('BoneFoot'):node['extras']={'sole':[.256,-.374,.475,.55*joint['section'][0]]}
            if name=='Muzzle':node['extras']={'fxDirection':[0,0,1]}
            self.obj['nodes'].append(node)
            if 'parent' in joint:self.attach(joint['parent'],self.joints[name])
            for part in joint['parts']:
                self.bind[part]=(name,np.array(joint['inverse']).reshape(4,4),
                                 np.array(joint['section']),np.array(joint['bind']).reshape(4,4))
        for clip in profile['clips']:self.animation(clip)

    def attach(self,joint,index):
        self.obj['nodes'][self.joints[joint]].setdefault('children',[]).append(index)

    def animation(self,clip):
        times=np.array(clip['times'],'<f4')
        index=len(self.arrays)
        self.arrays.append({'bufferView':self.view(times.tobytes()),'count':len(times),
            'componentType':5126,'type':'SCALAR','min':[float(times[0])],'max':[float(times[-1])]})
        streams=[];channels=[]
        for track in clip['tracks']:
            data=np.asarray(track['values'])
            target=track['path']
            if data.shape!=(len(times),4 if target=='rotation' else 3):
                raise ValueError('Invalid channel '+track['name'])
            output=self.accessor(data,'VEC4' if target=='rotation' else 'VEC3')
            channels.append({'sampler':len(streams),'target':{'node':self.joints[track['name']],'path':target}})
            streams.append({'input':index,'output':output,'interpolation':'LINEAR'})
        self.obj['animations'].append({'name':clip['name'],'channels':channels,'samplers':streams})

    def geometry(self,records):
        batches={}
        low=np.full(3,np.inf);high=-low
        count=0
        for name,mat,p,n,c,f in records:
            joint,inverse,section,bind=self.bind[name]
            count+=len(f)
            if mat=='gold':
                src=slice(None);uv=np.zeros((len(p),2));idx=f.ravel()
            else:
                src,uv,_,idx=self.finish.unwrap(name,p,n,f)
            # Width is baked into joint-local vertices, never the scene
            # transform. Keep original chart coordinates and correct normals.
            local=(p[src]/370@inverse[:3,:3]+inverse[3,:3])*section
            normal=unit((n[src]@inverse[:3,:3])/section)
            world=local@bind[:3,:3]+bind[3,:3]
            low=np.minimum(low,world.min(0))
            high=np.maximum(high,world.max(0))
            paint,(metal,rough,strength)=field_finish(name,mat,c[src])
            alloy=np.tile([rough,metal,strength,0],(len(local),1))
            channel='team' if mat=='blue' else 'gold' if mat=='gold' else 'plating'
            batches.setdefault((joint,channel),[]).append((local,normal,paint,uv,alloy,idx))
        for (joint,channel),items in batches.items():
            name=joint+'_'+channel
            offsets=np.cumsum([0]+[len(a[0]) for a in items[:-1]])
            indices=np.concatenate([a[-1]+offset for a,offset in zip(items,offsets)])
            attrs={}
            for i,field in enumerate(['POSITION','NORMAL','COLOR_0','TEXCOORD_0','_ALLOY']):
                values=np.vstack([a[i] for a in items])
                attrs[field]=self.accessor(values,'VEC'+str(values.shape[1]),i==0)
            primitive={'attributes':attrs,'indices':self.accessor(indices,'SCALAR'),
                       'material':self.materials[channel],'mode':4}
            self.attach(joint,len(self.obj['nodes']))
            self.obj['nodes'].append({'name':name,'mesh':len(self.obj['meshes'])})
            self.obj['meshes'].append({'name':name,'primitives':[primitive]})
        return count,len(batches),np.round([low,high],5).tolist()


def build():
    records=source()
    with tempfile.TemporaryDirectory() as tmp:
        with reduce_shells(records,Path(tmp)) as model:
            rig=subprocess.run(['node',str(here/'field-rig.mjs')],capture_output=False,
                               stdout=subprocess.PIPE,check=True,text=True)
            profile=json.loads(rig.stdout)
            finish=Finish(records,2048)
            textures=texture_set(finish)
            for level,limit in [('High',65000),('Low',14000)]:
                glb=Field(profile,finish,textures,level)
                count,meshes,bounds=glb.geometry(transfer(records,model,level))
                print(level,count,'triangles',meshes,'draw groups',bounds,flush=True)
                if count>limit or meshes>32:raise ValueError('Field model exceeds export budget')
                glb.write(dest/('Marine-11-Field-'+level+'.glb'))


if __name__=='__main__':
    build()
