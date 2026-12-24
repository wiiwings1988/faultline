"""CMU 09_01 → 01A run. Bake the shared long stride or the display-only reference, leaving the GLB intact."""
from pathlib import Path
import json, math, sys
import bpy
import numpy as np
from mathutils import Vector as V
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from capture import bvh
from field import ROOT, Fitting, Lower, P, paints, name, stage, point
from lower import THIGH, CALF, BALL, SOLE, leg_frame
from motion import X,Y,Z,assign,frame,elbow,rx,ry,rz,smooth,mix

SOURCE=ROOT/'.work/ghost-01/mocap/09_01.bvh'
OUT=ROOT/'assets/showcase/ghost/Run-09-01.json'
LONG_OUT=ROOT/'assets/units/sc2_ghost/01/Run-09-Long.json'
START,END=41,131 # Right strike to right strike, including the added T frame at index 0.
N=END-START
HZ=120
CREDIT=('The data used in this project was obtained from mocap.cs.cmu.edu. '
        'The database was created with funding from NSF EIA-0196217. '
        '09_01, BVH conversion by Bruce Hahne.')

def capture(path):
    j,_=bvh(path)
    advance=j['Hips'][END]-j['Hips'][START]
    advance[1]=0
    length=np.linalg.norm(advance)
    front=advance/length
    up=np.array([0.,1.,0.])
    axes=np.column_stack((front,np.cross(up,front),up))
    def cycle(key):
        v=j[key]
        # Wrap through six actual samples on both sides of the stride boundary.
        # Remove a single common displacement, preserving joint offsets and lean.
        a=v[START:END].copy()
        for i in range(-6,6):
            t=smooth(-6,6,i)
            a[i]=mix(v[END+i]-advance*(i>=0),v[START+i]+advance*(i<0),t)
        return a@axes
    def axis(name):
        left,right=cycle('Left'+name),cycle('Right'+name)
        x,y,z=(left-right).T
        return (left+right)/2,np.degrees(np.arctan2(-x,y)),np.degrees(np.arctan2(z,np.hypot(x,y)))
    hip,hy,hr=axis('UpLeg')
    shoulder,cy,cr=axis('Arm')
    lean=np.degrees(np.arctan2((shoulder-hip)[:,0],(shoulder-hip)[:,2]))
    def limb(side):
        h,k,a,b=[cycle(side+p) for p in ('UpLeg','Leg','Foot','ToeBase')]
        thigh=k-h
        shin=a-k
        pitch=np.degrees(np.arctan2((a-b)[:,2],(b-a)[:,0]))
        return np.stack((np.degrees(np.arctan2(thigh[:,0],-thigh[:,2])),
                         np.degrees(np.arctan2(shin[:,0],-shin[:,2])),
                         pitch,thigh[:,1],(a-h)[:,1]))
    raw_leg=sum(np.linalg.norm(j['Right'+a][START]-j['Right'+b][START])
                for a,b in [('Leg','UpLeg'),('Foot','Leg')])
    size=(THIGH+CALF)/raw_leg
    def centered(v,sign):
        # Keep the two steps distinct. Reduce the drift from running off axis.
        v=v-np.mean(v)
        return .70*v+.30*sign*np.roll(v,N//2)
    trunk=np.stack((centered(hip[:,2],1)*size,centered(hip[:,1],-1)*size,
        centered(hy,-1),centered(hr,-1),centered(cy,-1),centered(cr,-1),centered(lean,1)))
    def filter_track(a):
        return (sum(w*np.roll(a,n,axis=1) for n,w in enumerate((1,4,6,4,1),-2))/16).T
    legs={}
    for side,s in [('Right',-1),('Left',1)]:
        a=limb(side)
        a[3:]*=size
        legs[s]=filter_track(a)
    return filter_track(trunk),legs,round(float(length*size),3)

class Run:
    def __init__(self,fit,lower,path,*,long_stride=False):
        self.fit,self.lower=fit,lower
        self.body,self.legs,self.metres=capture(path)
        self.long_stride=long_stride
        self.duration=N/HZ
        if long_stride:
            # Two 1.68 m steps, retaining the capture's 90 intervals at 120 Hz.
            self.metres=3.36
        # Bind each piece of the folded support once, in the local frame of the stock.
        # Every hand and pad then follows the same carrier through the entire stride.
        fit.pose(0,field=True,breathing=0)
        origin=fit.gun.location.copy()
        back=fit.gun.rotation_quaternion.inverted()
        self.carrier=[(o,back@(o.location-origin),back@o.rotation_quaternion)
                      for k,o in fit.bones.items() if k.startswith('G')]

    def pose(self,i):
        i%=N
        fit=self.fit
        dz,dy,hy,hr,cy,cr,lean=self.body[i]
        trail,_,_,_,turn,roll,_=self.body[(i-5)%N]
        # Accommodate the width of the suit and the mass carried across the chest.
        # Retain the captured pelvic drop, with a smaller shoulder arc than a free sprint.
        if self.long_stride:
            pelvis=rz(hy*.80-cy*.56)@ry(10+.44*lean)@rx(.83*hr)
            center=V((-.329,.016+dy*1.45,.761+.87*dz))
        else:
            pelvis=rz(hy*.80-cy*.36)@ry(8+.44*lean)@rx(.83*hr)
            center=V((-.329,.016+dy*1.45,.784+.99*dz))
        assign(self.lower.pelvis,center,pelvis)
        for s in (-1,1):
            self.leg(i,s,center,pelvis)
        body=rz(-18+.74*cy)@ry((18 if self.long_stride else 15.5)+lean)@rx(.76*cr)
        c=center+pelvis@V((0,0,.094))+body@V((0,0,.442))
        assign(fit.chest,c,body)
        seam=V((-.117,.013,.013))
        cape=body@ry(8.5+93*trail)@rx(.5*(roll-cr))
        assign(fit.cape,c+body@seam-cape@seam,cape)
        # The head keeps looking down the route, rather than following the sight.
        head=rz(.16*cy)@ry(2.6+.55*lean)@rx(.22*cr)
        hp=c+V((.087+.0015*lean,-.014+.001*cy,.165-.17*dz))
        assign(fit.head,hp,head)
        neck=c+body@(Z*.010)
        axis=hp+head@V((-.040,0,-.060))-neck
        assign(fit.neck,neck,frame(axis,Y))
        fit.neck.scale=(1,1,axis.length)
        # Carry the prop close and let its pitch trail the impact. The dominant
        # hand stays on the grip and the support hand on the fore-end.
        gun=rz(38+.52*turn)@ry(14+42*trail+.32*lean)@rx(-6+.68*roll)
        origin=c+V((.071+.0023*cy,-.173+.001*turn,-.081+.29*(trail-dz)))
        for node,p,q in self.carrier:
            assign(node,origin+gun@p,gun@q)
        for s,(cap,arm,fore,hand) in fit.arms.items():
            shoulder=c+body@V((0,s*.198,0))
            grip=V((.224,-.046,-.080) if s<0 else (.461,.052,-.083))
            wrist=origin+gun@grip
            pole=V((-.44+.012*turn,s*(.58+.014*s*cy),-1))
            e=elbow(shoulder,wrist,pole,s,0,0)
            assign(arm,shoulder,frame(e-shoulder,s*Y))
            assign(fore,e,frame(wrist-e,s*Y-.34*Z))
            assign(hand,wrist,gun)
            assign(cap,shoulder,frame((e-shoulder).normalized().lerp(-Z,.44),V((.25,s,.15))))

    def leg(self,i,s,center,pelvis):
        thigh,shin,pitch,knee_y,ankle_y=self.legs[s][i]
        p=((i+(N//2 if s>0 else 0))%N)/N
        hip=center+pelvis@V((0,.088*s,-.006))
        upper,guard,lower,heel,toe=self.lower.pairs[s]
        # Transfer the two recorded directions to the target bone lengths.
        # The recorded ankle-to-toe pitch includes the metatarsal rest angle.
        if self.long_stride:
            # At a faster ground speed the heel must rise earlier. Transfer
            # weight to the tip and leave the ground before the knee straightens.
            lead=.263
            free=smooth(.211,.311,p)*(1-smooth(.89,1,p))
            strike=-4 if p>.5 else -4*(1-smooth(0,.05,p))+max(0.,pitch-23)+16*smooth(.092,.245,p)
            toe_flex=smooth(.164,.316,p)
            # Drive the thigh farther back, recover the heel under the body,
            # then advance the knee and open the shin on the way to landing.
            drive=smooth(.18,.305,p)*(1-smooth(.37,.55,p))
            tuck=smooth(.35,.48,p)*(1-smooth(.58,.78,p))
            reach=smooth(.54,.775,p)*(1-smooth(.91,1.,p))
            thigh+=12*reach-8*drive
            shin+=5*reach-5*drive-6*tuck
        else:
            lead=.179
            free=smooth(.222,.345,p)*(1-smooth(.88,1,p))
            strike=-5 if p>.5 else -5*(1-smooth(0,.055,p))+max(0.,pitch-23)
            toe_flex=smooth(.203,.347,p)
        foot_pitch=mix(strike,pitch-22,free)
        tip_pitch=mix(min(0,foot_pitch),foot_pitch,toe_flex)
        out=rz(s*(3.2+3.8*free))
        heel_rot=out@ry(foot_pitch)
        toe_rot=out@ry(tip_pitch)
        ball=heel_rot@V((BALL,0,-SOLE))
        back=heel_rot@V((-.075,0,-SOLE))
        tip=ball+toe_rot@(X*.097)
        # Shift the contact in order from heel to ball to toe. During support
        # the active point travels backwards exactly as far as the floor.
        anchor=V((-.329+lead-self.metres*(p if p<.5 else p-1),.016+s*.077,0))
        local,contact=(-.075,back) if foot_pitch<0 else (BALL+.097,tip) if tip_pitch>0 else (BALL,ball)
        planted=anchor+out@(X*local)-contact
        swing=hip+ry(-thigh)@(-THIGH*Z)+ry(-shin)@(-CALF*Z)
        swing.y=hip.y+.43*ankle_y+.012*s
        foot=planted.lerp(swing,free)
        # Ease through near-extension without a knee snap or stretching a boot.
        r2=(hip.x-foot.x)**2+(hip.y-foot.y)**2
        reach_z=hip.z-math.sqrt(max(0,(THIGH+CALF-.004)**2-r2))
        # A boot extends farther past the ankle than the toe marker. Clear the
        # outgoing tip and let the leading heel descend through the last frames.
        push=.045*smooth(.233,.373,p)*(1-smooth(.373,.485,p))
        catch=.038*smooth(.72,.865,p)*(1-smooth(.865,1,p))
        bottom=-min(back.z,ball.z,tip.z)+push+catch
        floor=max(bottom,reach_z)
        foot.z=max(foot.z,floor)+max(0,.012-abs(foot.z-floor))**2/.048*free
        d=foot-hip
        axis=d.normalized()
        along=(THIGH**2-CALF**2+d.length_squared)/(2*d.length)
        pole=V((1,s*.105+.9*knee_y,0))
        bend=(pole-axis*pole.dot(axis)).normalized()
        knee=hip+axis*along+bend*math.sqrt(max(0,THIGH**2-along**2))
        lateral=rz(s*3)@Y
        a=leg_frame(hip-knee,lateral)
        b=leg_frame(knee-foot,lateral)
        assign(upper,hip,a)
        assign(lower,knee,b)
        assign(guard,knee,a.slerp(b,.5))
        assign(heel,foot,heel_rot)
        assign(toe,foot+ball,toe_rot)

def export(run):
    """Emit native Three.js keyframe tracks in the coordinate space of the existing 01A skin."""
    times=[round(run.duration*i/N,7) for i in range(N+1)]
    tracks={}
    def add(node,field,vector):
        key=name(node)+'.'+field
        record=tracks.setdefault(key,dict(name=key,type='quaternion' if field=='quaternion' else 'vector',
                                           times=times,values=[]))
        record['values'].extend(round(x,6) for x in vector)
    for i in range(N+1):
        run.pose(i)
        for key,node in run.fit.bones.items():
            q=P@node.rotation_quaternion@P.inverted()
            add(key,'position',P@(node.location+.32*X))
            add(key,'quaternion',(q.x,q.y,q.z,q.w))
            if key=='B1 Collar':add(key,'scale',(1,node.scale.z,1))
    clip=dict(name='Run09Long' if run.long_stride else 'Run09',duration=times[-1],metres=run.metres,credit=CREDIT,
              sourceFrames=[START,END],tracks=list(tracks.values()))
    target=LONG_OUT if run.long_stride else OUT
    target.parent.mkdir(exist_ok=True,parents=True)
    target.write_text(json.dumps(clip,separators=(',',':'))+'\n')
    print('Showcase',target,clip['duration'],run.metres)

def plates(run):
    sc=bpy.context.scene
    cam=stage(sc)
    sc.cycles.samples=4
    sc.render.resolution_x=640
    sc.render.resolution_y=520
    path=ROOT/'.work/ghost-01'/('run-09-long' if run.long_stride else 'run-09')
    path.mkdir(exist_ok=True,parents=True)
    profile=[0,7,13,18,21,24,28,33,38,41,44,52,63,77,84] if run.long_stride else [0,11,23,32,41,52,63,77]
    for yaw,el,frames in [(0,6,profile),(133,40,[0,13,31,49]),(43,14,[0,24,36,53])]:
        a,e=map(math.radians,(yaw,el))
        center=V((-.18,.08,.79))
        cam.data.ortho_scale=2.37
        cam.location=center+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*7
        point(cam,center)
        for i in frames:
            run.pose(i)
            sc.render.filepath=str(path/f'{yaw}-{i}.png')
            bpy.ops.render.render(write_still=True)

if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat=paints()
    fit=Fitting(mat)
    run=Run(fit,Lower(fit,mat),SOURCE,long_stride='--long' in sys.argv)
    if '--plates' in sys.argv:plates(run)
    else:export(run)
