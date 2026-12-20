"""01L. Local right leg made from three rigid sets, reflected for the left.

X is the pilot's right, Y the toes, Z up. Units are H/1000. The caller
positions the three origins at the hip, knee and ankle independently.
"""
from math import cos, sin, tau

from right_arm_01k import Batch, V, X, Y, Z, rect


def _fastener(b, at, normal, radius=2.45):
    """Small countersunk screws with a single exposed bevel."""
    p=V(at)
    b.can(p,normal,radius,1.2,'dark',n=8)
    b.can(p+normal*.65,normal,radius*.7,.55,'brass',n=6)


def _thigh(b):
    # The inset upper front corner leaves room for the belt canister.
    b.can((0,0,-6),X,41,77,'rubber',9,12)
    b.loft([(-172,0,-2,76,78,23),(-125,-2,-4,90,100,26),
            (-68,-3,-5,102,111,32),(-32,-3,-8,96,101,29),
            (-4,-2,-6,81,88,25)],'rubber')
    for z,r in [(-164,40),(-155,42),(-146,43)]:
        b.can((0,-2,z),Z,r,5,'dark',.85,12)
    b.loft([(-139,0,-4,90,98,24),(-130,0,-3,102,110,25),
            (-84,1,-3,111,117,30),(-70,2,-5,105,109,28)],'iron',(0,))
    # Lamellar side plate rises farther on the outside of the leg.
    b.panel((49,-6,-80),X,[(-37,-35),(-21,-55),(16,-53),(47,-21),
                             (36,16),(-2,60),(-24,46),(-38,8)],15,'steel',3.4,True)
    b.panel((56,-4,-73),X,[(-30,-24),(-9,-33),(27,-7),(20,11),
                             (-4,38),(-22,25)],5,'iron',1.3)
    b.panel((56.5,-26,-44),X,rect(15,28,5),4,'dark',1)
    b.panel((58.5,-26,-41),X,rect(7,14,2),2,'steel',.5)
    for y,z in [(-24,-95),(12,-70),(-8,-46)]:
        _fastener(b,(58.7,y,z),X)
    b.rub((58.65,-6,-98),X,9,.42)
    # In the +Y plane the local right vector is -X.
    b.panel((1,52,-94),Y,[(-41,-12),(-18,-41),(23,-29),(32,7),
                            (12,23),(-20,38),(-37,17)],12,'steel',2.5,True)
    for dx,dz in [(-17,-29),(16,12),(-17,25)]:
        _fastener(b,(1-dx,58.1,-94+dz),Y)
    b.panel((4,-58,-92),-Y,[(-31,-32),(10,-36),(30,-17),(33,25),
                              (22,39),(-15,14)],10,'steel',2.6,True)
    _fastener(b,(22,-63.2,-72),-Y)
    b.rub((6,-63.1,-123),-Y,13,-.12)


def _hinge(b,z,r):
    """Nested steel and bronze discs on the lateral side of a joint."""
    b.can((0,0,z),X,r,76,'rubber',3,14)
    b.can((-38,0,z),-X,r*.69,6,'dark',1.5,10)
    b.can((38,0,z),X,r*.92,13,'steel',2.6,14,True)
    b.can((45,0,z),X,r*.72,5,'black',1,12)
    b.can((48,0,z),X,r*.59,6,'brass',1.4,12)
    b.can((51,0,z),X,r*.25,2,'dark',.4,6)


def _coil(b):
    # A continuous, pitched shock spring. The central piston and upper/lower
    # seats are separate from the front load-bearing shell.
    b.can((0,-28,-137),Z,19,132,'dark',n=12)
    for z in (-82,-193):
        b.can((0,-28,z),Z,31,11,'rubber',1.3,12)
        b.can((0,-28,z+2),Z,29,6,'steel',1.3,12)
    steps=54
    start=len(b.vertices)
    for j in range(steps+1):
        t=j/steps
        angle=tau*(.25+4.5*t)
        a,c=cos(angle),sin(angle)
        for i in range(6):
            phi=(i+.5)*tau/6
            radius=26.4+7.5*cos(phi)
            b.vertices.append((radius*a,-28+radius*c,-83-109*t+7.5*sin(phi)))
        if j:
            for i in range(6):
                k=start+(j-1)*6+i
                n=start+(j-1)*6+(i+1)%6
                b.face((k,k+6,n+6,n),'brass')
    b.face(tuple(start+i for i in range(6)),'brass')
    b.face(tuple(start+steps*6+i for i in reversed(range(6))),'brass')


def _shin(b):
    _hinge(b,0,31)
    b.loft([(-80,0,-1,76,86,18),(-54,0,0,82,84,20),
            (-34,0,0,76,76,20),(-9,0,0,73,67,21)],'rubber')
    for z in [-37,-29,-20]:
        b.can((0,0,z),Z,39,5,'dark',1,12)
    # Bent knee shield with a proud central ridge, narrow at the bottom.
    cap=[(-30,-23),(-15,-42),(15,-42),(30,-23),(36,9),
         (21,41),(-21,41),(-36,9)]
    def section(scale,y):
        # A front-directed loft must wind about +Y rather than -Y.
        return [(x*scale,y,z*scale) for x,z in reversed(cap)]
    b.shell([section(.80,16),section(1,36),section(.8,54),section(.52,62)],
            'iron',(1,))
    b.panel((0,62,0),Y,[(-12,-11),(-8,-20),(8,-20),(12,-11),
                         (16,4),(10,20),(-10,20),(-16,4)],3,'steel',.8)
    for x in (-10,10):
        _fastener(b,(x,63.55,3),Y,1.9)
    b.rub((2,63.7,-17),Y,8)
    # Open-backed shin. Only the upper housing wraps the spring.
    b.loft([(-98,0,-10,88,106,22),(-88,0,-9,106,120,28),
            (-62,0,-7,111,112,29),(-45,0,-2,91,94,24)],'iron',(0,))
    b.panel((0,46,-69),Y,[(-29,23),(-18,-25),(18,-25),(29,23),
                            (15,17),(-15,17)],10,'steel',2,True)
    for x in (-13,13):
        _fastener(b,(x,51.15,-84),Y)
    for side in (-1,1):
        b.panel((51*side,-7,-71),X*side,rect(63,32,8),7,'steel',1.6)
        _fastener(b,(54.65*side,7,-70),X*side)
    b.panel((0,-66,-74),-Y,rect(43,25,4),7,'steel',1.4)
    b.panel((0,-69.75,-73),-Y,rect(24,5,1),1.5,'dark')
    b.panel((0,-70.7,-73),-Y,rect(17,2,.5),1,'amber')
    _coil(b)
    # Slim front rail, with open windows for the copper coils in side view.
    b.loft([(-223,0,0,52,55,13),(-191,0,18,48,48,11),
            (-127,0,24,50,45,12),(-89,0,13,68,59,16)],'dark')
    b.panel((0,44,-143),Y,[(-14,-49),(14,-49),(20,50),(-20,50)],
            9,'iron',1.6,True)
    b.panel((0,48.8,-139),Y,rect(18,78,4),3,'rubber',.8)
    for z in (-112,-133,-154,-171):
        b.panel((0,50.6,z),Y,rect(14,3,.8),1,'dark')
    for side in (-1,1):
        b.panel((24*side,16,-144),X*side,rect(22,109,5),5,'steel',1)
        _fastener(b,(26.6*side,16,-130),X*side,2)
    b.loft([(-225,0,-4,66,71,12),(-214,0,-3,72,84,18),
            (-198,0,-11,78,99,21),(-190,0,-10,72,96,20)],'steel',(2,))


def _boot(b):
    _hinge(b,0,24)
    # Split heel and toe, tread lugs and a recessed arch read from below.
    for y,depth in [(-24,66),(82,89)]:
        b.loft([(-85,0,y,99,depth-2,12),(-82,0,y,104,depth,13),
                (-65,0,y,104,depth,13)],'rubber')
        for v in (-.31,0,.31):
            b.block((0,y+v*depth,-84),(86,depth*.23,6),'black',0)
        for x in (-51,51):
            for v in (-.22,.22):
                b.block((x,y+v*depth,-76),(3,5,15),'black',0)
    b.loft([(-73,0,35,95,166,18),(-67,0,35,103,184,16),
            (-59,0,35,105,185,15),(-55,0,35,96,178,15)],'iron',(1,))
    b.loft([(-59,0,32,96,175,16),(-44,0,31,90,171,20),
            (-31,0,24,85,155,23),(-4,0,4,82,91,20),
            (10,0,0,72,77,19)],'dark')
    # Toe impact cap and overlapping metatarsal plates.
    b.loft([(-60,0,94,100,67,16),(-51,0,92,98,67,15),
            (-35,0,88,83,58,12),(-31,0,87,73,53,12)],'steel',(0,))
    b.panel((0,97,-30),Z,rect(53,28,6),5,'iron',1.2,True)
    b.panel((0,127,-55),Y,rect(55,10,3),3,'dark',.8)
    b.rub((4,128.6,-53),Y,24,-.06)
    b.loft([(-48,0,58,89,47,10),(-30,0,57,86,48,11),
            (-10,0,43,73,32,10)],'iron',(1,))
    b.loft([(-17,0,35,78,37,8),(3,0,31,83,42,10),
            (21,0,18,72,37,8),(27,0,13,60,31,7)],'steel',(1,))
    b.loft([(-61,0,-27,99,56,15),(-49,0,-28,98,54,13),
            (-33,0,-26,94,56,11),(4,0,-22,81,44,12)],'iron',(0,))
    b.panel((0,-54,-42),-Y,rect(39,23,5),5,'dark',1.5)
    b.panel((0,-56.5,-42),-Y,rect(25,5,1),1.5,'amber')
    for s in (-1,1):
        b.panel((45*s,1,-36),X*s,rect(64,29,9),7,'steel',1.3,True)
        for y in (-17,20):
            _fastener(b,(48.55*s,y,-38),X*s)
    b.rub((48.65,-4,-45),X,15)


def build(mats,side,thigh,shin,boot):
    """Rigid geometry only. Each supplied pivot remains under caller control."""
    parts=[]
    for parent,make in ((thigh,_thigh),(shin,_shin),(boot,_boot)):
        b=Batch(parent,mats)
        make(b)
        if side<0:
            b.vertices=[(-x,y,z) for x,y,z in b.vertices]
            b.faces=[tuple(reversed(face)) for face in b.faces]
        parts.append(b.finish())
    return parts
