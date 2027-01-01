"""PLACEHOLDER_SC2. Read local terrain, cliff skins and variant meshes."""
import functools
import math
import re
import struct
import zlib
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np


def compressed_layers(art, paths, write):
    """Retain DDS blocks, including sub-4x4 mip levels. Group array slices by LOD."""
    info = None
    mips = []
    for path in paths:
        dds = art.locate(path).read_bytes()
        h, w = struct.unpack_from('<II', dds, 12)
        levels = struct.unpack_from('<I', dds, 28)[0]
        fmt = dds[84:88].decode('ascii')
        if dds[:4] != b'DDS ' or fmt not in ('DXT1','DXT5') or (w,h,levels) not in ((1024,1024,11),(2048,2048,12)):
            raise ValueError(f'Unexpected SC2 surface format {path}')
        shape = (w,h,levels,fmt)
        if info is None:
            info = shape
            mips = [bytearray() for _ in range(levels)]
        elif shape != info:
            raise ValueError('Incompatible DDS slices')
        offset = 128
        for i in range(levels):
            length = max(1, (w+3)//4)*max(1, (h+3)//4)*(8 if fmt=='DXT1' else 16)
            chunk = dds[offset:offset+length]
            if len(chunk) != length:
                raise ValueError(f'Truncated mipmap {path} level {i}')
            mips[i].extend(chunk)
            offset += length
            w, h = max(1, w//2), max(1, h//2)
    width, height, count, codec = info
    return dict(width=width, height=height, levels=count, codec=codec, paths=paths,
                span=write(zlib.compress(b''.join(mips), 5)))


def palette(art, write):
    z = art.s['z']
    tiles = sorted(z.find('textureList'), key=lambda el: int(el.get('i')))
    if len(tiles)==64 and not any(t.get('name') for t in tiles[8:]):
        tiles=tiles[:8]
    ids = [t.get('name') for t in tiles]
    if [int(t.get('i')) for t in tiles] != list(range(8)) or ids != art.s['textures']:
        raise ValueError('TTosh02 mask slot order changed')
    mats = [art.catalog['tiles'][key] for key in ids]
    # Each texel is eight 4-bit weights, not one terrain id per cell.
    mask = art.s['mask']
    if mask.shape != (8, art.h*8, art.w*8) or np.any(mask.sum(0) != 15):
        raise ValueError('Invalid TTosh02 paint weights')
    planes = b''.join(np.moveaxis(mask[i:i+4],0,-1).tobytes() for i in (0,4))
    light = getattr(art,'light',None)
    if light is None:
        root = ET.parse(art.ref/'sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/lightdata.xml')
        light = root.find('CLight[@id="BelShir"]/ToDInfoArray[@index="0"]')
    preset=light
    # Use only the authored noon direction. The stage still owns the sky,
    # color, exposure, weather, moon and animation of the daylight arc.
    lamp=preset.find('DirectionalLight[@index="Key"]')
    def direction_of(key):
        if key is None:return None
        node=key.find('Direction')
        return key.get('Direction') or (node.get('value') if node is not None else None)
    direction=direction_of(lamp)
    if not direction:
        # A campaign can override the light colour only. Inherit the
        # authored direction from the named base preset, never from another map.
        base=art.spec.get('lightParent')
        if base not in ('liberty','swarm','void'):
            raise ValueError('Missing light direction and explicit parent mod')
        data=ET.parse(art.ref/'sc2-placeholder/raw/mods'/(base+'.sc2mod')/'base.sc2data/gamedata/lightdata.xml')
        parent=data.find(f'CLight[@id="{art.spec["light"]}"]/ToDInfoArray[@index="0"]/DirectionalLight[@index="Key"]')
        direction=direction_of(parent)
        if not direction:raise ValueError('Incomplete parent light direction')
    dx,dy,dz = map(float,direction.split(','))
    def param(key):
        return float(preset.find(f'Param[@index="{key}"]').get('value'))
    return dict(tiles=ids, noonSun=[-dx,-dz,dy], uv=list(map(float,z.get('uvtiling').split())),
                mask=write(zlib.compress(planes)), exponent=param('TerrainSpecularExp'),
                specMult=param('TerrainHDRSpecular'),
                color=compressed_layers(art,[v['Texture']['path'] for v in mats],write),
                normal=compressed_layers(art,[v['Normalmap']['path'] for v in mats],write))


def skins(art, write, read_layer):
    # The shape may carry an unrelated preview skin. Resolve the material
    # through the map's cliffSetList, independently of the geometry family.
    result = {}
    for i, key in enumerate(art.s['styles']):
        src = art.catalog['cliffs'][key]
        model = art.mesh.m3.loadModel(str(art.locate(src['src'])), False)
        mat = model.standardMaterials[0]
        layers = {}
        files = {}
        for name in ('diffuse','alphaMask','specular','normal','emissive'):
            obj = art.mesh.conv.layer_first(mat,name+'Layer')
            if name=='emissive' and not obj:continue
            if not obj:raise ValueError(f'Missing {name} for {key}')
            def get_map(path, is_normal):
                if path not in files:
                    files[path] = name
                return files[path]
            layers[name] = read_layer(name, obj, {}, get_map)
        if layers['alphaMask']['channel'] != 2 or mat.blendMode not in (0,1) or mat.specType not in (0,1):
            raise ValueError('Unexpected cliff blend mode '+key)
        result[i+8] = dict(blend=mat.blendMode,specType=mat.specType,emisMult=mat.emisMult,name=key, family=src['group'], source=src['src'], layers=layers,
                           exponent=mat.specularity, specMult=mat.specMult, flags=mat.flags,
                           maps={tag:compressed_layers(art,[path],write) for path,tag in files.items()})
    return result


def ramp_colors(art):
    data = art.read('t3vertcol') if hasattr(art,'read') else (art.data/'t3vertcol').read_bytes()
    offset = 32
    colors = {}
    while offset < len(data):
        _, kind, x, y, xx, yy, _, _, n = struct.unpack_from('<IIffffIII', data, offset)
        if kind == 4:
            colors[((x+xx)/2, (y+yy)/2)] = np.frombuffer(data, 'u1', n, offset+36)
        offset += 36+n
    return colors


def tier_heights(art):
    # The bottom tier can be a deep void. Read its drop relative to
    # the first ground tier from t3HeightMap, independent of the map's
    # absolute height datum and sculpted offsets. Elevated tiers keep
    # their canonical two-unit steps. Other importers supply custom caps.
    tiers=[0,8,10,12]
    if not hasattr(art,'s') or 'levels' not in art.s or not hasattr(art,'ground'):return tiers
    levels=art.s['levels']
    if not np.any(levels==0) or not np.any(levels==1):return tiers
    elevation=art.ground-art.offset
    if elevation.shape!=levels.shape:raise ValueError('Tier and height lattice mismatch')
    delta=float(np.median(elevation[levels==1])-np.median(elevation[levels==0]))
    if delta>0 and abs(delta-round(delta))<.05:
        tiers[0]=tiers[1]-round(delta)
    return tiers


def cliff_meshes(art, describe, groups):
    levels = tier_heights(art)
    refs = art.s['refs']
    paths = {ref:{Path(p).stem[len(ref)+1:]:p for p,_ in art.modelindex['modules'][ref]} for ref in refs}
    @functools.lru_cache(None)
    def shape(path):
        model = art.mesh.m3.loadModel(str(art.locate(path)), False)
        raw, offsets = describe(model)
        div = model.divisions[0]
        parts = []
        for batch, (_, p,n,uv,idx) in zip(div.objects, art.geometry(path), strict=True):
            r = div.regions[batch.regionIndex]
            v = raw[r.firstVertexIndex:r.firstVertexIndex+len(p)]
            off = offsets['tangent']
            tangents = v[:,off:off+3].astype('f')/127.5-1
            sign = np.where(v[:,offsets['sign']] < 128, 1., -1.)
            alpha = v[:,offsets['color']+3] if 'color' in offsets else None
            parts.append((p,n,uv,idx,tangents,sign,alpha))
        return parts

    def color_binding(cid,pieces,colors,kind):
        # A shared cliff mesh may be from a different art revision than
        # the per-vertex colour record. Never trim or pad that record.
        # Resample the map's continuous t3VertCol field on the actual mesh.
        n=sum(len(p) for code,turn,pos in pieces for p,*_ in shape(paths[refs[cid]][code]))
        if n==len(colors):return colors
        if not hasattr(art,'colorAudit') or not len(colors) or n<=0:
            raise ValueError(f'Unmatched {kind} vertex colours at {pieces[0][2]}')
        points=np.concatenate([p@art.rotation(turn)+pos for code,turn,pos in pieces
            for p,*_ in shape(paths[refs[cid]][code])])
        samples=art.sample(art.ao,*points[:,:2].T)
        if len(samples)!=n or not np.isfinite(samples).all():raise ValueError('Invalid ground AO')
        art.colorAudit.append(dict(kind=kind,family=refs[cid],at=list(map(float,pieces[0][2])),
          shapes=[s[0] for s in pieces],stored=len(colors),vertices=n,method='terrain AO at mesh XY',
          constant=bool(np.ptp(samples)==0)))
        return np.rint(samples*255).astype('u1')

    def stamp(cid, code, angle, pos, colors):
        rotation = art.rotation(angle)
        start = 0
        for p,n,uv,idx,tan,sign,alpha in shape(paths[refs[cid]][code]):
            xyz = p@rotation+pos
            x, y = xyz[:,:2].T
            xyz[:,2] += art.sample(art.offset,x,y)-.008
            # Differentiate the same height correction for normal and tangent.
            slope = np.column_stack([art.sample(art.slope[i],x,y) for i in (1,0)])
            normal = n@rotation
            normal[:,:2] -= slope*normal[:,2:3]
            normal = art.norm(normal)
            t = tan@rotation
            t[:,2] += np.sum(t[:,:2]*slope,axis=1)
            t -= normal*np.sum(normal*t,axis=1,keepdims=True)
            collapsed = np.linalg.norm(t,axis=1)<.02
            if collapsed.any():
                axis = np.where(abs(normal[collapsed,:1])<.9,[1.,0.,0.],[0.,1.,0.])
                t[collapsed] = np.cross(normal[collapsed],axis)
            t = art.norm(t)
            tangent = np.column_stack([t[:,0], t[:,2], -t[:,1], sign])
            ao = colors[start:start+len(p)]
            if len(ao)!=len(p):
                raise ValueError('Missing cliff vertex values')
            groups[8+cid].append((xyz,normal,uv,tangent,idx,ao,np.full(len(p),255,'u1') if alpha is None else alpha))
            start += len(p)
        return start

    for j,i in zip(*np.where((art.s['flags']>=0)&((art.s['flags']&1)!=0))):
        corners = art.s['corner'][j,i]
        order = art.rotations(''.join('abcd'[v] for v in corners))
        code = min(order)
        variant = int(art.s['var'][j,i])
        ao = np.rint(art.wallAO[j,i]*255).astype('u1')
        cid=int(art.s['skin'][j,i])
        piece=(f'{code}_{variant:02}',order.index(code)*math.pi/2,[2*i+1,2*j+1,levels[corners.min()]])
        ao=color_binding(cid,[piece],ao,'cliff')
        count=stamp(cid,*piece,ao)
        if count!=len(ao):
            raise ValueError(f'Cliff variant does not match vertex records at {i},{j}')

    def vector(text,key):
        return [float(a) for a in re.search(key+r'=?\(([^)]+)\)',text).group(1).split(',')]
    colors = ramp_colors(art)
    for ramp in art.s['z'].find('rampList'):
        lo, cid = int(ramp.get('lo')), int(ramp.get('cid'))
        center=tuple(vector(ramp.get('mid'),'c'))
        pieces=[]
        # Type 4 vertex colors are stored left shoulder first, then right.
        for left, side in [(1,'leftLo'),(0,'rightLo')]:
            desc = ramp.get(side)
            axis = vector(desc, 'r')
            if int(ramp.get('dir'))<4:
                # Orthogonal shoulders are 4 x 2 strips. The right mesh
                # rises along local +X, the left one along local +Y.
                angle=math.atan2(axis[1],axis[0])+(1-left)*math.pi/2
                code=(('bcrq','bqrc') if lo==1 else ('cdsr','crsd'))[left]
            else:
                angle=math.atan2(axis[1],axis[0])-left*math.pi/2
                code=(('qbrq','bqqr') if lo==1 else ('rcsr','crrs'))[left]
            var=int(ramp.get(side+'Var','0'))
            pieces.append((f'{code}_{var:02}',angle,[*vector(desc,'c'),levels[lo]]))
        # The editor stores the centre of the transformed shoulder bounds
        # for offset meshes. Keep the original matching tolerance.
        matches=[k for k in colors if math.dist(k,center)<.01]
        if not matches:
            pts=np.concatenate([p@art.rotation(angle)+pos for code,angle,pos in pieces
                                for p,*_ in shape(paths[refs[cid]][code])])[:,:2]
            mid=(pts.min(0)+pts.max(0))/2
            matches=[k for k in colors if math.dist(k,mid)<.01 and len(colors[k])==len(pts)]
        if len(matches)!=1:raise ValueError(f'Missing or ambiguous ramp AO at {center}')
        ao=color_binding(cid,pieces,colors.pop(matches[0]),"ramp")
        start=0
        for code,angle,pos in pieces:
            start+=stamp(cid,code,angle,pos,ao[start:])
        if start!=len(ao):
            raise ValueError('Shoulder geometry does not match ramp vertex colors')
    if colors:
        raise ValueError('Unused ramp vertex data')
