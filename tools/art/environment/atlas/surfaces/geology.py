"""Continuous sediment, volcanic strata, cryosphere and liquid substrates."""
import numpy as np
from fields import X,Y,S,TAU,skew,signed,ramp,clamp,rgb,light,mix,pack,band


def water(f,key):
    moving=key=='G03-02'
    if moving:
        bend=f.noise(4,4)
        current=f.noise(68,9,x=X+10*bend)
        vortices=f.noise(17,4,x=X+17*bend+4*f.grain,y=Y+7*f.cluster)
        line=skew(X,Y,11,2)+2.6*vortices+2*bend
        h=.47*vortices+.18*current+.2*np.sin(line)+.3*bend
        spray=ramp(.56,.91,vortices+.36*current+.19*f.dust)*ramp(-.34,.61,f.stain+.17*f.fines)
        c=rgb((22,65,79),(42,121,126),clamp(.51+.25*f.cluster+.35*vortices))
        c=rgb(light(c,8*current),(147,192,181),spray*.67)
        return pack(c,h+.085*f.grain+.15*spray,.195+.18*spray+.04*current,gain=1.34)
    # Shallow lake chop from wave spectra, no stationary reflection.
    sea=.52*f.wide+.37*f.cluster+.13*f.stain
    h=sea*.38+.058*f.noise(20,44)+.045*f.grain
    for i,j,amp in [(4,9,.41),(11,-18,.11),(-4,33,.085),(18,54,.048)]:
        h+=amp*np.sin(skew(X,Y,i,j)+f.wide*2.6+f.stain*.68)
    c=rgb((18,48,65),(38,92,101),clamp(.46+sea*.76))
    return pack(light(c,4*f.grain),h,.107+.043*f.stain)


def space(f):
    cloud=.44*f.wide+.33*f.cluster+.15*f.stain+.08*f.grain
    haze=ramp(.21,.8,cloud+.12*f.detail)
    c=rgb((4,7,16),(27,34,59),clamp(.29+cloud))
    c=rgb(c,rgb((66,49,89),(44,77,101),clamp(.5+f.cluster)),haze*.73)
    emit=.07+.46*haze
    h=np.zeros_like(X)
    for ix,x,y,r in f.stamps(265,1.,4.):
        d=x*x+y*y
        rad=.16+.04*r*r
        star=np.exp(-d/rad)+.14*np.exp(-d/(rad*6))
        intensity=star*f.rng.uniform(.15,1.)
        c[ix]=rgb(c[ix],rgb((164,195,254),(255,201,153),f.rng.random()**3),intensity)
        emit[ix]+=1.7*intensity
    return pack(c,h,.98,0.,emit)


def lava(f,key):
    flowing=key=='G15-01'
    edge,cell,u,v=f.cells(13,9,8.1) if flowing else f.cells(8,7,3.6)
    hair=band(edge,.67,.59)
    raw=.44*f.cluster+.35*f.stain+.23*f.grain+.15*f.detail
    pores=ramp(.38,.91,f.dust+.25*f.grain)
    if flowing:
        flow=f.noise(19,5,x=X+32*f.wide+12*f.stain+2*f.dust)
        churn=.43*flow+.38*f.cluster+.24*f.stain+.27*f.detail
        heat=clamp(.72+.63*churn-.44*ramp(0.,8.,edge)-.18*cell+.12*hair)
        crust=ramp(.59,.31,heat)
        h=.67*f.stain+.48*flow+.64*f.wide+crust*(.53+.39*cell+.35*f.grain-.23*pores)
    else:
        seam=band(edge,1.72+.69*f.wide,.96)
        heat=clamp((.67*seam+.35*hair)*ramp(-.49,.32,raw+.28*f.wide))
        crust=1.-seam
        h=(.31+.69*ramp(-.25,5.9,edge))*(2.2+cell+.59*u-.39*v)+.46*raw+.36*f.detail-.21*pores
    c=light((53,44,44) if flowing else (54,53,61),12*cell+34*raw-13*pores+8*f.fines)
    c=rgb(c,(137,36,13),ramp(.04,.44,heat))
    c=rgb(c,(246,82,16),ramp(.4,.74,heat))
    c=rgb(c,(255,186,62),ramp(.72,1.,heat))
    return pack(c,h,.34+.5*crust+.10*f.detail,0.,ramp(.06,.95,heat),gain=.84)


def bedrock(f,key):
    if key=='G17-01':
        edge,cell,u,v=f.cells(7,40,1.7,tilt=-1)
        split=f.noise(8,37,x=X,y=Y-X+3*f.stain)
        lamina=np.sin(skew(X,Y,-69,69)+1.4*f.stain+.46*f.dust)
        h=ramp(.05,1.64,edge)*(1.22+.37*cell+.96*v)+.47*split+.16*lamina+.21*f.detail
        stone=rgb((69,66,71),(126,119,122),clamp(.51+.41*cell+.18*split))
        c=light(stone,13*split+6*lamina-24*band(edge,.61,.66)+12*f.fines)
        c=rgb(c,(152,107,81),.56*ramp(.54,.9,f.wide+.43*f.detail))
        return pack(c,h,.766+.10*split+.05*f.fines)
    if key=='G21-01':
        edge,cell,u,v=f.cells(11,10,2.16)
        sand=ramp(.23,1.74,edge)
        curl=1.-ramp(2.,10.,edge)
        c=light((159,114,76),12*cell+9*curl+15*f.strata+14*f.detail+6*f.fines)
        c=rgb(light((78,50,33),f.fines*21),c,sand)
        # Hairline shrink fractures only in the driest regions.
        micro,*_=f.cells(32,28,.98)
        tiny=band(micro,.26,.52)*ramp(.24,.65,f.cluster+.42*f.wide)
        return pack(light(c,-17*tiny),sand*(1.4+.43*cell+.84*curl)+.21*f.detail-.15*tiny,
                    .84+.042*f.dust-.073*curl)
    edge,cell,u,v=f.cells(6,6,4.7)
    seam=band(edge,1.75,1.85)
    bedding=skew(X,Y,3,8)+2.71*f.wide+1.43*f.cluster+.46*f.stain+.17*f.detail
    plate=.5+.5*np.cos(bedding)
    if key=='G23-01':
        steps=ramp(.16,.23,plate)+.8*ramp(.54,.69,plate)+.71*ramp(.89,.97,plate)
        ledge=ramp(-.44,.21,f.wide+.26*cell+.34*f.stain+.19*f.detail)
        c=rgb((101,63,44),(176,119,78),clamp(.49+.32*cell+.31*f.strata))
        lamina=band(plate-.31,.039,.056)+band(plate-.82,.034,.037)
        c=light(c,17*steps+18*f.detail+6*f.fines-47*seam-18*lamina)
        c=rgb(light((131,103,81),30*f.detail+14*f.cluster),c,ledge)
        return pack(c,ledge*(2.+steps+.71*cell-1.92*seam-.39*lamina)+.38*f.detail+.096*f.fines,
                    .82-.09*plate+.072*f.stain)
    # G27. Broad dark rim with discontinuous cold mineral light at depth.
    trough=band(edge,4.+2*f.cluster,2.3)
    vein=band(edge,1.13+.51*f.wide,1.1)*ramp(-.7,.16,f.strata+.27*f.grain)
    c=light((75,65,91),14*cell+22*f.detail+11*plate+14*f.strata)
    c=rgb(c,(27,20,45),trough)
    c=rgb(c,(70,93,176),.89*vein)
    c=rgb(c,(139,194,229),vein**3*.71)
    return pack(c,(1.-trough)*(2.78+.53*cell+.62*u+.77*v)+.83*plate+.32*f.detail-.92*seam,
                .71-.33*vein+.09*f.dust,.038,.95*vein,gain=.81)


def sediment(f,key):
    dust=f.dust*7.+f.fines*8.+f.grain*6
    if key=='G22-01':
        crest=skew(X,Y,-3,6)+1.36*f.wide+.51*f.cluster+.22*f.stain
        rib=skew(X,Y,-12,34)+2.1*f.cluster+2.74*f.wide+.61*f.stain
        dune=.5+.5*np.sin(crest+.49*np.sin(crest+.67))
        ripple=(.5+.5*np.sin(rib))**2*(.52+.38*f.wide)
        h=5.5*dune+.86*ripple+.11*f.dust+.07*f.fines
        # Light, fine grains gather in streaks near the crest. Heavier
        # oxidised grains settle into darker ribbons on the lee side.
        sorted_grains=rgb((166,117,71),(211,163,104),ramp(.17,.91,dune))
        return pack(light(sorted_grains,dust+16*ripple+13*f.strata),h,.84-.07*dune+.06*f.dust)
    if key=='G22-02':
        b=.67*f.wide+.38*f.cluster+.17*f.stain
        salt=ramp(.33,.61,b+.16*f.detail)
        stain=band(b+.032*f.dust-.24,.018,.038)
        ridges=.5+.5*np.sin(b*23.)
        c=light((164,115,74),dust+11*b+8*ridges+19*stain)
        c=rgb(c,light((206,171,134),dust),salt)
        grit=ramp(.41,.71,f.detail+.31*f.cluster)
        return pack(light(c,-24*grit),1.36*b+.18*salt+.14*ridges+.26*grit+.09*f.fines,.88-.23*salt)
    # G28. Several overlapping scoured basins with a sequence of mineral rims.
    basins=np.zeros_like(X)
    for x,y,r in f.rng.uniform((0,0,79),(S,S,146),(10,3)):
        a=signed(X-x,S)/r
        b=signed(Y-y,S)/(r*.77)
        basins=np.maximum(basins,1.-np.hypot(a+.21*b,b))
    radius=basins+.054*f.cluster+.022*f.grain
    rings=(.5+.5*np.sin(radius*31.+f.cluster))**2*ramp(.0,.17,radius)*ramp(-.43,.22,f.strata)
    rim=band(radius-.063,.031,.061)
    c=rgb((98,76,92),(51,48,70),ramp(.0,.67,radius))
    c=light(c,dust+15*rings+27*rim+17*f.strata)
    return pack(c,.45*rings+.41*rim-4.6*radius+.21*f.detail,
                .83-.32*ramp(.28,.66,radius)+.047*f.dust)


def tar(f):
    streak=f.noise(25,8,x=X+24*f.cluster+9*f.stain,y=Y+23*f.wide)
    eddy=.48*streak+.47*f.cluster+.32*f.stain
    c=rgb((23,20,28),(54,43,51),ramp(-.5,.46,eddy))
    iridescence=band(eddy-.11,.11,.16)*ramp(-.53,.77,f.wide)
    c=rgb(c,rgb((45,68,79),(69,58,94),clamp(.51+.62*streak)),iridescence)
    h=.61*f.wide+.3*eddy
    for ix,x,y,r in f.stamps(124,1.8,11.):
        d=np.hypot(x,y)/r
        rim=band(d-.841,.044,.22)
        c[ix]=light(c[ix],rim*23-9*ramp(.72,0.,d))
        h[ix]+=r*.156*(rim+f.rng.choice([-1.,1.])*clamp(1.-d*d))
    return pack(c,h,.155-.06*iridescence+.053*eddy)


def ice(f):
    edge,cell,_,_=f.cells(5,6,1.53)
    inner,*_=f.cells(13,17,1.24)
    fault=band(edge,.96,.84)*ramp(-.62,.22,f.cluster+.26*f.grain)
    fine=band(inner,.47,.67)*ramp(.05,.61,f.wide+.18*f.stain)
    vein=band(edge,1.7,3.7)
    bubbles=ramp(.7,.96,.62*f.fines+.51*f.grain+.31*vein)
    c=rgb((46,93,120),(123,171,182),clamp(.48+.7*f.strata))
    c=light(c,12*cell+8*f.grain+12*f.detail-19*vein)
    c=rgb(c,(189,218,229),clamp(.84*fault+.46*fine+.75*bubbles))
    scratches=band(f.noise(81,5,x=X+Y),.043,.048)*ramp(.31,.67,f.cluster+.25*f.grain)
    return pack(light(c,26*scratches),.32*f.cluster+.05*f.dust-.31*fault-.09*scratches,
                .183+.122*vein+.14*scratches+.063*f.strata)


def snow(f,key):
    powder=ramp(.86,.96,f.fines+.14*f.grain)
    stripes=skew(X,Y,23,-6)+4*f.wide+2*f.cluster+f.stain
    h=.5*f.wide+.38*f.cluster+.26*f.stain+.21*np.sin(stripes)+.12*f.detail
    c=light((193,208,221),f.dust*6+f.fines*5+14*powder+10*h)
    if key=='G26-02':
        drifts=np.zeros_like(X)
        for ix,x,y,r in f.stamps(71,21,85):
            a=f.rng.random()*TAU
            u=(x*np.cos(a)+y*np.sin(a))/r
            v=(y*np.cos(a)-x*np.sin(a))/(r*f.rng.uniform(.46,.89))
            crest=clamp(1.-u*u-v*v)**1.33
            drifts[ix]=np.maximum(drifts[ix],crest*r*.19)
        h+=drifts
        c=rgb(c,light((226,231,231),6*f.dust),ramp(-1.,9.,drifts))
    return pack(c,h,.79-.21*powder+.057*f.fines+.071*f.cluster)
