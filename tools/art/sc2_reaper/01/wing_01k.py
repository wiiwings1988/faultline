"""Original 01K right-hand folding spars and vanes. Blender +X right, +Y nose, +Z up."""
from pathlib import Path
import bpy, bmesh, json, subprocess, math, random
from mathutils import Vector as V, Matrix as M, Quaternion as Q
from math import sin, cos, pi, hypot, radians, atan2, sqrt

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
CREST=json.loads(subprocess.check_output(['node','--input-type=module','-e',
    "import {humanCrest} from './src/presentation/human-crest.mjs'; process.stdout.write(JSON.stringify(humanCrest.plates))"],cwd=ROOT))
mat={}
def part(name,parent,p=(0,0,0),data=None):
    o=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(o)
    if parent:o.parent=parent
    o.location=p
    if data is None:o.empty_display_size=8
    return o

def mesh(parent,name,vs,faces,key,bevel=0,edge=None):
    m=bpy.data.meshes.new(name)
    m.from_pydata(vs,[],faces)
    bm=bmesh.new();bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(m);bm.free();m.update()
    m.materials.append(mat[key])
    ob=part(name,parent,data=m)
    if bevel>0:
        b=ob.modifiers.new('Rolled edge','BEVEL')
        b.width=bevel;b.segments=2 if bevel>=1.6 else 1;b.harden_normals=True
        if edge:
            m.materials.append(mat[edge]);b.material=1
        ob.modifiers.new('Face weighted','WEIGHTED_NORMAL')
    return ob

def prism(parent,name,coords,d,center,u,v,n,key,bevel=0,edge=None):
    a=len(coords)
    vs=[V(center)+V(u)*x+V(v)*y+V(n)*z for z in [-d*.5,d*.5] for x,y in coords]
    faces=[list(range(a)),list(range(a,2*a))]
    faces.extend([[i,(i+1)%a,(i+1)%a+a,i+a] for i in range(a)])
    return mesh(parent,name,vs,faces,key,bevel,edge)
def panel(parent,name,coords,d,y,key,b=0,edge=None):
    return prism(parent,name,coords,d,(0,y,0),(1,0,0),(0,0,1),(0,-1,0),key,b,edge)
def disc(parent,name,x,y,z,r,depth,key,sides=16,b=0):
    shape=[(r*cos(i*2*pi/sides)+x,r*sin(i*2*pi/sides)+z) for i in range(sides)]
    return panel(parent,name,shape,depth,y,key,b)
def pin(parent,x,y,z,r,sign):
    disc(parent,'Keeper recess',x,y,z,r,1.3,'black',10)
    disc(parent,'Torx / brass',x,y+sign*.8,z,r*.71,1.4,'brass',8,.25)
    if r>2.35:disc(parent,'Hex socket',x,y+sign*1.6,z,r*.34,.35,'dark',6)
def mark(parent,center,normal,up,width):
    n=V(normal).normalized()
    r=V(up).cross(n).normalized()
    v=n.cross(r)
    for i,poly in enumerate(CREST):
        coords=[(x*width/52,y*width/52) for x,y in poly]
        prism(parent,'FRONTIER / Crest %02d'%i,coords,1.25,V(center)+n*.76,r,v,n,'white',.21,'edge')

def spar(parent,name,length,w):
    p=part(name,parent);p.rotation_mode='QUATERNION'
    h=w*.52;l=length
    def cut(inset,hh):
        a=inset;b=l-inset
        return [(a,-hh*.64),(a+hh*.56,-hh),(b-hh*.58,-hh),(b,-hh*.60),(b,hh*.6),(b-hh*.58,hh),(a+hh*.56,hh),(a,hh*.64)]
    panel(p,'Beam web',cut(-h*.67,h),w*.70,0,'dark',2.1)
    for side in [-1,1]:
        panel(p,'Forged rail',cut(-h*.43,.81*h),w*.15,side*w*.375,'iron',1.55,'steel')
        panel(p,'Hollow',[(l*.27,-.19*h),(l*.73,-.19*h),(l*.65,.18*h),(l*.35,.18*h)],1,side*w*.46,'dark',.2)
    return p
def hub(parent,name,r,d):
    p=part(name,parent)
    disc(p,'Pintle',0,0,0,r*.80,d,'dark',20,1)
    for s in [-1,1]:
        y=s*d*.5
        for i,(k,ratio,depth) in enumerate([('black',1,4),('steel',.912,6),('dark',.79,3),('brass',.61,4),('iron',.34,2),('black',.195,1)]):
            disc(p,'Hinge %d'%i,0,y+s*depth/2,0,ratio*r,depth,k,20 if i<5 else 6,min(depth*.27,1.6))
            y+=s*depth
    return p

def blade(parent,name,span,w,index,upper):
    p=part(name,parent)
    # Local blade is a stack of armor, core rail, ribs and two cobalt trailing tabs.
    def plate(label,coords,d,y,key,b=0,edge=None):
        return panel(p,label,[(span*x,w*z)for x,z in coords],d,y,key,b,edge)
    tabs=[]
    for j,(a,b) in enumerate([(.26,.31),(.48,.33)]):
        b*=1 if upper else .94
        tail=part('ID vane %d'%j,p,(span*a,0,-.235*w))
        tabs.append(tail)
        length=b*span
        shape=[(-6,0),(0,w*.168),(.78*length,w*.145),(length,0),(.68*length,-w*.18),(.09*length,-w*.19)]
        panel(tail,'Team / trim',shape,7,0,'teamDark',1)
        for s in [-1,1]:
            panel(tail,'Team / paint',[(x*.985,z*.85)for x,z in shape],1.4,s*3.45,'team',.44)
    profile=[(-.022,-.08),(.095,.36),(.305,.54),(.393,.43),(.764,.252),(.937,.095),(1,0),(.928,-.084),(.635,-.185),(.48,-.405),(.19,-.39)]
    plate('Composite core',profile,11,0,'dark',1.6,'steel')
    for side in [-1,1]:
        def skin(label,co,key='iron',y=6.48,b=1.25,d=3.4):
            plate(label,co,d,side*y,key,b,'steel' if key=='iron' else None)
        skin('Root plate',[(.022,.025),(.097,.31),(.299,.495),(.417,.225),(.378,-.195),(.255,-.36),(.17,-.345),(.083,-.16)])
        skin('Blade / reinforced spar',[(.314,.491),(.398,.394),(.764,.221),(.947,.042),(.92,-.052),(.642,-.143),(.487,-.356),(.28,-.36),(.393,-.20),(.436,.23)])
        skin('Leading wear strip',[(.333,.49),(.41,.398),(.775,.248),(.959,.075),(.812,.157),(.43,.319)],'light',7.94,.39,1.32)
        skin('Tip cap',[(.882,.115),(.945,.081),(.997,0),(.93,-.06),(.891,-.055),(.934,.012)],'edge',8.09,.55,1.65)
        skin('Lower step',[(.308,-.34),(.483,-.334),(.627,-.149),(.482,-.248)],'steel',8.1,.38,1)
        for x,y in [(.15,.224),(.195,-.25),(.354,.29),(.49,-.205),(.708,.154)]:
            pin(p,x*span,side*8.16,y*w,2.15 if upper else 1.85,side)
        if upper and index==1:
            # Long neutral panel on the large lateral feather, readable even with fan stopped.
            skin('Unit stamp / enamel bed',[(.442,.184),(.483,.301),(.627,.245),(.657,.13),(.602,-.113),(.46,-.151)],'dark',8.63,.4,1.3)
            mark(p,(.542*span,side*9.38,.065*w),(0,side,0),(0,0,1),span*.171)
        elif index==0:
            for i in range(3):
                a=.463+i*.027
                skin('Service chevron',[(a,.251),(a+.013,.25),(a+.056,.012),(a+.043,.01)],'white' if i!=2 else 'brass',8.26,.12,.64)
        # Isolated nicks on high-contact edges, in local panel coordinates.
        rng=random.Random(141+index*7+int(upper)+side)
        for j in range(6):
            x=rng.uniform(.47,.78);z=.319-(x-.43)*.425
            dx=rng.uniform(.002,.021);dz=rng.uniform(.01,.078)
            skin('Edge nick',[(x,z),(x+dx,z-dz),(x+dx*.6,z-dz*.38)],'edge',8.7,0,.32)
    return p,tabs

def elbow(a,c,l1,l2,pole):
    v=c-a;t=v.length;u=v.normalized()
    n=(V(pole)-u*V(pole).dot(u)).normalized()
    d=(t*t+l1*l1-l2*l2)/(2*t)
    return a+u*d+n*sqrt(max(0,l1*l1-d*d))

def orient(obj,a,b):
    obj.location=a
    u=(b-a).normalized()
    v=V((0,1,0))
    w=u.cross(v).normalized()
    obj.rotation_quaternion=M((u,w.cross(u),w)).transposed().to_quaternion()
def clamp(t):return max(0,min(1,t))
def ease(a,b,t):
    t=clamp((t-a)/(b-a));return t*t*(3-2*t)

class Wing:
    def __init__(self,root,upper):
        self.upper=upper
        tag='U' if upper else 'L'
        self.center=part(tag+' / gimbal',root)
        self.inside=[spar(root,tag+'-AB',80 if upper else 111,39),spar(root,tag+'-BC',90 if upper else 118,37)]
        self.outside=[spar(root,'U-DE',105,42),spar(root,'U-EF',112,39)] if upper else [spar(root,'L-DF',hypot(8,41),34)]
        self.hubs=[hub(root,tag+'-'+code,r,w) for code,r,w in
                   [('A',15,26),('B',17,29),('C',18,29),('D',18,32),('F',33 if upper else 25,98 if upper else 68)]]
        if upper:self.hubs.append(hub(root,'U-E',22,39))
        self.vanes=[]
        ox,oz=(490,1075)if upper else (433,611)
        tips=[(800,1447),(920,1213),(859,922),(585,800)]if upper else [(754.4,595),(660,362),(512,331)]
        for i,(x,z) in enumerate(tips):
            length=hypot(x-ox,z-oz)
            b,tabs=blade(root,tag+' / Main feather '+str(i+1),length,[86,90,77,60][i]if upper else [70,71,62][i],i,upper)
            self.vanes.append((b,tabs,atan2(z-oz,x-ox)))
    def pose(self,extend):
        upper=self.upper
        k=ease(.00,.93,extend) if upper else ease(.04,.95,extend)
        r=140 if upper else 105
        a=V((40,-123,800 if upper else 705))
        if upper:
            q=V((159,-201,765)).lerp(V((320,-104,868)),k)
            l1,l2=80,90
            f=q+V((r,0,0))+V((-17,-105,114)).lerp(V((30,-46,207)),k)
        else:
            q=V((135,-201,501)).lerp(V((320,-157,570)),k)
            l1,l2=111,118
            # Rigid lower outrigger in a short spherical sweep.
            axis=V((10,-sqrt(1449),14)).normalized().slerp(V((8,0,41)).normalized(),k)
            f=q+V((r,0,0))+axis*hypot(8,41)
        c=q-V((r,0,0));d=q+V((r,0,0))
        b=elbow(a,c,l1,l2,(.25,0,1)if upper else (-.05,.16,1))
        nodes=[a,b,c,d,f]
        orient(self.inside[0],a,b);orient(self.inside[1],b,c)
        if upper:
            e=elbow(d,f,105,112,(1,0,0))
            nodes.append(e)
            orient(self.outside[0],d,e);orient(self.outside[1],e,f)
        else:orient(self.outside[0],d,f)
        for h,p in zip(self.hubs,nodes):h.location=p
        self.center.location=q
        self.center.rotation_euler.x=-pi*.5*ease(.38,.93,extend) if upper else 0
        for i,(bladeObj,tabs,angle) in enumerate(self.vanes):
            # Each steel plate runs on a separate thrust washer along the common axle.
            offset=((1.5-i)*-22 if upper else (1-i)*-20)
            bladeObj.location=f+V((0,offset,0))
            closed=radians(([-84,-89,-96,-103]if upper else [-83,-91,-103])[i])
            spread=ease(.115+.065*i,.86+.038*i,extend)
            bladeObj.rotation_euler.y=-(closed+(angle-closed)*spread)
            for tab in tabs:tab.rotation_euler.y=radians(27*ease(.53,1,extend))
        return q

def build(mats,base):
    global mat
    mat=mats
    from rotor_01k import build as rotors
    from right_arm_01k import build as arm
    frame=part('Torso / bank',base,(0,0,635))
    pilot=part('R / shoulder rail',frame,(0,0,-635))
    arm_pose=arm(mats,pilot,mark)
    up=Wing(pilot,True);lo=Wing(pilot,False)
    cannon=part('R2 / free pod',base)
    rotate=rotors(mats,up.center,lo.center,cannon)
    def pose(t):
        # Frame labels in review.py are a slow component demonstration, not combat timing.
        k=1-ease(137,188,t)+ease(238,288,t)
        bank=ease(84,114,t)-ease(114,137,t)
        yaw=radians(33)*bank
        lean=radians(-17)*bank
        frame.rotation_mode='QUATERNION'
        frame.rotation_quaternion=Q((0,0,1),yaw)@Q((0,1,0),lean)
        frame.location=(0,0,635+32*bank)
        # Keep the two sampled elbow directions at exact integer frames.
        arm_pose(.82*ease(195,206,t)+.18*ease(206,210,t)-ease(213,232,t))
        up.pose(k);anchor=lo.pose(k)
        release=ease(17,24,t)-ease(126,133,t)
        zPull=ease(24,34,t)-ease(116,126,t)
        swing=ease(33,42,t)-ease(107,116,t)
        flatten=ease(40,51,t)-ease(97,108,t)
        out=ease(50,65,t)-ease(86,98,t)
        forward=ease(64,71,t)-ease(82,87,t)
        gun=ease(69,76,t)-ease(80,85,t)
        # Free flight is in rig space until the last alignment pass. Per-axis
        # orientation follows the current socket as the pilot turns away.
        p=anchor+V((120*swing+420*out,-130*zPull+207*forward,0))
        bankq=frame.rotation_quaternion
        cannon.location=frame.location+bankq@(p-V((0,0,635)))
        cannon.rotation_mode='QUATERNION'
        cannon.rotation_quaternion=bankq@Q((1,0,0),-flatten*pi*.5)
        # Below the stroboscopic reversal point for eight blades at 24 fps.
        spin=(t-1)*11*2*pi/287
        rotate(spin,1-release,gun)
    return pose
