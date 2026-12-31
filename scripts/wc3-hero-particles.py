"""PLACEHOLDER_WC3. Compile the local hero particle emitters for the field.

Classic PRE2/PREM and RIBB are numeric tracks. Sample their actual keyframes,
squirt events, node chains and pivots offline. A Reforged CORN can also supply
a visible rune, decal or glow. Only read file names from its opaque PKB.
"""
import base64
from collections import Counter
from io import BytesIO
import json
import math
from pathlib import Path
import re
import runpy
import struct
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.work/wc3'
OUT = CACHE / 'hero-particles'
SOURCES = CACHE / 'hero-art/sources.json'
birth = runpy.run_path(str(ROOT/'scripts/wc3-birth.py'))
fx = runpy.run_path(str(ROOT/'scripts/wc3-birth-fx.py'))
mdx = birth['models']['mdx']
records = birth['records']
SCALE = .375
SKIP = {'impalemisstarget', 'impalehittarget', 'locust'}
PHASES = ('birth', 'stand', 'death')


def files(paths):
    missing = [p for p in set(paths) if p and not (OUT/'source'/p).is_file()]
    if missing:
        fx['extract'](OUT/'source', missing)
    for p in missing:
        if not (OUT/'source'/p).is_file():
            raise FileNotFoundError(p)


def roundf(v):
    return round(float(v), 4)


def quaternion(v):
    return v/np.maximum(1e-10, np.linalg.norm(v, axis=-1, keepdims=True))


def slerp(a, b, t):
    dot = np.sum(a*b, axis=-1, keepdims=True)
    b = np.where(dot < 0, -b, b)
    angle = np.arccos(np.clip(np.abs(dot), 0, .9999999))
    return quaternion(np.sin((1-t)*angle)*a + np.sin(t*angle)*b)


def rotate(q, v):
    t = np.cross(q[:, :3], v)*2
    return v + q[:, 3:] * t + np.cross(q[:, :3], t)


def mul(a, b):
    xyz = np.cross(a[:, :3], b[:, :3]) + a[:, 3:]*b[:, :3] + b[:, 3:]*a[:, :3]
    w = a[:, 3]*b[:, 3]-np.sum(a[:, :3]*b[:, :3], axis=1)
    return np.column_stack((xyz, w))


def track(blob, pos, width):
    count, mode, gid = struct.unpack_from('<IIi', blob, pos+4)
    stride = 1 + width*(3 if mode > 1 else 1)
    data = np.frombuffer(blob, dtype='<f4', count=count*stride, offset=pos+16).reshape(count, stride)
    return mode, gid, data[:, 0].view('<i4'), data[:, 1:].astype(float)


class Rig:
    def __init__(self, path):
        self.path = path
        self.hd = '_hd.w3mod:' in path
        data = (OUT/'source'/path).read_bytes()
        self.raw = birth['chunks'](data)
        self.model = mdx.parse_mdx(data)
        self.globals = np.frombuffer(self.raw.get(b'GLBS', b''), dtype='<u4')
        self.nodes = {}
        for tag in (b'BONE', b'HELP', b'ATCH', b'PRE2', b'RIBB', b'PREM', b'CORN'):
            blob = self.raw.get(tag, b'')
            pos = 0
            while pos < len(blob):
                inner = pos if tag in (b'BONE', b'HELP') else pos+4
                node, end = mdx.parse_mdx_node(blob, inner)
                if end <= pos:
                    raise ValueError(path)
                self.nodes[node['objectId']] = (node, {
                    key: track(blob, blob.index(key.encode(), inner+96, end), 4 if key=='KGRT' else 3)
                    for key in node['tracks']})
                pos += struct.unpack_from('<I', blob, pos)[0] + (8 if tag == b'BONE' else 0)
        self.clips = {}
        seqs = self.model['sequences']
        for field in PHASES:
            clip = next((s for s in seqs if s['name'].lower() in (field, field+' 1', field+' first')), None)
            if not clip:
                clip = next((s for s in seqs if s['name'].lower().startswith(field)), None)
            if clip:
                self.clips[field] = clip
        if not self.clips and seqs:
            self.clips['birth'] = seqs[0]

    def evaluate(self, clip, times, curve, default):
        width = len(default)
        start, end = clip['startMs'], clip['endMs']
        if curve is not None:
            mode, gid, t, values = curve
            if 0 <= gid < len(self.globals) and self.globals[gid]:
                ms = times % self.globals[gid]
            else:
                ms = times + start
                mask = (t >= start) & (t <= end)
                t, values = t[mask], values[mask]
            if len(t):
                j = np.searchsorted(t, ms, side='right').clip(1, len(t)-1)
                if mode == 0 or len(t) == 1:
                    i = (np.searchsorted(t, ms, side='right')-1).clip(0, len(t)-1)
                    return values[i, :width]
                f = ((ms-t[j-1])/np.maximum(1, t[j]-t[j-1])).clip(0, 1)[:, None]
                g = 1-f
                a, b = values[j-1, :width], values[j, :width]
                if mode == 1:
                    return slerp(a, b, f) if width == 4 else a*g+b*f
                out_tan, in_tan = values[j-1, 2*width:], values[j, width:2*width]
                if width == 4:
                    return slerp(slerp(a, b, f), slerp(out_tan, in_tan, f), 2*f*g)
                if mode == 2:
                    return (1+2*f)*g*g*a + f*g*g*out_tan - f*f*g*in_tan + (1+2*g)*f*f*b
                return g**3*a + 3*g*g*f*out_tan + 3*g*f*f*in_tan + f**3*b
        return np.broadcast_to(default, (len(times), width)).astype(float)

    def scalar(self, clip, times, record, tag, default):
        p = record.find(tag)
        return self.evaluate(clip, times, track(record, p, 1) if p >= 0 else None, [default])[:, 0]

    def pose(self, clip, times, oid):
        pivots = self.model['pivots']
        chain = []
        while oid in self.nodes:
            if oid in chain:
                raise ValueError('Cyclic node '+self.path)
            chain.append(oid)
            oid = self.nodes[oid][0]['parentId']
        n = len(times)
        pos = np.zeros((n, 3))
        previous = np.zeros(3)
        rot = np.tile([0., 0., 0., 1.], (n, 1))
        scale = np.ones((n, 3))
        for oid in reversed(chain):
            node, channels = self.nodes[oid]
            pivot = pivots[oid] if 0 <= oid < len(pivots) else np.zeros(3)
            off = self.evaluate(clip, times, channels.get('KGTR'), [0, 0, 0])
            delta = (pivot-previous+off)*scale
            pos = pos+rotate(rot, delta)
            r = self.evaluate(clip, times, channels.get('KGRT'), [0, 0, 0, 1])
            s = self.evaluate(clip, times, channels.get('KGSC'), [1, 1, 1])
            rot = quaternion(r if node['flags'] & 2 else mul(rot, r))
            scale = s if node['flags'] & 4 else scale*s
            previous = pivot
        return pos[:, [1, 2, 0]]*SCALE, rot[:, [1, 2, 0, 3]], scale[:, [1, 2, 0]]


def births(rig, clip, raw, default, squirt, prem):
    duration = clip['endMs']-clip['startMs']
    times = np.arange(max(1, duration))
    visible = rig.scalar(clip, times, raw, b'KPEV' if prem else b'KP2V', 1) > .001
    tag = b'KPEE' if prem else b'KP2E'
    rate = rig.scalar(clip, times, raw, tag, default).clip(0, 5000)
    if squirt:
        if tag in raw:
            _, _, t, v = track(raw, raw.index(tag), 1)
            t = t-clip['startMs']
            mask = (t >= 0) & (t < duration) & (v[:, 0] > 0)
            t, v = t[mask], v[mask, 0]
            mask = visible[t]
            return t[mask], np.ceil(v[mask]).astype(int)
        starts = np.flatnonzero(visible & ~np.r_[False, visible[:-1]])
        return starts, np.full(len(starts), int(math.ceil(default)))
    # Integrate rate in source milliseconds. Filtering by visibility avoids
    # pre-rolling particles while an emitter waits for a model animation.
    total = np.cumsum(rate*visible/1000)
    counts = np.diff(np.r_[0, np.floor(total+1e-6)]).astype(int)
    at = np.flatnonzero(counts)
    if not len(at) and total[-1] > .01:
        at = np.flatnonzero(rate*visible)[:1]
        counts[at] = 1
    return at, counts[at]


def frames(rig, clip, node, raw, data, squirt, prem):
    ms, amounts = births(rig, clip, raw, data['rate'], squirt, prem)
    if not len(ms):
        return []
    pos, rot, scale = rig.pose(clip, ms, node['objectId'])
    speed = rig.scalar(clip, ms, raw, b'KPES' if prem else b'KP2S', data['speed'])*SCALE
    latitude = rig.scalar(clip, ms, raw, b'KPLT' if prem else b'KP2L', data['latitude'])
    angle = latitude if prem else np.deg2rad(latitude)
    width = rig.scalar(clip, ms, raw, b'KP2W', data['width'])*SCALE
    length = rig.scalar(clip, ms, raw, b'KP2N', data['length'])*SCALE
    values = np.column_stack((ms, amounts, pos, rot, scale, speed, angle, width, length))
    return [[int(row[0]), int(row[1]), *map(roundf, row[2:])] for row in values if row[1]>0]


def pre2(rig, raw, resolver, prem=False):
    node, x = mdx.parse_mdx_node(raw, 4)
    if prem:
        # LightningBoltMissile's SuperSpray emits Lightning2.MDL. Draw its
        # primary native texture at the animated spray positions.
        rate, gravity, longitude, latitude = struct.unpack_from('<4f', raw, x)
        life, speed = struct.unpack_from('<2f', raw, x+276)
        model = raw[x+16:x+276].split(b'\0')[0].decode().replace('\\','/').lower().replace('.mdl','.mdx')
        path = resolver.by_lower['war3.w3mod:'+model]
        files([path])
        texture = mdx.parse_mdx((OUT/'source'/path).read_bytes())['textures'][0]['path']
        variance = width = length = 0
        rows = cols = 1
        mode, tail, split, tail_sec, squirt = 1, 1, .5, .038, False
        colors = [1.]*9
        alpha, sizes, uv = [1, .86, 0], [5., 6., 1.], [0,0,1]*4
    else:
        speed, variance, latitude, gravity, life, rate, width, length = struct.unpack_from('<8f', raw, x)
        mode, rows, cols, tail, tail_sec, split = struct.unpack_from('<4I2f', raw, x+32)
        colors = struct.unpack_from('<9f', raw, x+56)
        alpha = [roundf(a/255) for a in raw[x+92:x+95]]
        sizes = [roundf(a*SCALE) for a in struct.unpack_from('<3f', raw, x+95)]
        uv = struct.unpack_from('<12I', raw, x+107)
        tid, squirt = struct.unpack_from('<iI', raw, x+155)
        texture = rig.model['textures'][tid]['path']
    info = dict(rate=rate, speed=speed, latitude=latitude, width=width, length=length)
    events = {k:frames(rig, c, node, raw, info, squirt, prem) for k,c in rig.clips.items()}
    if not any(events.values()) or life <= 0:
        return None
    return dict(name=node['name'], source='PREM' if prem else 'PRE2',
                tex=resolver.resolve_texture_casc(texture,rig.hd), mode=mode, flags=node['flags'],
                life=roundf(life), variance=roundf(variance), gravity=roundf(gravity*SCALE),
                rows=rows, cols=cols, tail=tail, tailSec=roundf(tail_sec), split=roundf(split),
                rgb=list(map(roundf, colors)), alpha=alpha, sizes=sizes, uv=uv,
                events={k:v for k,v in events.items() if v})


def ribbon(rig, raw, resolver):
    node, x = mdx.parse_mdx_node(raw, 4)
    above, below, opacity, r, g, b, life, slot, rate, rows, cols, mid, gravity = struct.unpack_from('<7f5If',raw,x)
    mat = rig.model['materials'][mid]['layers'][0]
    texture = rig.model['textures'][mat['textureId']]['path']
    events = {}
    for key, clip in rig.clips.items():
        times = np.arange(0, clip['endMs']-clip['startMs']+1, 1000/max(1, rate))
        ms = times[rig.scalar(clip, times, raw, b'KRVS', 1) > .001]
        if not len(ms):
            continue
        pos, rot, scale = rig.pose(clip, ms, node['objectId'])
        up = rotate(rot, np.column_stack((np.zeros(len(ms)),scale[:,1],np.zeros(len(ms))))) * SCALE
        a = pos + up*rig.scalar(clip, ms, raw, b'KRHA', above)[:,None]
        z = pos - up*rig.scalar(clip, ms, raw, b'KRHB', below)[:,None]
        e = np.column_stack((ms, a, z))
        events[key] = [[roundf(v) for v in row] for row in e]
    if not events:
        return None
    return dict(name=node['name'],source='RIBB',tex=resolver.resolve_texture_casc(texture,rig.hd),
                mode=mat['filterMode'], rgb=list(map(roundf,(r,g,b))), alpha=roundf(opacity),
                life=roundf(life), rate=rate, rows=rows, cols=cols, slot=slot, gravity=roundf(gravity*SCALE),
                events=events)

# Local art direction for named HD-only layers. The source exports the
# texture name and the CORN anchor. Neither radius nor tint is a PKB track.
# Each row: bitmap, projection, full width in world units, tint, strength.
ACCENTS = {
    # The Reforged missile has no GEOS. Its CORN references these four
    # images. The flare and short fire trail share a single flight clock.
    'searingarrowmissile':[
        ('flaresimple01_bw','arrowCore',20,0xffed99,1.25),
        ('flaresimple_bw','arrowGlow',34,0xff6416,.78),
        ('fb_whisp_bw_8x8','arrowFire',16,0xff871b,.76),
        ('waveringsoft_bw','arrowHit',33,0xffb249,.85),
    ],
    'manaburntarget':[('waveringsoft_bw','wave',73,0x7183ff,.65),('flaresimple01_bw','flash',43,0x6d45ff,.9)],
    'thornsaura':[('thornsaura_bw','floor',68,0x9ade4f,.75)],
    'generalauratarget':[('cleanwavesoft02_bw','floor',38,0xc1deff,.44)],
    'trueshotaura':[('rune_trushotaura_bw','floor',67,0xc184ff,.8),('rune_elvish_bw','floor',54,0x7aabff,.5)],
    'brilliance':[('rune_brilliance_bw','floor',73,0x639cff,.92)],
    'thunderclaptarget':[('shockwavewarp01soft_bw','floor',42,0x99c5ff,.65)],
    'resurrectcaster':[('rune_magic03_bw','floor',86,0xffcd63,.92),('softbeam_bw','beam',42,0xffda93,.65)],
    'devotionaura':[('rune_devotion_color','floor',68,0xffffff,.85),('rune_devotion01_color','floor',58,0xffffff,.65)],
    'boltimpact':[('elecsparks_bw_2x2','flash',53,0xb2eaff,1),('shockwavesoft_bw','wave',60,0x758fff,.65)],
    'howlcaster':[('energyringblur_bw','wave',117,0xe87357,.85),('softbeam_bw','beam',56,0xf68e52,.46)],
    'lightningboltmissile':[('flaresimple_bw','light',26,0x90cfff,.86)],
    'unholyaura':[('rune_unholyaura','floor',76,0xd6ffc9,.8),('rune_unholyaura_bw_2x2','floor',57,0x98ee6e,.56)],
    'vampiricaura':[('rune_vampiricaura','floor',79,0xf88396,.86)],
    'frostarmortarget':[('shockwave01_bw','floor',49,0x93d5ff,.76),('fb_whisp_bw_8x8','light',43,0x71d4ff,.5)],
    'darkritualtarget':[('cleanwavesoft01_bw','wave',85,0xa369fb,.74),('softbeam_bw','beam',44,0x804aff,.83)],
    'starfallcaster':[('starfall_rune_bw_2x2','floor',99,0x99baef,.75),('moon_bw','light',28,0xb5dbff,.82)],
    'blizzardtarget':[('iceimpact_bw','crack',68,0x84cdff,.8)],
    'frostnovatarget':[('iceimpact_bw','crack',112,0xa1d5ff,.8)],
    'massteleportcaster':[('rune_teleport01_bw','floor',94,0x87aeff,.72)],
    'massteleporttarget':[('rune_teleport02_bw','floor',77,0x87b3ff,.75)],
    'massteleportto':[('rune_teleport02_bw','floor',77,0x9bd4f8,.76)],
    'flamestriketarget':[('rune_flamestrike_bw','floor',136,0xf4b04d,.95)],
    'flamestrike':[('groundcrack01blur_bw','crack',146,0xff8029,.84)],
    'flamestrike1':[('groundcrack01blur_bw','crack',82,0xff9133,.64)],
    'flamestrike2':[('groundcrack01blur_bw','crack',82,0xff9133,.64)],
    'thunderclapcaster':[('groundcrackspell_color','crack',112,0xffffff,.7)],
    'holyboltspecialart':[('rune_magic04_bw','floor',56,0xffdd7b,.65)],
    'divineshieldtarget':[('rune_divineshield_bw','floor',54,0xffe590,.72)],
    'firelorddeathexplode':[('groundcrater','crack',90,0xe2b089,.8)],
    'doomdeath':[('groundcrack01blur_bw','crack',94,0xf07f36,.78)],
    'warstompcaster':[('groundcrackspell_color','crack',121,0xffdfa4,.7)],
    'voodooaura':[('rune_voodoo_bw','floor',86,0xf9985d,.86),('rune_troll_bw','floor',101,0xffcb5d,.71)],
    'infernalbirth':[('groundcrackspell_color','crack',147,0xaffa57,.81)],
    'healtarget':[('flaresimple_bw','flash',41,0xffdf8b,.68)],
    'stormboltmissile':[('elecsparks_bw_2x2','light',34,0xa2d6ff,.78)],
    'deathcoilmissile':[('flaresimple_bw','light',31,0x79e145,.64)],
    'tinkerrocketmissile':[('flaresimple_bw','light',17,0xff9d36,.48)],
}


def graph_path(raw):
    return fx['graph'](raw).replace('\\', '/')


def resources(path):
    if not (OUT/'source'/path).is_file():
        return {}
    binary = (OUT/'source'/path).read_bytes().lower()
    return {Path(t.decode()).name: 'textures/'+t.decode() for t in
            re.findall(rb'_hd.w3mod/textures/([a-z0-9_/.-]+)\.(?:tif|dds)', binary)}


def glow(key, rig, raw, resolver):
    names = resources(graph_path(raw))
    node, _ = mdx.parse_mdx_node(raw, 4)
    for stem, style, size, tint, strength in ACCENTS.get(key, []):
        if stem not in names:
            continue
        events = {}
        for phase, clip in rig.clips.items():
            length = clip['endMs']-clip['startMs']
            ms = np.unique(np.r_[np.arange(0, length, 33), length])
            vs = rig.scalar(clip, ms, raw, b'KPPV', 1)
            rate = rig.scalar(clip, ms, raw, b'KPPE', 1)
            if not np.any(vs*rate > 0):
                continue
            points, _, _ = rig.pose(clip, ms, node['objectId'])
            arr = np.column_stack((ms, points, vs*rate))
            keep = np.ones(len(arr), bool)
            keep[1:-1] = np.any(arr[1:-1,1:]!=arr[:-2,1:],axis=1) | np.any(arr[1:-1,1:]!=arr[2:,1:],axis=1)
            events[phase] = [[roundf(v) for v in row] for row in arr[keep]]
        if events:
            match = re.search(r'(\d)x(\d)',stem)
            cols, rows = (int(match[1]), int(match[2])) if match else (1, 1)
            yield dict(source='CORN', name=node['name'], tex=resolver.resolve_texture_casc(names[stem],True),
                       style=style, diameter=size, tint=tint, gain=strength, rows=rows, cols=cols, events=events)


def export_key(key, entry, resolver):
    rigs = [Rig(entry[t]) for t in ('hd','sd') if entry.get(t)]
    # Some one-shot spell models only call their primary clip Stand.
    # Reforged sometimes clears this flag. Keep both variants on the same
    # one-shot clock if the classic model explicitly marks non-looping.
    if any(set(r.clips)=={'stand'} and r.clips['stand']['nonLooping'] for r in rigs):
        for r in rigs:
            if set(r.clips)=={'stand'}:
                r.clips['birth']=r.clips.pop('stand')
    layers, hd = [], {}
    for tag in (b'PRE2', b'PREM', b'RIBB', b'CORN'):
        # A few HD models embed the classic emitters. Do not replay the same
        # layer twice merely because an SD geometry variant also exists.
        rig = next((s for s in rigs if s.raw.get(tag)), None)
        if not rig:
            continue
        clips = {n:max(1,c['endMs']-c['startMs']) for n,c in rig.clips.items()}
        for raw in records(rig.raw[tag]):
            if tag==b'CORN':
                hd.update(resources(graph_path(raw)))
                seq = list(glow(key, rig, raw, resolver))
            else:
                seq = [ribbon(rig, raw, resolver) if tag==b'RIBB' else pre2(rig, raw, resolver, tag==b'PREM')]
            for row in seq:
                if row:
                    row['clips'] = clips
                    layers.append(row)
    if key=='searingarrowmissile':
        # Retain the classic emitter's measured release and contact bursts.
        # Its looping ribbon otherwise draws another full-length track.
        if len([r for r in layers if r['source']=='CORN'])!=len(ACCENTS[key]):
            raise ValueError('Incomplete SearingArrowMissile texture references')
        layers=[r for r in layers if r['source']=='CORN' or 'death' in r['events']]
    impact = min((e[0] for row in layers if row['source']=='PRE2'
                  for e in row['events'].get('birth',[]) if e[1] > 3), default=0)
    for row in layers:
        if row.get('style')=='crack' and impact:
            # For example BlizzardTarget's two 35-particle bursts meet the
            # ground 767 ms into Birth. Leave the ice decal off until then.
            row['delay'] = impact/1000
        # Preserve 8x8 frame intervals. Only use HD flipbooks referenced by
        # this effect, never a flame or smoke sheet from an unrelated spell.
        if row['source']!='PRE2' or row['rows']!=8 or row['cols']!=8 or row['mode']!=1:
            continue
        source = Path(row['tex']).stem.lower()
        if 'cloud' not in source and 'smoke' not in source:
            continue
        for name in ('fb_smokeblur_bw_8x8','fb_smoke_bw_8x8','fb_whisp_bw_8x8'):
            if name in hd:
                row['original'] = source
                row['tex'] = resolver.resolve_texture_casc(hd[name],True)
                break
    return layers


def sprite(path, blend):
    im = Image.open(OUT/'source'/path).convert('RGBA')
    if blend=='modulate':
        # White is the neutral background of classic modulate layers. Convert
        # their attenuation into black coverage for the normal-alpha batch.
        raw = np.asarray(im, dtype=float)
        shadow = np.zeros(raw.shape, dtype='uint8')
        shadow[:,:,3] = 255-raw[:,:,:3].min(axis=2)
        return Image.fromarray(shadow)
    return im


def atlas(data):
    files(row['tex'] for layers in data.values() for row in layers)
    pages = {}
    for seq in data.values():
        for row in seq:
            mode = row.get('mode', 1)
            blend = ('add' if mode in (3,4) else 'modulate' if mode in (5,6) else 'normal') if row['source']=='RIBB' else (
                'add' if mode==1 else 'modulate' if mode==2 else 'normal')
            row['add'] = blend=='add'
            path = row.pop('tex')
            key = (path, blend=='modulate', row['cols'], row['rows'])
            if key not in pages:
                sp = sprite(path,blend)
                n,m = row['cols'],row['rows']
                cap = 192 if max(n,m)>=8 else 144 if row['source']=='CORN' else 112
                w,h = max(n,min(cap,sp.width)//n*n),max(m,min(cap,sp.height)//m*m)
                pages[key] = (len(pages),sp.resize((w,h), Image.Resampling.LANCZOS))
            row['image'] = pages[key][0]
    width = 1024
    rects = [None]*len(pages)
    x,y,step = 0,0,0
    for _,(i,sp) in sorted(pages.items(),key=lambda item:-item[1][1].height):
        if x+sp.width>width:
            x,y,step = 0,y+step,0
        rects[i] = [x,y,sp.width,sp.height]
        x+=sp.width
        step=max(step,sp.height)
    sheet = Image.new('RGBA',(width,y+step))
    for i,sp in pages.values():
        sheet.paste(sp,rects[i][:2])
    buf = BytesIO()
    sheet.save(buf,format='WEBP',lossless=True,method=3,exact=True)
    return dict(rects=rects, url='data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode())


def main():
    (OUT/'source').mkdir(exist_ok=True,parents=True)
    resolver=mdx.Wc3CascResolver()
    entries=json.loads(SOURCES.read_text())['sources']
    files(v[t] for k,v in entries.items() if k not in SKIP for t in ('hd','sd'))
    graphs=set()
    for k,v in entries.items():
        if k not in SKIP and v.get('hd'):
            raw=birth['chunks']((OUT/'source'/v['hd']).read_bytes())
            graphs.update(graph_path(e) for e in records(raw.get(b'CORN',b'')))
    files(p for p in graphs if p in resolver.by_lower)
    result, coverage, counts = {}, {}, Counter()
    for k,entry in entries.items():
        if k in SKIP:
            continue
        rows=export_key(k,entry,resolver)
        types=Counter(row['source'] for row in rows)
        coverage[k]=dict(ids=entry['ids'], layers=types,
                         textures=sorted({r['tex'] for r in rows}),
                         phases=sorted({p for row in rows for p in row['events']}))
        if not rows:
            continue
        counts.update(types)
        first=entry['ids'][0]
        # AHfa keeps its historical id but belongs to the Night Elf pack.
        group='nightelf' if first=='AHfa' else {'AH':'human','AO':'orc','AU':'undead','AE':'nightelf'}.get(first[:2],'tavern')
        result.setdefault(entry.get('group','hero-'+group),{})[k]=rows
    index=dict(packs={},coverage=coverage)
    with TemporaryDirectory(dir=OUT) as tmp:
        for key,data in result.items():
            sheet = atlas(data)
            out=Path(tmp)/(key+'.json')
            out.write_text(json.dumps(dict(atlas=sheet,models=data),separators=(',',':'),allow_nan=False))
            print(key,len(data),'effects',len(sheet['rects']),'tiles',out.stat().st_size,'bytes')
            out.replace(OUT/out.name)
            index['packs'][key]=list(data)
        target=Path(tmp)/'index.json'
        target.write_text(json.dumps(index,separators=(',',':')))
        target.replace(OUT/target.name)
    print('PLACEHOLDER_WC3',counts,'without emitters:',[k for k,d in coverage.items() if not d['layers']])


if __name__ == '__main__':
    main()
