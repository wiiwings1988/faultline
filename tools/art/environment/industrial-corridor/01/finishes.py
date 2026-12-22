"""Atlas in world units. No screenshot data or fixed shadows enter the material."""
import bpy
import numpy as np
from numpy import sin,cos,abs
from stone import noise,fade,tint
from bake import png,norm

def drifting(x,y):
    # Low, windswept accumulation. Ridges break into secondary crests at
    # different distances. The mouth of the storm drain stays exposed.
    across=-.741*x+.684*y
    along=.684*x+.741*y
    broad=noise(x*.036,y*.039,.027*x,745)
    eddy=noise(along*.085,across*.061,x*.03,487)
    small=noise(along*.155,across*.151,x*.124,172)
    warp=1.8*sin(.068*x+.059*y)+.7*cos(.117*y-.057*x)
    phase=1.07*(across+warp+2.5*broad+1.47*eddy+.29*small)
    split=sin(.165*y-.16*x+2.86*eddy)
    low=(.5+.5*sin(phase+.25*split))**2.4
    comb=(.5+.5*cos(1.76*phase+2.26*split+.32*warp+eddy))**2.25
    edge=fade(36.,41.,abs(x))
    road=1.-fade(41,61,abs(x))
    # Ridges merge in pairs into patchy wind shadows. Keep a strip of
    # softer accumulation along the kerb and a subgrade under paved areas.
    wind=fade(-.46,.43,broad+.28*sin(.17*y+.012*x)+.43*eddy)
    erosion=fade(-.44,.3,eddy+.56*broad+.31*small)
    folds=.78*low*(.32+.61*wind+.24*erosion)+.49*comb*(1.24-.64*erosion-.41*wind)
    folds*=.64+.41*erosion+.23*small
    relief=-1.71+edge*(1.16*folds+.49*broad+.39*eddy+.234*small)+.74*road-.31*edge*road
    return np.minimum(-.13,np.maximum(-2.65,relief))

def metal(x,y):
    dust=noise(.033*x,.024*y,.017*y,133)
    haze=noise(.173*x,.126*y,.14*x,37)
    chip=noise(1.18*x,.97*y,x*.42,117)
    grit=noise(3.5*x,3.64*y,3.5*y-.4*x,205)
    trail=noise(1.14*x,.035*y+.13*haze,.07*x,43)
    trace=noise(3.51*x,.113*y,.4*x,71)
    scrap=noise(.088*x+1.07*y,2.62*y,.091*x,274)
    flank=fade(27.7,29.6,abs(x))*fade(31,29.3,abs(x))
    track=fade(5.,2.,abs(abs(x)-16.8+.47*dust))*fade(-.47,.37,haze+.46*dust)
    abrasion=fade(.29,.71,trail+.38*trace)*fade(-.28,.37,chip+.7*haze+.61*dust)
    white=fade(.39,.8,scrap+.6*grit)*fade(-.23,.4,dust+haze)
    m=8*dust+5*haze+5*chip+10*grit+8*abrasion+12*white+3*trail+3*trace+4*track+12*flank
    # Oil and a discontinuous worn primer along the kerb.
    rust=fade(.54,.82,.46*chip+.37*haze+.41*grit+.22*dust+.33*flank)
    service=fade(34,47,x)
    m+=4*service
    rgb=np.column_stack((39+m,47+.96*m,61+.87*m))
    rgb=tint(rgb,[128,87,59],rust*.87)
    rgb=tint(rgb,[171,166,149],.095*abrasion+.19*flank*fade(.24,.77,chip+grit))
    height=.008*chip+.006*grit+.006*trail+.007*trace-.011*abrasion-.013*rust-.012*white
    rough=.743+.12*haze+.058*dust+.08*grit-.14*abrasion-.054*track
    # Local fractures follow the edges of two plates. They are shallow
    # and do not change the walkable surface or repeat every segment.
    for side,anchor,slope,length in [(1,-22.3,.35,19),(-1,56.2,-.53,28),(-1,-62.45,-.43,20),(1,115.6,.32,19)]:
        along=29.5-side*x
        dev=abs(y-anchor-slope*along)
        mask=(along>-.1)&(along<length)&(dev<9)
        t=along[mask]
        fault=y[mask]-anchor-slope*t+1.24*sin(.71*t+anchor)+.82*sin(t*.57-anchor*.12)+.27*sin(t*1.91)+.33*chip[mask]+.22*grit[mask]
        dist=abs(fault)
        arm=abs(fault-.92*(t-9)-.44*sin(1.24*t))
        dist=np.where((t>9)&(t<16),np.minimum(dist,arm),dist)
        v=fade(.37,.05,dist)*fade(length,length*.56,t)
        rgb[mask]*=(1-.58*v[:,None])
        height[mask]-=.125*v
        rough[mask]+=v*.17
    return rgb,rough,height,.41-.28*rust-.13*haze

def frost(x,y):
    phase=-.741*x+.684*y
    a=noise(.072*x,.077*y,.033*x,14)
    b=noise(2.2*x,1.76*y,1.23*x,23)
    c=noise(.34*x,.47*y,.073*x,847)
    vein=noise(.291*phase,.034*y,.017*x,67)
    g=noise(3.31*x,3.23*y,.24*y,1473)
    shelter=fade(45,36,abs(x))
    v=14*a+7*c+4*g+8*b+7*vein-19*shelter+11*(drifting(x,y)+1.35)
    grey=fade(.65,.91,b+.22*c+.33*g+.26*shelter)
    rgb=np.column_stack((128+v,143+v,162+v))
    rgb=tint(rgb,[67,68,78],grey*.79)
    return rgb,.79+.085*g+.056*a,.031*b+.028*g+.022*c+grey*.122,np.zeros_like(x)

def material(name,srgb,rough=.56,metallic=.42,emission=0.):
    m=bpy.data.materials.new(name)
    if m.node_tree is None:m.use_nodes=True
    colour=tuple((x/255)**2.2 for x in srgb)+(1.,)
    m.diffuse_color=colour
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=colour
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metallic
    if emission:
        bs.inputs['Emission Color'].default_value=colour
        bs.inputs['Emission Strength'].default_value=emission
    return m

def surface(folder,n,kind):
    tag='road' if kind==metal else 'powder'
    folder.mkdir(parents=True,exist_ok=True)
    base=np.zeros((n,n,3),'f')
    orm=np.ones((n,n,3),'f')
    heights=np.empty((n,n),'f')
    for i in range(0,n,64):
        xx,yy=np.meshgrid((np.arange(n,dtype='f')+.5)/n,
                    (np.arange(i,i+64,dtype='f')+.5)/n)
        c,r,h,m=kind(xx.ravel()*486.-243,yy.ravel()*486.-243)
        base[i:i+64]=c.reshape(64,n,3)/255
        orm[i:i+64,:,1]=r.reshape(64,n);orm[i:i+64,:,2]=m.reshape(64,n)
        heights[i:i+64]=h.reshape(64,n)
    v,u=np.gradient(heights,486./n,486./n)
    normal=norm(np.stack((-u,-v,np.ones_like(u)),axis=-1))*.5+.5
    mat=material('Industrial / '+tag,[81,89,104] if kind==metal else [159,173,187])
    tree=mat.node_tree
    bs=tree.nodes.get('Principled BSDF')
    for j,(part,img) in enumerate([('base',base),('orm',orm),('normal',normal)]):
        path=folder/(tag+'-'+part+'.png')
        png(path,img)
        tex=tree.nodes.new('ShaderNodeTexImage');tex.location=(-906,240-j*355)
        tex.image=bpy.data.images.load(str(path))
        tex.image.colorspace_settings.name='sRGB' if j==0 else 'Non-Color'
        tex.image.pack()
        if j==0:
            tree.links.new(tex.outputs[0],bs.inputs['Base Color'])
        elif j==1:
            split=tree.nodes.new('ShaderNodeSeparateColor');split.location=(-471,-41)
            tree.links.new(tex.outputs[0],split.inputs[0])
            tree.links.new(split.outputs[1],bs.inputs['Roughness']);tree.links.new(split.outputs[2],bs.inputs['Metallic'])
        else:
            nm=tree.nodes.new('ShaderNodeNormalMap');nm.location=(-403,-355)
            tree.links.new(tex.outputs[0],nm.inputs['Color'])
            tree.links.new(nm.outputs[0],bs.inputs['Normal'])
    return mat

