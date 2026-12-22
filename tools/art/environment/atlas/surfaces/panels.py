"""Machined modular surfaces and two individually carved stone inlays."""
import numpy as np
from fields import X,Y,S,signed,ramp,clamp,light,rgb,mix,bevel,pack,band

JOINT=(25,30,36)
IRON=(63,73,83)
EDGE=(116,126,132)
COPPER=(136,79,50)
BRASS=(185,134,54)
PAINT=(182,186,176)


def grid(nx,ny,stagger=0.):
    w,h=S/nx,S/ny
    row=np.floor(Y/h)
    a=X+row*w*stagger
    x,y=a%w-w/2,Y%h-h/2
    col=np.floor(a/w)%nx
    tint=np.sin(row*1.74+col*9.4+2.1*np.sin(row*9.11-col*4.6))
    return x,y,w/2,h/2,tint


class Shop:
    def __init__(self,f):
        self.f=f
        self.c=light((19,24,33),9*f.stain+6*f.grain)
        self.h=.12*f.grain
        self.r=.8+.06*f.dust
        self.m=np.zeros_like(X)
        self.e=np.zeros_like(X)

    def put(self,alpha,color,height,rough=.57,metal=.71,emit=0.):
        self.c=rgb(self.c,color,alpha)
        self.h=mix(self.h,height,alpha)
        self.r=mix(self.r,rough,alpha)
        self.m=mix(self.m,metal,alpha)
        self.e=mix(self.e,emit,alpha)

    def slab(self,d,color,z,border=2.,rough=.58,m=.67):
        f=self.f
        rim=band(d+border*.58,border*.36,.62)
        worn=ramp(.07,.72,f.detail+.31*f.strata)
        skin=light(color,23*rim+32*worn*rim-8*band(d+border+1.,.67,.69))
        self.put(ramp(.49,-.49,d),skin,z-ramp(-border,.7,d)*.7,rough,m)

    def fixing(self,x,y,r,z):
        d=np.hypot(x,y)
        self.put(ramp(r+.94,r+.07,d),JOINT,z-.62)
        self.put(ramp(r+.37,r-.56,d),EDGE,z+.11,.45,.81)
        socket=np.maximum(np.abs(y),.866*np.abs(x)+.5*np.abs(y))
        self.put(ramp(r*.51+.41,r*.51-.35,socket),JOINT,z-.27)

    def grille(self,x,y,w,h,z):
        frame=bevel(x,y,w,h,3.)
        self.slab(frame,IRON,z+.21)
        self.put(ramp(-1.6,-2.4,frame),(13,17,25),z-1.,.74,.19)
        ribs=band(signed(x,6.2),1.28,.72)*ramp(-2.29,-3.41,frame)
        self.put(ribs,(79,90,99),z-.11,.48,.84)

    def finish(self,gain=.93,damage=.27,holes=False):
        f=self.f
        scratch=f.noise(174,9,x=X+Y+.49*f.grain)
        dull=ramp(.38,.94,scratch+f.detail*.38)*ramp(-.17,.72,f.stain)*damage
        chip=ramp(.81,1.23,f.fines+.27*f.grain+.34*f.stain)*damage
        exposed=clamp((self.m-.16)*2.)
        s=(11*f.strata+6*f.stain+11*f.detail+7*f.fines+33*dull+27*chip)
        self.c=light(self.c,s*exposed)
        self.h+=exposed*(.073*f.detail+.041*f.fines-.09*dull-.21*chip)
        self.r+=exposed*(.09*f.stain+.07*f.grain+.08*f.strata-.12*dull)
        if holes:
            # Metal serves as a cutout only for these two perforated materials.
            self.m=np.where(self.m>.055,np.maximum(self.m,.56),0.)
        return pack(self.c,self.h,self.r,self.m,self.e,gain=gain)


def flooring(a,f,key):
    if key=='G06-01':
        x,y,w,h,t=grid(2,3)
        u,v=np.abs(x),np.abs(y)
        notch=clamp((63.-u)/10.)*7.7*np.sign(y)
        a.put(band(v-h,9.)*band(u,56.)*band(signed(x,12.4),2.15),IRON,.57)
        a.put(band(v-h,1.)*band(u,56.),(101,104,96),.76)
        a.slab(bevel(x,y+notch,w-1.35,h-1.33,6.),light((67,76,88),t*7.),1.64,2.8)
        a.put(band(u-w+16,1.,.63),(34,41,54),1.13)
        a.put(band(u-w+18,.54,.35),EDGE,1.85)
        a.fixing(u-w+8.,v-h+10.,2.7,1.66)
        a.fixing(u-w+8.,v-17.,2.7,1.66)
        a.grille(x+78.,y+59.,12.8,6.41,1.64)
        stripe=band(x-78.,12.)*band(y-65.,3.)*band(signed(x+y,6.2),1.74,.4)
        a.put(stripe,BRASS,1.7,.74,.13)
        a.put(band(u-97,.71)*band(v-40.,16.),PAINT,1.67,.72,.15)
    elif key=='G06-02':
        x,y,w,h,t=grid(5,8)
        u,v=np.abs(x),np.abs(y)
        plate=bevel(x,y,w-.87,h-.91,3.)
        a.slab(plate,light((91,100,106),t*7.),1.03,1.68,.53,.38)
        a.slab(plate+5.4,light((79,90,99),t*7.+np.sin(y*2.72)*2),1.15,.78,.64,.4)
        a.put(band(u-w+3.5,.66)*band(y,14.),JOINT,.37)
        a.put(band(u-w+3.5,.60)*band(y,7.7)*ramp(.40,.64,t),(116,193,180),.61,.3,.24,.58)
    elif key=='G09-01':
        x,y,w,h,t=grid(2,4)
        u,v=np.abs(x),np.abs(y)
        a.slab(bevel(x,y,w-.71,h-1.,8.),light((63,71,79),5*t),1.03)
        cut=bevel(x,y,95.,51.,13.)
        a.slab(cut,(44,57,72),1.31,2.)
        a.slab(cut+3.8,light((69,80,88),t*7.),1.68,2.)
        a.put(band(u-80.,.94)*band(y,29.),PAINT,1.76,.7,.08)
        a.put(band(u-112.,6.),JOINT,.45)
        a.put(band(u-112.,5.)*band(signed(y,7.75),1.42),IRON,1.4)
        a.put(band(np.abs(u-112.)-6.7,1.19),EDGE,1.7)
        a.fixing(u-94.,v-49.,3.2,1.08)
        hold=np.maximum(u,v*.5+.866*u)
        hold=np.maximum(hold,v*.866+.5*u)
        a.slab(hold-14.,IRON,1.82)
        a.put(ramp(11.,10.,hold),JOINT,.63)
        a.put(band(x,2.)*ramp(10.,9.,hold),EDGE,1.63)
        a.put(band(u-33.,10.)*band(y-.54*u,1.46)*ramp(.03,.12,t),BRASS,1.79,.66,.16)
    elif key=='G11-01':
        x,y,w,h,t=grid(3,4,.5)
        u,v=np.abs(x),np.abs(y)
        tab=8.*ramp(38.,26.,v)*np.sign(x)
        a.put(band(u-w,9.)*band(v,35.)*band(signed(y,8.),2.4),IRON,.92)
        a.put(band(u-w,4.2)*band(v,13.),COPPER,1.08)
        d=bevel(x+tab,y,w-1.64,h-1.57,12.)
        a.slab(d,light((65,74,79),8*t),1.67,3.)
        a.slab(d+8.,JOINT,1.44,2.7)
        a.slab(d+10.7,light((75,85,87),9*t),2.43,3.8)
        a.fixing(u-58.,v-38.,4.74,2.49)
        a.put(band(x,19.)*band(v-53.,1.45),BRASS,2.04,.66,.19)
        a.put(band(v-34.,1.)*band(x,26.),IRON,2.09)
    elif key=='G11-02':
        x,y,w,h,t=grid(4,4)
        u,v=np.abs(x),np.abs(y)
        d=bevel(x,y,w-.97,h-.97,2.7)
        a.slab(d,light((72,83,96),7*t),1.18)
        a.slab(d+7.6,JOINT,.63)
        a.slab(d+10.,light((61,72,83),7*t),1.36)
        a.grille(y+24.,x,13.,35.,1.42)
        a.put(band(x,19.)*band(y-32.,5.),JOINT,.86)
        a.put(band(x,14.)*band(y-33.8,1.8),EDGE,1.6)
        a.fixing(u-43.,v-43.,2.9,1.45)
        a.put(band(x+38.,4.5)*band(y,1.23),BRASS,1.39,.62,.23)
        a.slab(bevel(u-54.,v-22.,5.,8.,.7),IRON,1.68)
        a.put(band(u-54.,1.26)*band(v-22.,7.),EDGE,1.87)
    return a.finish()


def metalwork(f,key):
    a=Shop(f)
    if key in ('G06-01','G06-02','G09-01','G11-01','G11-02'):return flooring(a,f,key)
    if key=='G10-01':
        x,y,w,h,t=grid(2,4)
        u,v=np.abs(x),np.abs(y)
        rust=ramp(-.1,.55,.66*f.cluster+.63*f.stain+.64*f.detail+.52*(v/h)**3)
        pit=ramp(.44,.86,f.detail+.48*f.grain+.32*f.fines)*rust
        c=rgb((69,69,66),light((125,64,33),36*f.grain+20*f.stain),rust)
        a.put(ramp(h-.58,h-1.76,v),light(c,-28*pit),1.61-1.27*pit+.36*f.detail,.74+.18*rust,.58-.48*rust)
        a.put(band(u-w,22.),(24,20,18),0.)
        a.put(band(u-w,19.)*band(signed(y,12.4),2.9),light(COPPER,24*f.grain),1.06,.82,.48)
        a.put(band(u-w+21.,2.81),light((90,75,65),f.detail*42),1.87,.7,.53)
        a.put(band(u-w+28.,3.)*ramp(-.28,.73,f.stain+f.dust),COPPER,1.78,.86,.09)
        a.fixing(u-90.,v-49.,3.85,1.71)
        return a.finish(damage=.93)
    if key=='G12-01':
        x,y,w,h,t=grid(2,2)
        u,v=np.abs(x),np.abs(y)
        a.slab(bevel(x,y,w-1.,h-1.,2.),(80,89,105),1.36)
        a.slab(bevel(x,y,w-6.,h-6.,1.),(19,24,38),.71)
        i,j=np.floor((x+116.)/29.),np.floor((y+116.)/58.)
        s,b=signed(x-14.5,29.),signed(y-29.,58.)
        poly=bevel(s,b,13.96,28.31,3.)
        cell=clamp(.49+.32*np.sin(14.3*i+64.1*j)+.16*t+.12*f.grain)
        c=rgb((25,39,75),(44,72,115),cell)
        c=light(c,band(signed(b,4.14),.51,.42)*14.+band(np.abs(s)-6.32,.67,.49)*41.)
        a.put(ramp(.51,-.48,poly)*ramp(116.,115.,np.maximum(u,v)),c,1.06,.32,.27)
        a.fixing(u-120.,v-120.,1.96,1.43)
        return a.finish(.64,.03)
    if key=='G13-01':
        x,y,w,h,t=grid(2,4)
        u,v=np.abs(x),np.abs(y)
        cross=band(signed(x+y,15.5),1.35,.6)
        mesh=band(signed(x-y,15.5),1.35,.6)
        a.put(cross,(66,76,84),.91,.63,.72)
        a.put(mesh,(82,93,99),1.06,.61,.81)
        a.put(band(v-h,5.),IRON,1.32)
        a.put(band(v-h,1.),EDGE,1.63)
        a.slab(bevel(u-w,y,18.,h-1.,1.3),IRON,1.78)
        a.put(band(u-w+15.,2.),EDGE,1.96)
        mark=band(u-w,8.14)*band(signed(x+y,31.),7.5)
        a.put(mark,BRASS,1.89,.73,.56)
        a.fixing(u-w+6.,v-54.,2.76,1.94)
        return a.finish(.58,holes=True)
    # G14. Separated pipes, bellows, trusses and inspection lights.
    x,y,w,h,t=grid(2,2)
    u,v=np.abs(x),np.abs(y)
    a.put(band(y-44.,18.),IRON,.56)
    a.put(band(y-41.,9.),COPPER,.81)
    a.put(band(y+51.,12.),(48,54,60),.79)
    for at,r,color in [(-62,13,(59,67,75)),(-37,8,(95,68,51)),(-18,5,IRON),(39,14,(67,76,79)),(69,9,COPPER)]:
        d=np.abs(x-at)
        a.put(ramp(r+.46,r-.51,d),color,1.32+1.38*np.sqrt(clamp(1.-(d/r)**2)),.51,.71)
        a.put(band(d,r+1.)*band(signed(y+at,8.),1.3)*band(y+at*.7,21.),JOINT,2.01)
        a.put(band(d,r+2.)*band(np.abs(y+at*.7)-22.,1.76),COPPER,2.86)
        a.put(band(d,r+3.)*band(v-63.,6.),EDGE,2.97)
        a.put(band(d,r+3.)*band(v-63.,2.56),IRON,2.67)
    a.put(band(v-h,17.),JOINT,2.46)
    a.put(band(v-h+11.,3.52),IRON,3.06)
    a.put(band(u-w,18.),IRON,3.44)
    a.put(band(u-w+12.,2.),EDGE,3.75)
    a.put(band(u-w,4.)*band(y+17.,18.),JOINT,2.78)
    a.put(band(u-w,2.)*band(y+17.,13.),(242,111,50),3.21,.29,.6,.91)
    a.slab(bevel(u-98.,v-98.,12.,12.,2.),IRON,3.85)
    a.fixing(u-98.,v-98.,3.35,3.87)
    return a.finish(.51,holes=True)


def temple(f,key):
    x,y,w,h,t=grid(2,2)
    u,v=np.abs(x),np.abs(y)
    wear=1.9*f.detail+.74*f.fines
    cut=bevel(x,y,w-.98,h-.98,8.)+wear
    amber=key=='G20-01'
    if amber:
        # Nested right-angled channels. Interrupt the turning paths at different
        # levels and leave small mineral sinks in the exposed corners.
        s,b=np.maximum(u,v),np.minimum(u,v)
        groove=np.maximum(band(s-92.,3.78),band(s-61.,3.36))
        groove*=ramp(8.,10.,b)
        groove=np.maximum(groove,band(b-10.,3.4)*band(s-76.,18.))
        groove=np.maximum(groove,band(b-32.,3.32)*band(s-78.,18.))
        groove=np.maximum(groove,band(s-38.,3.32)*band(b-16.,16.))
        groove=np.maximum(groove,band(u+v-24.,3.56))
        groove=np.maximum(groove,band(s-110.,1.5))
        chips=ramp(.39,.85,f.stain+.45*f.grain+.55*f.dust)
        moss=clamp(chips+.47*groove)*ramp(-.47,.42,f.wide+f.grain)
        stone=light((121,110,82),14*t+14*f.strata+24*f.detail+10*f.fines)
        c=rgb(stone,light((62,61,45),13*f.detail),groove)
        c=rgb(c,(58,79,44),moss*.81)
        return pack(rgb(c,(47,43,34),ramp(-2.,.11,cut)),
                    -.49*cut.clip(-3,0)-1.56*groove+f.detail*.4-.82*chips,
                    .82-.09*f.stain+.06*groove)
    # Twilight stone: faceted borders and a thin luminescent ceramic inlay.
    s=np.maximum.reduce([u,v,(u+v)*.7071])
    ray=band(u-v,1.84)*band(s-75.,49.)+band(np.minimum(u,v),1.8)*band(s-41.,28.)
    star=np.minimum(.38*u+v,.38*v+u)
    inlay=clamp(band(s-97.,2.21)+band(s-89.,1.18)+ray+band(star-19.,2.19))
    rim=ramp(.71,-.71,cut)
    stone=light((83,74,106),12*t+23*f.strata+16*f.detail+9*f.fines)
    seam=band(s-61.,2.)
    c=rgb((31,27,46),stone,rim)
    c=rgb(c,(136,105,70),clamp(seam+band(s-114.,3.)))
    c=rgb(c,(133,166,188),inlay)
    return pack(c,1.66*rim-.49*seam+.18*f.detail-.62*inlay+.94*ramp(59.,54.,s),
                .69-.42*inlay,.11+.68*inlay+.47*seam,.27*inlay)
