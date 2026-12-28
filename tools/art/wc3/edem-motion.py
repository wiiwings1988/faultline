"""Bake the local classic Demon Hunter onto the existing field rig.

PLACEHOLDER_WC3. Offline showcase data only. Read tangent-bearing tracks from
the original MDX instead of round-tripping them through a linear SD GLB.
All calculations use WC3 (+X forward, +Y left, +Z up) until track emission.
"""
import gzip
import json
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / '参考/wc3-placeholder/raw/war3.w3mod:units/nightelf/herodemonhunter/herodemonhunter.mdx'
MODEL = ROOT / '.work/wc3/models/Edem.glb.gz'
OUTPUT = ROOT / '.work/edem-motion/classic.json'
SCALE = .375
IDENTITY = np.array([0., 0., 0., 1.])
# SD sequence name, HD sequence name. Use the original clip intervals, not
# normalized versions of the attack cooldowns in the match.
PAIRS = [
    ('attack', '攻击 1', 'Attack', 'Attack 1'),
    ('attack2', '攻击 2', 'Attack 2', 'Attack 2'),
    ('walk', '行走', 'Walk', 'Walk 1'),
    ('stand', '待机', 'Stand', 'Stand 1'),
    ('ready', '战斗准备', 'Stand Ready', 'Stand Ready 1'),
    ('spell', '施法', 'Spell', 'Spell 1'),
    ('throw', '投掷', 'Spell Throw', 'Spell Throw 1'),
    ('channel', '持续施法', 'Stand Channel', 'Stand Channel 1'),
    ('death', '阵亡', 'Death', 'Death 1'),
    ('dissipate', '消散', 'Dissipate', 'Dissipate'),
    *[(f'stand{i}', f'待机 {i}', f'Stand {i}', f'Stand {i}') for i in (2, 3, 4)],
    ('attack-alt', '恶魔 · 攻击', 'Attack Alternate', 'Attack Alternate 1'),
    ('walk-alt', '恶魔 · 行走', 'Walk Alternate', 'Walk Alternate 1'),
    ('stand-alt', '恶魔 · 待机', 'Stand Alternate', 'Stand Alternate 1'),
    ('ready-alt', '恶魔 · 战斗准备', 'Stand Ready Alternate', 'Stand Ready Alternate 1'),
    ('spell-alt', '恶魔 · 施法', 'Spell Alternate', 'Spell Alternate 1'),
    ('death-alt', '恶魔 · 阵亡', 'Death Alternate', 'Death Alternate 1'),
    ('dissipate-alt', '恶魔 · 消散', 'Dissipate Alternate', 'Dissipate Alternate'),
    ('morph', '变身', 'Morph', 'Morph'),
    ('revert', '解除变身', 'Morph Alternate', 'Morph Alternate'),
]


def unit(v):
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=-1, keepdims=True))


def inv(q):
    return q * [-1, -1, -1, 1]


def mul(a, b):
    a, b = np.broadcast_arrays(a, b)
    u, v = a[..., :3], b[..., :3]
    return np.concatenate([np.cross(u, v) + u * b[..., 3:] + v * a[..., 3:],
                           a[..., 3:] * b[..., 3:] - (u*v).sum(-1, keepdims=True)], -1)


def rotate(q, v):
    axis = q[..., :3]
    t = 2*np.cross(axis, v)
    return v + q[..., 3:]*t + np.cross(axis, t)


def aim(v, w):
    a, b = unit(v), unit(w)
    return unit(np.r_[np.cross(a, b), 1. + a @ b])


def slerp(a, b, t):
    a, b = unit(a), unit(b)
    d = (a*b).sum(-1, keepdims=True)
    b = np.where(d < 0, -b, b)
    angle = np.arccos(np.clip(abs(d), 0., 1.))
    # sinc is well defined at zero angle.
    return unit(a*(1-t)*np.sinc((1-t)*angle/np.pi) + b*t*np.sinc(t*angle/np.pi))


def smooth(t):
    t = np.clip(t, 0., 1.)
    return t*t*(3.-2.*t)


def sd_tracks(raw):
    """Only the BONE/HELP tracks we use. No selection across sequence gaps."""
    if raw[:4] != b'MDLX':
        raise ValueError('Missing MDLX header')
    chunks = {}
    pos = 4
    while pos < len(raw):
        tag, size = struct.unpack_from('<4sI', raw, pos)
        chunks[tag] = raw[pos+8:pos+8+size]
        pos += size+8
    spans = {}
    for off in range(0, len(chunks[b'SEQS']), 132):
        label, begin, end = struct.unpack_from('<80sII', chunks[b'SEQS'], off)
        spans[label.split(b'\0')[0].decode().strip()] = (begin, end)
    pivots = np.frombuffer(chunks[b'PIVT'], '<f4').reshape(-1, 3).astype(float)
    nodes = {}
    for key, skip in [(b'BONE', 8), (b'HELP', 0)]:
        blob = chunks[key]
        pos = 0
        while pos < len(blob):
            size, name, oid, parent, flags = struct.unpack_from('<I80sIiI', blob, pos)
            offset, end = pos+96, pos+size
            if size < 96 or end > len(blob):
                raise ValueError('Invalid SD node size')
            pos = end+skip
            if oid not in (0, 23, 24, 36) and not 156 <= oid <= 193:
                continue
            tracks = {}
            nodes[oid] = (name.split(b'\0')[0].decode(), parent, tracks)
            if flags & 7:
                raise ValueError('Unsupported inheritance flags')
            while offset < end:
                tag, count, method, seq = struct.unpack_from('<4sIIi', blob, offset)
                if seq != -1 or tag not in (b'KGRT', b'KGTR', b'KGSC') or method > 3:
                    raise ValueError(f'Unexpected SD track {tag!r} on {oid}')
                width = 4 if tag == b'KGRT' else 3
                columns = 3 if method > 1 else 1
                dt = np.dtype([('time', '<i4'), ('points', '<f4', (columns, width))])
                values = np.frombuffer(blob, dt, count, offset+16)
                tracks[tag] = (method, values['time'], values['points'].astype(float))
                offset += 16+count*dt.itemsize
    if nodes[156][0] != 'Bone_Root' or nodes[178][0] != 'Bone_Root Alternate':
        raise ValueError('Unexpected SD skeleton. Review the Edem joint map.')
    return spans, pivots, nodes


def curve(track, ts, begin, end, rest):
    if track:
        method, knots, points = track
        inside = (knots >= begin) & (knots <= end)
        knots, points = knots[inside], points[inside]
    if not track or not len(knots):
        return np.broadcast_to(rest, (len(ts), len(rest)))
    lo = np.clip(np.searchsorted(knots, ts, side='right')-1, 0, len(knots)-1)
    hi = np.minimum(lo+1, len(knots)-1)
    a, b = points[lo, 0], points[hi, 0]
    if method == 0 or len(knots) == 1:
        return a
    u = np.clip((ts-knots[lo]) / np.maximum(1, knots[hi]-knots[lo]), 0, 1)[:, None]
    if method == 1:
        return slerp(a, b, u) if len(rest) == 4 else a+(b-a)*u
    outgoing, incoming = points[lo, 2], points[hi, 1]
    if len(rest) == 4:
        # The quaternion controls describe orientations, not derivatives.
        return slerp(slerp(a, b, u), slerp(outgoing, incoming, u), 2*u*(1-u))
    if method == 2:
        return a*(2*u-3)*u*u + a + outgoing*u*(u-1)**2 + b*(3-2*u)*u*u + incoming*u*u*(u-1)
    return (1-u)**3*a + 3*u*(1-u)**2*outgoing + 3*u*u*(1-u)*incoming + u**3*b


class SourcePose:
    def __init__(self, source, label):
        spans, self.pivot, self.nodes = source
        self.start, self.end = spans[label]
        self.duration = (self.end-self.start)/1000
        # Also keep the exact times of blade releases and authored keys.
        times = [np.linspace(self.start, self.end, 1+int(np.ceil(60*self.duration)))]
        for _, _, tracks in self.nodes.values():
            for _, knots, _ in tracks.values():
                times.append(knots[(knots >= self.start) & (knots <= self.end)])
        self.ts = np.unique(np.round(np.concatenate(times), 3))
        self.seconds = (self.ts-self.start)/1000
        self.frames = {}
        self.label = label

    def local(self, oid, channel):
        default = {b'KGRT':IDENTITY, b'KGTR':np.zeros(3), b'KGSC':np.ones(3)}
        return curve(self.nodes[oid][2].get(channel), self.ts, self.start, self.end, default[channel])

    def world(self, oid):
        if oid not in self.frames:
            _, parent, _ = self.nodes[oid]
            q = unit(self.local(oid, b'KGRT'))
            p = self.pivot[oid] + self.local(oid, b'KGTR')
            if parent >= 0:
                pos, rotation = self.world(parent)
                p = pos + rotate(rotation, p-self.pivot[parent])
                q = mul(rotation, q)
            self.frames[oid] = (p, q)
        return self.frames[oid]

    def r(self, oid):
        return self.world(oid)[1]

    def p(self, oid):
        return self.world(oid)[0]


def to_wc(v):
    return v[..., [2, 0, 1]] / SCALE


def to_gltf(v):
    return v[..., [1, 2, 0]] * SCALE


def key_track(node, path, times, values, step=False):
    if path == 'quaternion':
        values = unit(values)
        flips = np.sum(values[1:]*values[:-1], -1) < 0
        values[1:] *= np.cumprod(np.where(flips, -1., 1.))[:, None]
    if len(times) > 2:
        changing = np.any(np.abs(np.diff(values, axis=0)) > 1.e-6, axis=1)
        keep = np.r_[True, changing] | np.r_[changing, True]
        values, times = values[keep], times[keep]
    return dict(node=int(node), path=path, times=np.round(times.astype(float), 6).tolist(),
                values=np.round(values.astype(float), 6).flatten().tolist(), step=step)


class FieldRig:
    """Read the exact mounted skin, including its original secondary tracks."""
    def __init__(self, raw):
        end = 20+struct.unpack_from('<I', raw, 12)[0]
        self.gltf = json.loads(raw[20:end])
        self.blob = memoryview(raw)[end+8:]
        self.clips = {a['name']: a for a in self.gltf['animations']}
        nodes = self.gltf['nodes']
        self.joints = self.gltf['skins'][0]['joints']
        for i, expected in [(0, 'bone_turret'), (48, 'pelvis_bind_jnt'), (11, 'bone_hand_left'),
                            (32, 'bone_hand_right'), (141, 'weapon_01_bind_jnt'), (142, 'weapon_02_bind_jnt')]:
            if nodes[self.joints[i]]['name'] != expected:
                raise ValueError('HD rig revision requires a new bone map')
        indices = {j: i for i, j in enumerate(self.joints)}
        self.mesh_nodes = {n['mesh']: i for i, n in enumerate(nodes) if 'mesh' in n}
        self.parents = {indices[c]: i for i, node in enumerate(self.joints)
                        for c in nodes[node].get('children', []) if c in indices}
        self.bind = np.array([to_wc(np.array(nodes[n]['translation'])) for n in self.joints])
        self.pivot = np.array([self.rest_pos(i) for i in range(len(self.joints))])
        self.shell = {}
        for geo in (0, 4, 5, 6):
            attrs = self.gltf['meshes'][geo]['primitives'][0]['attributes']
            verts = to_wc(self.access(attrs['POSITION']))
            w, j = self.access(attrs['WEIGHTS_0']), self.access(attrs['JOINTS_0'])
            bone = j[np.arange(len(w)), w.argmax(1)]
            self.shell[geo] = {int(k): verts[bone == k]-self.pivot[k] for k in np.unique(bone)}

    def access(self, index):
        a = self.gltf['accessors'][index]
        view = self.gltf['bufferViews'][a['bufferView']]
        dtype = {5126:'<f4', 5123:'<u2', 5121:'u1'}[a['componentType']]
        count = a['count']
        dim = {'VEC3':3, 'VEC4':4, 'SCALAR':1}[a['type']]
        offset = a.get('byteOffset', 0) + view.get('byteOffset', 0)
        return np.frombuffer(self.blob, dtype, count*dim, offset).reshape(count, dim)

    def rest_pos(self, i):
        if i not in self.parents:
            return self.bind[i]
        return self.bind[i]+self.rest_pos(self.parents[i])

    def secondary(self, hd, duration, driven):
        # The HD rig has face, finger, cloth and wing chains without
        # equivalent SD joints. Retain their local motion at matching phase.
        clip = self.clips[hd]
        samplers = clip['samplers']
        length = max(float(self.access(s['input'])[-1, 0]) for s in samplers)
        tracks = []
        for c in clip['channels']:
            target = c['target']
            node = target['node']
            path = {'rotation':'quaternion', 'translation':'position', 'scale':'scale'}[target['path']]
            if (node, path) in driven or node in self.mesh_nodes.values():
                continue
            sampler = samplers[c['sampler']]
            times = self.access(sampler['input'])[:, 0].astype(float) * (duration/length)
            v = self.access(sampler['output'])
            tracks.append(key_track(node, path, times, v, sampler.get('interpolation') == 'STEP'))
        return tracks


# The HD weapons are separate roots (even the walk can swap them). The
# offsets are the inverse hand transforms applied to the two weapon roots
# on Stand 1 frame zero. The palm rotations also align the HD blade chord
# and tip plane to the SD glaive's local +X and +Z axes.
GRIPS = [
    ([1.181, 2.234, -5.637], [-.0783, .0565, .0561, .9937], [-.272509, -.036304, -.181193, .944240]),
    ([.887, -2.613, -5.633], [.0299, .0725, -.0607, .9951], [.320423, -.045623, .177968, .929287]),
]


class Pose:
    def __init__(self, rig, src, alternate):
        self.rig, self.src = rig, src
        self.pos, self.rot, self.anchor = {}, {}, {}
        p = rig.pivot
        root, pelvis, chest, head = (178, 187, 179, 186) if alternate else (156, 157, 164, 171)
        self.alt = alternate
        self.size = np.ones((len(src.ts), 1))
        # The two SD forms have different pivots. Convert actual pelvis
        # displacement, including the floating demon root, to the HD height.
        center = src.p(pelvis).copy()
        if alternate:
            center *= [.83, .83, .93]
        else:
            center = p[48] + (center-src.pivot[pelvis])*[.81, .81, .82]
        self.put(48, src.r(pelvis), center)
        self.put(0, slerp(src.r(root), src.r(chest), .55), center)
        self.put(1, slerp(src.r(root), src.r(chest), .86))
        self.put(2, src.r(chest))
        self.put(3, slerp(src.r(chest), src.r(head), .45))
        self.put(113, self.rot[3])
        self.put(4, src.r(head))
        for side in (0, 1):
            # Target foot bones include an extra hock and a toe. Treat the
            # hock as part of the calf, not a second knee.
            thigh, shin, heel, foot, toe = ((49, 50, 143, 51, 52), (53, 54, 144, 55, 56))[side]
            leg = ((191, 188) if alternate else (158, 161))[side]
            self.put(thigh, self.bone(leg, thigh, shin))
            self.put(shin, self.bone(leg+1, shin, foot))
            self.put(heel, self.rot[shin])
            self.put(foot, src.r(leg+2))
            self.put(toe, self.rot[foot])
            self.anchor[foot] = leg+2
            self.arm(side)
        self.align_ground()

    def put(self, i, q, pos=None):
        self.rot[i] = q
        if pos is None:
            parent = self.rig.parents[i]
            pos = self.pos[parent]+rotate(self.rot[parent], self.rig.bind[i])
        self.pos[i] = pos

    def bone(self, source, start, end):
        s, t = self.src.pivot, self.rig.pivot
        correction = aim(t[end]-t[start], s[source+1]-s[source])
        return mul(self.src.r(source), correction)

    def arm(self, side):
        src = self.src
        shoulder = (6, 27)[side]
        upper, lower, twist1, twist2, wrist = range(shoulder+1, shoulder+6)
        arm = ((183, 180) if self.alt else (168, 165))[side]
        self.put(shoulder, self.rot[2])
        self.put(upper, self.bone(arm, upper, lower))
        self.put(lower, self.bone(arm+1, lower, wrist))
        offset, grip, basis = (np.array(x) for x in GRIPS[side])
        hand = mul(src.r(arm+2), unit(basis))
        # Distribute axial twist across the two extra forearm joints.
        # Never normalize the zero-length segment at the wrist.
        axis = unit(self.rig.pivot[wrist]-self.rig.pivot[lower])
        rel = mul(inv(self.rot[lower]), hand)
        turn = np.unwrap(2*np.arctan2(rel[:, :3] @ axis, rel[:, 3]))
        turn -= np.round(turn[0]/(2*np.pi))*2*np.pi
        for joint, weight in [(twist1, .33), (twist2, .67)]:
            angle = turn[:, None]*(weight*.5)
            twist = np.c_[np.sin(angle)*axis, np.cos(angle)]
            self.put(joint, mul(self.rot[lower], twist))
        self.put(wrist, hand)
        if not self.alt and side == 0:
            self.pos[wrist] += .72*rotate(src.r(arm+1), src.local(170, b'KGTR'))
        weapon = 141+side
        # Preserve the left-hand flourish (Stand 4) in addition to wrist
        # movement. The two weapon pivots are independent of both arm chains.
        blade = hand if self.alt else mul(src.r((36, 24)[side]), unit(basis))
        blade_pos = self.pos[wrist] + rotate(hand, offset)
        if not self.alt and side == 0:
            blade_pos += rotate(src.r(170), src.local(36, b'KGTR')*.8)
        self.put(weapon, mul(blade, unit(grip)), blade_pos)

    def floor(self, geo, bones):
        heights = []
        for bone in bones:
            verts = self.rig.shell[geo].get(bone)
            if verts is None:
                continue
            up = rotate(inv(self.rot[bone]), [0.,0.,1.])
            heights.append(self.pos[bone][:, 2]+np.min(up @ verts.T, axis=1))
        return np.min(heights, axis=0)

    def align_ground(self):
        # Match the supporting ankle's path, not just the pelvis. The weight
        # moves continuously between feet and releases on aerial motions.
        src = self.src
        delta = np.zeros_like(self.pos[48])
        if not self.alt and src.label not in ('Death', 'Dissipate', 'Morph', 'Morph Alternate'):
            floors, shifts = [], []
            for foot, old in self.anchor.items():
                sole = src.p(old)+rotate(src.r(old), [3., 0., -13.])
                floors.append(sole[:, 2])
                ideal = self.rig.pivot[foot] + .80*(src.p(old)-src.pivot[old])
                shifts.append(ideal-self.pos[foot])
            weights = np.exp(-.19*(floors-np.min(floors, axis=0)))
            correction = np.sum(weights[..., None]*shifts, axis=0)/np.sum(weights, axis=0)[:, None]
            delta[:, :2] = correction[:, :2]
            delta[:, 2] = .8*np.maximum(0., np.min(floors, axis=0)-3) - self.floor(0,[51,52,55,56])
        else:
            bones = [0, 1, 2, 4, 48, 49, 50, 51, 52, 53, 54, 55, 56, 143, 144, 7, 8, 28, 29]
            lowest = self.floor(6 if self.alt else 0, bones)
            delta[:, 2] = np.maximum(0., -lowest)
        for k in self.pos:
            self.pos[k] = self.pos[k]+delta
        if src.label == 'Death' and not self.alt:
            # The SD falling blade has a separate helper and a pre-rotated
            # mesh. Match it at release and settle its HD tips on the floor.
            t = src.seconds
            n = np.searchsorted(t, .034)
            weight = smooth((t[:, None]-.034)/.08)
            initial = self.rot[141][0]
            q = mul(src.r(0), initial)
            flight = self.pos[141][n]+(src.p(0)-src.p(0)[n])*.86
            self.rot[141] = slerp(self.rot[141], q, weight)
            self.pos[141] = self.pos[141]*(1-weight)+flight*weight
            end = smooth((t-.20)/.72)
            low = self.floor(4, [141])
            self.pos[141][:, 2] += np.maximum(-low, -low*end)


def bake_clip(rig, source, key, label, sd, hd):
    src = SourcePose(source, sd)
    t = src.seconds
    morph = key in ('morph', 'revert')
    alt = key.endswith('-alt')
    pose = Pose(rig, src, alt)
    shape = None
    if morph:
        # The SD forms are separate trees separated by 300 ms of particle
        # cover. The HD model has one skeleton. Bridge that gap in pose
        # space and swap complete mesh groups at its midpoint.
        demon = Pose(rig, src, True)
        u = smooth((t[:, None]-(.8 if key == 'morph' else .4))/.30)
        blend = u if key == 'morph' else 1-u
        center = pose.pos[48]*(1-blend)+demon.pos[48]*blend
        for i in pose.rot:
            pose.rot[i] = slerp(pose.rot[i], demon.rot[i], blend)
            if i not in rig.parents:
                pose.pos[i] = pose.pos[i]*(1-blend)+demon.pos[i]*blend
        # Use each form's authored collapse while the whole rig remains
        # visible through the handover. The HD skin has no SD lightning veil.
        shape = np.maximum(.36, src.local(156,b'KGSC')*(1-blend)+src.local(178,b'KGSC')*blend)
        for i in (141, 142):
            pose.pos[i] = center+(pose.pos[i]-center)*shape
    tracks, driven = [], set()

    def add(node, path, values, times=t, step=False):
        tracks.append(key_track(node, path, times, values, step))
        driven.add((node, path))

    for i, q in pose.rot.items():
        node = rig.joints[i]
        parent = rig.parents.get(i)
        local = q if parent is None else mul(inv(pose.rot[parent]), q)
        add(node, 'quaternion', local[:, [1, 2, 0, 3]])
        if parent is None:
            pos = pose.pos[i]
        elif i == 11 and key == 'stand4':
            pos = rotate(inv(pose.rot[parent]), pose.pos[i]-pose.pos[parent])
        else:
            pos = np.broadcast_to(rig.bind[i], (len(t), 3))
        add(node, 'position', to_gltf(pos))
        if parent is None:
            add(node, 'scale', shape if morph else np.ones((len(t),3)))

    for geo, node in rig.mesh_nodes.items():
        hidden_in_human = geo >= 6
        if morph:
            switch = .95 if key == 'morph' else .55
            initial = int(hidden_in_human == (key == 'revert'))
            times, visible = [0., switch, src.duration], [initial, 1-initial, 1-initial]
        elif key == 'throw' and geo == 4:
            times, visible = [0., .2, .634, src.duration], [1,0,1,1]
        else:
            times, visible = [0., src.duration], [int(hidden_in_human == alt)]*2
        add(node, 'scale', np.repeat(np.array(visible, float)[:, None], 3, axis=1), np.array(times), True)

    tracks.extend(rig.secondary(hd, src.duration, driven))
    return dict(key=key, label=label, hd=hd, sd=sd, duration=src.duration, tracks=tracks)


def main():
    source = sd_tracks(SOURCE.read_bytes())
    rig = FieldRig(gzip.decompress(MODEL.read_bytes()))
    clips = [bake_clip(rig, source, *pair) for pair in PAIRS]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    payload = dict(version=1, unit='wc3_Edem', source='PLACEHOLDER_WC3', clips=clips)
    temp = OUTPUT.with_suffix('.json.tmp')
    temp.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False))
    temp.replace(OUTPUT)
    print('PLACEHOLDER_WC3 · Edem ·',len(clips),'classic motions on one HD skeleton')


if __name__ == '__main__':
    main()
