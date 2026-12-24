"""01A standing attack. Shared match and turntable animation.

Blender +X forward, +Y anatomical left, +Z up. Both endpoints restore
the existing field Stand pose. No model, rules or game clock are replaced.
"""
import json
import math
from pathlib import Path
import sys
import bpy
from mathutils import Vector as V

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from field import ROOT, Fitting, Lower, P, paints, name, point, stage
from lower import SOLE, BALL, leg_frame, ik
from motion import X,Y,Z,assign,frame,elbow,rx,ry,rz,smooth

OUT=ROOT/'assets/units/sc2_ghost/01/Standing.json'
PLATES=ROOT/'.work/ghost-01/standing'
SHOT=.65
DURATION=1.60
FPS=120
END=round(DURATION*FPS)


def impulse(t,start,peak,end):
    return smooth(start,peak,t)*(1.-smooth(peak,end,t))


class Standing:
    def __init__(self,fit,legs):
        self.fit,self.legs=fit,legs
        self.idle()
        self.rest={key:(joint.location.copy(),joint.rotation_quaternion.copy())
                   for key,joint in fit.bones.items()}
        origin,gun=self.rest['G1 Optical carrier']
        inv=gun.inverted()
        # One rigid prop in every pose. The complete folded legs and pads are
        # bound to the carrier, never to either animated hand.
        self.prop=[(fit.bones[key],inv@(p-origin),inv@q)
                   for key,(p,q) in self.rest.items() if key.startswith('G')]
        self.grips={s:inv@(hand.location-origin)
                    for s,(_,_,_,hand) in fit.arms.items()}

    def idle(self):
        self.fit.pose(0,field=True,breathing=0.)
        self.legs.pose(0.)

    def step(self,t,center,pelvis):
        # Forefoot unload, swing and heel-first landing. No foot translates
        # while it bears weight, including the transfer back to the rear foot.
        step_out=smooth(.092,.265,t)
        step_back=smooth(1.29,1.504,t)
        endpoint=step_out-step_back
        swing=math.sin(math.pi*endpoint)**1.4
        forward,left=pelvis@X,pelvis@Y
        forward.z=0.
        forward.normalize()
        for s,side in ((1,'L'),(-1,'R')):
            upper,guard,lower,heel,toe=self.legs.pairs[s]
            hip=center+pelvis@V((0,.088*s,-.006))
            foot,hq=self.rest['C3 Heel.'+side]
            tq=self.rest['C3 Toe.'+side][1]
            if s==1:
                out=rz(7-4*endpoint)
                tilt=(impulse(t,.065,.129,.192)*14-impulse(t,.18,.243,.296)*8
                      -impulse(t,1.276,1.335,1.42)*7+impulse(t,1.405,1.48,1.535)*15)
                hq=out@ry(tilt)
                tq=out@ry(tilt*swing)
                ball=hq@V((BALL,0,-SOLE))
                bottom=min((hq@V((-.076,0,-SOLE))).z,ball.z,
                           (ball+tq@(X*.097)).z)
                foot=V((foot.x+.146*endpoint,foot.y+.022*endpoint,
                        -bottom+.039*swing))
            else:
                ball=hq@V((BALL,0,-SOLE))
            knee=ik(hip,foot,s,forward,.18+.09*endpoint)
            thigh=leg_frame(hip-knee,left)
            shin=leg_frame(knee-foot,left)
            assign(upper,hip,thigh)
            assign(guard,knee,thigh.slerp(shin,.5))
            assign(lower,knee,shin)
            assign(heel,foot,hq)
            assign(toe,foot+ball,tq)

    def pose(self,t):
        if t<=0 or t>=DURATION:
            self.idle()
            return
        fit=self.fit
        def window(a,b,c,d):
            return smooth(a,b,t)-smooth(c,d,t)
        step=window(.06,.28,1.31,1.55)
        load=window(.04,.34,1.22,1.58)
        turn=window(.055,.385,1.18,1.56)
        lifted=window(.110,.47,1.105,1.48)
        align=window(.24,.515,1.035,1.37)
        stare=window(.015,.203,1.36,1.58)
        anticip=impulse(t,.004,.112,.232)
        lean=window(.12,.43,1.1,1.45)
        land=impulse(t,.224,.293,.397)
        kick=impulse(t,SHOT,.694,.804)
        push=impulse(t,SHOT+.014,.737,.935)
        absorb=impulse(t,SHOT+.055,.803,.999)
        damp=impulse(t,.731,.838,.96)
        settle=impulse(t,.865,.97,1.114)
        # The pelvis carries weight over the forward boot only after touchdown.
        # The shoulder line rotates farther and later than the belt.
        shift=window(.203,.40,1.10,1.334)
        rear_load=impulse(t,1.167,1.297,1.50)
        pelvis=rz(-11.5-5.2*step-.49*absorb)@ry(3.78+2.7*shift-1.15*push)@rx(-1.4*load)
        center=self.rest['C0 Pelvis'][0]+V((
            -.018*anticip+.036*shift-.009*absorb-.013*rear_load,
            -.029*anticip+.030*shift-.031*rear_load,
            -.066*load-.011*land-.009*absorb-.004*anticip))
        assign(self.legs.pelvis,center,pelvis)
        self.step(t,center,pelvis)
        body=rz(-23-10.5*turn-2.2*push+.72*damp)@ry(7.+6.6*lean-2.9*push+.63*damp)@rx(-2.2*turn+.8*kick)
        c=center+pelvis@(Z*.094)+body@(Z*.442)
        assign(fit.chest,c,body)
        seam=V((-.117,.013,.013))
        cape=body@ry(.3+2.6*anticip+1.9*land-1.6*push+2.3*absorb-.8*damp+1.6*rear_load)
        assign(fit.cape,c+body@seam-cape@seam,cape)
        # Small independent follow-through. A short still beat precedes the
        # impulse, then the upper torso absorbs it before the muzzle settles.
        settle_in=impulse(t,.36,.461,.567)
        gun=rz(29*(1-lifted)-.56*settle_in-.50*kick+.19*damp)@ry(
            24*(1-lifted)+2.1*anticip-1.13*settle_in-3.75*kick-1.13*push+
            1.03*damp-.24*settle+1.16*rear_load)@rx(
                -3.9*impulse(t,.065,.28,.458)-1.6*kick+.36*damp-2*rear_load)
        rest_offset=self.rest['G1 Optical carrier'][0]-self.rest['B2 Chest'][0]
        socket=body@V((.107,-.124,.036))
        origin=c+rest_offset.lerp(socket,lifted)+V((.032*impulse(t,.094,.294,.463)
               -.013*kick,-.009*anticip,-.013*anticip+.004*kick-.006*rear_load))
        for node,p,q in self.prop:
            assign(node,origin+gun@p,gun@q)
        # The helmet turns first; keep brow and eyepiece separated, including
        # the recoil peak. A small residual nod follows the recovery.
        head=rz(4.2*anticip-.44*push-1.45*rear_load)@ry(
            3.-2.4*stare+1.28*align-1.4*push+1.03*absorb)@rx(-5.3*align)
        hp=c+V((.060+.019*stare,-.030-.009*stare,.175+.010*stare))
        hp=hp.lerp(origin+V((.098+.004*kick,.071,.117+.005*push)),align)
        assign(fit.head,hp,head)
        neck=c+body@(Z*.010)
        axis=hp+head@V((-.040,0,-.060))-neck
        assign(fit.neck,neck,frame(axis,Y))
        fit.neck.scale=(1,1,axis.length)
        for s,(cap,arm,fore,hand) in fit.arms.items():
            shoulder=c+body@V((0,s*.198,0))
            wrist=origin+gun@self.grips[s]
            flare=(.47 if s<0 else -.13)*lifted
            pole=V((-.37+.13*lifted,s*(.58+flare+.12*push),-1+.13*kick))
            e=elbow(shoulder,wrist,pole,s,0.,0.)
            assign(arm,shoulder,frame(e-shoulder,s*Y))
            assign(fore,e,frame(wrist-e,s*Y-.34*Z))
            assign(hand,wrist,gun)
            cap_dir=(e-shoulder).normalized().lerp(-Z,.44)
            assign(cap,shoulder,frame(cap_dir,V((.25,s,.15))))


def export(take):
    times=[round(i/FPS,7) for i in range(END+1)]
    tracks={}
    last={}
    def add(key,field,value):
        label=name(key)+'.'+field
        rec=tracks.setdefault(label,dict(name=label,type='quaternion' if field=='quaternion'
                                          else 'vector',times=times,values=[]))
        rec['values'].extend(round(x,6) for x in value)
    for i in range(END+1):
        take.pose(i/FPS)
        for key,node in take.fit.bones.items():
            q=P@node.rotation_quaternion@P.inverted()
            if key in last and last[key].dot(q)<0:q=-q
            last[key]=q
            add(key,'position',P@(node.location+X*.32))
            add(key,'quaternion',(q.x,q.y,q.z,q.w))
            if key=='B1 Collar':add(key,'scale',(1,node.scale.z,1))
    clip=dict(name='StandingShot',duration=DURATION,shot=SHOT,tracks=list(tracks.values()))
    OUT.parent.mkdir(parents=True,exist_ok=True)
    OUT.write_text(json.dumps(clip,separators=(',',':'))+'\n')
    print('UnitShowcase',OUT,clip['name'],clip['duration'],clip['shot'])


def plates(take):
    scene=bpy.context.scene
    cam=stage(scene)
    scene.cycles.samples=4
    scene.cycles.max_bounces=2
    scene.render.resolution_x=832
    scene.render.resolution_y=608
    PLATES.mkdir(exist_ok=True,parents=True)
    for yaw,elev,times in [(0,6,[0,.14,.27,.39,.55,.65,.70,.838,1.23,1.42,1.6]),
                           (125,18,[.39,.65,.70,1.56]),(30,40,[.65])]:
        a,e=map(math.radians,(yaw,elev))
        center=V((.1,0,.81))
        cam.data.ortho_scale=2.68
        cam.location=center+V((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*7.
        point(cam,center)
        for t in times:
            take.pose(t)
            scene.render.filepath=str(PLATES/f'{yaw}-{round(t*FPS):03}.png')
            bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat=paints()
    fit=Fitting(mat)
    take=Standing(fit,Lower(fit,mat))
    export(take)
    if '--plates' in sys.argv:plates(take)
