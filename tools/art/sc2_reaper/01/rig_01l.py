"""01L / original articulated pilot and two mechanically linked wing packs.
Blender units here are thousandths of standing height, pilot's right is +X.
"""
from math import pi,sin,cos,radians,sqrt
from mathutils import Quaternion as Q, Vector as V, Matrix as M
import json,subprocess
import wing_01k as wing, rotor_01k as rotor, right_arm_01k as arm
import core_01l,legs_01l
from wing_01k import ease,part
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
TAU=2*pi
ground=json.loads(subprocess.check_output(['node',str(wing.HERE/'motion_01l.mjs')],cwd=wing.ROOT))
duration={k:v['seconds'] for k,v in ground.items()}
duration.update(lift=1.8,hover=2.4,strafe=1.6,intercept=2.4,recall=2.4)
def node(parent,name):
    o=part(name,parent);o.rotation_mode='QUATERNION'
    return o
def down(vec):
    z=-vec.normalized()
    y=z.cross(X)
    if y.length<.01:y=z.cross(Y)
    y.normalize()
    return M((y.cross(z),y,z)).transposed().to_quaternion()
def setpose(o,pos,rot):
    o.location=pos;o.rotation_quaternion=rot.normalized()
def flip(v,side):return V((v.x*side,v.y,v.z))
def reflect(q,side):return Q((q.w,q.x,q.y*side,q.z*side))

def build(mats,root):
    wing.mat=mats
    body=node(root,'Pilot')
    chest=node(body,'Thorax')
    pelvis=node(body,'Pelvis')
    head=node(chest,'Visor')
    core_01l.build(mats,chest,head,pelvis,wing.mark)
    charge=node(pelvis,'KD8')
    charge.location=(126,50,44)
    b=arm.Batch(charge,mats);core_01l.canister(b);b.finish()
    legs=[];arms=[];packs=[]
    for sign,letter in [(1,'R'),(-1,'L')]:
        # No duplicated KD8. Plates on the two shoulders read the same way.
        leg=[node(body,name+'.'+letter) for name in ['Femur','Shin','Sole']]
        support=legs_01l.build(mats,sign,*leg)[-1]
        legs.append((leg,[p.co.copy() for p in support.data.vertices if p.co.z< -57]))
        mirror=node(body,'Armature.'+letter);mirror.scale.x=sign
        hand=[node(mirror,name+'.'+letter)for name in ['Shoulder','Elbow','Wrist','Pistol']]
        # Crest winding and reading direction stay independent of handedness.
        old=wing.CREST
        if sign<0:wing.CREST=[[(-x,y)for x,y in reversed(poly)]for poly in old]
        try:
            for obj,draw in zip(hand,[lambda b:arm.pauldron(b,wing.mark),arm.bracer,arm.glove,arm.pistol]):
                b=arm.Batch(obj,mats);draw(b);b.finish()
            arms.append(hand)
            mount=node(chest,'Rail.'+letter);mount.scale.x=sign;mount.location.z=-550
            top=node(mount,'TopBearing.'+letter);bottom=node(mount,'LowerBearing.'+letter)
            upper=wing.Wing(top,True);lower=wing.Wing(bottom,False)
            free=node(mirror,'Cartridge.'+letter)
            rotate=rotor.build(mats,upper.center,lower.center,free)
            packs.append((upper,lower,free,rotate,top,bottom))
        finally:wing.CREST=old
    def pose(key,i):
        t=duration[key]*i/round(duration[key]*30)
        phase=t/duration[key]
        k=phase*TAU
        jitter=sin(k)
        air=key not in ground
        lifting=key=='lift'
        leaving=key=='recall'
        shoot=key=='strafe'
        if air:
            amount=ease(.14,.96,phase) if lifting else 1
            extension=ease(.06,.87,phase) if lifting else 1
            bank=ease(.02,.48,phase)-ease(.53,.99,phase) if leaving else 0
            drive=(.88+.12*sin(k)) if shoot else 0
            air_tilt=amount*(.135+.032*jitter)+drive*.41+bank*.19
            spine=Q(Z,.57*bank)@Q(Y,-.34*bank+.045*jitter)@Q(X,-air_tilt)
            hips=Q(Z,.51*bank)@Q(Y,-.18*bank+.028*jitter)@Q(X,-air_tilt*.52)
            skull=Q(Z,.65*bank+.088*jitter)@Q(Y,-.20*bank)@Q(X,-.108-drive*.30)
            bounce=26*jitter*amount
            rise=amount*(356+21*jitter)-48*(ease(0,.15,phase)-ease(.15,.36,phase) if lifting else 0)
            offset=0
            deploy=phase if key=='intercept' else 1-phase if leaving else 0
        else:
            sample=ground[key]['frames'][i];t=sample['time'];phase=t/duration[key]
            # World-space delta against Stand removes the old pack's rest pitch.
            spine=Q(sample['chest']).normalized()@Q(X,-.115)
            hips=Q(sample['pelvis']).normalized()
            skull=Q(sample['head']).normalized()@Q(X,-.047)
            extension=0;bank=0;drive=0;deploy=0;rise=0
            offset=(sample['hip'][0]-ground[key]['frames'][0]['hip'][0])*620
            if key=='jump':
                extension=.86*(ease(.04,.25,phase)-ease(.68,.955,phase))
                rise=310*(ease(.105,.335,phase)-ease(.64,.85,phase))
            if key=='walk':offset=(sample['hip'][0]-ground[key]['frames'][0]['hip'][0])*420
        setpose(pelvis,(0,0,0),hips)
        waist=hips@(Z*52)
        setpose(chest,waist,spine)
        setpose(head,(0,5,296),spine.inverted()@skull)
        floor=1e5
        for j,sign in enumerate((1,-1)):
            leg,sole=legs[j]
            if not air:
                r=sample['limbs'][j]
                # Give the wide articulated greaves a separate bind offset.
                mount=Q(Y,-sign*radians(4.7))
                thigh=mount@V(r['thigh']);shin=mount@V(r['shin'])
                foot=Q(r['ankle']).normalized()@Q(Z,-sign*.08)
                if key=='stand':foot=Q(Z,-sign*.135)
                a,f,d=(flip(V(r[n]),sign)for n in ('arm','fore','aim'))
            else:
                bend=(1.06 if j==0 else .20)+.09*sin(k+sign*.4)
                fore=V((sign*.14,sin(bend),-cos(bend))).normalized()
                tail=-.85-.13*sign+.085*jitter-.45*drive
                low=V((sign*.124,sin(tail),-cos(tail))).normalized()
                crouch=(ease(0,.14,phase)-ease(.14,.37,phase))*.48 if lifting else 0
                thigh=V((sign*.114,.076+crouch,-1)).normalized().slerp(fore,amount)
                shin=V((sign*.035,-.059-crouch,-1)).normalized().slerp(low,amount)
                foot=Q(Z,-sign*.11)@Q(X,(-.84+.12*sign+.067*jitter-.35*drive)*amount)
                a=V((.35+.10*amount,-.11+.035*jitter,-.94)).normalized()
                f=V((.18,.31+.055*jitter,-.94)).normalized()
                d=V((.106,.42,-.90)).normalized()
                if shoot:
                    recoil=max(0,sin(k*4+pi*j))**4
                    a=V((.126,.77,-.625+.08*recoil)).normalized()
                    f=V((-.19,.923,-.317+.11*recoil)).normalized()
                    d=V((-.08,.983,-.18+.15*recoil)).normalized()
                a,f,d=(reflect(Q(Z,.50*bank)@Q(Y,-.25*bank),sign)@v for v in (a,f,d))
            hip=hips@V((sign*66,0,0))
            if sign==1:
                local_thigh=hips.inverted()@thigh
                charge.rotation_quaternion=Q(X,.48*ease(.28,.93,local_thigh.y))@Q(Y,-.21*ease(.03,.42,local_thigh.x))
            knee=hip+thigh*184
            ankle=knee+shin*230
            setpose(leg[0],hip,down(thigh));setpose(leg[1],knee,down(shin));setpose(leg[2],ankle,foot)
            floor=min(floor,ankle.z+min((foot@p).z for p in sole))
            shoulder=flip(waist+spine@V((sign*135,0,248)),sign)
            elbow=shoulder+a*186.45
            wrist=elbow+f*100.25
            hand=down(f)@down(V((20,25,-95))).inverted()
            grip=wrist+hand@V((2,11,-41))
            gun=down(d)@down(V((0,51,-153))).inverted()
            for o,anchor,rot in zip(arms[j],[shoulder,elbow,wrist,grip],[down(a),down(f),hand,gun]):
                setpose(o,anchor,rot)
            up,lo,cartridge,spin,top,bottom=packs[j]
            # Keep each hardpoint fixed on the back. Only the linkage beyond
            # that hinge counters forward pitch during an air-to-ground pass.
            counter=Q(X,.54*drive)
            for bearing,z in [(top,800),(bottom,705)]:
                pin=V((40,-123,z))
                setpose(bearing,pin-counter@pin,counter)
            up.pose(extension)
            center=bottom.location+counter@lo.pose(extension)
            # Retain the seated plane until fully aft of BOTH endcaps, then
            # yaw outboard. No gun extension inside the socket/wing envelope.
            unlocked=ease(.04,.12,deploy)
            retract=ease(.13,.275,deploy)
            clear=ease(.285,.38,deploy)
            flat=ease(.39,.515,deploy)
            spread=ease(.52,.685,deploy)
            lead=ease(.69,.765,deploy)
            barrels=ease(.77,.835,deploy)
            local=center-Z*550+V((120*clear+441*spread,-162*retract+290*lead,50*lead))
            sideq=reflect(spine,sign)
            pos=flip(waist,sign)+sideq@local
            # Maintain thrust in hover. When clear, brace the free cannon to
            # the horizon, then reverse the order to align the re-entry.
            aim=reflect(Q(Z,.57*bank),sign)@Q(X,-pi*.5)
            turn=sideq@counter@Q(X,-flat*pi*.5)
            setpose(cartridge,pos,turn.slerp(aim,spread))
            spin((round(duration[key]*.94) or 1)*phase*TAU*sign,1-unlocked,barrels)
        if air:
            # While hovering the feet may ride freely. Only plant them before liftoff.
            base=(-floor)*(1-amount)+(483+bounce)*amount if lifting else 483+bounce
        else:base=-floor
        if key=='stand':
            # The new soles are flatter than the measured stance. Plant both
            # pads while the pelvis follows the idle sway, keeping segment lengths.
            pairs=[]
            for sign,(leg,sole) in zip((1,-1),legs):
                a=leg[0].location.copy()
                goal=V((94*sign-offset,42*sign,87))
                span=goal-a
                base=min(base,span.z+sqrt(max(0,411**2-span.x**2-span.y**2)))
                pairs.append((sign,leg,a,goal))
            for sign,leg,a,goal in pairs:
                ankle=goal-Z*base
                knee=wing.elbow(a,ankle,184,230,(.166*sign,1,0))
                setpose(leg[0],a,down(knee-a));setpose(leg[1],knee,down(ankle-knee))
                leg[2].location=ankle
        body.location=(offset,0,base+rise)
    return pose
