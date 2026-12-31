// PLACEHOLDER_WC3: the local atlas and model keys remain optional. These
// compositions use the existing world-space batches and the visible event
// only. All particle ages and offsets are deterministic functions of match time.
import {point,polar,sat,hash} from './brush.mjs'
import {drawHumanSpellField} from './spell-human.mjs'
import {drawOrcSpellField,drawOrcSpellLanding,drawOrcSpellTravel} from './spell-orc.mjs'
import {drawUndeadSpellField,drawUndeadSpellLanding,drawUndeadSpellTravel} from './spell-undead.mjs'
import {drawNightElfSpellField,drawNightElfSpellLanding,drawNightElfSpellTravel} from './spell-nightelf.mjs'

const TAU=2*Math.PI
const cycle=n=>n-Math.floor(n)
const lift=(p,h)=>point(p.x,p.y+h,p.z)
const floorSpread=(b,p,r,k,h=2)=>b.floor(polar(p,r*Math.sqrt(hash(k)),TAU*hash(k+7)),h)

function blizzard(b,s,p,t,f) {
  const n=s.reduced?8:18
  for(let i=0;i<n;i++) {
    const clock=t*1.45+hash(i+s.seed)
    const k=Math.floor(clock)*117+i*23+s.seed
    const u=cycle(clock), q=floorSpread(b,p,s.radius*.91,k)
    const high=105+hash(k+4)*58
    if(u<.66) {
      const v=u/.66
      const tip=point(q.x+(1-v)*37,q.y+high*(1-v),q.z+(1-v)*21)
      const tail=polar(tip,13,.5,33)
      b.line(tail,tip,2.6,0x83dfff,0,3.3,.72*f)
      if(!b.sprite('cold',tip,15,29,i,0xbceeff,f,-.35,true))b.shard(tail,tip,4,s.pal,f)
      b.glow(tip,10,0x79daff,.55*f)
    } else {
      const v=(u-.66)/.34, fade=f*(1-v)
      b.sprite('ice',lift(q,3),42+v*29,26+v*18,0,0xb8ecff,.75*fade)
      b.arc(q,5+v*18,0,TAU,.65,0xb3ecff,fade,0,true)
      if(!s.reduced)for(let j=0;j<3;j++) {
        const end=polar(q,7+v*15,k+j*TAU/3,4+Math.sin(v*Math.PI)*13)
        b.line(q,end,1.4,0xbdf6ff,fade,.18,0)
      }
    }
  }
}

function flameStrike(b,s,p,t,f) {
  const rise=sat(t*3.5), late=sat((s.life-t)*.85), n=s.reduced?6:13
  // The first eruption rises together, then individual coals and smoky
  // columns remain inside the confirmed field. A burning area never sweeps
  // the battlefield like a traveling attack.
  for(let i=0;i<n;i++) {
    const q=floorSpread(b,p,s.radius*.84,i*17+s.seed)
    const u=cycle(t*1.32+hash(i+41)), h=(32+hash(i*11)*40)*rise*(.55+.45*late)
    const top=polar(q,4*Math.sin(t*7+i),i,h)
    const alpha=f*(.62+.38*Math.sin(u*Math.PI))
    b.line(q,top,6+3*hash(i),0xff4f16,.34*alpha,.5,0)
    b.line(lift(q,2),lift(q,h*.68),2.2,0xffd886,.85*alpha,.2,0)
    b.sprite('flame',lift(q,h*.36),36,h*1.2,u*4,0xff8927,1.1*alpha)
    if(!s.reduced) {
      b.sprite('dust',polar(q,7,i,h+u*21),28,27,u*64,0x45302b,.44*alpha*(1-u),i,true)
      const coal=polar(q,6+u*11,i+t*.7,6+u*h)
      b.glow(coal,3.4,0xffcf75,.92*alpha*(1-u))
    }
    b.glow(lift(q,4),15,0xd04114,.44*alpha)
  }
  if(!s.reduced)b.pulse(p,0xff6b18,(4+3*rise)*f,Math.min(220,s.radius*1.5))
}

function holyLight(b,s,p,t,f) {
  const u=sat(t/s.life), onset=sat(t*7), alpha=f*(1-u*.6)
  const top=lift(p,126-26*u), base=lift(p,18), sigil=lift(p,48+u*11)
  for(const a of (s.reduced?[0]:[0,Math.PI/2])) {
    b.light.quad(polar(base,10,a),polar(base,-10,a),polar(top,-25,a),polar(top,25,a),
      0xffbf45,.43*alpha,0)
  }
  b.line(base,top,2.4,0xfff1ac,alpha,.68,0)
  b.sprite('flash',sigil,62,84,0,0xffedb2,alpha)
  b.glow(sigil,24,0xffbc37,.62*alpha)
  b.line(lift(sigil,-20),lift(sigil,15),2,0xfff8d4,alpha)
  b.line(polar(sigil,-14,0),polar(sigil,14,0),2,0xfff8d4,alpha)
  const motes=s.reduced?4:9
  for(let i=0;i<motes;i++) {
    const a=i*TAU/motes+s.seed, v=cycle(t*.94+i/motes)
    const q=polar(base,8+v*19,a,v*64)
    b.glow(q,4.2,0xffe7a5,(1-v)*alpha)
    b.line(lift(q,-10),q,.3,0xffd56e,0,.85,(1-v)*alpha)
  }
  b.arc(p,31*onset,0,TAU,.74,0xffe4a1,.5*alpha,0,true)
  if(!s.reduced)b.pulse(p,0xffbf45,5.9*alpha)
}

function chainLightning(b,s,center,t,f) {
  // A hit event's saved start may be the previous victim rather than the hero.
  const {start,seed}=s, fade=f*sat(1-t/.36), d=start.distanceTo(center)
  const segments=Math.max(4,Math.min(s.reduced?10:20,Math.ceil(d/(s.reduced?24:12))))
  const frame=seed+Math.floor(t*27)*43
  let prev=start
  for(let i=1;i<=segments;i++) {
    const u=i/segments, spread=Math.sin(Math.PI*u)*Math.min(18,d*.14)
    const q=start.clone().lerp(center,u)
    q.x+=(hash(frame+i*9)-.5)*2*spread
    q.y+=(hash(frame+i*13)-.5)*2*spread
    q.z+=(hash(frame+i*19)-.5)*2*spread
    b.line(prev,q,3.1,0x3268ff,.26*fade)
    b.line(prev,q,1.3,0x9bccff,fade,.8)
    if(!s.reduced && i%4===2) {
      const end=polar(q,spread+3,frame+i,spread*.7)
      b.line(q,end,.77,0xb5dfff,fade,.05,0)
    }
    prev=q
  }
  if(!s.reduced)b.sprite('sparks',center,33,33,frame,0xa4dfff,fade)
  b.glow(center,19,0x487aff,.79*fade)
  b.glow(center,8,0xffffff,fade)
  if(!s.reduced)b.pulse(center,0x729cff,3.3*fade)
}

function axeWhirl(b,s,p,t,f) {
  const r=Math.min(80,Math.max(22,s.radius*.88)), steps=s.reduced?9:17
  // Two different-height crescents with leading edges and fading wakes.
  for(let i=0;i<2;i++) {
    const a=t*11+i*Math.PI
    for(let j=0;j<steps;j++) {
      const u=j/steps, v=(j+1)/steps, an=a-u*2.7
      const q=polar(p,r*(1-.42*u),an,24+13*Math.sin(an))
      const end=polar(p,r*(1-.42*v),a-v*2.7,24+13*Math.sin(a-v*2.7))
      b.line(q,end,6.5*(1-u),0x9f231e,.63*f*(1-u),5.5*(1-v))
      b.line(lift(q,3),lift(end,3),1.45*(1-u)+.3,0xffd6ad,.96*f*(1-u))
    }
    const tip=b.floor(polar(p,r*.92,a),3)
    if(!s.reduced)b.sprite('dust',lift(tip,5),28,18,t*35,0xa68a67,.5*f,a,true)
    b.glow(lift(tip,7),7,0xe9874d,.45*f)
  }
}

function shockwave(b,s,p,t,f) {
  const {start}=s, dx=p.x-start.x,dz=p.z-start.z
  // Rank-independent reach/width in the supplied ability table (C, area
  // and D, converted at .375); the clicked point supplies direction.
  const length=s.wave?.reach ?? 300, dir=Math.atan2(dz,dx)
  const u=sat(t/(s.waveSeconds ?? .65)), fade=f*sat((1-u)*4)
  const crest=b.floor(polar(start,length*u,dir),2)
  const width=s.wave ? s.wave.near+(s.wave.far-s.wave.near)*u : 46.875, teeth=s.reduced?5:9, mid=(teeth-1)/2
  for(let i=0;i<teeth;i++) {
    const v=(i-mid)/mid, q=b.floor(polar(crest,width*v,dir+Math.PI/2),2)
    const top=polar(q,12*(1-Math.abs(v)),dir,(19+15*(1-v*v))*fade)
    b.ink.tri(q,polar(q,8,dir+Math.PI/2),top,0x92592f,.8*fade)
    b.line(q,top,3.5*(1-Math.abs(v)*.45),0xffad43,.82*fade,.12,0)
    if(!s.reduced)b.sprite('dust',polar(q,10,dir+Math.PI,8),31,29,t*40+i,0x946143,.63*fade,0,true)
    b.glow(top,10,0xff7a23,.63*fade)
  }
  // Trailing ground disturbance stays aligned to the swept direction.
  const wakes=s.reduced?2:5
  for(let i=0;i<wakes;i++) {
    const q=b.floor(polar(start,length*Math.max(0,u-i*.07),dir),2)
    b.arc(q,width*(.37+i*.075),dir-1.2,dir+1.2,1.15,0xc78237,.38*fade*(1-i/wakes),0,true)
  }
}

function earthquake(b,models,s,p,t,f) {
  models.render('wcfx_sAOeq',p,null,t,s.life,Math.min(2.5,s.radius/95))
  const phase=cycle(t*1.4), shake=Math.sin(phase*Math.PI), alpha=f*(.45+.55*shake)
  const cracks=s.reduced?4:8, segs=s.reduced?4:6
  for(let i=0;i<cracks;i++) {
    const a=i*TAU/cracks+s.seed*.14
    let last=b.floor(polar(p,s.radius*.07,a),2)
    for(let j=1;j<=segs;j++) {
      const q=b.floor(polar(p,s.radius*(.08+.84*j/segs),a+(hash(s.seed+i*13+j*5)-.5)*.37),2)
      b.ink.link(last,q,1.45,0x402d22,alpha)
      b.line(last,q,.52,0xcb7735,.63*alpha,.27)
      last=q
    }
    const base=b.floor(polar(p,s.radius*(.36+.45*hash(i+s.seed)),a+.12),2)
    const top=polar(base,8,a,4+shake*(12+hash(i+37)*18))
    b.shard(base,top,4+s.radius*.022,s.pal,alpha)
    if(!s.reduced)b.sprite('dust',lift(base,10+phase*12),36,22,phase*63,0x916b47,.6*alpha,0,true)
  }
}

function frostNova(b,models,s,p,t,f) {
  const u=sat(t/s.life), strength=f*(1-u), spread=sat(t*5)
  models.render('wcfx_sAUfn',p,null,t,s.life,Math.min(2.5,s.radius/40))
  b.sprite('ice',lift(p,4),Math.min(116,s.radius*1.7),Math.min(76,s.radius),0,0x9edfff,.8*strength)
  b.arc(p,s.radius*spread,0,TAU,1.9,0x71caff,.8*strength,0,true)
  b.arc(p,s.radius*spread*.64,0,TAU,.7,0xd6faff,.72*strength,0,true)
  const spikes=s.reduced?7:14
  for(let i=0;i<spikes;i++) {
    const a=i*TAU/spikes+s.seed, d=s.radius*(.26+.63*hash(i+s.seed))*spread
    const q=b.floor(polar(p,d,a),2), tip=polar(q,12,a,(14+hash(i)*22)*Math.sin(u*Math.PI)*2)
    b.shard(q,tip,3.8,s.pal,.87*strength)
    if(!s.reduced)b.sprite('cold',lift(q,11),15,24,i,0xa7ecff,.86*strength,-.45*Math.cos(a),true)
  }
  b.glow(lift(p,11),27,0x6acaff,.66*strength)
  if(!s.reduced)b.pulse(p,0x5bbcff,4.5*strength)
}

function deathAndDecay(b,s,p,t,f) {
  const plumes=s.reduced?7:15
  for(let i=0;i<plumes;i++) {
    const u=cycle(t*.83+hash(i+s.seed)), q=floorSpread(b,p,s.radius*.89,s.seed+i*19)
    const pressure=Math.sin(u*Math.PI), h=7+56*u
    b.ink.glow(lift(q,5),Math.min(27,s.radius*.25),0x36263b,.5*f*pressure)
    const head=polar(q,8*Math.sin(u*4+i),i,h)
    b.sprite('whisp',head,24,33,u*63,0xad50b1,.83*f*pressure,-.2)
    if(!s.reduced)b.sprite('dust',lift(q,11+24*u),34,28,u*63,0x39293e,.48*f*pressure,0,true)
    b.line(lift(q,3),head,1.6,0xb750c1,0,.34,.64*f*pressure)
    b.glow(head,6.6,0xd774d6,.62*f*pressure)
  }
}

function carrionSwarm(b,s,p,t,f) {
  const {start}=s, dir=Math.atan2(p.z-start.z,p.x-start.x)
  const distance=s.wave?.reach ?? 300, count=s.reduced?8:18
  const near=s.wave?.near ?? 37.5, far=s.wave?.far ?? 112.5
  for(let i=0;i<count;i++) {
    const u=sat((t-i*.015)/(s.waveSeconds ?? .64))
    if(u===0 && i>0)continue
    const width=(near+(far-near)*u)*(hash(i+s.seed)*2-1)
    const q=polar(start,distance*u,dir,0)
    const pos=polar(q,width,dir+Math.PI/2,8+hash(i)*15+7*Math.sin(t*12+i))
    pos.y=Math.max(pos.y,b.height(pos.x,pos.z)+13)
    const alpha=f*sat((1-u)*4+.2)
    if(!b.sprite('bat',pos,30+hash(i)*6,24,t*20+i,0xd0b1ca,alpha,.52*Math.sin(i+t),true)) {
      for(const side of [-1,1]){
        const wing=polar(pos,side*12,dir+Math.PI/2,7*Math.sin(t*23+i))
        b.ink.tri(pos,wing,polar(pos,8,dir+Math.PI,-4),0x50364f,alpha)
        b.line(pos,wing,.6,0xb881bc,alpha,.08)
      }
    }
    if(!s.reduced)b.sprite('whisp',polar(pos,12,dir+Math.PI,-2),19,15,u*63,0x944b97,.42*alpha)
    b.glow(pos,7,0xa14fab,.43*alpha)
  }
}

function entanglingRoots(b,models,s,p,t,f) {
  const size=Math.min(46,Math.max(27,s.radius)), growth=sat(t*3.5)
  const skin=models.render('wcfx_sAEer',p,null,t,s.life,1.14)
  const roots=s.reduced?4:(skin?5:8), segs=s.reduced?5:9
  for(let i=0;i<roots;i++) {
    const a=i*TAU/(s.reduced?4:8)+s.seed*.17
    let last=b.floor(polar(p,size,a),1.5)
    for(let j=1;j<=segs;j++) {
      const u=j/segs*growth, angle=a+u*2.6
      const end=polar(p,size*(1-.68*u),angle,3+u*31+3*Math.sin(u*6+i+t*1.6))
      end.y=Math.max(end.y,b.height(end.x,end.z)+1.5)
      b.ink.link(last,end,3.1*(1-u)+.7,0x614629,f)
      b.line(last,end,.65,0x9dbb5d,.63*f,.28)
      if(!s.reduced && (j===4||j===7)) {
        const leaf=polar(end,7,angle+.8,6)
        b.ink.link(end,leaf,1.2,0x668943,f,.3)
        if(!b.sprite('leaves',leaf,10,11,t*8+i,0x91de46,.9*f,i,true))
          b.ink.tri(end,leaf,polar(leaf,5,angle-1,-1),0x558b35,f)
      }
      last=end
    }
  }
}

function starfall(b,s,p,t,f) {
  const count=s.reduced?7:16
  for(let i=0;i<count;i++) {
    const clock=t*1.14+hash(i+s.seed), k=Math.floor(clock)*109+i*31+s.seed
    const u=cycle(clock), q=floorSpread(b,p,s.radius*.92,k)
    if(u<.72) {
      const v=u/.72, head=polar(q,8*(1-v),.2,(150+hash(k+1)*50)*(1-v))
      b.line(lift(head,48),head,1.5,0x81cdff,0,3.4,.82*f)
      b.line(lift(head,27),head,.65,0xe7fdff,0,1.45,f)
      if(!s.reduced)b.sprite('flash',head,32,43,0,0xd3f7ff,.8*f)
      b.glow(head,10,0x9de4ff,.56*f)
      b.line(lift(head,-8),lift(head,9),.85,0xffffff,f)
      b.line(polar(head,-6,0),polar(head,6,0),.85,0xffffff,f)
    }else {
      const v=(u-.72)/.28, alpha=(1-v)*f
      b.arc(q,7+v*15,0,TAU,.72,0xd7fbff,alpha,0,true)
      if(!s.reduced)b.sprite('flash',lift(q,9),27,30,0,0xb9f4ff,.63*alpha)
      b.glow(lift(q,7),14,0x83eaff,.65*alpha)
    }
  }
}

function manaBurn(b,s,center,t,f) {
  const alpha=f*sat(1-t/.46), u=sat(t/.2)
  // A tightly focused ray and the short hollow burst at the struck target.
  const end=s.start.clone().lerp(center,sat(t*13))
  b.line(s.start,end,2.6,0x67cb36,.30*alpha,1.2,.7*alpha)
  b.line(s.start,end,.65,0xd6ffb0,.88*alpha,.3)
  const rays=s.reduced?4:7
  for(let i=0;i<rays;i++) {
    const a=i*TAU/rays+Math.sin(i+s.seed)
    const q=polar(center,7+u*17,a,Math.sin(t*8+i)*9)
    b.line(center,q,1.35,0xc7ef54,.72*alpha,.13,0)
    b.glow(q,4,0x99ed42,.64*alpha)
  }
  if(!s.reduced)b.sprite('sparks',center,32,32,t*21,0xcdff88,alpha)
  b.glow(center,13,0xafe43c,.67*alpha)
}

function fanOfKnives(b,s,p,t,f) {
  const u=sat(t/.53), radius=Math.max(30,s.radius), alpha=f*sat((1-u)*5)
  const knives=s.reduced?8:14
  for(let i=0;i<knives;i++) {
    const a=i*TAU/knives+s.seed*.29, q=polar(p,6+(radius-6)*u,a,22+5*Math.sin(i*1.9))
    q.y=Math.max(q.y,b.height(q.x,q.z)+8)
    const rear=polar(q,12,a+Math.PI)
    const side=polar(rear,4,a+Math.PI/2), other=polar(rear,-4,a+Math.PI/2)
    b.ink.tri(q,side,other,0x8fabc2,alpha)
    b.line(q,side,.78,0xd9ffff,alpha)
    b.line(q,polar(rear,22,a+Math.PI),1.15,0x84cbdd,.66*alpha,.2,0)
    if(!s.reduced)b.glow(q,6,0xc5efff,.56*alpha)
  }
}

// Optional broken-channel / dispel shatter cue if index.mjs pushes a short
// `plan: {shape: 'interrupt', tone, mode: 'flash'}` event on forced interrupt.
export function drawSpellInterrupt(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u)**2
  const [edge,hot]=s.pal, r=Math.min(48,Math.max(18,s.radius||24))
  const shards=s.reduced?3:6
  for(let i=0;i<shards;i++) {
    const a=i*TAU/shards+s.seed*.3
    b.arc(p,r*(.65+.45*u),a,a+.7,1.25,edge,fade,12+10*u)
    const rim=polar(p,r*(.7+.55*u),a+.35,14+12*u)
    b.line(rim,polar(rim,8,a+.35,6),1.1,hot,fade,.2,0)
  }
}

export function drawSpellField(b,models,s,p,center,t,f) {
  if(s.plan.shape==='interrupt') {
    drawSpellInterrupt(b,s,p,t,f)
    return true
  }
  // ID and the event's actual plan shape are both required. This lets the
  // existing proc/interrupt/contact paths keep their own event semantics.
  switch(s.id+':'+s.plan.shape) {
    case 'AHbz:shower': blizzard(b,s,p,t,f);return true
    case 'AHfs:fire': flameStrike(b,s,p,t,f);return true
    case 'AHhb:holy': holyLight(b,s,p,t,f);return true
    case 'AOcl:arc': chainLightning(b,s,center,t,f);return true
    case 'AOww:blades': axeWhirl(b,s,p,t,f);return true
    case 'AOsh:wave': shockwave(b,s,p,t,f);return true
    case 'AOeq:quake': earthquake(b,models,s,p,t,f);return true
    case 'AUfn:frost': frostNova(b,models,s,p,t,f);return true
    case 'AUdd:decay': deathAndDecay(b,s,p,t,f);return true
    case 'AUcs:bats': carrionSwarm(b,s,p,t,f);return true
    case 'AEer:roots': entanglingRoots(b,models,s,p,t,f);return true
    case 'AEsf:shower': starfall(b,s,p,t,f);return true
    case 'AEmb:arc': manaBurn(b,s,center,t,f);return true
    case 'AEfk:fan': fanOfKnives(b,s,p,t,f);return true
  }
  return drawHumanSpellField(b,models,s,p,center,t,f) ||
    drawOrcSpellField(b,models,s,p,center,t,f) ||
    drawUndeadSpellField(b,models,s,p,center,t,f) ||
    drawNightElfSpellField(b,models,s,p,center,t,f)
}

// Only spell-specific flights enter these paths. The existing weapon shots,
// other spells, socket/visibility lookup and confirmed fatal landing remain
// the responsibility of the flight/event lifecycle above this drawing layer.
export function drawSpellTravel(b,s,p,dir,skin,age,trail) {
  if(s.id==='AHtb') {
    const steps=s.reduced?3:5
    for(let i=1;i<=steps;i++) {
      const q=trail(i/steps), prev=trail((i-1)/steps), a=age*21+i*1.65
      b.line(prev,q,2.8*(1-i/(steps+1)),0x438bff,.6-i*.08,.1,.1)
      b.line(polar(prev,5,a,2),polar(q,7,a+.95,1),.73,0xc6e8ff,.9-i*.12,.1)
    }
    if(!skin) {
      const rear=p.clone().addScaledVector(dir,-13)
      const cross=Math.atan2(dir.z,dir.x)+Math.PI/2+age*12
      const left=polar(p,9,cross,5),right=polar(p,-9,cross,-5)
      b.ink.link(rear,p,2.4,0x8a928e,1)
      b.ink.link(left,right,5.7,0x62788d,1)
      b.line(left,right,1.2,0xcce4ff,.96)
    }
    if(!s.reduced)b.sprite('sparks',p,30,31,age*22,0x8bcaff,.68)
    b.glow(p,21,0x428dff,.72)
    if(!s.reduced)b.pulse(p,0x528fff,2.5)
    return true
  }
  if(s.id==='AUdc') {
    // A dense emerald head and trailing separated motes with dark centres.
    const steps=s.reduced?3:7
    for(let i=1;i<=steps;i++) {
      const q=trail(i/steps), fade=(1-i/(steps+1))*.86
      const smoke=polar(q,4+i*.72,age*13+i*2.4,Math.sin(i)*5)
      if(!s.reduced)b.sprite('whisp',smoke,22-i*1.7,29-i*1.9,age*49+i*5,0x78ed44,fade)
      b.ink.glow(smoke,8-i*.65,0x26442a,fade*.78)
      b.glow(smoke,5.2-i*.42,0x98fa56,fade)
    }
    if(!skin) {
      const back=p.clone().addScaledVector(dir,-12)
      b.ink.glow(back,8,0x234025,.9)
      b.glow(p,8,0xc8ff80,.94)
    }
    b.sprite('whisp',p,29,33,age*49,0x6ee338,.83)
    b.glow(p,17,0x64d92d,.72)
    if(!s.reduced)b.pulse(p,0x6bd934,2.8)
    return true
  }
  return drawOrcSpellTravel(b,s,p,age,trail) ||
    drawUndeadSpellTravel(b,s,p,age,trail) ||
    drawNightElfSpellTravel(b,s,p,dir,skin,age,trail)
}

export function drawSpellLanding(b,s,p,age) {
  const u=sat(age/.34), alpha=(1-u)**2
  if(s.id==='AHtb') {
    if(!s.reduced)b.sprite('sparks',p,46,43,u*3,0xcbf0ff,alpha)
    b.glow(p,29,0x428eff,alpha)
    const forks=s.reduced?4:9
    for(let i=0;i<forks;i++) {
      const q=polar(p,6+u*25,s.seed+i*2.4,Math.sin(u*Math.PI)*18)
      b.line(p,q,1.65,0x8ac9ff,alpha,.14,0)
      if(!s.reduced)b.line(q,polar(q,9,s.seed+i,6),.55,0xcfefff,alpha,.08,0)
    }
    if(!s.reduced)b.pulse(p,0x729cff,5.6*alpha)
    return true
  }
  if(s.id==='AUdc') {
    b.glow(p,21,0x6cdf31,alpha)
    if(!s.reduced)b.sprite('whisp',p,39,36,u*63,0x9fec43,alpha)
    const motes=s.reduced?4:8
    for(let i=0;i<motes;i++) {
      const q=polar(p,4+u*22,s.seed+i*2.4,4+10*u*hash(i))
      b.ink.glow(q,7,0x30482d,.7*alpha)
      b.glow(q,5,0xb6f665,.83*alpha)
      b.line(p,q,1.2,0x8de749,.44*alpha,.13,0)
    }
    if(!s.reduced)b.pulse(p,0x74d844,4.4*alpha)
    return true
  }
  return drawOrcSpellLanding(b,s,p,age) ||
    drawUndeadSpellLanding(b,s,p,age) ||
    drawNightElfSpellLanding(b,s,p,age)
}
