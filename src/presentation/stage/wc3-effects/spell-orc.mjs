// PLACEHOLDER_WC3: bespoke Horde (Orc) hero & unit spell compositions.
// Keeps the 4 P0 signatures (AOcl, AOsh, AOeq, AOww) in spell-art.mjs while
// giving Healing Wave, Voodoo, Wards, Bloodlust, Lightning Shield, Spirit Link,
// Purge, Ensnare and Reincarnation unmistakable tribal silhouettes.
import {polar,sat,hash} from './brush.mjs'
import {
  TAU,cycle,lift,lod,floorSpread,safeDir,safeSpan,
  waveRibbon,flowBeads,crownHalo,columnShaft,lightPulse,
} from './spell-shared.mjs'

// AOwk / ANwk — Wind Walk: burst of departure wind-dust & sleek low-drag speed streamers.
function windWalk(b,s,p,t,f) {
  const onset=sat(1-t/.38)
  if(onset>0) {
    b.arc(p,24*(1.25-.4*onset),0,TAU,1.3,0x9ad8ff,onset*f,4,true)
    for(let i=0;i<lod(s,6,3);i++) {
      const a=i*TAU/6+t*6, q=polar(p,12+16*(1-onset),a,6+14*(1-onset))
      if(!s.reduced) b.sprite('dust',q,22,15,i*6,0xc8c0ae,onset*f*.52,a,true)
      b.line(q,polar(q,9,a+.8,5),1.1,0xd8f4ff,onset*f*.8,.2,0)
    }
  }
  const ribbons=lod(s,3,2)
  for(let i=0;i<ribbons;i++) {
    const a=t*5.4+i*TAU/ribbons
    b.arc(p,15+i*2.5,a,a+1.8,.65,0x8fd0ff,f*.48,7+i*7)
  }
}

// AOmi — Mirror Image: splitting horizontal blade-mirage silhouettes & smoke veil.
function mirrorImage(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  for(const side of [-1,0,1]) {
    const ghost=polar(p,side*26*sat(t*3.6),s.seed*.5,0)
    b.line(lift(ghost,4),lift(ghost,44),side===0?2.4:1.6,0x7fc4ff,fade*(side===0?.85:.62),.4,0)
    b.arc(ghost,12,t*4+side,t*4+side+3.4,.75,0xe2f8ff,fade*.68,18)
    if(!s.reduced && side!==0) b.sprite('wispy',lift(ghost,20),28,34,u*3,0xa9d7ff,fade*.46,0,true)
  }
}

// AOfs — Far Sight: hovering ancestral wolf-eye spirit lens & sweeping astral horizon.
function farSight(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(46,s.radius||90), fade=f*(1-u*.45)
  const totem=lift(p,56+4*Math.sin(t*3.5))
  b.arc(p,r*sat(t*3.4),0,TAU,1.3,0x5baeff,fade*.7,0,true)
  b.arc(p,r*.65*sat(t*3.4),t*1.6,t*1.6+4.1,.8,0xdaf6ff,fade*.65,3,true)
  // Twin lupine spirit eyes & downward vision rays.
  for(const side of [-1,1]) {
    const eye=polar(totem,7*side,0,0)
    b.line(polar(eye,-5*side,.35*side,-2),polar(eye,5*side,.35*side,2),1.7,0xe8ffff,fade)
    b.glow(eye,7.5,0x4da4ff,fade*.9)
    b.line(eye,polar(p,r*.52,t*1.5+side*1.2,2),1.1,0x58a8ff,fade*.36,.2,0)
  }
}

// AOsf — Feral Spirit: twin ancestral spirit-wolf vortices & turquoise lightning mist.
function feralSpirit(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  for(const side of [-1,1]) {
    const den=b.floor(polar(p,20*side,s.seed*.3),1.5)
    b.arc(den,17*sat(t*4),0,TAU,1.2,0x22e4b4,fade*.84,0,true)
    const steps=lod(s,10,5)
    let prev=den
    for(let i=1;i<=steps;i++) {
      const v=i/steps, a=side*t*5+v*TAU*1.1
      const q=polar(den,15*(1-v*.55),a,3+v*46)
      b.line(prev,q,1.8*(1-v*.4),i%2?0x22e4b4:0xd5fff0,fade*.82)
      prev=q
    }
    b.glow(lift(den,18),15,0x1cd9a8,fade*.68)
    if(!s.reduced) b.sprite('whisp',lift(den,22),26,32,u*60,0x64f7cc,fade*.62)
  }
}

// AOhw — Healing Wave: smooth golden-emerald Loa serpent ribbon (NEVER jagged lightning!).
function healingWave(b,s,center,t,f) {
  const fade=f*sat(1-t/.42)
  if(safeSpan(s.start,center)>6) {
    waveRibbon(b,s.start,center,t,[0x6ef04f,0xfff69e],fade,{
      strands:lod(s,3,2),steps:lod(s,16,9),amp:10,arc:16,width:1.65,speed:9,phase:s.seed,
    })
  }
  const foot=b.floor(center.clone(),2)
  b.arc(foot,14+14*sat(t*4),0,TAU,1.15,0x86f556,fade*.82,0,true)
  const sparks=lod(s,6,3)
  for(let i=0;i<sparks;i++) {
    const a=i*TAU/sparks+t*3, q=polar(foot,10+8*sat(t*3),a,8+26*sat(t*3))
    b.glow(q,4.5,0xfff59d,fade*.85)
  }
  b.glow(center,18,0x74eb49,fade*.76)
  lightPulse(b,s,center,0x92f556,3.4*fade)
}

// AOhx — Hex: colorful voodoo smoke puff & orbiting tribal charm masks.
function voodooHex(b,s,p,t,f) {
  const onset=sat(1-t/.44), head=lift(p,36+Math.sin(t*4.5)*3)
  if(onset>0) {
    for(let i=0;i<lod(s,7,3);i++) {
      const a=i*TAU/7+s.seed, q=polar(lift(p,15),8+19*(1-onset),a,10*(1-onset))
      if(!s.reduced) b.sprite('dust',q,24,22,i*7,i%2?0x7ee653:0xd968ff,onset*f*.68,a,true)
      b.glow(q,8,i%2?0x75f048:0xff9f38,onset*f*.75)
    }
  }
  const charms=lod(s,3,2)
  for(let i=0;i<charms;i++) {
    const a=t*2.8+i*TAU/charms, q=polar(head,13,a,3*Math.sin(a*2))
    b.shard(lift(q,-4.5),lift(q,4.5),2.4,[0x6ae64c,0xfff39e,0x5a2b18],f*.88)
  }
  b.arc(head,13,-t*2,-t*2+4.8,.75,0x76eb52,f*.72)
}

// Wards — AOsw (Serpent), Ahwd (Healing), Asta (Stasis Trap), Aeye (Sentry): four distinct totems.
function serpentWard(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  const top=lift(p,54*sat(t*4.5))
  b.ink.link(p,top,3.2,0x4b2416,fade,1.8)
  // Coiled fire-cobra spiral wrapping up the stake + fiery jaws at apex.
  let prev=lift(p,4)
  const coils=lod(s,12,6)
  for(let i=1;i<=coils;i++) {
    const v=i/coils, q=polar(p,11*(1-v*.45),t*5+v*TAU*1.6,4+v*48)
    b.line(prev,q,1.7,v>.75?0xffe588:0xff5a1a,fade*.9)
    prev=q
  }
  if(!s.reduced) b.sprite('flame',top,22,28,t*10,0xff7f24,fade*.95)
  b.glow(top,15,0xff5918,fade*.85)
}

function healingWard(b,s,p,t,f) {
  const r=Math.max(36,s.radius||58)
  b.ink.link(p,lift(p,42),2.8,0x4e3922,f,1.8)
  b.glow(lift(p,44),13,0x7ff256,f*.9)
  const rings=lod(s,3,2)
  for(let i=0;i<rings;i++) {
    const w=cycle(t*.95+i/rings)
    b.arc(p,8+w*(r-8),0,TAU,1.15*(1-w*.6),0x8cf75c,f*(1-w)*.82,2,true)
  }
  const motes=lod(s,8,3)
  for(let i=0;i<motes;i++) {
    const v=cycle(t*1.1+i/motes), q=floorSpread(b,p,r*.85,s.seed+i*19)
    b.glow(lift(q,5+v*28),4,0xeaff9e,f*(1-v)*.76)
  }
}

function stasisTrap(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), settle=1-.35*u
  b.seal(p,22,t*1.5,[0x4ea8ff,0xe8ffff,0x223c7a],f*settle,lod(s,6,4))
  for(let i=0;i<lod(s,4,2);i++) {
    const a=i*TAU/4+t*3
    b.line(polar(p,6,a,2),polar(p,19,a+.35,9*(1-u*.5)),1.2,0xbef3ff,f*settle)
  }
  b.glow(lift(p,7),13,0x4da2ff,f*.65*settle)
}

function sentryWard(b,s,p,t,f) {
  const eye=lift(p,48+3*Math.sin(t*3))
  b.ink.link(p,lift(p,36),2.4,0x3a3248,f*.85,1.4)
  b.arc(eye,11,0,TAU,.85,0x67c8ff,f*.85)
  b.glow(eye,9,0x46b8ff,f*.92)
  b.glow(eye,3.6,0xffffff,f)
  b.arc(p,28,t*1.8,t*1.8+2.6,.85,0x6bc4ff,f*.55,2,true)
}

// AOvd — Big Bad Voodoo: rhythmic Loa drum-beat waves reaching full `s.radius` & orbiting spirit masks.
function bigBadVoodoo(b,s,p,t,f) {
  const r=Math.max(75,s.radius||270), beat=cycle(t*1.5)
  // Expanding invulnerability drum-wave reaching the real sanctuary perimeter.
  b.arc(p,24+beat*(r-24),0,TAU,1.8*(1-beat*.65),0xffb938,f*(1-beat)*.85,2,true)
  // Vulnerable channelling Shadow Hunter spotlight at centre.
  columnShaft(b,s,p,16,78,[0xef3846,0xffe49c,0x7d1424],f*.74)
  const masks=lod(s,6,3)
  for(let i=0;i<masks;i++) {
    const a=t*1.35+i*TAU/masks
    const q=b.floor(polar(p,Math.min(r*.72,115),a),14+5*Math.sin(t*4+i))
    b.shard(lift(q,-7),lift(q,7),3.6,[0xffae34,0xfff3b8,0x8f1d24],f*.84)
    b.glow(q,11,0xff9e2c,f*.58)
  }
  lightPulse(b,s,p,0xff9c2a,(3.5+2.5*(1-beat))*f,Math.min(240,r))
}

// AOws / Awrs — War Stomp: heavy cleft-hoof earth crater, concentric dirt rings & flying boulders.
function warStomp(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), spread=sat(t*4.4), fade=f*(1-u*.78)
  const r=Math.max(45,s.radius||92)
  b.arc(p,r*spread,0,TAU,2.7,0xe27d2c,fade,0,true)
  b.arc(p,r*spread*.55,0,TAU,1.2,0xffdaa0,fade*.76,0,true)
  const rocks=lod(s,11,5)
  for(let i=0;i<rocks;i++) {
    const a=i*TAU/rocks+s.seed*.19
    const dist=r*(.42+.54*hash(i+11))*spread
    const base=b.floor(polar(p,dist,a),1.5)
    const h=Math.sin(u*Math.PI)*(18+28*hash(i*5))
    b.shard(base,polar(base,9,a,4+h),4.2+3*hash(i),s.pal,fade)
    if(!s.reduced) b.sprite('dust',lift(base,8+u*14),34,22,u*58,0xa68362,fade*.66,a,true)
  }
  lightPulse(b,s,p,0xe07a28,4.2*fade,r*1.2)
}

// AOre / Aast / AIrc — Reincarnation & Ancestral Spirit: Tauren totem column & rising turquoise souls.
function ancestralRebirth(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.4)
  const r=Math.min(54,Math.max(28,s.radius||48))
  columnShaft(b,s,p,18,108,[0x1ee2af,0xd8fff0,0x0a6c52],fade)
  // Totemic horned spirit-wings rising at chest height (never a Human cross).
  const crest=lift(p,42+14*sat(t*2.6))
  for(const side of [-1,1]) {
    const mid=polar(crest,13*side,0,4), horn=polar(crest,21*side,0,16)
    b.line(crest,mid,2.3,0x24e8b5,fade)
    b.line(mid,horn,1.5,0xdffff3,fade,.3,0)
  }
  const spirits=lod(s,8,4)
  for(let i=0;i<spirits;i++) {
    const v=cycle(t*1.2+i/spirits), a=t*2.4+i*TAU/spirits
    const q=polar(p,r*(.3+.5*hash(i)),a,6+64*v)
    b.glow(q,5.5,0xb8ffea,fade*(1-v)*.86)
    b.line(lift(q,-11),q,1.1,0x1ce0ad,fade*(1-v)*.75,.2,0)
  }
}

// Ablo / ACbb — Bloodlust: blazing crimson-amber claw orbs at hands/shoulders (compact for armies!).
function bloodlust(b,s,p,t,f) {
  const onset=sat(1-t/.38)
  if(onset>0) b.arc(p,20*sat(t*6),0,TAU,1.4,0xff3a2e,onset*f,2,true)
  for(const side of [-1,1]) {
    const paw=polar(p,13*side,t*1.6,24+3*Math.sin(t*7+side))
    b.glow(paw,8.5,0xf22238,f*.78)
    b.glow(paw,4,0xffcf86,f*.92)
    if(!s.reduced) b.sprite('flame',paw,14,19,t*10+side,0xff5226,f*.72)
  }
}

// Absk / Afzy — Berserk / Frenzy: rapid crimson adrenaline spikes & speed streaks around torso.
function berserkRage(b,s,p,t,f) {
  const spikes=lod(s,5,3)
  for(let i=0;i<spikes;i++) {
    const v=cycle(t*2.6+i/spikes), a=i*TAU/spikes+t*1.4
    const low=polar(p,12,a,10+v*14), high=polar(p,16,a,22+v*20)
    b.line(low,high,1.45,0xf51c42,f*Math.sin(v*Math.PI),.25,0)
  }
  b.arc(p,15,t*6,t*6+2.6,.85,0xff9e6e,f*.65,20)
}

// Alsh / ACls — Lightning Shield: three orbiting ball-lightning spheres crackling to damage radius.
function lightningShield(b,s,p,t,f) {
  const orbitR=Math.min(30,Math.max(19,(s.radius||48)*.45))
  const balls=3
  for(let i=0;i<balls;i++) {
    const a=t*4.4+i*TAU/balls
    const orb=polar(p,orbitR,a,20+4*Math.sin(a*2))
    const next=polar(p,orbitR,a+TAU/balls,20+4*Math.sin((a+TAU/balls)*2))
    b.glow(orb,10,0x4da2ff,f*.88)
    b.glow(orb,4.4,0xffffff,f)
    if(!s.reduced) b.sprite('volts',orb,18,18,t*16+i,0xd6f6ff,f*.8,a)
    // Short jagged electric chord linking the 3 orbiting spheres.
    const mid=orb.clone().lerp(next,.5)
    mid.y+=(hash(Math.floor(t*22)+i*7)-.5)*9
    b.line(orb,mid,1.1,0x9ed8ff,f*.72)
    b.line(mid,next,1.1,0x55a4ff,f*.72)
  }
  if(s.radius>24) b.arc(p,Math.min(75,s.radius),0,TAU,.5,0x58a6ff,f*.28,2,true)
}

// Apg2 / ACpu — Purge: clamping static-lightning cage grounding the victim's feet.
function shamanPurge(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), clamp=sat(t*5), fade=f*(1-u*.5)
  const r=22*(1.3-.42*clamp)
  const bars=lod(s,5,3)
  for(let i=0;i<bars;i++) {
    const a=i*TAU/bars+Math.floor(t*20)*.08
    const top=polar(p,r*.75,a,42*(1-.25*u)), foot=polar(p,r,a+.18,2)
    const kink=top.clone().lerp(foot,.52)
    kink.x+=(hash(i*13+Math.floor(t*24))-.5)*7
    b.line(top,kink,1.5,0x82c8ff,fade)
    b.line(kink,foot,1.5,0xe6fbff,fade)
  }
  b.arc(p,r,0,TAU,1.25,0x58a8ff,fade*.85,2,true)
  if(!s.reduced) b.sprite('sparks',lift(p,18),32,32,t*20,0xc6f0ff,fade*.85)
}

// Adcn / ACdm / ACd2 — Disenchant: sweeping turquoise ancestral wind-wave cleansing the area.
function disenchantWave(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(44,s.radius||90), fade=f*(1-u*.65)
  const sweep=r*sat(t*3.5)
  b.arc(p,sweep,0,TAU,2,0x49c6ff,fade,0,true)
  const gusts=lod(s,8,4)
  for(let i=0;i<gusts;i++) {
    const a=i*TAU/gusts+t*2.4
    b.arc(p,sweep*(.45+.4*hash(i)),a,a+1.25,.95,0xd2fff6,fade*(1-u),6+18*u)
  }
}

// Aspl — Spirit Link: ancestral totem-chain beads uniting linked allies + soul-bond rings.
function spiritLink(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  if(safeSpan(s.start,center)>6) {
    waveRibbon(b,s.start,center,t,[0x24e5b5,0xe2fff5],fade*.86,{
      strands:2,steps:lod(s,12,6),amp:5,arc:12,width:1.2,speed:5.5,
    })
    flowBeads(b,s.start,center,t,[0x66f08c,0xf0fff8],fade,lod(s,3,1),12,1.6,6)
  }
  b.arc(p,18,t*2,t*2+4.8,1.05,0x2ae8b8,fade*.8,3,true)
  b.glow(center,14,0x26e2b0,fade*.68)
}

// Acpf — Corporeal / Ethereal Form: swirling white-turquoise spirit-walker mist transition.
function spiritWalkerMorph(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const spirals=lod(s,3,2), steps=lod(s,10,6)
  for(let k=0;k<spirals;k++) {
    let prev
    for(let i=0;i<=steps;i++) {
      const v=i/steps, q=polar(p,18*(1-v*.45),t*6+v*TAU+k*TAU/spirals,3+v*46)
      if(prev) b.line(prev,q,1.6,k%2?0x26e5b5:0xe8fff8,fade*.82)
      prev=q
    }
  }
  if(!s.reduced) b.sprite('whisp',lift(p,24),34,40,u*60,0x98ffe2,fade*.72)
}

// Adev — Kodo Devour: snapping crimson-bone jaws clamping inward & gulp dust puff.
function kodoDevour(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), bite=sat(t*6), fade=f*(1-u*.55)
  for(const jaw of [-1,1]) {
    const y=22+jaw*18*(1-bite*.82)
    b.arc(p,18,-.9,.9,1.8,0xef2644,fade,y)
    for(let i=-2;i<=2;i++) {
      const fang=polar(p,18,i*.38,y)
      b.shard(fang,lift(fang,-jaw*8),2.2,[0xfff3dc,0xffffff,0x8f1a28],fade)
    }
  }
  if(safeSpan(center,s.start)>8) {
    const gulp=center.clone().lerp(s.start,sat(t*3.2))
    b.glow(gulp,14*(1-u*.5),0xef2242,fade*.8)
  }
}

// Auco (Batrider aerial liquid-fire blast) vs Asds (Goblin Sapper ground demolition crater).
function unstableConcoction(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(42,s.radius||82), fade=f*(1-u*.65)
  b.glow(center,36*(1-u*.35),0xff5b18,fade)
  if(!s.reduced) b.sprite('blast',center,66,66,u*58,0xffe09a,fade)
  const drops=lod(s,12,5)
  for(let i=0;i<drops;i++) {
    const a=i*TAU/drops+s.seed, reach=r*(.3+.7*hash(i))*sat(t*4)
    const end=polar(center,reach,a,-28*u*u+12*u*(1-hash(i*3)))
    end.y=Math.max(end.y,b.height(end.x,end.z)+2)
    b.line(center.clone().lerp(end,.45),end,1.8,i%2?0xff6a1a:0xffe68a,fade,.3,0)
    if(!s.reduced && i%2===0) b.sprite('flame',end,18,22,u*4,0xff8628,fade*.8)
  }
  lightPulse(b,s,center,0xff6818,6.5*fade,r*1.5)
}

function sapperKaboom(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(52,s.radius||98), fade=f*(1-u*.55)
  const wave=r*sat(t*4.5)
  b.arc(p,wave,0,TAU,2.8,0xff6518,fade,0,true)
  b.ink.glow(lift(p,6),r*.48,0x2a1b14,fade*.62)
  if(!s.reduced) {
    b.sprite('blast',lift(p,20),78,74,u*60,0xffe4a8,fade)
    b.sprite('dust',lift(p,26+36*u),84,62,u*56,0x5e493d,fade*.76,0,true)
  }
  const debris=lod(s,12,5)
  for(let i=0;i<debris;i++) {
    const a=i*TAU/debris+s.seed*.4, d=wave*(.35+.65*hash(i+3))
    const q=polar(p,d,a,6+Math.sin(u*Math.PI)*(28+24*hash(i*7)))
    b.shard(q,polar(q,8,a,6),3.6,[0xff7420,0xffe89c,0x3d2a20],fade)
  }
  lightPulse(b,s,p,0xff6b1a,7.2*fade,r*1.6)
}

// Aens / ACen — Raider Ensnare: weighted rope-bola net burst (instant fallback & flight).
function ensnareBurst(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=22*(1.25-.4*u), fade=f*(1-u*.5)
  for(let i=0;i<lod(s,6,3);i++) {
    const a=i*TAU/6+t*3
    b.line(lift(p,30*(1-.4*u)),polar(p,r,a,3),1.1,0xebd29b,fade)
    b.glow(polar(p,r,a,3),4.2,0xc89a58,fade*.8)
  }
  b.arc(p,r,0,TAU,1.1,0xd8b574,fade,4,true)
}

export function drawOrcSpellField(b,models,s,p,center,t,f) {
  switch(s.id+':'+s.plan.shape) {
    case 'AOwk:wind':
    case 'ANwk:wind': windWalk(b,s,p,t,f); return true
    case 'AOmi:echo': mirrorImage(b,s,p,t,f); return true
    case 'AOfs:flare': farSight(b,s,p,t,f); return true
    case 'AOsf:summon': feralSpirit(b,s,p,t,f); return true
    case 'AOhw:arc': healingWave(b,s,center,t,f); return true
    case 'AOhx:hex': voodooHex(b,s,p,t,f); return true
    case 'AOsw:ward': serpentWard(b,s,p,t,f); return true
    case 'Ahwd:ward': healingWard(b,s,p,t,f); return true
    case 'Asta:ward': stasisTrap(b,s,p,t,f); return true
    case 'Aeye:ward': sentryWard(b,s,p,t,f); return true
    case 'AOvd:ward': bigBadVoodoo(b,s,p,t,f); return true
    case 'AOws:shock':
    case 'Awrs:shock': warStomp(b,s,p,t,f); return true
    case 'AOre:raise':
    case 'Aast:raise':
    case 'AIrc:raise': ancestralRebirth(b,s,p,t,f); return true
    case 'Ablo:rage':
    case 'ACbb:rage': bloodlust(b,s,p,t,f); return true
    case 'Absk:rage':
    case 'Afzy:rage': berserkRage(b,s,p,t,f); return true
    case 'Alsh:electric':
    case 'ACls:electric': lightningShield(b,s,p,t,f); return true
    case 'Apg2:dispel':
    case 'ACpu:dispel': shamanPurge(b,s,p,t,f); return true
    case 'Adcn:dispel':
    case 'ACdm:dispel':
    case 'ACd2:dispel': disenchantWave(b,s,p,t,f); return true
    case 'Aspl:link': spiritLink(b,s,p,center,t,f); return true
    case 'Acpf:echo': spiritWalkerMorph(b,s,p,t,f); return true
    case 'Adev:sacrifice': kodoDevour(b,s,p,center,t,f); return true
    case 'Auco:burst': unstableConcoction(b,s,p,center,t,f); return true
    case 'Asds:burst': sapperKaboom(b,s,p,t,f); return true
    case 'Aens:burst':
    case 'ACen:burst': ensnareBurst(b,s,p,t,f); return true
    default: return false
  }
}

export function drawOrcSpellTravel(b,s,p,age,trail) {
  if(s.id!=='Aens' && s.id!=='ACen') return false
  // Spinning 3-weight rope bola expanding toward target (never calls models.render in flight).
  const spin=age*14, r=5+8*sat(age/Math.max(.05,s.travel))
  const weights=lod(s,3,2)
  for(let i=0;i<weights;i++) {
    const a=spin+i*TAU/weights, rim=polar(p,r,a,r*.28*Math.sin(a))
    const next=polar(p,r,a+TAU/weights,r*.28*Math.sin(a+TAU/weights))
    b.line(p,rim,1.05,0xe6cb92,.92)
    b.line(rim,next,.85,0xc69b5b,.86)
    b.ink.glow(rim,3.8,0x5a3b1c,.85)
    b.glow(rim,3.2,0xfff3cb,.85)
  }
  const back=trail(1)
  b.line(back,p,1.1,0xd8b474,.45,.3,.1)
  return true
}

export function drawOrcSpellLanding(b,s,p,age) {
  if(s.id!=='Aens' && s.id!=='ACen') return false
  const u=sat(age/.32), fade=(1-u)**2
  b.arc(p,14+14*u,0,TAU,1.2,0xdab878,fade,2,true)
  for(let i=0;i<lod(s,6,3);i++) {
    const a=i*TAU/6+s.seed, q=polar(p,18*u+5,a,4+(1-u)*14)
    b.line(p,q,1.1,0xfff2c6,fade)
    if(!s.reduced && i%2===0) b.sprite('dust',q,22,15,u*45,0xa58663,fade*.58,a,true)
  }
  return true
}
