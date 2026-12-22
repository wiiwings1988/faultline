"""Small offline hard-surface modeller. Y up; +Z faces the camera."""
from contextlib import contextmanager
from math import sin,cos,tau,pi,radians
import random
import numpy as np
import patina

# Local albedos in sRGB; use one material per family, not per paint colour.
pigments={}
for group,entries in enumerate((
    'coal:292f38 seal:191d25 edge:b8bdbb iron:636d78 navy:414e60 plate:758692 bright:d6d3c7 lead:4a525d chrome:bbc2c4 sand:bd9e71 bronze:b58658 copper:ad704b rust:804a34 oxide:64473a paint:e7a33c red:a9533c teal:4a7579 green:737f6b ivory:ddd0b1 black:131920 blue:315d88 glass:193a54',
    'basalt:50545c ash:777474 slate:71695e granite:938b7c lime:c4b798 chalk:dbcfab soot:393938 clay:a88768 patina:527568 moss:677643 soil:695444 burlap:c19d66 ochre:b65f33 linen:ede0ba tarp:5b7f77 rubber:373a3a',
    'signal:ffd47c','cool:8cf2ef','ruby:ff5f3a'
)):
    for pair in entries.split():
        name,h=pair.split(':')
        pigments[name]=(group,tuple(int(h[i:i+2],16) for i in (0,2,4)))
Y=(0,1,0)
Z=(0,0,1)
X=(1,0,0)
sides=(-1,1)
def loop(n,phase=0):
    return [phase+tau*i/n for i in range(n)]

def begin(code):
    global blocks,rot,pos,rng,joints,active,pulse
    rot=np.eye(3);pos=np.zeros(3)
    blocks=[]
    joints={}
    active=None
    # Deliberately leave archaeological inlays, debris and dormant traps dark.
    pulse=int(code[1:3]) in (22,23,25,30,31,32,38,39,40,42,43,44,45,49)
    rng=random.Random(int(code[1:3])*100+int(code[-2:]))
def randoms():return rng

@contextmanager
def pose(x=0,y=0,z=0,a=0,b=0,r=0,k=1,basis=None):
    """Angles in degrees: yaw, tilt about X, then local roll about Z."""
    global rot,pos
    old=rot,pos
    if basis is None:
        a,b,r=map(radians,(a,b,r))
        basis=np.array([[cos(a),0,sin(a)],[0,1,0],[-sin(a),0,cos(a)]])
        basis=basis@np.array([[1,0,0],[0,cos(b),-sin(b)],[0,sin(b),cos(b)]])
        basis=basis@np.array([[cos(r),-sin(r),0],[sin(r),cos(r),0],[0,0,1]])
    pos=rot@np.array([x,y,z])+pos
    rot=rot@basis*k
    try:yield
    finally:rot,pos=old

def register(name,kind,pivot,axis,amount):
    if name in joints:raise ValueError('Repeated mechanism: '+name)
    direction=rot@axis
    length=np.linalg.norm(direction)
    if kind=='slide':amount*=length
    joints[name]=(active,rot@pivot+pos,kind,direction/length,amount)

@contextmanager
def attach(name):
    # Preserve authored part order and the original per-part paint variation.
    global active
    if name not in joints:raise ValueError('No such mounting: '+name)
    old,active=active,name
    try:yield
    finally:active=old

def joint(name,kind,pivot,axis,amount):
    # Bake the pivot through the current modelling pose just like a vertex.
    # Mesh transforms in the GLB are translations only, with no bind rotation.
    register(name,kind,pivot,axis,amount)
    return attach(name)

def nozzle(name,origin,axis=Y):
    register(name,'vent',origin,axis,1)

def emit(points,faces,colour,plate=False):
    group,rgb=pigments[colour]
    p=np.asarray(points)@rot.T+pos
    gain=rng.uniform(.945,1.04) if group<2 else 1.
    owner=active
    if pulse and group>=2:
        # One independently addressable emissive surface per moving part and
        # signal colour. No new draws when that material already stood alone.
        owner=(active or 'frame')+'-'+colour
        if owner not in joints:joints[owner]=(active,None,'glow',Y,.3)
    faces=np.asarray(faces)
    uv,edge=patina.plate_uv(points,faces) if plate and group==0 else (
        np.full((len(faces),3,2),-1.),np.zeros(len(faces)))
    cell=patina.CELLS[group][colour] if group<2 else 0
    blocks.append((p,faces,np.array(rgb)*gain,group,owner,cell,uv,edge))

def skin(rows,colour,caps=True,closed=True,plate=False):
    # Rows run from the bottom up, winding +X toward +Z, or outside to
    # inside across a lip. Cap fans are used only on convex sections.
    count=len(rows[0]);fs=[]
    for j in range(len(rows)-1):
        for i in range(count if closed else count-1):
            p=j*count+i;q=j*count+(i+1)%count
            fs.extend(((p,p+count,q),(q,p+count,q+count)))
    if caps:
        t=count*(len(rows)-1)
        for i in range(1,count-1):fs.extend(((0,i,i+1),(t,t+i+1,t+i)))
    emit([p for row in rows for p in row],fs,colour,plate)

def outline(x,y,z,w,d,cut):
    u=w/2;v=d/2
    a=min(u*.88,v*.88,cut)
    points=[(-u+a,-v),(u-a,-v),(u,-v+a),(u,v-a),(u-a,v),(-u+a,v),(-u,v-a),(-u,-v+a)] if a else [(-u,-v),(u,-v),(u,v),(-u,v)]
    return [(x+i,y,z+j) for i,j in points]

def B(x,y,z,w,h,d,col='plate',cut=0,bev=0):
    """Box: X/Z centre, Y at bottom. Two independent chamfers."""
    e=min(bev,h*.4,w*.18,d*.18)
    plan=[(0,e),(e,0),(h-e,0),(h,e)] if e else [(0,0),(h,0)]
    skin([outline(x,y+dy,z,w-2*t,d-2*t,cut) for dy,t in plan],col,plate=True)

def Face(x,y,z,w,h,d,col='plate',cut=0):
    # Front-facing plate, centred on its mounting point.
    with pose(x,y,z,b=90):B(0,-d/2,0,w,d,h,col,cut)

def rev(x,y,z,profile,col,n=16,caps=True,phase=0):
    skin([[(x+r*cos(a),y+v,z+r*sin(a)) for a in loop(n,phase)] for r,v in profile],col,caps)

def C(x,y,z,r,h,col='iron',top=None,n=12):
    rev(x,y,z,[(r,0),(r if top is None else top,h)],col,n)

def R(x,y,z,r,h,w,col='edge',n=16):
    rev(x,y,z,[(r,0),(r,h),(r-w,h),(r-w,0),(r,0)],col,n,False)

def sphere(x,y,z,rx,ry,rz,col='iron',n=14,m=8):
    a=[(i/m-.5)*pi for i in range(m+1)]
    skin([[(x+rx*cos(t)*cos(u),y+ry*sin(t),z+rz*cos(t)*sin(u)) for u in loop(n)] for t in a],col,False)

def frame(a,b):
    v=np.array(b,dtype=float)-a
    h=np.linalg.norm(v)
    if h<1e-6:raise ValueError('zero-length support')
    v/=h
    w=np.cross(X if abs(v[0])<.89 else Z,v)
    w/=np.linalg.norm(w)
    return h,np.column_stack((np.cross(v,w),v,w))

def rod(a,b,r,col='iron',end=None,n=8):
    h,m=frame(a,b)
    with pose(*a,basis=m):C(0,0,0,r,h,col,end,n)

def bar(a,b,w,col='iron',d=None):
    h,m=frame(a,b)
    with pose(*a,basis=m):B(0,0,0,w,h,d or w,col)

def cable(points,r,col='coal',n=6):
    for a,b in zip(points,points[1:]):rod(a,b,r,col,n=n)

def arc(x,y,z,r,w,d,start,stop,col,n=14):
    # Extruded portion of a wheel or crown in the XY plane.
    with pose(x,y,z,b=-90):
        angles=[radians(start+(stop-start)*i/n) for i in range(n+1)]
        rows=[[(u*cos(a),v,u*sin(a)) for a in angles] for u,v in ((r,-d/2),(r,d/2),(r-w,d/2),(r-w,-d/2),(r,-d/2))]
        skin(rows,col,False,False)
        for i in (0,-1):emit([q[i] for q in rows[:4]],[(0,1,2),(0,2,3)],col)

def taper(x,y,z,w,h,d,wx,dz,col,shift=0,cut=0):
    skin([outline(x,y,z,w,d,cut),outline(x+shift,y+h,z,wx,dz,cut)],col)

def bolts(x,y,z,r,count=8,size=1.1,col='bright'):
    for t in loop(count,pi/count):C(x+cos(t)*r,y,z+sin(t)*r,size,size*.72,col,n=6)

def drip(x,y,z,w,h):
    Face(x,y,z,w,h,1.5,'seal',1)
    for i in range(4):Face(x,y+(i-1.5)*h/5,z+.87,w*.87,h*.096,1.1,'iron')

def stripe(x,y,z,w,h,n=4):
    Face(x,y,z,w,h,1.2,'coal')
    for i in range(n):
        with pose(x+((i+.5)/n-.5)*w,y,z+.7,r=-25):
            Face(0,0,0,w/n*.44,h*.94,.45,'paint')

def jack(x,z,r=10,h=6):
    C(x,0,z,r,h*.33,'seal',n=8)
    C(x,h*.33,z,r*.96,h*.67,'iron',r*.73,8)
    C(x,h,z,r*.64,1,'edge',n=8)

def pad(w,d,h=6,cut=6,x=0,z=0):
    B(x,0,z,w,h*.42,d,'seal',cut,.6)
    B(x,h*.42,z,w*.99,h*.53,d*.99,'iron',cut,.6)
    B(x,h*.95,z,w-3,h*.16,d-3,'plate',cut)
    for i in sides:
        for j in sides:C(x+i*(w/2-cut-2),h*1.11,z+j*(d/2-2.9),1.22,.75,'bright',n=6)

def valve(x,y,z,r=8):
    with pose(x,y,z,b=90):
        C(0,-3,0,2.2,5,'coal')
        R(0,0,0,r,2,1.6,'red',12)
        for a in loop(4):rod((0,.9,0),(cos(a)*(r-.5),.9,sin(a)*(r-.5)),.8,'red',n=5)
        C(0,2,0,1.6,.8,'bright',n=6)

def finish():
    # Keep all assembly details together until the contact pass is baked.
    grouped={}
    for p,f,colour,material,owner,cell,uv,edge in blocks:
        bucket=grouped.setdefault((owner,material),[[],[]])
        bucket[0].append(p[np.asarray(f)])
        bucket[1].append(np.column_stack((np.tile(colour,(len(f),1)),
                                          np.full(len(f),cell),uv.reshape(-1,6),edge)))
    allpos=np.concatenate([q.reshape(-1,3) for ps,_ in grouped.values() for q in ps])
    low=allpos.min(0);high=allpos.max(0)
    offset=(high+low)/2;offset[1]=low[1]
    scale=np.clip(max(high-low),48,178)/max(high-low)
    # Set all pivots relative to a single bounding box, including asymmetric
    # booms. Child signals inherit the motion of their mount. UVs and dirt
    # are evaluated in the original assembly frame before rebasing vertices.
    output={None:{'geometry':{}}}
    origins={None:np.zeros(3)}
    for name,(parent,pivot,kind,axis,amount) in joints.items():
        if pivot is None:
            pieces=np.concatenate([np.concatenate(ps) for (owner,_),(ps,cs) in grouped.items() if owner==name])
            pivot=(pieces.min((0,1))+pieces.max((0,1)))*.5
        origins[name]=np.round((pivot-offset)*scale,4)
        if kind=='slide':amount=float(amount*scale)
        output[name]={'parent':parent,'geometry':{},
          'translation':np.round(origins[name]-origins[parent],4).tolist(),
          'ambient':{'kind':kind,'axis':np.round(axis,8).tolist(),'amount':amount}}
    contacts={}
    for (owner,material),(ps,cs) in grouped.items():
        positions=(np.concatenate(ps)-offset)*scale
        u=positions[:,1]-positions[:,0];v=positions[:,2]-positions[:,0]
        normal=np.cross(u,v)
        area=np.linalg.norm(normal,axis=1)
        keep=area>1e-6
        normal=normal[keep]/area[keep,None]
        positions=positions[keep]
        traits=np.concatenate(cs)[keep]
        rgb=np.repeat(traits[:,:3],3,axis=0)/255
        cell=np.repeat(traits[:,3],3)
        local=traits[:,4:10].reshape(-1,2)
        edge=np.repeat(traits[:,10],3)
        vertex=positions.reshape(-1,3)
        normal=np.repeat(normal,3,axis=0)
        uv=patina.coordinates(vertex,normal,cell,local,material)
        if material<2:
            if owner not in contacts:
                contacts[owner]=patina.Contact([(np.concatenate(q)-offset)*scale
                    for (key,mat),(q,_) in grouped.items() if owner==key and mat<2])
            rgb=patina.wear_color(rgb,vertex,normal,contacts[owner],edge,material)
        linear=np.power(np.clip(rgb,0,1),2.2)
        # Share vertices inside a face while preserving UV and normal seams.
        attrib=np.column_stack((np.round(vertex,4),np.rint(normal*127),np.rint(uv*65535),np.rint(linear*255)))
        attrib,indices=np.unique(attrib.astype('float32'),axis=0,return_inverse=True)
        if owner is not None:
            attrib[:,:3]-=origins[owner]
        output[owner]['geometry'][material]=(attrib,indices.reshape(-1))
    return output

