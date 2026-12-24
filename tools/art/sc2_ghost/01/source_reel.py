"""Frame-synchronous reference strip for the offline 01A fitting film.

Run with python3 -B tools/art/sc2_ghost/01/source_reel.py. Uses the same two
motion windows as motion.Fitting.pose. No Blender dependency and no game assets.
The marker plot is schematic. BVH frames are projected BEFORE retargeting.
"""
import math
from concurrent.futures import ThreadPoolExecutor
from subprocess import run
import numpy as np
from compare import ROOT, INPUT, ARM, BG, TEXT, FAINT, bvh, pose, label, line, dot

FPS = 24
OUT = ROOT/'.work/ghost-01/source'
MINT = '#76e6ce'
GOLD = '#ffc080'
RULE = '#43556d'
SECTIONS = [
    (0., 1.62, '站姿抬起', '肩与手臂一起抬起', '道具贴肩后，身体吸收回弹。'),
    (1.62, 3.20, '收步俯身', '原片从步行转入爬行', '只取躯干变化，双手单独解算。'),
    (3.20, 4.04, '落肘架稳', '原片没有完整卧姿', '补上落肘、展架和左手回握。'),
    (4.04, 5.86, '小幅跟瞄', '架脚保持原位', '头部跟随，上身微调。'),
    (5.86, 6.76, '抬架换向', '先卸重，再移动支点', '身体转向后，架脚重新落稳。'),
    (6.76, 7.88, '回弹复位', '支点保持稳定', '右肩回收，随后恢复原姿态。'),
    (7.88, 10.02, '撑地起身', '原片双手共同撑地', '试装由左手撑地，右手保持握持。'),
    (10.02, 10.50, '恢复站姿', '重新进入斜持姿态', '手臂回稳，头部转向。'),
]
SOURCES = {1: ('133_02',240,375), 6: ('140_02',150,660)}
START = '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="720" viewBox="0 0 420 720">' \
    '<style>.sans{font-family:"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif}.mono{font-family:"Menlo","DejaVu Sans Mono",monospace}</style>' \
    '<defs><pattern id="grid" x="30" y="162" width="36" height="36" patternUnits="userSpaceOnUse">' \
    '<path d="M0 0 H36 V36" stroke="#2b3c52" fill="none" stroke-width="1"/></pattern></defs>'

def smooth(t, a, b):
    v = max(0., min(1., (t-a)/(b-a)))
    return v*v*(3-2*v)

def captured(k, u, sources):
    name, first, last = SOURCES[k]
    f = int(round(first+(last-first)*u))
    p = {key:v[f] for key,v in sources[k].items()}
    # Independent centering shows changes in height without a travelling camera.
    return (label(30,147,'CMU  '+name,18,MINT,700,face='mono')
            +label(390,147,f'F{f} / {last}',17,FAINT,align='end',face='mono')
            +'<g transform="translate(210 468) scale(1.12)">'+pose(p,0,0)+'</g>'
            +line([(45,477),(375,477)],RULE,1.4)
            +label(30,514,'空手原片',18)
            +line([(158,507),(184,507)],ARM['Left'],6)+label(194,514,'左臂',17,FAINT)
            +line([(289,507),(315,507)],ARM['Right'],6)+label(325,514,'右臂',17,FAINT))

def authored(t,k):
    # These analytic envelopes are the authored cues in motion.py, not captured joints.
    ramp = lambda a,b:smooth(t,a,b)
    rest = ramp(.2,1.02)-ramp(1.4,2.19)
    opened = ramp(2.96,3.56)-ramp(8.43,8.9)
    deck = ramp(3.50,3.95)-ramp(8.01,8.36)
    plant = ramp(2.69,3.34)-ramp(3.53,3.99)+ramp(7.68,8.17)-ramp(8.52,8.94)
    unload = ramp(5.88,6.08)-ramp(6.55,6.76)
    swing = -21*(ramp(6.0,6.63)-ramp(8.08,9.65))
    aim = 6*ramp(4.10,4.84)-9*ramp(5.26,5.88)+3*ramp(5.88,6.22)-4*ramp(7.1,7.65)+4*ramp(7.65,8.12)
    impulse = max(smooth(t,x,x+.054)*(1-smooth(t,x+.060,x+.32)) for x in (1.13,4.97,6.89))
    visual = label(30,147,'自主设计',18,GOLD,700)
    if k==7:
        visual += label(390,147,'姿态交接',17,FAINT,align='end')
        for j,(target,state) in enumerate([('双手','回握'),('脚架','收拢'),('躯干','回正')]):
            y=222+j*96
            visual += dot((53,y-7),5.8,GOLD)+label(76,y,target,20)+label(362,y,state,20,FAINT,align='end')
            visual += line([(53,y+23),(365,y+23)],RULE,1)
        return visual+label(30,514,'返回站姿待机',17,FAINT)
    if k==0:
        visual += label(390,147,'动作权重',17,FAINT,align='end')
        fields = [('抬臂',rest,GOLD),('回弹',impulse,ARM['Right']),('展架',opened,MINT)]
    elif k==2:
        visual += label(390,147,'动作权重',17,FAINT,align='end')
        fields = [('左掌支撑',plant,ARM['Left']),('展架',opened,MINT),('落肘',deck*(1-plant),GOLD)]
    else:
        fields = None
    if fields:
        for idx,(title,v,c) in enumerate(fields):
            y = 218+idx*98
            visual += label(51,y,title,19)+label(363,y,f'{v*100:.0f}%',19,c,align='end',face='mono')
            visual += line([(53,y+25),(363,y+25)],RULE,7)
            if v>.003:
                visual += line([(53,y+25),(53+310*v,y+25)],c,7)
            visual += dot((53+310*v,y+25),6.3,c)
        return visual+label(30,514,'条长表示各段动作的混合程度',17,FAINT)

    visual += label(390,147,'支点俯视示意',17,FAINT,align='end')
    # Same change of direction as the trial, magnified across the display.
    q = np.array([88.,283.])
    center = np.array([264.,324.])
    a = math.radians(-swing)
    rot = np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])
    hub = q+rot@(center-q)
    d = np.array([math.cos(a-math.radians(aim)),math.sin(a-math.radians(aim))])
    cross = rot@np.array([0.,49.])
    foot_c = GOLD if unload>0.01 else MINT
    visual += line([(51,324),(358,324)],RULE,1)
    for sign in (-1,1):
        visual += dot(center+[0,sign*49],9.5,BG,RULE,1.8)
    visual += line([hub-cross,hub+cross],foot_c,4)
    for pt in (hub-cross,hub+cross):
        visual += dot(pt,9+unload*3,BG,foot_c,3)
        if unload<.01: visual+=dot(pt,3.5,MINT)
    tip=hub+80*d
    back=hub-(147+10*impulse)*d
    side=np.array([-d[1],d[0]])
    visual+=line([back,tip],TEXT,5)
    visual+=line([tip-14*d+10*side,tip,tip-14*d-10*side],TEXT,4)
    visual+=dot(hub,7.4,BG,TEXT,3)
    visual+=dot(back,6.5,ARM['Right'],BG,1.5)
    visual+=label(210,204,'架脚抬起' if unload>.01 else '架脚着地',20,foot_c,600,'middle')
    visual+=line([(34,507),(55,507)],foot_c,5)+label(67,514,'架脚',17,FAINT)
    visual+=line([(146,507),(167,507)],TEXT,5)+label(179,514,'朝向',17,FAINT)
    visual+=dot((269,507),5.2,ARM['Right'])+label(284,514,'肩托端',17,FAINT)
    return visual

def frame(index, sources):
    t=(index-1)/FPS
    k=next(i for i,(a,b,*_) in enumerate(SECTIONS) if a<=t<b)
    start,end,title,note,detail=SECTIONS[k]
    u=(t-start)/(end-start)
    c=MINT if k in SOURCES else GOLD
    v=[START, f'<rect width="420" height="720" fill="{BG}"/>',
       label(30,43,'幽灵 01A   /   动作来源',19,FAINT,600),
       label(390,43,f'{t:05.2f} s',18,TEXT,align='end',face='mono'),
       line([(30,66),(390,66)],RULE,1),
       label(30,112,title,32,TEXT,700),
       label(390,108,f'{k+1:02} / 08',17,c,align='end',face='mono'),
       '<rect x="30" y="162" width="360" height="320" fill="url(#grid)"/>',
       captured(k,u,sources) if k in SOURCES else authored(t,k),
       label(30,563,note,21,TEXT,600), label(30,597,detail,18,FAINT)]
    for i,(a,b,*_) in enumerate(SECTIONS):
        x1=30+360*a/10.5; x2=30+360*b/10.5-3
        tone = MINT if i in SOURCES else GOLD
        v.append(line([(x1,637),(x2,637)],RULE,5))
        v.append(line([(x1,653),(x2,653)],tone,2))
        if t>a:
            v.append(line([(x1,637),(x1+(x2-x1)*min(1,(t-a)/(b-a)),637)],tone,5))
    v.extend([dot((30+360*t/10.5,637),5,TEXT),
              dot((35,687),4.6,MINT),label(46,693,'动捕驱动躯干',16),
              dot((221,687),4.6,GOLD),label(232,693,'自主设计',16),
              '</svg>'])
    run(['rsvg-convert','-o',str(OUT/f'{index:04}.png')],input=''.join(v).encode(),check=True)

if __name__=='__main__':
    import sys
    OUT.mkdir(parents=True,exist_ok=True)
    raw={key:bvh(INPUT/f'{params[0]}.bvh')[0] for key,params in SOURCES.items()}
    frames = list(map(int,sys.argv[1:])) or range(1,253)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(lambda i: frame(i,raw),frames))
