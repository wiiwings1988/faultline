"""CMU MotionBuilder BVH coordinates. Only derived torso motion enters the fit."""
from pathlib import Path
import numpy as np

def bvh(path):
    header, sequence=Path(path).read_text().split('MOTION')
    lines=sequence.strip().splitlines()
    dt=float(lines[1].split()[-1])
    raw=np.array([s.split() for s in lines[2:] if s.strip()],float)
    parents,offsets,channels={},{},{}
    stack=[]
    for line in header.splitlines():
        words=line.split()
        if not words: continue
        if words[0] in ('ROOT','JOINT'):
            joint=words[1]; parents[joint]=stack[-1] if stack else None
        elif words[0]=='End': joint=None
        elif words[0]=='{': stack.append(joint)
        elif words[0]=='}': stack.pop()
        elif words[0]=='OFFSET' and joint: offsets[joint]=np.array(words[1:],float)
        elif words[0]=='CHANNELS': channels[joint]=words[2:]
    jpos,rot={},{}
    idx=0
    for name,parent in parents.items():
        pos=np.tile(offsets[name],(len(raw),1))
        r=np.tile(np.eye(3),(len(raw),1,1))
        for ch in channels[name]:
            a='XYZ'.index(ch[0]); v=raw[:,idx]; idx+=1
            if ch[1:]=='position': pos[:,a]+=v
            else:
                i,j=(a+1)%3,(a+2)%3
                c,s=np.cos(np.radians(v)),np.sin(np.radians(v))
                m=np.tile(np.eye(3),(len(raw),1,1))
                m[:,i,i]=m[:,j,j]=c
                m[:,i,j]=-s; m[:,j,i]=s
                r=r@m
        if parent:
            pos=jpos[parent]+(rot[parent]@pos[...,None])[...,0]
            r=rot[parent]@r
        jpos[name],rot[name]=pos,r
    return jpos,dt

def measure(path):
    j,dt=bvh(path)
    shoulders=(j['LeftArm']+j['RightArm'])/2
    axis=shoulders-j['Hips']
    side=j['LeftArm']-j['RightArm']
    theta=np.degrees(np.arctan2(np.linalg.norm(axis[:,[0,2]],axis=1),axis[:,1]))
    roll=np.degrees(np.arcsin(side[:,1]/np.linalg.norm(side,axis=1)))
    span=np.linalg.norm(j['LeftHand']-j['RightHand'],axis=1)/np.linalg.norm(side,axis=1)
    return np.array([np.arange(len(theta))*dt, shoulders[:,1],theta,roll, j['Head'][:,1],
        j['LeftHand'][:,1],j['RightHand'][:,1],span,j['Hips'][:,1]]).T

if __name__=='__main__':
    import sys
    for path in sys.argv[1:]:
        a=measure(path)
        print(Path(path).name,len(a),'  t   shoulderY  pitch  roll headY  lY  rY  wrist/shoulder  hipY')
        for i in range(1,len(a),max(20,len(a)//24)): print(i, ' '.join('%5.2f'%v for v in a[i]))

def save_curves(folder):
    """Decimate only normalized motion cues, retaining source timing and asymmetry."""
    import json
    selected={}
    for name,start,end,step in [('133_02',240,375,3),('140_02',150,660,6)]:
        a=measure(folder/(name+'.bvh'))[start:end+1:step].copy()
        print(name,'shoulder Y, theta, roll, wrist span/shoulder, pelvis Y')
        print(np.round(a[::max(1,len(a)//6)][:,[1,2,3,7,8]],2))
        def normal(v):return (v-v[0])/(v[-1]-v[0])
        selected[name]=dict(start=start,end=end,stride=step,tracks=np.round(
          np.array([normal(a[:,1]),a[:,2],a[:,3],normal(a[:,4]),normal(a[:,8])]).T,5).tolist())
    Path(__file__).with_name('torso.json').write_text(json.dumps(dict(
        source='CMU Graphics Lab motion capture database, NSF EIA-0196217. Bruce Hahne BVH conversion.',
        channels=['shoulder progress','torso lean deg','shoulder roll deg','head progress','pelvis progress'],
        takes=selected),separators=(',',':'))+'\n')
