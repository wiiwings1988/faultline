"""PLACEHOLDER_SC2. Private reference drawing from a user-provided local GLB.

Run with Python 3, NumPy, Pillow and SciPy. Never samples an animation, rewrites
the GLB or reads textures. Visible surfaces use the source's indexed triangles.
"""
from pathlib import Path
from functools import lru_cache
import json
import struct
import math

import numpy as np
from scipy.ndimage import maximum_filter, minimum_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from PIL import Image, ImageDraw, ImageFont


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SOURCE = ROOT/'参考/sc2-placeholder/glb/Marine.glb'
DEST = ROOT/'.work/marine12/bind/Marine-12-Reference-Bind.png'
DEST.parent.mkdir(parents=True,exist_ok=True)

def read_glb(path):
    raw = path.read_bytes()
    size = struct.unpack_from('<I',raw,12)[0]
    doc = json.loads(raw[20:20+size])
    def data(i):
        a = doc['accessors'][i]
        view = doc['bufferViews'][a['bufferView']]
        offset = size+28+view.get('byteOffset',0)+a.get('byteOffset',0)
        dt = np.dtype({5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']])
        n = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        return np.ndarray((a['count'],n),dtype=dt,buffer=raw,offset=offset,
                          strides=(view.get('byteStride',dt.itemsize*n),dt.itemsize)).copy()
    skin = doc['skins'][0]
    names = [doc['nodes'][i]['name'] for i in skin['joints']]
    # JOINTS_0 points into skin.joints, not the node table. GLB matrices
    # are column-major. Use inverse bind matrices rather than default TRS.
    binds = np.linalg.inv(data(skin['inverseBindMatrices']).astype(float).reshape(-1,4,4).transpose(0,2,1))
    joints = dict(zip(names,binds[:,:3,3]))
    parts = {}
    for prim in doc['meshes'][0]['primitives']:
        p,normal,j,w = (data(prim['attributes'][k]) for k in ('POSITION','NORMAL','JOINTS_0','WEIGHTS_0'))
        f = data(prim['indices']).reshape(-1,3)
        main = np.array(names)[j[np.arange(len(j)),w.argmax(axis=1)]]
        if np.all(main=='Shield'):
            parts['shield'] = p,normal,f,np.full(len(f),6)
            continue
        # Weld only to identify islands across the UV seams. Every render
        # subsequently uses the original, unwelded vertices and normals.
        pts, inv = np.unique(p.round(5),axis=0,return_inverse=True)
        tri = inv.ravel()[f]
        a,b = tri.ravel(),np.roll(tri,1,axis=1).ravel()
        graph = coo_matrix((np.ones(len(a)), (a,b)),shape=(len(pts),len(pts)))
        _, islands = connected_components(graph,directed=False)
        cluster = islands[inv.ravel()]
        groups = np.zeros(len(f),int)
        for island in np.unique(cluster):
            chosen = cluster[f[:,0]] == island
            bones = set(main[cluster==island])
            if bones=={'BoneHandR'}: groups[chosen]=5
            elif bones=={'BoneHead'}: groups[chosen]=1
            elif bones=={'BoneSpine02'}: groups[chosen]=3
            elif 'BoneArmR' in bones or 'BoneArmL' in bones:
                shoulder = np.isin(main[f],['BoneArmR','BoneArmL','BoneShoulderL','BoneShoulderR'])
                groups[chosen]=4
                groups[chosen & (shoulder.sum(axis=1)>=2)]=2
        for label,keep in [('body',groups!=5),('gun',groups==5)]:
            parts[label]=p,normal,f[keep],groups[keep]
    return parts,joints


def norm(a):
    return a/np.maximum(1e-10,np.linalg.norm(a,axis=-1,keepdims=True))


# World -> image right, image up, towards viewer. On the right profile
# the camera sits at -X and the face points to the right of the page.
FRONT = np.eye(3)
BACK = np.diag([-1,1,-1])
RIGHT = np.array([[0,0,1],[0,1,0],[-1,0,0]])
LEFT = np.array([[0,0,-1],[0,1,0],[1,0,0]])
TOP = np.array([[1,0,0],[0,0,-1],[0,1,0]])
COLORS = np.array([[157,173,183],[231,167,68],[57,119,187],[104,130,148],
                   [123,145,160],[101,126,147],[75,115,147]],float)
INK='#142e43'
BLUE='#22629a'
ORANGE='#cf561f'
GOLD='#d59234'
SILVER='#637787'
PALE='#bdc9ca'
PAPER='#f1f2ef'
SS=2
W,H=3200,2190


def render(part, basis, scale, crop=None, overlay_head=False, wire=.38):
    """Orthographic z buffer. Draw wire only inside the winning source triangle."""
    p,n,f,labels=part
    v=(p@basis.T)*scale*SS
    v[:,1]*=-1
    vnormal=n@basis.T
    used=v[f.ravel()]
    lo=np.floor(used[:,:2].min(axis=0)).astype(int)-8
    hi=np.ceil(used[:,:2].max(axis=0)).astype(int)+9
    if crop is not None:
        hi[1]=min(hi[1],int(-crop*SS*scale))
    v[:,:2]-=lo
    w,h=hi-lo
    depth=np.full((h,w),-1e7,np.float32)
    layer=np.full((h,w),-1,np.int8)
    rgb=np.zeros((h,w,3),np.uint8)
    if overlay_head:cap=np.zeros((h,w),bool)
    light=norm(np.array([-.49,.76,.57]))
    half=norm(light+np.array([0,0,1]))
    for ids,label in zip(f,labels):
        tri=v[ids]
        a,b,c=tri
        u,v1=b-a,c-a
        det=u[0]*v1[1]-u[1]*v1[0]
        if abs(det)<1e-6:continue
        x1,y1=np.maximum(0,np.floor(tri[:,:2].min(axis=0)).astype(int))
        x2,y2=np.minimum((w,h),np.ceil(tri[:,:2].max(axis=0)).astype(int)+1)
        if x2<=x1 or y2<=y1:continue
        Y,X=np.ogrid[y1:y2,x1:x2]
        U=((X-a[0])*v1[1]-(Y-a[1])*v1[0])/det
        V=((Y-a[1])*u[0]-(X-a[0])*u[1])/det
        Z=a[2]+U*u[2]+V*v1[2]
        area=(U>=-1e-6)&(V>=-1e-6)&(U+V<=1.000001)
        if overlay_head and label==1:cap[y1:y2,x1:x2]|=area
        hit=area&(Z>depth[y1:y2,x1:x2])
        r,q=np.where(hit)
        if not len(r):continue
        A,B=U[r,q,None],V[r,q,None]
        C=1-A-B
        row,col=r+y1,q+x1
        depth[row,col]=Z[r,q]
        layer[row,col]=label
        face=norm(np.cross(u,v1)*[1,-1,1])
        if face[2]<0:face=-face
        na,nb,nc=vnormal[ids]
        N=C*na+A*nb+B*nc
        N=np.where(N[:,2:3]<0,-N,N)
        N=norm(N*.55+face*.45)
        direct=(N*light).sum(axis=1,keepdims=True)
        spec=np.maximum(0,(N*half).sum(axis=1,keepdims=True))
        value=.72+.34*direct+.12*N[:,2:3]
        reflection=spec**(13 if label==1 else 22)*(94 if label==1 else 45)
        tone=COLORS[label]*value+reflection+[1,3,5]
        lengths=np.linalg.norm(np.roll(tri,1,axis=0)[:,:2]-tri[:,:2],axis=1)
        d=abs(det)*np.minimum(np.minimum(A/lengths[0],B/lengths[1]),C/lengths[2])
        strength=(.43 if label==2 else wire)*np.clip(1.42-d/(.66*SS),0,1)
        tone=tone*(1-strength)+np.array([18,45,67])*strength
        rgb[row,col]=np.clip(tone,0,255).astype(np.uint8)
    body=layer>=0
    # Contact shadows are derived from the surface depth. Keep a dark,
    # continuous contour where the silhouettes of rigid pieces overlap.
    occlusion=np.zeros_like(depth)
    for radius in (4,14,38):
        bias=radius*SS
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            d=np.roll(depth,(dy*bias,dx*bias),axis=(0,1))-depth
            occlusion+=np.clip((d-bias)/(bias*2.8),0,1)*.037
    rgb=np.uint8(rgb*(1-occlusion[...,None]))
    rim=maximum_filter(body,size=5)&~minimum_filter(body,size=5)
    folds=body&((maximum_filter(depth,size=5)-depth)>11*SS)
    rgb[folds]=np.uint8(rgb[folds]*.55+np.array([12,34,48])*.45)
    rgb[rim]=[35,60,78]
    if overlay_head:
        edge=maximum_filter(cap,size=6)&~minimum_filter(cap,size=6)&(layer!=1)
        rgb[edge]=[255,190,74]
    return Image.fromarray(np.dstack([rgb,np.uint8(body|rim)*255])),lo

@lru_cache(None)
def font(size,heavy=False,mono=False):
    if mono:
        path=Path('/System/Library/Fonts/Menlo.ttc')
        if path.exists():return ImageFont.truetype(str(path),size*SS,index=1 if heavy else 0)
    names=list(Path('/System/Library/AssetsV2/com_apple_MobileAsset_Font7').glob('*/AssetData/PingFang.ttc'))
    if names:return ImageFont.truetype(str(names[0]),size*SS,index=11 if heavy else 7)
    for name in ['/System/Library/Fonts/Hiragino Sans GB.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']:
        if Path(name).exists():return ImageFont.truetype(name,size*SS,index=0)
    raise FileNotFoundError('Install PingFang SC, Hiragino Sans GB or Noto Sans CJK')

def xy(p):
    return tuple(round(a*SS) for a in p)

def text(x,y,s,size=30,fill=INK,align='l',bold=False,num=False):
    pen.text(xy((x,y)),s,font=font(size,bold,num),fill=fill,anchor=align+'m')

def line(x,y,u,v,fill=PALE,width=1.4):
    pen.line([xy((x,y)),xy((u,v))],fill=fill,width=round(width*SS))

def dotted(x,y,u,v,width=1.2,fill=PALE,size=13):
    steps=math.ceil(math.hypot(u-x,v-y)/size)
    for i in range(steps):
        a=i/steps
        b=(i+.48)/steps
        line(x+(u-x)*a,y+(v-y)*a,x+(u-x)*b,y+(v-y)*b,fill,width)

def circle(x,y,r,fill,outline=None,width=1):
    pen.ellipse([xy((x-r,y-r)),xy((x+r,y+r))],fill=fill,outline=outline,width=round(width*SS))

def dot(x,y,r=9):
    circle(x,y,r+2,PAPER,INK,1.1)
    circle(x,y,r-1,ORANGE)
    circle(x,y,r*.32,PAPER)

def place(part,basis,scale,cx,cy,**kw):
    picture,corner=render(part,basis,scale,**kw)
    image.paste(picture,tuple(xy((cx,cy))+corner),picture)
    def proj(p):
        if isinstance(p,str):p=joints[p]
        x,y,z=basis@p
        return np.array([cx+x*scale,cy-y*scale])
    return proj

def chain(project,sequence):
    for width,col in [(5.6,'#f7efde'),(2.5,'#bb5326')]:
        for a,b in zip(sequence,sequence[1:]):
            line(*project(a),*project(b),col,width)

def annotate(project,side):
    all_nodes=[]
    for s in (side if side else 'RL'):
        arm=['BoneArm'+s,'BoneForeArm'+s,'BoneHand'+s]
        leg=['BoneLeg'+s,'BoneCalf'+s,'BoneFoot'+s]
        chain(project,arm)
        chain(project,leg)
        all_nodes+=arm+leg
    if not side:
        chain(project,['BoneArmR','BoneShoulderR','BoneArmL'])
        chain(project,['BoneLegR','BoneHipR','BoneWaist','BoneHipL','BoneLegL'])
        chain(project,['BoneShoulderR','BoneSpine02','BoneSpine01','Root','BoneWaist'])
        all_nodes+=['BoneSpine02','BoneWaist']
    else:
        # The elbow nearly coincides with the upper spine in profile.
        # Keep the torso chain in the frontal drawing only.
        all_nodes+=['BoneHead']
    for name in all_nodes:
        dot(*project(name),r=8 if 'Head' not in name else 10)

def brace(x1,x2,y,label,fill=BLUE):
    line(x1,y,x2,y,fill,1.8)
    line(x1,y-7,x1,y+7,fill,2)
    line(x2,y-7,x2,y+7,fill,2)
    for x,s in [(x1,1),(x2,-1)]:
        pen.polygon([xy((x,y)),xy((x+s*12,y-4)),xy((x+s*12,y+4))],fill=fill)
    text((x1+x2)/2,y+33,label,26,fill,'m',True)

def display_item(part,kind,scale,cx,cy):
    points=part[0][np.unique(part[2])]
    if kind=='gun':
        # Align the detached gun to its bore for an elevation drawing.
        vertical,secondary,axis=np.linalg.eigh(np.cov(points.T))[1].T
        if (joints['Ref_Weapon']-points.mean(0))@axis<0:axis=-axis
        if secondary[1]<0:secondary=-secondary
        basis=np.array([axis,secondary,np.cross(axis,secondary)])
    else:
        # Plane of the broad face, with its tallest axis upright.
        outward,across,up=np.linalg.eigh(np.cov(points.T))[1].T
        if up[1]<0:up=-up
        if outward[0]<0:outward=-outward
        basis=np.array([np.cross(up,outward),up,outward])
    projected=points@basis.T
    x,y,z=(projected.min(axis=0)+projected.max(axis=0))/2
    place(part,basis,scale,cx-x*scale,cy+y*scale,wire=.27)


def draw():
    global image,pen,joints
    parts,joints=read_glb(SOURCE)
    body=parts['body']
    p,n,f,labels=body
    used=p[np.unique(f)]
    floor=float(used[:,1].min())
    top=float(used[:,1].max())
    height=top-floor
    scale=949/height
    base=1264+scale*floor
    back_y=lambda ratio:1264-ratio*949
    hd=p[np.unique(f[labels==1])]
    image=Image.new('RGB',(W*SS,H*SS),PAPER)
    pen=ImageDraw.Draw(image)
    # Top register
    text(92,82,'机枪兵',66,INK,bold=True)
    line(333,46,333,111,'#9fadb1',2)
    text(377,81,'原模型 · 绑定姿势结构底图',55,INK,bold=True)
    text(95,159,'正交投影，保留肩甲与背包。枪、盾拆出单列，未施加待机动作。',30,SILVER)
    text(3108,75,'SC2    /    MARINE    /    3.1.4',29,BLUE,'r',True,True)
    for xx,col,label in [(2070,'#326fae','上臂肩甲'),(2332,'#dda239','头盔'),(2538,ORANGE,'关节轴心'),(2782,'#8c9ba9','胸背及下肢')]:
        if col==ORANGE:dot(xx,156,10)
        else:pen.rectangle((xy((xx-12,145)),xy((xx+12,168))),fill=col)
        text(xx+26,157,label,27,INK)
    line(91,212,3109,212,INK,2.6)
    centers=[590,1250,1842,2521]
    for x,title in zip(centers,['正面','角色右侧','角色左侧','背面']):
        text(x,259,title,35,INK,'m',True)
        dotted(x,304,x,1279,1.4,'#b4c3c8',15)
    text(106,264,'H %',26,SILVER,'l',True,True)
    for percent in range(0,101,2):
        y=back_y(percent/100)
        tick=percent%10==0
        if tick:
            text(149,y,str(percent),23,SILVER,'r',False,True)
            dotted(183,y,2888,y,1.1,'#c5ced0',16)
        line(165 if tick else 176,y,191,y,SILVER if tick else '#a8b8bc',1.75)
    line(191,315,191,1264,SILVER,1.5)
    line(193,1264,3109,1264,INK,2)
    front=place(body,FRONT,scale,centers[0],base,wire=.30)
    right=place(body,RIGHT,scale,centers[1],base,overlay_head=True,wire=.26)
    left=place(body,LEFT,scale,centers[2],base,wire=.46)
    rear=place(body,BACK,scale,centers[3],base,wire=.42)
    annotate(front,None)
    annotate(right,'R')
    # Label the right limb. The hip articulation is at the thigh origin
    # BoneLegR, distinct from the short inner linkage BoneHipR.
    for node,label in [('BoneArmR','上臂轴'),('BoneForeArmR','肘轴'),
                       ('BoneHandR','腕轴'),('BoneLegR','大腿轴'),
                       ('BoneCalfR','膝轴'),('BoneFootR','踝轴')]:
        x,y=rear(node)
        line(x,y,2902,y,PAPER,4.8)
        line(x,y,2902,y,ORANGE,1.7)
        dot(x,y,7)
        ratio=(joints[node][1]-floor)/height*100
        text(2920,y,label,26,INK,'l',True)
        text(3106,y,f'{ratio:.1f}',25,SILVER,'r',False,True)
    text(3107,336,'右侧轴高  /  % H',24,SILVER,'r')
    text(590,1315,'右手在画面左侧',25,SILVER,'m')
    text(1250,1315,'金线补出肩后头盔轮廓',25,SILVER,'m')
    text(1842,1315,'保留可见三角面',25,SILVER,'m')
    text(2521,1315,'背架与胸甲同随上脊柱',25,SILVER,'m')
    line(91,1371,3109,1371,'#96a8ae',1.8)
    # Lower register: plan at the same scale, front detail and detached gear.
    text(95,1430,'顶视',34,INK,'l',True)
    text(214,1430,'与四立面等尺',26,SILVER)
    cx,cy=550,1740
    dotted(145,cy,950,cy,1.4)
    dotted(cx,1468,cx,1997,1.4)
    plan=place(body,TOP,scale,cx,cy,wire=.36)
    for node in ['BoneArmR','BoneArmL','BoneHead']:
        dot(*plan(node),r=8.5)
    x=138
    line(x,1720,x,1820,BLUE,2.3)
    pen.polygon([xy((x,1835)),xy((x-8,1814)),xy((x+8,1814))],fill=BLUE)
    text(x,1871,'前',25,BLUE,'m',True)
    text(549,2026,'头轴比上臂轴前置约 '+f"{(joints['BoneHead'][2]-joints['BoneArmR'][2])/height*100:.1f}% H",26,INK,'m')
    line(990,1410,990,2049,'#c0cbce',1.4)
    text(1048,1430,'头肩局部',34,INK,'l',True)
    text(1280,1430,'正面放大 1.5 倍',26,SILVER)
    x=1595
    zoom=1.5*scale
    proj=place(body,FRONT,zoom,x,1518+top*zoom,crop=.61,wire=.37)
    pa=proj('BoneArmR');pb=proj('BoneArmL');ph=proj('BoneHead')
    for p0 in (pa,pb):
        line(*p0,p0[0],1986,PAPER,4)
        line(*p0,p0[0],1986,BLUE,1.9)
        dot(*p0,10)
    dot(*ph,10)
    line(ph[0],ph[1]-11,ph[0],ph[1]-68,ORANGE,1.8)
    text(ph[0],ph[1]-84,'头轴',24,INK,'m',True)
    brace(pa[0],pb[0],1988,f'左右上臂轴横距   {(joints["BoneArmL"][0]-joints["BoneArmR"][0])/height*100:.1f}% H')
    line(2200,1410,2200,2049,'#c0cbce',1.4)
    text(2255,1430,'独立装备',34,INK,'l',True)
    text(2483,1430,'另行转向，缩至 0.6 倍',26,SILVER)
    display_item(parts['gun'],'gun',scale*.60,2517,1700)
    display_item(parts['shield'],'shield',scale*.60,2943,1700)
    for xx,title,detail in [(2517,'步枪','右手骨'),(2943,'护盾','左肩链')]:
        text(xx,1974,title,28,INK,'m',True)
        count=len(parts['gun' if title=='步枪' else 'shield'][2])
        text(xx,2020,f'{count} 面  /  {detail}',25,SILVER,'m')
    line(91,2083,3109,2083,INK,2.4)
    text(93,2136,f'卸下枪盾后本体共 {len(f)} 个三角面。H 为脚底至装甲最高点的高度，关节位置由逆绑定矩阵还原。',27,INK)
    text(3108,2136,'本地结构参考     /     Marine.glb     /     PLACEHOLDER_SC2',24,SILVER,'r')
    image.resize((W,H),Image.Resampling.LANCZOS).save(DEST,dpi=(220,220))
    print(DEST)

if __name__=='__main__':
    draw()
