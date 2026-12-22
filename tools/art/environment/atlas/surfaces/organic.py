"""Mineral fines, rounded debris, clumps of folded grass and broad leaves."""
import numpy as np
from fields import X,Y,S,TAU,ramp,clamp,rgb,light,mix,pack,band


def mineral(f):
    # The coastal bed separates cool mineral and warm sand fractions. Only the
    # unlit dry bed belongs here; water accumulation stays with the game shader.
    sand=ramp(-.44,.46,f.wide*.65+f.cluster*.36+f.detail*.29)
    c=rgb((83,85,86),(126,104,80),sand)
    c=light(c,f.cluster*14+f.stain*9+f.grain*9+f.dust*12+f.fines*10)
    h=.55*f.strata+.28*f.detail+.095*f.fines
    for radius,weight in [(2,1.),(5,.74)]:
        gravel=ramp(.31,.65,.59*f.noise(S//radius)+.29*f.grain+.31*f.stain+.11*f.fines)
        c=rgb(c,light((147,138,128),f.grain*43+f.fines*17),gravel*weight)
        h+=gravel*weight*.55
    tracks=band(f.noise(6,18)+.17*f.stain+.09*f.grain,.053,.067)
    return c*(1-.09*tracks[...,None]),h-.13*tracks


def soil(f,key):
    c,h=mineral(f)
    if key=='G01-01':
        return pack(c,h,.835-.10*f.detail-.11*f.strata)
    if key=='G02-01':
        channels=f.noise(9,4,x=X+13*f.cluster,y=Y+9*f.strata+4*f.grain)
        silt=.69*channels+.43*f.cluster+.31*f.stain+.09*f.grain+.08*f.fines
        # Wind ripples die out where the thin puddle ends.
        water=ramp(-.07,-.28,silt)
        h=mix(.87*h+1.85*silt,-.49+.052*f.noise(13,51),water)
        mud=rgb((50,35,26),(111,80,56),ramp(-.6,.66,silt))
        c=rgb(c,mud,.7)
        c=rgb(c,light((47,49,43),9*channels+7*f.detail),water)
        c=light(c,9*band(silt+.12,.029,.077)+f.fines*4*(1-water))
        return pack(c,h,mix(.59+.12*f.detail,.128+.027*f.grain,water))
    # G07. Fine stone aggregate in bitumen with separately weathered repairs.
    edge,_,_,_=f.cells(5,6,6)
    lines=band(edge,.93,.6)*ramp(-.17,.14,f.wide+.39*f.cluster)
    chip=ramp(.52,.86,f.dust+.29*f.fines)
    bitumen=light((54,57,59),f.wide*5+f.stain*4+f.fines*13+f.dust*11+chip*28)
    seal=ramp(-.07,-.25,f.noise(3,5)+.21*f.cluster+.07*f.grain)
    bitumen=rgb(bitumen,light((37,40,45),f.stain*4+f.detail*16),seal*.86)
    bitumen=rgb(bitumen,(24,19,14),lines)
    return pack(bitumen,.024*h+.22*chip+.12*f.fines-.65*lines+.21*seal,.83-.19*seal+.072*f.dust)


def gravel(f,key):
    c,h=mineral(f)
    c*=.76
    rough=.86+.05*f.dust
    # Multiple sieves. Bed a stone into the previous layer where it is higher.
    rounded=key=='G05-01'
    for n,lo,hi in [(2580,1.7,6.),(730,4.,12.),(143,10.,21.)]:
        for ix,x,y,r in f.stamps(n,lo,hi):
            a=f.rng.random()*TAU
            u=(x*np.cos(a)+y*np.sin(a))/r
            v=(y*np.cos(a)-x*np.sin(a))/(r*f.rng.uniform(.49,.88))
            if rounded:
                radial=np.hypot(u,v)+.04*f.grain[ix]
                crown=np.sqrt(clamp(1.-radial**2))
                shade=f.rng.uniform(-36,32)
                tone=(122+shade,115+shade,101+.89*shade)
            else:
                radial=np.maximum.reduce([np.abs(u)*.9,np.abs(v),
                     np.abs(.79*u+.62*v),np.abs(-.72*u+.68*v)])+.058*f.detail[ix]
                crown=np.minimum(1.1-.24*u+.09*v,2.*(1-radial))*.82
                shade=f.rng.uniform(-43,36)
                tone=(102+.9*shade,104+shade,111+shade)
            bump=.43*r*crown
            edge=ramp(1.+.45/r,1.-.45/r,radial)*ramp(-1.2,.1,bump-h[ix])
            skin=light(tone,f.dust[ix]*11+f.fines[ix]*8+f.grain[ix]*8-21*radial**4)
            c[ix]=rgb(c[ix],skin,edge)
            h[ix]=mix(h[ix],bump+.086*f.dust[ix],edge)
            rough[ix]=mix(rough[ix],.71+.087*f.grain[ix],edge)
    return pack(c,h,rough,gain=.78)


def foliage(f,key):
    broad=key=='G18-01'
    c,h=mineral(f)
    c*=.61 if broad else .82
    growth=ramp(-.57,.27,f.strata+.24*f.grain+.10*f.dust)
    lo,hi=((26,46,24),(64,83,36)) if broad else ((72,74,36),(138,130,64))
    c=rgb(c,light(rgb(lo,hi,clamp(.52+f.strata)),f.detail*22),growth)
    rough=.89-.06*growth+.04*f.fines
    # Clumps have shared roots, random spacing, curved profiles and an
    # implicit fold along the central rib. No illumination in the pigment.
    origin=0
    for count,rmin,rmax in ([(1085,6.,15.),(440,11.,22.)] if broad else [(2230,5.,15.),(865,9.,19.)]):
        for ix,x,y,r in f.stamps(count,rmin,rmax):
            radius=r*.85
            i=len(ix[1])//2
            mass=growth[ix[0][i,0],ix[1][i]]
            if f.rng.random()>mass+.22:continue
            base=f.rng.random()*TAU if broad else f.rng.uniform(-1.37,.79)
            sunlight=f.rng.uniform(-.12,.34)
            for j in range(f.rng.integers(3,7)):
                a=base+j*2.4 if broad else base+f.rng.uniform(-.85,.85)
                s=(x*np.cos(a)+y*np.sin(a))/(radius*f.rng.uniform(.55,1.05))
                side=y*np.cos(a)-x*np.sin(a)-radius*f.rng.uniform(-.8,.8)*s*(1.-s)
                u=clamp(s)
                w=(radius*f.rng.uniform(.17,.37)*clamp(4*u*(1.-u))**.78 if broad
                   else f.rng.uniform(.68,1.54)*(1.-u*.89))
                edge=ramp(-.46,.43,w-np.abs(side))*ramp(-.02,.08,s)*ramp(1.05,.94,s)
                vein=band(side,.23,.41)
                tone=clamp(.37+sunlight+f.rng.uniform(-.31,.31)+.33*u)
                if broad:
                    ribs=ramp(.72,.99,np.cos(s*33.-np.abs(side)*1.55))
                    blade=rgb((24,50,28),(99,130,48),tone)
                    blade=light(blade,vein*19+ribs*9+f.fines[ix]*7)
                    crest=.63+.92*u+.8*np.maximum(0,w-np.abs(side))*.37+.16*vein+.07*ribs
                else:
                    blade=rgb((54,62,25),(181,160,78),tone)
                    blade=light(blade,vein*12+f.dust[ix]*12)
                    crest=.41+.73*u+.32*vein
                # Accumulation leaves a rounded crown on each tuft.
                c[ix]=rgb(c[ix],blade,edge)
                h[ix]=mix(h[ix],origin+crest+.32*f.cluster[ix],edge)
                rough[ix]=mix(rough[ix],(.52 if broad else .72)+.09*f.detail[ix],edge)
        origin+=.74
    return pack(c,h,rough,gain=.65)


def paving(f,key):
    broken=key=='G19-01'
    if broken:
        edge,col,u,v=f.cells(7,8,2.3)
        erosion=ramp(.22,.91,col+.14*f.detail)
    else:
        row=np.floor((Y+.36*f.grain)/62)
        u=((X+row*62+.43*f.grain)%124-62)/124
        v=((Y+.36*f.grain)%62-31)/62
        edge=np.minimum((.5-np.abs(u))*124,(.5-np.abs(v))*62)
        col=np.cos(row*13.1+np.floor((X+row*62+.43*f.grain)/124)%4*7.5)
        erosion=0
    edge=edge+2.26*f.detail+1.44*f.dust-erosion*(4.+2.3*f.cluster)
    stone=ramp(.31,2.5,edge)*(1.-.93*ramp(.79,.97,erosion))
    contacts=ramp(0.,7.,edge)
    moss=ramp(-.27,.41,f.stain+.57*f.wide+.31*f.fines)
    mat=rgb((65,53,42),(69,81,39),moss)
    fleck=21*f.detail+10*f.strata+13*f.fines
    c=light((127,120,99) if broken else (116,118,116),fleck+16*col+17*(contacts-.7))
    c=rgb(c,(87,98,54),moss*(1.-contacts)*.69)
    c=rgb(light(mat,f.dust*23),c,stone)
    height=stone*(1.9+1.6*contacts+.78*col-.87*u+.52*v)+.40*f.detail+.14*f.fines
    return pack(c,height,.86-.16*stone+.11*f.detail)
