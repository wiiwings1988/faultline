"""Armoured causeway, shoulder assemblies and wind drifts. Blender Z up."""
from random import Random
from math import atan2,cos,hypot,sin,pi,tau
import bpy
import numpy as np
import finishes as mat

def mesh(group,name,points,faces,materials,slots=None,bevel=0.,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(points,[],faces);data.update()
    for m in materials:data.materials.append(m)
    if slots is not None:data.polygons.foreach_set('material_index',np.array(slots,'i'))
    if smooth:data.polygons.foreach_set('use_smooth',np.ones(len(data.polygons),bool))
    ob=bpy.data.objects.new(name,data);group.objects.link(ob)
    if bevel:
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True);bpy.context.view_layer.objects.active=ob
        b=ob.modifiers.new('Worn edge','BEVEL');b.width=bevel;b.segments=1 if bevel<.09 else 2;b.use_clamp_overlap=True
        b.angle_limit=.44;b.harden_normals=True
        bpy.ops.object.modifier_apply(modifier=b.name)
    # All sheets and shoulders use the same texel scale.
    uv=data.uv_layers.new(name='Site')
    v=np.empty((len(data.vertices)*3,),'f');data.vertices.foreach_get('co',v)
    v=v.reshape(-1,3)
    ids=np.empty(len(data.loops),'i');data.loops.foreach_get('vertex_index',ids)
    uv.data.foreach_set('uv',((v[ids,:2]+243)/486).astype('f').ravel())
    return ob

class Set:
    def __init__(self):
        self.points=[];self.faces=[];self.mats=[];self.slots=[]
    def add(self,pts,lo,hi,paint):
        if paint not in self.mats:self.mats.append(paint)
        start=len(self.points);n=len(pts)
        self.points.extend((x,y,z) for z in (lo,hi) for x,y in pts)
        faces=[tuple(range(start,start+n))[::-1],tuple(range(start+n,start+n+n))]
        for i in range(n):
            a=start+i;b=start+(i+1)%n
            faces.append((a,b,b+n,a+n))
        self.faces.extend(faces)
        self.slots.extend([self.mats.index(paint)]*len(faces))
    def box(self,x,y,dx,dy,lo,hi,paint,cut=0.,a=0):
        u=dx*.5;v=dy*.5
        c=min(u*.9,v*.9,cut)
        profile=[(-u,-v),(u,-v),(u,v),(-u,v)]
        if c:profile=[(-u+c,-v),(u-c,-v),(u,-v+c),(u,v-c),(u-c,v),(-u+c,v),(-u,v-c),(-u,-v+c)]
        self.add([(x+cos(a)*U-sin(a)*V,y+sin(a)*U+cos(a)*V) for U,V in profile],lo,hi,paint)
    def bolt(self,x,y,r,lo,hi,paint,n=6):
        self.add([(x+r*cos(tau*i/n),y+r*sin(tau*i/n)) for i in range(n)],lo,hi,paint)
    def emit(self,group,name,size=0):
        return mesh(group,name,self.points,self.faces,self.mats,self.slots,size)


def causeway(group,steel,*,lab=False):
    dark=mat.material('Graphite / trench',[23,29,39],.83,.47)
    steel2=mat.material('Lip / milled steel',[116,126,137],.45,.68)
    slate=mat.material('Dark return',[44,52,63],.6,.58)
    rib=mat.material('Cast channels',[71,82,96],.48,.67)
    paint=mat.material('Ceramic / worn ivory',[175,178,168],.58,.14)
    orange=mat.material('Mineral ochre',[182,127,53],.59,.19)
    amber=mat.material('Recessed warm reflector',[255,125,29],.32,.17,1.64)
    carrier=Set();trim=Set();perfs=Set();teeth=Set();bolts=Set();scuffs=Set()
    body=Set();apron=Set()
    rng=Random(1251);rr=rng.uniform
    carrier.box(0,0,75.2,458,-3.25,-.94,dark)
    carrier.box(0,0,59.8,458,-.97,-.32,slate)
    pitch=39.6
    def seam(y):
        return [(-29.54,y),(-10.15,y),(-7.96,y+2.13),(6.21,y+2.13),(8.43,y),(29.54,y)]
    for j in range(-6,6):
        y=j*pitch+6.2
        body.add(seam(y+.13)+seam(y+pitch-.13)[::-1],-.65,0,steel)
        for sign in (-1,1):
            # Low details hug the two edges, leaving a quiet command surface.
            for dy in [2.54,pitch-2.62]:
                bolts.bolt(27.63*sign,y+dy,.49,-.064,.04,slate,8)
                bolts.bolt(27.63*sign,y+dy,.28,.038,.078,steel2)
            for k in range(3):
                trim.box(28.38*sign,y+pitch*.5+k*1.02,.71,.26,-.04,.032,slate,.072)
            if j%3==0:
                trim.box(25.95*sign,y+6.91,3.57,.38,0,.032,paint,.037)
                trim.box(24.25*sign,y+5.65,.29,2.5,0,.032,paint,.031)
        # Faint, irregular short scoring on the longitudinal wear paths.
        for _ in range(19):
            kind=rng.choice([rib,slate,slate,steel2])
            scuffs.box(rr(-26,26),y+rr(2,36),rr(.021,.067),rr(.3,2.7),.0,.011,kind,0,rr(-1.33,1.28))
    for sign in [-1,1]:
        for j in range(-10,10):
            mid=j*22.4+11.2
            # Recessed longitudinal gutter built with visible ribs and cross ties.
            trim.box(29.99*sign,mid,.71,22.28,-1,.036,steel2,.12)
            trim.box(33.7*sign,mid,.48,22.28,-1,.032,rib,.08)
            trim.box(35.32*sign,mid,2.62,22.22,-1.22,.094,steel,.21)
            trim.box(37.18*sign,mid,1.05,22.21,-1.86,.027,steel2,.13)
            perfs.box(31.91*sign,mid,.19,22.4,-.77,-.291,rib)
            for k in range(16):
                teeth.box(31.89*sign,mid-10.42+1.4*k,3.09,.43,-.72,-.08,rib)
            for dy in [-9.76,9.76]:
                bolts.bolt(35.34*sign,mid+dy,.32,.08,.129,dark,8)
                bolts.bolt(35.34*sign,mid+dy,.185,.121,.16,steel2)
            trim.box(35.31*sign,mid,1.07,15.16,.088,.134,slate,.19)
            for dy,len_ in [(-3.6,4.7),(2.1,4.75)]:
                if j%6!=3:trim.box(35.28*sign,mid+dy,.5,len_,.125,.162,paint,.12)
            if j%3==0:
                trim.box(35.33*sign,mid+6.31,.52,.95,.144,.21,amber,.14)
            else:trim.box(35.33*sign,mid+6.31,.52,.68,.144,.17,paint,.1)
    # A service apron goes around, rather than over, the open maintenance shaft.
    def platform(x0,x1,y0,y1,nx,ny):
        dx=(x1-x0)/nx;dy=(y1-y0)/ny
        carrier.box((x0+x1)*.5,(y0+y1)*.5,x1-x0,y1-y0,-3.15,-.29,dark)
        for i in range(nx):
            for j in range(ny):
                x=x0+(i+.5)*dx;y=y0+(j+.5)*dy
                apron.box(x,y,dx-.20,dy-.20,-.45,.0,steel,.53)
                if (i+j*5)%4==0:
                    for s in (-1,1):
                        dx1=x+s*(dx*.5-1.72)
                        trim.box(dx1,y,1.2,3.71,-.10,.044,slate,.28)
                        bolts.bolt(dx1,y,.33,.03,.105,steel2)
    if lab:
        # Keep the shaft's own flange. Only the maintenance threshold
        # spans the gap from the flange to the right-hand channel.
        platform(37.65,52,-17,26,1,2)
        # Follow the foundry's clipped corners. This lip is tucked underneath
        # the ribs and wraps the jambs, leaving drift exposed beyond the doors.
        rim=[(-168,-42),(-164,-46),(-82.7,-46),(-60,-23.3),(-60,83),
             (-66,90),(-165,90),(-170,85),(-170,-36)]
        carrier.add(rim,-3.2,-.24,dark)
        apron.add(rim,-.31,.0,steel)
        for a,b in zip(rim,rim[1:]+rim[:1]):
            dx,dy=b[0]-a[0],b[1]-a[1]
            trim.box((a[0]+b[0])*.5,(a[1]+b[1])*.5,hypot(dx,dy),.72,
                     -1.45,.073,rib,.04,atan2(dy,dx))
        # Splayed access sills at the diagonal door and the long east face.
        for outline in [
            [(-86,-34),(-66,-54),(-38,-54),(-37.55,-53),(-37.55,-32),
             (-59,-32),(-72,-19)],
            [(-63,32),(-42,32),(-37.55,29),(-37.55,57),(-42,54),(-63,54)]
        ]:
            carrier.add(outline,-3.25,-.2,dark)
            apron.add(outline,-.28,.095,steel)
        for y0,y1 in [(-54,-32),(32,54),(-17,26)]:
            mid=-48 if y0!=-17 else 45
            width=19 if mid<0 else 13.6
            for y in (y0+.6,y1-.6):
                trim.box(mid,y,width,.74,-.47,.127,slate,.17)
                trim.box(mid,y,width-.35,.18,.127,.15,steel2)
            for i in range(4):
                trim.box(mid-3+i*2.,y0+2.1,.72,2.2,.096,.14,orange,.05,-.39)
            for s in (-1,1):
                bolts.bolt(mid+s*4,y1-2,.31,.08,.16,steel2)
    else:
        platform(37.65,52,-17,32,1,2)
        platform(37.65,136,32,121,4,4)
        platform(136,232,-52,121,4,7)
        platform(81,232,121,203,6,4)
        def rail(x,y,w,h):
            trim.box(x,y,w,h,-1.92,.11,rib,.23)
            trim.box(x,y,.31 if w<h else w,.31 if w>h else h,.10,.18,steel2,.042)
        rail(52.6,-34.6,1.2,35.35)
        rail(143.4,-51.51,181.7,1.2)
        rail(45,-16.48,14,1.12)
        rail(59.4,120.3,43,1.21)
        rail(81.57,161.8,1.2,81.4)
        # A few kinks, recessed panel wells, tyre stops and chevrons, away from the lane.
        for x,y in [(50.,68.),(118,107),(156,-34),(99,154)]:
            trim.box(x,y,10.43,5.5,-.04,.065,slate,.59)
            trim.box(x,y,9.2,4.34,.066,.122,dark,.44)
            for k in range(-4,5):perfs.box(x+k*.98,y,.44,3.79,.121,.2,rib,.07)
        for x,y in [(51.7,23),(130.,37),(63.,114),(157,-47)]:
            for t in range(4):
                trim.box(x+1.48*t,y,.70,2.78,.011,.061,orange,.065,-.41)
        trim.box(89,37,54,.36,.004,.046,paint)
    return [carrier.emit(group,'Base and open channels'),body.emit(group,'G06-01 Road cassettes',.153),
        apron.emit(group,'G11-01 Apron',.112),trim.emit(group,'E07-02 Armoured rails',.065),
        teeth.emit(group,'D22-03 Steel grate',.053),perfs.emit(group,'Drain hardware',.026),
        bolts.emit(group,'Bolt sockets'),scuffs.emit(group,'Surface nicks')]


def aeolian(group,paint):
    # The service shaft is a true void. A margin below its trim prevents
    # the wind-shaped terrain from passing through the pit walls.
    # Overscan on the first and last rows keeps a slanted 40-degree view
    # inside the actual ground plane. Preserve the central sampling lattice.
    x,y=np.meshgrid(np.r_[np.linspace(-229,-200,21)[:-1],np.linspace(-200,200,612),
                          np.linspace(200,229,21)[1:]],
                    np.r_[np.linspace(-232,-208,20)[:-1],np.linspace(-208,208,624),
                          np.linspace(208,232,20)[1:]])
    z=mat.drifting(x,y)
    cloud=np.stack((x,y,z),axis=2).reshape(-1,3)
    ids=np.arange(len(cloud)).reshape(x.shape)
    tiles=np.stack((ids[:-1,:-1],ids[:-1,1:],ids[1:,1:],ids[1:,:-1]),axis=2).reshape(-1,4)
    xc=.5*(x[:-1,:-1]+x[1:,1:]).ravel();yc=.5*(y[:-1,:-1]+y[1:,1:]).ravel()
    # Omit hidden cells under broad steel fields to keep the study compact.
    omit=((xc>53)&(xc<229)&(yc>-51)&(yc<119)) | (abs(xc)<36.35)
    omit|=((xc>39)&(xc<55)&(yc>-15)&(yc<118))
    omit|=((xc<-70)&(xc>-164)&(yc>-18)&(yc<78))
    omit|=((xc<-88)&(xc>-164)&(yc>-37)&(yc<=-18))
    omit|=((xc>82)&(xc<229)&(yc>119)&(yc<201))
    keep=tiles[~omit]
    active,remap=np.unique(keep,return_inverse=True)
    ob=mesh(group,'G22-01 Pale wind ripple',cloud[active].tolist(),remap.reshape(-1,4).tolist(),[paint],smooth=True)
    ob['surface']='Pale drift study / composition unconfirmed'
    return ob



def debris(group):
    # Keep grit next to the sheltered margins and clear of the road inlet.
    rng=Random(7402)
    rr=rng.uniform
    batch=Set()
    colours=[mat.material('Powder aggregate %d'%i,rgb,.87,.02) for i,rgb in enumerate(
        [(109,115,125),(71,84,101),(91,94,105),(101,99,93),(60,67,82)])]
    seats=[]
    for line in range(116):
        for i in range(rng.randint(3,10)):
            y=rr(-157,143) if not i else mid+rr(-4.6,4.6)
            if not i:
                mid=y
                pole=rng.choice([-1,1])
                bank=rr(38.,48.) if rng.random()<.79 else rr(49.,78.)
            x=pole*(bank+rr(-2.5,2.5))
            if (abs(x)<38.4 or x>37 and y>-19 or x>51 and y>-55 or x<-60 and y>-44):continue
            seats.append((x,y,rr(.095,.325)+.87*rng.random()**7))
    for _ in range(280):
        x,y=rr(-143,-64),rr(-54,-43.5)
        seats.append((x,y,rr(.11,.44)+.84*rng.random()**4))
    x,y,r=np.array(seats).T
    z=mat.drifting(x,y)
    for xx,yy,rrr,zz in zip(x,y,r,z):
        batch.box(xx,yy,rrr*1.71,rrr*1.25,zz-.62,zz+rr(.21,.38)*rrr,rng.choice(colours),rrr*.35,rr(0,pi))
    return batch.emit(group,'D09-03 Shadow gravel')
