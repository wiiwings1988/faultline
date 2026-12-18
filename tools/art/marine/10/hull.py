"""The armour is built around the uninterrupted curve of the neck opening.
The sides of the breastplate roll into the two arm wells behind the cast rim.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from sculpt import surface, xyz, spow, sweep, stud, plate, ellipsoid, tube, unit

U=xyz([.848,0,-.53])
W=xyz([.53,0,.848])
Y=xyz([0,1,0])
tau=2*np.pi
body='Breastplate'
head='PressureHelmet'


def shell(part,mat,sections,samples=96,steps=0,power=2.55,shade=1):
    # Section: centre, transverse and longitudinal radii, extra forward sweep.
    a=np.arange(samples)*tau/samples
    if steps:
        sections=PchipInterpolator(np.linspace(0,1,len(sections)),sections)(np.linspace(0,1,steps))
    rings=[]
    for x,y,z,w,d,drop in sections:
        left=w*spow(np.sin(a),2/power)
        front=d*spow(np.cos(a),2/power)
        rings.append([x,y,z]+np.outer(left,U)+np.outer(front,W)+np.outer(drop*np.cos(a),Y))
    sweep(part,mat,rings,shade=shade)


def lock(x,y,z,scale=1):
    normal=unit([-.19,-.13,1])
    h=unit(np.cross(Y,normal))
    v=unit(np.cross(normal,h))
    c=xyz([x,y,z])
    def xy(x,y,z):
        return c+scale*(h*x+v*y+normal*z)
    def rim(mat,profile,gain):
        a=np.arange(56)*tau/56
        rings=[np.array([xy(np.cos(t)*r+np.sin(t)*5,np.sin(t)*r*.91,k) for t in a]) for k,r in profile]
        sweep(body,mat,rings,shade=gain,caps=False)
    stud(body,'bore',c,normal,28*scale,9*scale,sides=44)
    rim('iron',[(0,26.5),(4,29),(9,29),(12,27)],.86)
    rim('bright',[(12,27),(16,24),(16.3,21)],1)
    rim('steel',[(16,21),(13,19),(7,18)],.83)
    stud(body,'black',xy(0,0,8),normal,18.8*scale,4*scale,sides=44)
    plate(body,'steel',[xy(a,b,16) for a,b in [(-15,-13),(-12,-15),(15,10),(15,14),(11,15),(-15,-8)]],normal*5,1.4)


def breast():
    shell(body,'rubber',[
        (521,260,-5,165,112,0),(523,320,-9,165,116,11),
        (522,411,-9,146,101,12),(520,483,-7,154,109,9),(528,554,-8,136,96,14)],steps=30)
    for i in range(4):
        y=347+i*41
        shell(body,'iron' if i==0 else 'black',[
            (521,y,-3,157,108,11),(521,y+4,-3,164,114,11),(521,y+31,-3,156,108,14),
            (521,y+35,-3,147,104,13)],power=3.5,shade=.78)
    shell(body,'iron',[
        (518,126,-6,129,110,17),(520,159,-4,174,134,22),(529,220,-8,204,145,14),
        (527,272,-8,206,139,11),(518,331,-11,188,116,5),(521,369,-18,159,108,1),
        (518,386,-19,126,90,-1)],steps=30,power=2.42,shade=.84)
    shell(body,'navy',[
        (520,130,-3,140,123,14),(523,140,-5,162,137,19),(524,185,-3,193,145,21),
        (525,218,-3,199,149,24),(525,235,-5,201,146,20)],steps=19,power=2.75)
    # Casting returns are genuine extrusions through the curved chest volume.
    def relief(mat,poly,depth=60,bevel=3,shade=1):
        plate(body,mat,poly,(0,0,depth),bevel,shade=shade)
    relief('black',[(469,191,166),(564,208,170),(613,243,156),(609,348,159),
        (573,373,159),(498,367,141),(459,286,140)],60,6)
    relief('iron',[(473,201,171),(569,216,178),(599,259,174),(608,342,168),
        (578,361,170),(511,356,164),(490,297,159)],53,5)
    relief('navy',[(484,204,179),(555,212,188),(588,226,186),(590,272,181),
        (546,254,186),(482,222,171)],35,3)
    relief('steel',[(494,265,166),(503,286,168),(514,341,172),(508,345,172),(497,308,170)],17,2)
    relief('steel',[(579,268,180),(590,277,176),(607,316,172),(604,336,172),(584,310,179)],20,3,.79)
    lock(535,245,182,.99)
    lock(546,311,179,1.04)
    relief('navy',[(559,208,185),(689,210,116),(713,238,90),(698,358,75),
        (679,374,90),(644,341,136),(607,345,175),(583,285,181)],67,5)
    # High lip of the under-chin respirator, falling down into a pointed well.
    def intake(mat,outline,offset,depth=16,b=2):
        relief(mat,[(x,y,179-(x-600)*.61+offset) for x,y in outline],depth,b)
    intake('bore',[(598,229),(665,225),(690,240),(681,308),(661,333),
        (624,327),(609,312),(595,248)],9)
    intake('iron',[(594,232),(606,223),(673,226),(688,237),(684,245),(598,242)],17)
    for i,(x0,x1,y) in enumerate([(606,683,244),(622,681,269)]):
        intake('navy',[(x0,y),(x1,y+2),(x1-5,y+14),(x0+9,y+12)],17,16,1.8)
        intake('steel',[(x0,y),(x1,y+2),(x1-3,y+5),(x0+2,y+3)],19,5,.8)
    for pts in [[(621,281),(646,301),(644,309),(625,292)],
                [(649,302),(676,282),(668,297),(655,307)]]:
        intake('navy',pts,15,11,1.6)
    intake('steel',[(602,318),(672,321),(680,335),(615,333),(603,326)],16,21,3)
    intake('iron',[(669,316),(687,317),(699,351),(689,368),(676,352)],18,21,3)
    # Far chest panel, with two fasteners visible past the intake.
    far=xyz([.925,0,.38])
    for y in [251,306]:
        c=xyz([707,y,72])
        stud(body,'iron',c,far,24,9)
        stud(body,'steel',c+far*8,far,20,7)
        stud(body,'bore',c+far*15,far,15,1.5)


def gorget():
    # Tilt the aperture away from the chin. Hand-shaped nested lips surround
    # the lower visor and continue over the back of the helmet.
    a=np.arange(144)*tau/144
    def path(w,d,top,rim):
        f=np.cos(a);s=np.sin(a)
        x=spow(s,.86);z=spow(f,.88)
        return xyz([549,top,29])+np.outer(w*x,U)+np.outer(d*z,W)+np.outer(
          47*f-19*s+rim*np.abs(s)**2-13*np.maximum(-s,0)*np.maximum(f,0),Y)
    def rail(mat,stations,level=1):
        rings=np.array([path(*k) for k in stations])
        surface(body,mat,rings,out=rings-xyz([540,246,23]),shade=level)
    rail('rubber',[(120,93,177,-2),(119,114,142,-6),(126,120,141,-7)])
    rail('navy',[(124,114,141,-7),(143,127,147,-10),(163,143,155,-11)])
    rail('steel',[(163,143,155,-11),(166,146,158,-10),(166,146,162,-10)])
    rail('navy',[(166,146,162,-10),(169,148,174,-9),(174,144,188,-13),(173,140,201,-8)])
    rail('iron',[(126,121,143,-7),(131,124,144,-10),(132,125,145,-10)],.84)


def helmet():
    # Helmet body and sealed double rim. A deeper collar occludes the bottom
    # of the lens naturally. The face remains a complete convex volume.
    ellipsoid(head,'black',[536,161,26],[101,95,98],rows=62,cols=92)
    ellipsoid(head,'navy',[530,154,28],[113,103,117],rows=42,cols=84)
    u=unit([.86,0,-.51]);w=unit([.51,0,.86])
    c=xyz([558,157,71])
    a=np.arange(104)*tau/104
    def hoops(mat,profile,shade=1):
        rings=np.array([c+w*z+np.outer(np.cos(a)*r,u)+np.outer(np.sin(a)*r*.93,Y) for z,r in profile])
        surface(head,mat,rings,out=rings-xyz([540,157,20]),shade=shade)
    hoops('iron',[(-69,84),(-51,106),(-28,111),(0,105),(16,101)])
    hoops('navy',[(-45,109),(-36,114),(-17,112),(0,106),(5,104)])
    hoops('bore',[(5,104),(11,103),(20,99),(25,91)])
    hoops('bright',[(14,102),(20,101),(23,98),(24,94)],.95)
    hoops('black',[(24,94),(29,92),(29,87),(20,87)])
    phi,theta=np.meshgrid(np.linspace(.0005,1.54,68),a,indexing='ij')
    offset=(np.sin(phi)*np.cos(theta)*89)[...,None]*u+(np.sin(phi)*np.sin(theta)*84)[...,None]*Y+(73*np.cos(phi))[...,None]*w
    p=c+w*21+offset
    # Tinted gold darkens under the brow. Specular reflection is left to the
    # actual 3D lighting so the glint travels as the observer turns.
    horizon=138+3.2*np.sin(p[...,0]*.20)+2.1*np.cos(p[...,0]*.38)
    shade=.12+.86/(1+np.exp((p[...,1]-horizon)/15))
    shade*=.963+.032*np.sin(p[...,0]*.48)*np.cos(p[...,1]*.24)
    surface(head,'gold',p,out=offset,shade=shade)
    for z,r in [(-29,114),(-14,112)]:
        a=np.linspace(-2.85,-.37,56)
        tube(head,'iron',c+z*w+np.outer(np.cos(a)*r,u)+np.outer(np.sin(a)*r*.93,Y),2.4)
    for sign in (-1,1):
        axis=sign*u
        center=c+axis*95-w*13
        for shift,r,depth,mat in [(0,36,10,'rubber'),(9,28,7,'iron'),(15,22,5,'black'),(19,16,4,'steel')]:
            stud(head,mat,center+axis*shift,axis,r,depth,sides=28,bevel=2)
    # Sloping temple ridge.
    for side in (-1,1):
        points=[c+u*side*x+Y*y+w*z for x,y,z in [(107,-8,2),(98,-41,5),(80,-69,3),(57,-87,1),(23,-98,-1)]]
        tube(head,'navy',points,[7,8,9,7,5],steps=26,sides=12)


def build():
    breast()
    gorget()
    helmet()
