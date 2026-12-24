"""Upper-body costume fitting: FK motion cues + a two-contact prop and arm constraints.
World X forward, Y left, Z up. This is an offline clip, not a gameplay clock."""
import json, math
from math import sin,cos,sqrt,pi,radians as rad
from pathlib import Path
from mathutils import Quaternion as Q, Vector as V, Matrix
from limbs import link, Parts, mantle, pauldron, sleeve, glove
import suit,prop

fps=24
duration=10.5
COUNT=int(duration*fps)
TAKES=json.loads(Path(__file__).with_name('torso.json').read_text())['takes']
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
rx=lambda a:Q(X,rad(a))
ry=lambda a:Q(Y,rad(a))
rz=lambda a:Q(Z,rad(a))
U,F=.312,.272
SIDES=(-1,1)
SIDE={-1:'R',1:'L'}
def clamp(v,lo=0,hi=1):return min(hi,max(lo,v))
def mix(a,b,t):return a*(1-t)+b*t
def smooth(a,b,t):
    u=clamp((t-a)/(b-a))
    return u*u*(3-2*u)
def track(key,t):
    a=TAKES[key]['tracks']; p=clamp(t)*(len(a)-1)
    i=min(len(a)-2,int(p))
    return [mix(x,y,p-i) for x,y in zip(a[i],a[i+1])]
def frame(z,x):
    z=z.normalized();y=z.cross(x).normalized()
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
def assign(node,p,q):
    node.location=p
    if node.rotation_quaternion.dot(q)<0:q=-q
    node.rotation_quaternion=q

def elbow(a,w,pole,s,land,plant):
    # Intersect the two bone spheres. Select the outward candidate at the tabletop when possible.
    axis=w-a; d=axis.length;axis.normalize()
    along=clamp((U*U-F*F+d*d)/(2*max(d,.001)),.001,U)
    mid=a+axis*along
    r=sqrt(max(0,U*U-along*along))
    down=(-Z+axis*axis.z).normalized()
    transverse=down.cross(axis).normalized()
    ordinary=pole-axis*pole.dot(axis)
    ordinary.normalize()
    # The broad edge of the bracer sits below its elbow cup with the palm
    # facing down. Raise the support arc, never the planted palm or a grip.
    clearance=.072+.011*plant if s>0 else .07255
    ca=clamp((mid.z-clearance)/(max(.0001,r*abs(down.z))),-1,1)
    out=transverse*(1 if transverse.y*s>0 else -1)
    planted=ca*down+sqrt(max(0,1-ca*ca))*out
    blend=ordinary.lerp(planted,land).normalized()
    if blend.dot(down)>ca:
        # Keep the elbow on the floor when a palm target takes over from the front grip.
        tangent=(blend-down*blend.dot(down)).normalized()
        blend=ca*down+sqrt(max(0,1-ca*ca))*tangent
    return mid+r*blend

class Fitting:
    def __init__(self,mat):
        self.bones={}
        def add(name):
            bone=link(name)
            self.bones[name]=bone
            return bone
        self.chest=add('B2 Chest');self.head=add('B1 Head');self.neck=add('B1 Collar')
        suit.build(self.chest,self.head,mat)
        p=Parts()
        p.barrel((0,0,0),(0,0,1),[(0,.079,.076),(.2,.084,.080),(.9,.077,.080),(1,.063,.07)],'rubber',18)
        for t in [.23,.39,.55,.71,.87]:
            p.rod((0,0,t-.046),(0,0,t+.045),.082,'cloth',18)
        p.finish(self.neck,mat,.0013)
        self.cape=add('A1 Mantle')
        mantle(self.cape,mat)
        self.gun=add('G1 Optical carrier');self.hub=add('G2 Pivot')
        self.legs={};self.feet={};self.arms={}
        for i in SIDES:
            label=SIDE[i]
            self.legs[i]=add('G2 Rail.'+label);self.feet[i]=add('G2 Pad.'+label)
            cap,arm,fore,hand=[add(x+'.'+label) for x in ('A2 Cap','B3 Upper','B3 Forearm','B3 Glove')]
            pauldron(cap,mat,i);sleeve(arm,mat,True,U);sleeve(fore,mat,False,F);key=glove(hand,mat,i)
            if key:self.open_hand=key
            self.arms[i]=(cap,arm,fore,hand)
        prop.build(self.gun,self.hub,self.legs,self.feet,mat)

    def pose(self,t,*,field=False,aim_degrees=0.,lift=0.,breathing=None):
        def ramp(a,b):return smooth(a,b,t)
        # 133_02 is walk-to-crawl only. Hand off its last pose to an authored descent.
        lower=clamp((t-1.62)/1.58)
        rise=clamp((t-7.88)/2.14)
        settle=ramp(3.08,4.04)
        a,tilt,roll,head,hip=track('133_02',lower)
        b,tilt2,roll2,head2,hip2=track('140_02',rise)
        fall=clamp(.76*a+.24*hip)
        up=clamp(.81*b+.19*hip2)
        z=1.34-.815*fall-.276*settle+1.091*up
        lean=mix(7,60,fall)+10.8*settle
        lean+=.23*(tilt-mix(33.45,85.25,lower))*sin(pi*lower)
        if rise>0:
            lean=mix(70.8,7,up)+.66*(tilt2-mix(83,22.6,rise))*sin(pi*rise)
        lean=clamp(lean,3,81)
        cant=roll*.36*sin(pi*lower)+roll2*.44*sin(pi*rise)
        rest=ramp(.2,1.02)-ramp(1.40,2.19)
        lie=settle-ramp(7.9,8.86)
        breath=sin(3.36*t+.31)
        if breathing is not None:breath=breathing
        pitchPulse=0;impulse=0
        for release in (1.13,4.97,6.89):
            dt=t-release
            if 0<=dt<.39:
                impulse+=smooth(0,.054,dt)*(1-smooth(.06,.32,dt))
                pitchPulse+=sin(pi*dt/.39)**2*(1-dt/.39)
        # Fixed feet for small turns; unload, relocate and set down for the larger one.
        aim=6*ramp(4.10,4.84)-9*ramp(5.26,5.88)+3*ramp(5.88,6.22)-4*ramp(7.1,7.65)+4*ramp(7.65,8.12)
        change=ramp(6.00,6.63)-ramp(8.08,9.65)
        swing=-21*change
        unload=ramp(5.88,6.08)-ramp(6.55,6.76)
        if field:
            # The field independently samples the snapshot's heading, rest and
            # two pads. Do not replay the demonstration's scripted change of heading.
            aim,swing,unload=aim_degrees,0.,lift
        crouch=ramp(1.66,3.16)-ramp(8.64,10.10)
        deck=ramp(3.5,3.95)-ramp(8.01,8.36)
        openAmount=ramp(2.96,3.56)-ramp(8.43,8.90)
        lock=ramp(3.40,4.00)-ramp(7.83,8.32)
        loc=V((-.27+.26*fall+.01*settle-.27*up,.0,z))
        loc.z+=.004*breath*(1-deck*.64)+.044*unload
        loc.x-=.022*impulse
        loc.z+=.003*deck
        turnBase=V((-.36,.13,0))
        turn=rz(swing)
        def pivot(x):return turnBase+turn@(x-turnBase)
        c=pivot(loc+V((0,-.0067*aim,0)))
        body=turn@rz(-23-2*rest+1.4*breath)@ry(lean)@rx(cant)
        assign(self.chest,c,body)
        assign(self.cape,c,body@ry(.3+1.4*sin(2.7*t)*sin(pi*lower)+1.5*unload+2*sin(pi*rise)))
        # Stand and pitch-up. Interpolate around the saddle rather than the muzzle.
        ready=rest*.99+.43*crouch
        gz=24-21*ready-.7*breath-3*pitchPulse
        gunLocal=rz(29*(1-ready))@ry(gz)
        butt=loc+V((.053+.025*(1-ready),-.162-.018*(1-ready),-.112+.135*ready))
        spread=27.0
        base_z=.185*cos(rad(spread))+.013
        settleQ=rz(aim)@ry(-.31*breath-1.3*pitchPulse)
        anchor=V((.768,-.157,base_z+.062*unload))
        center=V((.735,0,-.04))
        seat=anchor-settleQ@center
        # Carry the prop above the floor throughout the free swing.
        gunLocal=gunLocal.slerp(settleQ,lock)
        butt=butt.lerp(seat,lock)
        minHeight=base_z+.004*(1-lock)
        pz=(butt+gunLocal@center).z
        butt.z+=max(0,minHeight-pz)
        recoil=.019*impulse
        gun=turn@gunLocal
        origin=pivot(butt)
        hub=origin+gun@center
        base=gun.slerp(turn,lock)
        # Limit the lowest point of a moving pad, including its rim, to the floor.
        clearance=0.
        for s in SIDES:
            axis=base@rx(s*spread*openAmount)@ry(-89*(1-openAmount))
            foot=axis.slerp(base,openAmount)
            center_z=(hub+base@V((0,.024*s,0))+axis@V((0,0,-.185))-foot@V((0,0,.013))).z
            clearance=max(clearance,abs((foot@X).z)*.026+abs((foot@Y).z)*.018-center_z)
        origin.z+=clearance;hub.z+=clearance
        assign(self.gun,origin-gun@(X*recoil),gun)
        assign(self.hub,hub,base)
        for s in SIDES:
            axis=base@rx(s*spread*openAmount)@ry(-89*(1-openAmount))
            joint=hub+base@V((0,.024*s,0))
            assign(self.legs[s],joint,axis)
            foot=axis.slerp(base,openAmount)
            pad=joint+axis@V((0,0,-.185))-foot@V((0,0,.013))
            assign(self.feet[s],pad,foot)
        # Helmet axes relative to the approved brow. The visor trails the lift, then looks ahead.
        attention=14*sin(4*t+.4)*(1-ramp(0,.92))+10*sin(5*t)*ramp(9.65,10.5)
        if field:attention=0.
        hq=turn@rz(attention+.65*aim-10*(ramp(5.76,6.05)-ramp(6.05,6.50)))@ry(3+7*fall-5*up)
        hp=c+turn@V((.060+.119*crouch,-.03,.175-.042*crouch+.030*(head2-b)))
        sight=clamp(rest+lie)
        hp=hp.lerp(origin+gun@V((.098,.073,.120+.003*breath)),sight)
        hq=hq.slerp(gun@ry(3.1+breath),sight*.88)
        assign(self.head,hp,hq)
        n1=c+body@V((0,0,.010))
        n2=hp+hq@V((-.040,0,-.060))
        assign(self.neck,n1,frame(n2-n1,turn@Y))
        self.neck.scale=(1,1,(n2-n1).length)
        # No free-hand capture copied to the wrists; resolve them against the two authored grips.
        for s in SIDES:
            cap,arm,fore,hand=self.arms[s]
            shoulder=c+body@V((0,s*.198,0))
            offset=(.224,-.046,-.080) if s<0 else (.461,.052,-.083)
            w=origin+gun@(V(offset)-X*(recoil*.74))
            q=gun
            plant=0
            if s>0:
                plant=(ramp(2.69,3.34)-ramp(3.53,3.99))+(ramp(7.68,8.17)-ramp(8.52,8.94))
                # Release the hand constraint as the palm opens, then fold back on recovery.
                support=pivot(V((.212,.236,.060)))
                w=w.lerp(support,plant)
                # Unroll the cupped glove in two axes. A single near-180 degree
                # slerp can swap hemisphere and point the extended fingers aft.
                q=q.slerp(turn@rz(-77),plant)@rx(178*plant)
                self.open_hand.value=plant
                if plant>0:
                    # Arc the glove clear of the underside before crossing onto the floor.
                    w+=V((-.02,.05,.074))*sin(pi*plant)
                    lowest=min((q@a.co.lerp(b.co,plant)).z for a,b in zip(self.open_hand.relative_key.data,self.open_hand.data))
                    w.z=max(w.z,-lowest+.0005)
                    w.z=mix(w.z,-lowest+.0005,smooth(.90,1,plant))
            pole=turn@V((-.37,.58*s,-1))
            if plant:
                pole=pole.lerp(turn@V((-.95,.52,.06)),plant)
            d=(w-shoulder).length
            # Reach is limited by the bones. Never stretch sleeves to hide a missed grip.
            if d>U+F-.00001:
                w=shoulder+(w-shoulder).normalized()*(U+F-.00001)
            ground=deck*(1-plant)*(1-(.80 if s>0 else .0)*unload)
            e=elbow(shoulder,w,pole,s,ground,plant)
            out=turn@V((0,s,0))
            upperQ=frame(e-shoulder,out)
            foreQ=frame(w-e,out+V((0,0,-.34)))
            assign(arm,shoulder,upperQ)
            assign(fore,e,foreQ)
            assign(hand,w,q)
            # The outer cap rides on a sliding carrier instead of copying humeral roll.
            capQ=frame((e-shoulder).normalized().lerp(-Z,.44),
                       (turn@V((.25,s,.15+.47*deck))).normalized())
            assign(cap,shoulder,capQ)

    def bake(self):
        for f in range(1,COUNT+1):
            self.pose((f-1)/fps)
            self.open_hand.keyframe_insert(data_path="value",frame=f)
            for node in self.bones.values():
                for channel in ('location','rotation_quaternion'):
                    node.keyframe_insert(data_path=channel,frame=f)
                if node==self.neck:node.keyframe_insert(data_path='scale',frame=f)
