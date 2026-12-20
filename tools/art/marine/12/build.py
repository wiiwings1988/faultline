"""Build the Marine 12 B assembly for the local motion desk.

Drafting space is in mm (+Y up, +Z towards the front). The suit has a
self-contained skin in a relaxed two-handed carry. No clips, meshes, or
material maps from the local reference are written to the model.
"""
from pathlib import Path
import json
import subprocess
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path[1:1] = [str(HERE.parent/'10'), str(HERE.parent/'11')]
from sculpt import parts, unit
from export import GLB
from finish import linear, visibility
import arms, lower, shoulders, torso

TARGET = ROOT/'assets/units/marine/12/Marine-12-B.glb'
# sRGB, metalness and perceptual roughness. Keep the team factor independent
# of vertex shading so a colour change does not remove form and occlusion.
FINISH = {
    'blue':   ('1d479f', .43, .455),
    'white':  ('ebdbb9', .32, .49),
    'armor':  ('a49e94', .76, .458),
    'steel':  ('ccc5b9', .89, .367),
    'iron':   ('595d66', .76, .460),
    'black':  ('202127', .41, .65),
    'bore':   ('191a1f', .32, .70),
    'rubber': ('38383f', .12, .685),
    'gold':   ('ffae32', .83, .21),
    'brass':  ('bd8954', .80, .415)
}


class Anatomy:
    """Only measurements and transforms come through the local adapter."""
    def __init__(self):
        raw = subprocess.check_output(['node', HERE/'structure.mjs', '--fit'], cwd=ROOT)
        data = json.loads(raw)
        self.joints = data['joints']
        self.index = {b['name']: i for i,b in enumerate(self.joints)}
        self.bind, self.stand, self.inverse, self.pose = {}, {}, [], {}
        for b in self.joints:
            name=b['name']
            bind, stand = [np.array(b[k]).reshape(4,4).T for k in ('bind','stand')]
            self.bind[name] = bind[:3,3]*1000
            self.stand[name] = stand[:3,3]*1000
            self.inverse.append(np.linalg.inv(stand).T.ravel())
            self.pose[name] = stand @ np.linalg.inv(bind)
        self.stand['Ref_Weapon'] = np.array(data['muzzle'])*1000


def gather(built_in_bind, anatomy):
    batches = []
    for (key, material), strips in parts.items():
        joint, part = key.split(':')
        xyz,normal,shades,tri = zip(*strips)
        offsets = np.cumsum([0]+[len(a) for a in xyz[:-1]])
        p, n = np.vstack(xyz), np.vstack(normal)
        f = np.vstack([t+o for t,o in zip(tri,offsets)])
        # Invert the source bind only once, during assembly. At playback
        # each vertex is acted on by the corresponding source bone directly.
        if built_in_bind:
            transform = anatomy.pose[joint]
            p = p @ transform[:3,:3].T + transform[:3,3]*1000
            n = unit(n @ np.linalg.inv(transform[:3,:3]))
        batches.append((part, anatomy.index[joint], material, p, n, np.concatenate(shades), f))
    parts.clear()
    return batches


def ambient(batches):
    # The existing visibility baker's raster space uses 370 units per metre.
    points, normals, faces = [], [], []
    start=0
    for _,_,_,p,n,_,f in batches:
        points.append(p*.37)
        normals.append(n)
        faces.append(f+start)
        start += len(p)
    shade = visibility(np.vstack(points),np.vstack(normals),np.vstack(faces))
    return np.split(shade,np.cumsum([len(p) for p in points[:-1]]))


class Assembly(GLB):
    def __init__(self, anatomy):
        super().__init__()
        self.finish=FINISH.copy()
        doc=self.obj
        del doc['images'],doc['textures']
        doc['asset']['generator']='Faultline | Marine 12 B | fitting model'
        doc['scenes'][0].update(name='Marine-12-B',nodes=[anatomy.index['Root']])
        for b in anatomy.joints:
            node={k:b[k] for k in ('name','translation','rotation','scale')}
            doc['nodes'].append(node)
        for i,b in enumerate(anatomy.joints):
            if b['parent']:
                parent=doc['nodes'][anatomy.index[b['parent']]]
                parent.setdefault('children',[]).append(i)
        doc['skins']=[dict(name='B_Carry',joints=list(range(len(anatomy.joints))),
                           skeleton=anatomy.index['Root'],
                           inverseBindMatrices=self.accessor(anatomy.inverse,'MAT4'))]

    def material(self, name):
        if name in self.materials:
            return self.materials[name]
        hexcode,metal,rough=self.finish[name]
        color=linear(np.frombuffer(bytes.fromhex(hexcode),np.uint8)/255.)
        pbr=dict(baseColorFactor=color.tolist()+[1],metallicFactor=metal,roughnessFactor=rough)
        mat=dict(name=name,pbrMetallicRoughness=pbr)
        if name=='blue':
            mat['extras']={'playerColor':True}
        if name=='gold':
            mat['emissiveFactor']=[.032,.009,.0008]
        self.materials[name]=len(self.obj['materials'])
        self.obj['materials'].append(mat)
        return self.materials[name]

    def byte4(self, count, first, normalized=False):
        packed=np.zeros((count,4),np.uint8)
        packed[:,0]=first
        self.arrays.append(dict(bufferView=self.view(packed.tobytes()),componentType=5121,
                                count=count,type='VEC4',normalized=normalized))
        return len(self.arrays)-1

    def assembly(self, batch, ao):
        part,joint,mat,p,n,gain,f=batch
        if part not in self.nodes:
            index=len(self.obj['meshes'])
            self.obj['scenes'][0]['nodes'].append(len(self.obj['nodes']))
            self.obj['nodes'].append(dict(name=part,mesh=index,skin=0))
            self.nodes[part]=dict(name=part,primitives=[])
            self.obj['meshes'].append(self.nodes[part])
        # Keep the contact shadows restrained. The arms and gun will move
        # apart. Optical glass retains its own reflection response.
        amount=.16 if mat=='gold' else .54
        value=np.clip(gain*(1.-amount*(1.-ao))*.905,.13,1.)
        rgb=np.repeat(value[:,None],3,axis=1)
        attributes=dict(POSITION=self.accessor(p/1000.,'VEC3',True),
                        NORMAL=self.accessor(n,'VEC3'),
                        COLOR_0=self.accessor(rgb,'VEC3'),
                        JOINTS_0=self.byte4(len(p),joint),
                        WEIGHTS_0=self.byte4(len(p),255,True))
        self.nodes[part]['primitives'].append(dict(attributes=attributes,
            indices=self.accessor(f.ravel(),'SCALAR'),material=self.material(mat)))


def collect(anatomy, shin_builder):
    parts.clear()
    torso.build(anatomy.bind)
    lower.build(anatomy.bind, shin_builder)
    batches=gather(True, anatomy)
    arms.build(anatomy.stand)
    shoulders.build(anatomy.stand)
    batches.extend(gather(False, anatomy))
    return batches


def build(b2=False):
    anatomy=Anatomy()
    batches=collect(anatomy, lower.shin)
    occlusion=ambient(batches)
    asset=Assembly(anatomy)
    target=TARGET
    if b2:
        from b2_greave import greave
        # B2 uses silver grey on the main plates. Keep B's original warm finish.
        asset.finish['armor']=('a9b8c4', *FINISH['armor'][1:])
        # Preserve the B lighting bake on all unchanged pieces. New shin
        # occlusion uses the full B2 assembly, including the existing boots.
        fixed={(part,mat):ao for (part,_,mat,*_),ao in zip(batches,occlusion)
               if part not in ('shinL','shinR')}
        batches=collect(anatomy,greave)
        occlusion=[fixed.get((batch[0],batch[2]),ao)
                   for batch,ao in zip(batches,ambient(batches))]
        asset.obj['asset']['generator']='Faultline | Marine 12 B2 | greave fitting'
        asset.obj['scenes'][0]['name']='Marine-12-B2'
        target=TARGET.with_name('Marine-12-B2.glb')
    for batch,ao in zip(batches,occlusion):
        asset.assembly(batch,ao)
    asset.write(target)
    print(target.relative_to(ROOT), len(asset.nodes), 'parts,', len(anatomy.joints),
          'joints,', sum(len(batch[-1]) for batch in batches), 'triangles')


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--b2',action='store_true',help='Build the B2 fit instead of B')
    build(parser.parse_args().b2)
