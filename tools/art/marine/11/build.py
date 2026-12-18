"""Generate the three stand-alone S01 parts, the joined arm and the 11 suit."""
import sys
from pathlib import Path
import numpy as np
here=Path(__file__).resolve().parent
sys.path.insert(1,str(here.parent/'10'))
from sculpt import unit, parts
from finish import visibility, wear
from finish11 import Finish, MarineGLB, pigment
from forearm import Arm, bracket
from guard import Guard

dest=here.parents[3]/'assets/units/marine/11'
# The shared GLB writer expects 370 pattern units per metre. Marine 11 is
# drafted at 500 units/m with ground y=1221 and a true frontal orthographic view.
ORIGIN=np.array([627.,1221.,0.])
BASIS=np.array([.74,-.74,.74])


def assemble(pieces):
    xyz,n,c,tri=zip(*pieces)
    offsets=np.cumsum([0]+[len(a) for a in xyz[:-1]])
    p=(np.vstack(xyz)-ORIGIN)*BASIS
    normal=unit(np.vstack(n)*[1.,-1.,1.])
    faces=np.vstack([t+o for t,o in zip(tri,offsets)])[:,[0,2,1]]
    return p,normal,np.concatenate(c),faces


def bake():
    batches={key:assemble(group) for key,group in parts.items()}
    points,normals,_,indices=zip(*batches.values())
    offsets=np.cumsum([0]+[len(p) for p in points[:-1]])
    f=np.vstack([tris+offset for offset,tris in zip(offsets,indices)])
    ao=visibility(np.vstack(points),np.vstack(normals),f)
    packed=[]
    for start,((name,mat),(p,n,shade,idx)) in zip(offsets,batches.items()):
        c=pigment(mat,p,n,shade,ao[start:start+len(p)])
        packed.append((name,mat,p,n,c,idx))
    for name,(p,n,shade,idx) in wear(batches):
        packed.append((name,'nick',p,n,pigment('nick',p,n,shade,np.ones(len(p))),idx))
    return packed


def write(group,batches,finish):
    glb=MarineGLB(finish)
    glb.obj['asset']['generator']='Faultline | Marine 11 | S01'
    glb.obj['scenes'][0]['name']='Marine-11-'+group
    count=0
    for record in batches:
        glb.primitive(*record)
        count+=len(record[-1])
    arm=Arm('L')
    shield=Guard(arm)
    for node in glb.obj['nodes']:
        if node['name'] in ('L1','L2','L3'):
            down=shield.v if node['name']=='L3' else arm.axis
            node['extras']={'assemblyNormal':(arm.out*[1,-1,1]).tolist(),
                            'assemblyDown':(down*[1,-1,1]).tolist()}
    path=dest/('Marine-11-'+group+'.glb')
    glb.write(path)
    print(path.name,count,'triangles',len(glb.nodes),'parts',path.stat().st_size,'bytes',flush=True)


def build(only):
    parts.clear()
    left=Arm('L')
    left.build()
    bracket(left)
    Guard(left).build()
    pieces=bake()
    finish=Finish(pieces,768)
    pieces.extend(finish.chips)
    for key in ('L1','L2','L3'):
        write(key,[record for record in pieces if record[0]==key],finish)
    write('Arm',pieces,finish)
    if only:return
    import body,armament,lower
    left.upper_arm()
    right=Arm('R')
    right.build()
    right.upper_arm()
    armament.build()
    lower.build()
    body.build()
    # The wear sampler consumes a shared sequence across assemblies.
    # Fit after baking so a shorter toe cannot reshuffle the paint chips
    # on the breastplate, helmet or arms.
    records=bake()
    for i,(name,mat,p,n,color,faces) in enumerate(records):
        if name.startswith(('M11_Boot_', 'M11_Gaiter_')):
            points,normal=lower.fit_boot(p/BASIS+ORIGIN,n*[1,-1,1],name.endswith('_L'))
            records[i]=(name,mat,(points-ORIGIN)*BASIS,normal*[1,-1,1],color,faces)
    finish=Finish(records,2048)
    write('High',records+finish.chips,finish)

if __name__=='__main__':
    build('--parts' in sys.argv)
