"""CMU reference board — raw BVH joint centres, no character model or IK.

Run with python3 -B tools/art/sc2_ghost/01/compare.py. Reads the two BVHs
from .work/ghost-01/mocap. Requires NumPy, capture.py and rsvg-convert.
"""
import math
from pathlib import Path
from subprocess import run
from xml.sax.saxutils import escape

import numpy as np
from capture import bvh

ROOT = Path(__file__).resolve().parents[4]
INPUT = ROOT / '.work/ghost-01/mocap'
OUT = ROOT / 'docs/units/sc2_ghost/Ghost-01A-CMU'
ARM = {'Left': '#53d9e3', 'Right': '#ffab66'}
BG = '#101a29'
TEXT = '#f3f3eb'
FAINT = '#9eafc3'
W = 1920
H = 1150
S = 10.1  # same screen units per BVH unit for all frames
X = 60
COL = 300

def pt(x):
    return ' '.join(f'{a:.2f}' for a in x)

def series(x):
    return ' '.join(pt(a) for a in x)

def label(x, y, content, size=22, color=TEXT, weight=400, align='start', face='sans'):
    return (f'<text x="{x}" y="{y}" text-anchor="{align}" fill="{color}" '
            f'class="{face}" font-weight="{weight}" font-size="{size}">{escape(content)}</text>')

def line(coords, color, width=1):
    return (f'<polyline points="{series(coords)}" fill="none" stroke="{color}" stroke-width="{width}" '
            'stroke-linejoin="round" stroke-linecap="round"/>')

def dot(center, radius, fill, stroke='none', w=0):
    x,y = center
    return (f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{radius}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{w}"/>')

def project(p):
    # Both takes advance along +X. Drop task-unrelated root motion in X and Z only.
    a,b = map(math.radians,(25,9))
    x,y,z = p
    return S * np.array([math.cos(a)*x - math.sin(a)*z,
                         -math.cos(b)*y + math.sin(b)*(math.sin(a)*x + math.cos(a)*z)])

def pose(p, cx, bottom):
    # BVH gives positions of joint origins. Head and joint radii are diagram symbols.
    origin = p['Hips'].copy()
    origin[1] = 0.
    q = {k: project(v-origin) for k,v in p.items()}
    dx = cx - (max(x[0] for x in q.values())+min(x[0] for x in q.values()))/2
    q = {k: xy + [dx, bottom] for k,xy in q.items()}
    def bones(names, color, width, outline=0):
        path = [q[k] for k in names]
        return (line(path, BG, width+outline) if outline else '') + line(path,color,width)
    def arm(side):
        c=ARM[side]
        shoulder, elbow, palm, finger = (side+a for a in ('Arm','ForeArm','Hand','HandIndex1'))
        return ''.join([bones([shoulder,elbow,palm],c,8,4),
                        bones([palm,finger],c,5,2),
                        dot(q[shoulder],5.3,c,BG,1.8),
                        dot(q[elbow],5,BG,c,2.7),
                        dot(q[palm],4.1,c,BG,1.6)])
    def leg(side, color, width):
        hip,knee,heel,toes = (side+a for a in ('UpLeg','Leg','Foot','ToeBase'))
        return ''.join([bones(['Hips',hip,knee,heel],color,width,3),
                        bones([heel,toes],color,width*.72,3),
                        dot(q[knee],5.5,BG,color,3),
                        dot(q[heel],3.4,BG,color,2.2)])
    # Back limbs are painted before front limbs; this never changes joint coordinates.
    body = [leg('Left','#607893',9),arm('Left'),
            bones(['LeftUpLeg','Hips','RightUpLeg'],'#bbc8d2',10),
            leg('Right','#c8d6e2',10.5)]
    spine = ['Hips','LowerBack','Spine','Spine1','Neck','Neck1','Head']
    body += [bones(spine,'#6c839d',12,3),bones(spine,'#e3ebef',3),
             bones(['LeftArm','LeftShoulder','Spine1','RightShoulder','RightArm'],'#c6d5e2',6),
             dot(q['Hips'],6,BG,TEXT,3),dot(q['Spine1'],4.6,'#c7d7e2',BG,1.8),
             dot(q['Head'],13,'#e7eef4',BG,2.2),arm('Right')]
    return ''.join(body)

def graph(p, group, left, right, bottom):
    """Shoulder Y measured at every frame. Single scale across the two small charts."""
    n = group[-1]-group[0]
    shoulder = (p['LeftArm'][:,1]+p['RightArm'][:,1])/2
    coords = [(left+(right-left)*(i-group[0])/n, bottom-1.66*shoulder[i])
              for i in range(group[0],group[-1]+1)]
    return ''.join([line([(left,bottom),(right,bottom)],'#43556a',1.4),
                    line(coords, '#e0e9f0',2.4),
                    *(dot(coords[i-group[0]],3.6,'#d7e6ef',BG,1.2) for i in group)])

def row(name, base, seq, action, desc):
    p,dt = bvh(INPUT / f'{name}.bvh')
    floor = base+340
    body=[label(X,base+8,name,24,'#98b3ce',700,face='mono'),
          label(X+151,base+8,action,32,TEXT,700),
          label(X+425,base+7,f'原始帧 {seq[0]}–{seq[-1]}   /   {(seq[-1]-seq[0])*dt:.3f} 秒',21,FAINT),
          label(X+760,base+7,desc,22,'#c1d0de'),
          label(1545,base+6,'肩高',19,FAINT),
          graph(p,seq,1610,1850,base+15),
          f'<rect x="{X}" y="{base+37}" width="{COL*6}" height="327" fill="url(#grid)"/>']
    for j,f in enumerate(seq):
        cx = X+(j+.5)*COL
        a,b = cx-COL/2+17,cx+COL/2-17
        body += [line([(a,floor),(b,floor)],'#475972',1.5),pose({k:v[f] for k,v in p.items()},cx,floor-6),
                 label(cx-12,floor+57,f'F{f}',25,TEXT,700,'end','mono'),
                 label(cx+10,floor+57,f'{(f-seq[0])*dt:.3f} s',20,FAINT,400,'start','mono')]
    return ''.join(body)

def export():
    body=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
          '<title>CMU 原始动捕 · 俯身与起身</title>',
          '<desc>两组均为未持物的骨架投影，每行从左至右，原始 BVH 帧号从零起算，片段时码从该行起点起算。小图为每一帧两肩关节平均高度。</desc>',
          '<style>.sans{font-family:"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif}.mono{font-family:"Menlo","DejaVu Sans Mono",monospace}</style>',
          '<defs><pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">'
          '<path d="M0 0H50V50" fill="none" stroke="#2a394c" stroke-width="1"/></pattern></defs>',
          f'<rect width="{W}" height="{H}" fill="{BG}"/>',
          label(X,73,'CMU 原始动捕',44,TEXT,700),
          label(416,72,'空手动作  /  侧前方正交投影',25,FAINT),
          line([(1348,62),(1396,62)],ARM['Left'],8),label(1414,70,'左臂',23),
          line([(1518,62),(1566,62)],ARM['Right'],8),label(1584,70,'右臂',23),
          dot((1722,62),7,BG,TEXT,3), label(1743,70,'骨盆中心',23),
          line([(60,117),(1860,117)],'#40536b',1.5),
          row('133_02',175,[240,270,300,324,348,375],'行走转入爬行','肩先下沉，末帧骨盆仍离地，未完全趴下'),
          line([(60,612),(1860,612)],'#40536b',1.5),
          row('140_02',664,[150,258,354,450,558,660],'俯卧起身','胸先抬起，骨盆随后上移，末段躯干逐渐立起'),
          line([(60,1093),(1860,1093)],'#40536b',1.5),
          label(X,1131,'CMU Graphics Lab  ·  NSF EIA-0196217  ·  BVH conversion by Bruce Hahne',18,FAINT,face='mono'),
          label(1860,1131,'帧号从 0 起算，秒数相对于各段起点。每帧独立居中，基线仅供比对。',19,FAINT,align='end'),
          '</svg>']
    svg = OUT.with_suffix('.svg')
    svg.write_text('\n'.join(body)+'\n')
    run(['rsvg-convert',str(svg),'-o',str(OUT.with_suffix('.png'))],check=True)

if __name__ == '__main__':
    export()
