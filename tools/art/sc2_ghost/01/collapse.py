"""Bake an articulated standing fall for the 01A showcase, independent of the match.
Run in Blender with the CMU trial in .work/ghost-01/collapse. Optional --plates
renders source-pose studies there without modifying the model or field assets.
"""
from pathlib import Path
import math, sys, json
import bpy
import numpy as np
from mathutils import Vector as V
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from field import ROOT,Fitting,Lower,P,paints,name,sample,stage,point
from lower import THIGH,CALF,BALL,SOLE,leg_frame
from motion import X,Y,Z,assign,frame,rx,ry,rz,smooth,mix,clamp,U,F
from capture import bvh

DIR=ROOT/'.work/ghost-01/collapse'
OUT=ROOT/'assets/showcase/ghost/Collapse.json'
TRIAL=DIR/'90_18.bvh'
CREDIT=('Timing and pelvis descent from CMU Graphics Lab 90_18, NSF EIA-0196217, '
        'BVH conversion Bruce Hahne. Retargeted fall, extended settling and authored contacts.')
HZ=60
DURATION=1.65
IMPACT=.80
HIP=.60
LEFT_SLIP=.235
RELEASE=34/HZ
HEAD=.87
DT=1/HZ

def pulse(t,a,b,c):
    return smooth(a,b,t)*(1-smooth(b,c,t))

def arc(t,a,b):
    return 4*clamp((t-a)/(b-a))*(1-clamp((t-a)/(b-a)))

def curve(t,*points):
    # Time and value pairs. Smooth in and out of each constrained contact.
    for (a,x),(b,y) in zip(points,points[1:]):
        if t<=b:return mix(x,y,smooth(a,b,t))
    return points[-1][1]

def bottom(points,q):
    return -float(np.min(points@np.array(q.to_matrix()[2])))

def vc(q):
    return np.array(q.to_matrix())

def local_vertices(node):
    return np.array([v.co[:] for obj in node.children if obj.type=='MESH' for v in obj.data.vertices],float)

class Collapse:
    def __init__(self,fit,legs):
        self.fit=fit
        self.legs=legs
        sample(fit,legs,'Stand',0)
        self.initial={o:(o.location.copy(),o.rotation_quaternion.copy(),o.scale.copy()) for o in fit.bones.values()}
        self.shape={o:local_vertices(o) for o in self.initial}
        self.palm_open=np.array([v.co[:] for v in fit.open_hand.data])
        origin,rot,_=self.initial[fit.gun]
        inv=rot.inverted()
        self.rigid=[(o,inv@(p-origin),inv@q) for o,(p,q,_) in self.initial.items() if o.name.startswith('G')]
        # One compound support hull. No hinge or foot gets an independent floor correction.
        self.balance=V((.524,0,.015))
        self.hull=np.concatenate([self.shape[o]@vc(q).T+np.array(p-self.balance) for o,p,q in self.rigid])
        self.rGrip=V((.224,-.046,-.080))
        self.wrist0=origin+rot@self.rGrip
        # Rest orientation minimizes centre height on the side, using the shell itself.
        self.rest_pitch,self.rest_roll=0.,90.
        for step in (2.,.4,.08):
            _,self.rest_pitch,self.rest_roll=min((bottom(self.hull,ry(p)@rx(r)),p,r)
               for p in self.rest_pitch+np.arange(-4,5)*step
               for r in self.rest_roll+np.arange(-5,6)*step)
        j,_=bvh(TRIAL)
        # The mat under the performer compresses; remove its height and reduce the rebound.
        pelvis=j['Hips']
        shoulder=(j['LeftArm']+j['RightArm'])/2
        spine=shoulder-pelvis
        self.fall=(pelvis[65,1]-pelvis[:,1])/(pelvis[65,1]-pelvis[131,1])
        self.lean=np.degrees(np.arctan2(spine[:,2],spine[:,1]))
        self.hip0=self.initial[legs.pelvis][0]
        self.gunHit=None

    def load(self,t):
        # Interpolate the wrist on its way down, not the centre of the prop.
        # The wrist falls with the chest. It trails the hip at first and slides
        # past the outside of the thigh once the forward hand is no longer there.
        w=self.wrist0
        keys=[(0,*w,29,24,0),(.09,-.016,-.137,1.059,29,24,0),
              (.165,-.009,-.143,1.067,28,22,1),(.230,-.048,-.151,1.021,26,23,2),
              (.303,-.181,-.184,.887,20,27,2),
              (.367,-.348,-.247,.745,5,26,6),
              (.425,-.456,-.293,.612,-12,22,12),
              (.500,-.574,-.305,.452,-21,17,20),
              (.54,-.627,-.298,.357,-23,14.5,25),
              (RELEASE,-.660,-.306,.314,-23,13.5,29),
              (RELEASE+.035,-.703,-.328,.259,-22,12.5,36)]
        i=next(i for i in range(len(keys)-1) if t<=keys[i+1][0])
        prev,a,b,nextkey=[np.array(keys[j]) for j in (max(0,i-1),i,i+1,i+2)]
        da=(b-prev)/(b[0]-prev[0]) if i else np.zeros_like(a)
        db=(nextkey-a)/(nextkey[0]-a[0])
        dur=b[0]-a[0]
        u=(t-a[0])/dur
        _,x,y,z,yaw,pitch,roll=mix(a,b,u*u*(3-2*u))+dur*u*(1-u)*((1-u)*da-u*db)
        q=rz(yaw)@ry(pitch)@rx(roll)
        tuck=smooth(.27,.50,t)
        return V((x-.088*tuck+.019*pulse(t,.056,.14,.257),y+.012*tuck,z+.018*tuck)),q

    def carrier(self,t):
        # Rigidly constrained through release. Secondary motion only after
        # the loaded wrist drops. There is no positive-X throw or camera offset.
        a=min(t,RELEASE)
        wrist,q=self.load(a)
        center=wrist+q@(self.balance-self.rGrip)
        tau=t-a
        if tau>0:
            prev,prevq=self.load(RELEASE-.01)
            speed=(center-prev-prevq@(self.balance-self.rGrip))/.01
            # Angular momentum around the remaining support decays as the
            # carrier rolls onto its side. Forward travel brakes against the floor.
            freeTime=.121
            travel=min(tau,freeTime)+.047*(1-math.exp(-max(0,tau-freeTime)/.047))
            center.x+=speed.x*travel
            center.y+=speed.y*travel-.056*smooth(.615,.82,t)
            center.z+=speed.z*tau-4.905*tau*tau
            yaw=-23+2.5*smooth(RELEASE,.767,t)+2*smooth(.766,.995,t)
            pitch=mix(13.5,self.rest_pitch,smooth(RELEASE,.765,t))
            pitch+=-2.6*arc(t,.765,.872)+.69*arc(t,.872,.925)
            roll=mix(29,self.rest_roll,smooth(RELEASE,.78,t))
            roll+=9.3*pulse(t,.705,.80,.891)-3.2*pulse(t,.891,.944,1.03)
            q=rz(yaw)@ry(pitch)@rx(roll)
        base=bottom(self.hull,q)+.0016
        if center.z<=base and not self.gunHit:self.gunHit=t
        center.z=max(center.z,base)+.009*arc(t,.765,.855)+.0018*arc(t,.86,.91)
        o=center-q@self.balance
        for node,p,r in self.rigid:
            assign(node,o+q@p,q@r)
        return o,q

    def pose(self,t):
        fit=self.fit
        if t==0:
            sample(fit,self.legs,'Stand',0)
            return
        take=np.interp(t,[0,.12,.32,.49,HIP,IMPACT,.98,1.24,1.65],[65,79,103,119,131,141,157,172,190])
        fall=clamp(float(np.interp(take,np.arange(len(self.fall)),self.fall)))
        slant=float(np.interp(take,np.arange(len(self.lean)),self.lean))
        rise=.016*arc(t,HIP,.732)+.0028*arc(t,.732,.81)
        # Pelvis decelerates first. Chest, head and arms continue on their own arcs.
        hips=rz(-11.50+12*pulse(t,.03,.36,.7)-6*smooth(.4,.92,t))@rx(-6*pulse(t,.12,.5,.9)-5*smooth(.47,.79,t))@ry(3.78+11*pulse(t,0,.24,.51)-79*smooth(.27,.825,t))
        g=self.hip0.copy()
        g.x+=-.302*smooth(.055,.743,t)-.028*smooth(.719,.98,t)
        g.y+=.097*smooth(.08,.77,t)-.022*smooth(.74,1.15,t)
        contact=bottom(self.shape[self.legs.pelvis],hips)+.0028
        g.z=mix(g.z,contact,fall) if t<HIP else contact+rise
        q=rz(-23+12*pulse(t,.03,.23,.52)+7*smooth(.42,.86,t))
        q=q@rx(-13*pulse(t,.02,.21,.51)-19*pulse(t,.26,.67,.856)-4*smooth(.61,.87,t))
        initial=7+.5*pulse(t,.05,.16,.38)
        lean=mix(initial,slant,smooth(.11,.38,t))
        lean=mix(lean,-89,smooth(.56,IMPACT,t))+3.8*arc(t,IMPACT,.947)+1.12*arc(t,.947,1.045)
        # Allow the back plate to hit the deck. Preserve the waist attachment.
        back=self.fit.cape
        delta=ry(.30+8*pulse(t,.08,.44,.70)+2*arc(t,IMPACT,.97))
        seam=V((-.117,.013,.013))
        waist=g+hips@(Z*.094)
        def trunk(alpha):
            b=q@ry(alpha)
            c=waist+b@(Z*.442)
            cq=b@delta
            cp=c+b@seam-cq@seam
            gap=min(c.z-bottom(self.shape[fit.chest],b),cp.z-bottom(self.shape[back],cq),
                    (c+b@(.198*Y)).z-.104,(c-b@(.198*Y)).z-.104)
            return b,c,cq,cp,gap
        body,c,cq,cp,gap=trunk(lean)
        if t>.48:
            # Small constrained rebound of the trunk leaves the pelvis grounded.
            floor=.003+.024*arc(t,IMPACT,.954)+.005*arc(t,.954,1.06)
            opening=smooth(.717,IMPACT,t)
            target=max(floor,mix(gap,floor,opening))
            for _ in range(3):
                lean+=math.degrees((target-gap)/.442)
                body,c,cq,cp,gap=trunk(lean)
        assign(self.legs.pelvis,g,hips)
        assign(fit.chest,c,body)
        assign(back,cp,cq)
        for side in (-1,1):
            self.leg(t,g,hips,side)
        # A soft delay at the neck, followed by a short recoil off the head shell.
        neckbase=c+body@(.01*Z)
        sidecast=curve(t,(0,0),(.15,11),(.46,-6),(.78,20),(1.03,46),(1.32,42),(1.57,44))
        nod=-4-15*pulse(t,.0,.145,.386)+16*pulse(t,.225,.56,.78)+21*pulse(t,.57,.777,.908)
        nod+=1.5*smooth(.65,1.25,t)+4*arc(t,HEAD,1.035)
        head=body@rz(23*(1-smooth(.0,.43,t))+sidecast)@ry(nod)@rx(-12*pulse(t,.145,.37,.77)-5*smooth(.815,1.137,t))
        hp=c+body@V((.047,-.006,.17))
        hp+=V((.011,.024,.038))*pulse(t,.26,.55,.806)
        headGround=bottom(self.shape[fit.head],head)+.001
        bounce=.038*arc(t,HEAD,1.053)+.009*arc(t,1.053,1.143)+.002*arc(t,1.143,1.195)
        hp.z=mix(hp.z,headGround,smooth(.771,HEAD,t))+bounce
        hp.z=max(hp.z,headGround)
        assign(fit.head,hp,head)
        axis=hp+head@V((-.04,0,-.06))-neckbase
        assign(fit.neck,neckbase,frame(axis,body@Y))
        fit.neck.scale=(1,1,axis.length)
        origin,gun=self.carrier(t)
        for s in (-1,1):self.arm(t,c,body,s,origin,gun)
        # Always enter on the exact Stand frame, including its detached GLTF rig basis.
        if t<.112:
            k=smooth(0,.112,t)
            for o,(p,a,b) in self.initial.items():
                if o.name.startswith('G'):continue
                assign(o,p.lerp(o.location,k),a.slerp(o.rotation_quaternion,k))
                o.scale=b.lerp(o.scale,k)

    def leg(self,t,g,pelvis,s):
        upper,guard,lower,heel,toe=self.legs.pairs[s]
        hip=g+pelvis@V((0,.088*s,-.006))
        left=s>0
        shift=smooth(.22 if left else .31,.835 if left else .81,t)
        fold=smooth(.38 if left else .41,1.03 if left else .91,t)
        loose=smooth(.50,1.20,t)
        heelAngle=(-59 if left else -78)*fold-14*pulse(t,.25,.48,.67)+3*arc(t,.95,1.15)
        footQ=rz(s*(7+9*shift))@rx(-s*(53 if left else 33)*loose)@ry(heelAngle)
        ball=footQ@V((BALL,0,-SOLE))
        low=max(bottom(self.shape[heel],footQ),bottom(self.shape[toe],footQ)-ball.z)
        p0=self.initial[heel][0]
        stop=V((-.134,.452,0)) if left else V((.041,-.171,0))
        foot=p0.lerp(stop,shift)
        foot.y+=s*(.064 if left else .032)*pulse(t,.22,.564,1.104)
        lift=(.081*arc(t,.31,.67)+.018*arc(t,.67,.834) if left else .011*arc(t,.475,.62)+.006*arc(t,.62,.74))
        foot.z=low+lift+.0006
        maxreach=THIGH+CALF-.002
        d=foot-hip
        if d.length>maxreach:
            d.z=0
            d.length=math.sqrt(max(.00001,maxreach**2-(hip.z-foot.z)**2))
            foot.x=hip.x+d.x;foot.y=hip.y+d.y
        a=foot-hip;length=a.length;d=a/length
        dist=(THIGH**2-CALF**2+length**2)/(2*length)
        mid=hip+d*dist
        radius=math.sqrt(max(0,THIGH**2-dist**2))
        p=X+Y*(s*.24-.197)+Z*.54
        p=p.lerp(V((.17,s*(3.52 if left else .36),.74 if left else .83)),smooth(.19,1.085,t))
        bend=(p-d*p.dot(d)).normalized()
        knee=mid+bend*radius
        y=(knee-hip).cross(foot-knee).normalized()
        if y.dot(Y)<0:y=-y
        lateral=Y.lerp(y,.80*fold)
        up=leg_frame(hip-knee,lateral)
        down=leg_frame(knee-foot,lateral)
        assign(upper,hip,up)
        assign(lower,knee,down)
        assign(guard,knee,up.slerp(down,.5))
        assign(heel,foot,footQ)
        assign(toe,foot+ball,footQ)

    def arm(self,t,c,body,s,origin,gun):
        cap,arm,fore,hand=self.fit.arms[s]
        a=c+body@V((0,s*.198,0))
        left=s>0
        start=LEFT_SLIP if left else RELEASE
        free=smooth(start,.43 if left else .785,t)
        if left:self.fit.open_hand.value=smooth(.223,.392,t)-.50*smooth(.8,1.15,t)
        reach=V((.461,.052,-.083)) if left else V((.224,-.046,-.080))
        at=origin+gun@reach
        if left:
            # The open left glove has fingers along local -Y and palm normal +Z.
            rest=rz(35)@rx(9)@ry(9)
            order=curve(t,(0,.18),(.35,.24),(.65,.40),(.885,.30),(1.284,.32))
            distance=curve(t,(0,.27),(.398,.23),(.693,.395),(.92,.448),(1.312,.439))
            lag=.070*arc(t,.82,.996)+.010*arc(t,.996,1.14)
            freeZ=max(.056,c.z-.281+.29*pulse(t,.205,.548,.794))
            landing=.82
        else:
            rest=rz(-4)@rx(-64)
            order=curve(t,(0,.218),(.34,.216),(.63,.32),(.900,.439),(1.39,.448))
            distance=curve(t,(0,.12),(.384,.203),(.65,.27),(.923,.264),(1.234,.258))
            lag=.026*arc(t,.94,1.060)+.005*arc(t,1.06,1.158)
            freeZ=max(.074,c.z-.232+.108*pulse(t,.55,.70,.830))
            landing=.94
        # Blend from the orientation at release. The rolling prop must stop
        # rotating the wrist entirely once the hand is no longer on it.
        _,letgo=self.load(start)
        hq=gun if t<=start else letgo.slerp(rest,smooth(start,.80 if left else .91,t))
        if left:hq=hq@rx(-32*pulse(t,.31,.61,.923))
        else:hq=hq@ry(9*pulse(t,start,.71,.925))
        vertices=self.shape[hand]
        if left:vertices=vertices+(self.palm_open-vertices)*self.fit.open_hand.value
        # The palm is thinner than the gauntlet. Leave room for its connected cuff.
        bottomHand=max(.0575 if left else .05,bottom(vertices,hq)+.002)
        w=a+V((order,s*distance,0))
        w.z=mix(freeZ,bottomHand,smooth(landing-.23,landing,t))+lag
        w.z=max(w.z,bottomHand)
        if left:
            # The supporting hand falls off the near side of the fore-end.
            w=at.lerp(w,free)
            w.z-=.108*math.sin(math.pi*free)
        else:
            # After release the fingers slip off the grip as the forearm
            # carries on downward. Never attach that hand to the rolling stock.
            gliding,_=self.load(start)
            slip=min(.133,max(0,t-start))
            gliding+=V((-1.05*slip,.4*slip,-1.445*slip-3.56*slip*slip))
            w=at if t<=start else gliding.lerp(w,free)
            w.z=max(w.z,bottomHand)
        d=w-a
        if d.length>U+F-.004:
            flat=math.sqrt(max(0,(U+F-.004)**2-d.z**2))
            d.z=0
            d.length=flat
            w.x=a.x+d.x;w.y=a.y+d.y
        axis=w-a
        length=axis.length
        axis.normalize()
        along=(U**2-F**2+length**2)/(2*length)
        mid=a+axis*along
        radius=math.sqrt(max(.000001,U**2-along**2))
        aimed=V((-.37,s*.58,-1.))
        bias=smooth(.265,.763,t)
        pole=aimed.lerp(V((-.75,s*.79,-.67)),bias)
        if not left:
            # Leave room underneath the stock for the right gauntlet and elbow.
            pole=pole.lerp(letgo@V((0,-.17,-1)) if t>start else gun@V((0,-.17,-1)),
                           smooth(.30,.427,t)*(1-smooth(.59,.718,t)))
        side=(pole-axis*pole.dot(axis)).normalized()
        down=(-Z+axis*axis.z).normalized()
        perp=down.cross(axis).normalized()
        if perp.dot(side)<0:perp=-perp
        # Let either forearm contact before or after the shoulder, in its own plane.
        datum=.069+.012*arc(t,.748,.90) if left else .065+.017*arc(t,.823,1.01)
        pressure=smooth(.57 if left else .69,.767 if left else .865,t)
        ca=clamp((mid.z-datum)/max(.00001,radius*abs(down.z)),-1,1)
        plant=down*ca+perp*math.sqrt(max(0,1-ca*ca))
        if side.dot(down)>ca:side=plant
        bend=side.lerp(plant,pressure).normalized()
        e=mid+radius*bend
        out=V((.06,s,0)).lerp(V((-.2,.75*s,.62)),bias)
        uq=frame(e-a,out)
        fq=frame(w-e,out-Z*.34)
        capQ=frame((e-a).normalized().lerp(-(body@Z),.33),out+X*.25)
        assign(arm,a,uq)
        assign(fore,e,fq)
        assign(cap,a,capQ)
        assign(hand,w,hq)

def export(scene):
    count=round(HZ*DURATION)
    times=[round(i/HZ,7) for i in range(count+1)]
    records={}
    palm=[]
    def add(k,prop,seq):
        track=name(k)+'.'+prop
        a=records.setdefault(track,dict(name=track,type='quaternion' if prop=='quaternion' else 'vector',
                                        times=times,values=[]))
        if prop=='quaternion' and a['values'] and sum(x*y for x,y in zip(a['values'][-4:],seq))<0:
            seq=[-x for x in seq]
        a['values'].extend(round(v,6) for v in seq)
    for i in range(count+1):
        scene.pose(i/HZ)
        for k,bone in scene.fit.bones.items():
            q=P@bone.rotation_quaternion@P.inverted()
            add(k,'position',P@(bone.location+X*.32))
            add(k,'quaternion',(q.x,q.y,q.z,q.w))
            if k=='B1 Collar':add(k,'scale',(1,bone.scale.z,1))
        palm.append(round(scene.fit.open_hand.value,5))
    clip=dict(name='Collapse',duration=DURATION,impact=IMPACT,hipImpact=HIP,
              headImpact=HEAD,release=RELEASE,propImpact=round(scene.gunHit or 0,5),
              credit=CREDIT,sourceFrames=[65,190],palm=palm,tracks=list(records.values()))
    OUT.write_text(json.dumps(clip,separators=(',',':'))+'\n')
    print('Exported',OUT,'release, prop, hip, shoulder, head',RELEASE,clip['propImpact'],HIP,IMPACT,HEAD)

def art(scene):
    sc=bpy.context.scene
    cam=stage(sc)
    sc.cycles.samples=3
    sc.render.resolution_x=560;sc.render.resolution_y=430
    for yaw,el,times in [(0,8,[.0,.16,.235,.32,.42,.51,.56667,.60,.65,.71,.76,.80,.90,1.15,1.65]),(132,40,[.35,.54,.65,.80,1.65]),(5,74,[.31,.40,.49,.56667,.625,.68,.74,.90,1.65])]:
        a,e=map(math.radians,(yaw,el))
        for t in times:
            target=V((-.07-.31*smooth(.22,.81,t),.02,.72-.49*smooth(.35,.89,t)))
            cam.location=target+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*7
            cam.data.ortho_scale=2.78
            point(cam,target)
            scene.pose(t)
            sc.render.filepath=str(DIR/f'{yaw}-{el}-{round(t*100):03}.png')
            bpy.ops.render.render(write_still=True)

if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat=paints()
    f=Fitting(mat)
    motion=Collapse(f,Lower(f,mat))
    if '--plates' in sys.argv:art(motion)
    else:export(motion)
