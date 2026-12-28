// PLACEHOLDER_WC3: bespoke Night Elf & Neutral Tavern hero/unit spell compositions.
// Keeps the 4 Night Elf P0 signatures (AEer, AEsf, AEmb, AEfk) in spell-art.mjs
// while fixing Immolation & Rejuvenation occlusion, Blink silhouette, Tranquility
// rain, Wisp Detonate supernova, Mana Flare channel+lash, Moon Well arc, Shadow
// Strike flight, and the eight Neutral Tavern heroes' signature abilities.
import {polar,sat,hash} from './brush.mjs'
import {
  TAU,cycle,lift,lod,floorSpread,safeDir,safeSpan,
  waveRibbon,flowBeads,crownHalo,columnShaft,lightPulse,
} from './spell-shared.mjs'

// AEim — Demon Hunter Immolation activation: tight fel-emerald ignition burst (no 120-tall pillars!).
function immolationBurst(b,s,p,t,f) {
  const onset=sat(1-t/.55), r=Math.min(54,Math.max(24,s.radius||48))
  if(onset>0) b.arc(p,r*sat(t*4),0,TAU,1.8,0x7cf83a,onset*f,2,true)
  const tongues=lod(s,8,4)
  for(let i=0;i<tongues;i++) {
    const a=t*3.2+i*TAU/tongues, c=polar(p,18,a,13+5*Math.sin(t*7+i))
    if(!s.reduced && b.sprite('flame',c,16,24,t*10+i,0x8eff36,f*.82)) {
      b.glow(c,7.5,0x64e628,f*.44)
    } else {
      b.line(lift(c,-8),lift(c,10),1.8,0x76f636,f*.82,.3,0)
      b.glow(c,7,0xd8ff96,f*.65)
    }
  }
}

// AEme — Demon Hunter Metamorphosis: dark-fel shadow-flame eruption & twin demonic wings.
function metamorphosis(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), rise=sat(t*3.4), fade=f*(1-u*.4)
  const core=lift(p,24+16*rise)
  b.ink.glow(core,30,0x150d24,fade*.84)
  b.arc(p,44*sat(t*3.8),0,TAU,2.2,0x78f838,fade,2,true)
  columnShaft(b,s,p,17,98,[0x6ef034,0xe8ffad,0x1b0e2e],fade*.82)
  const ribs=lod(s,6,3)
  for(const side of [-1,1]) {
    let prev=core
    for(let i=1;i<=ribs;i++) {
      const v=i/ribs, tip=polar(core,(14+36*v)*rise,side*(.3+v*.9),12+22*Math.sin(v*Math.PI))
      b.ink.tri(core,prev,tip,0x1f1133,fade*.84)
      b.line(prev,tip,2.2*(1-v*.4),0x82fa3e,fade*.95)
      prev=tip
    }
  }
  lightPulse(b,s,core,0x78f635,6.4*fade,135)
}

// AEfn — Force of Nature: emerald grove whirlwind, rising leaves & awakening bark roots.
function forceOfNature(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(46,s.radius||90), fade=f*(1-u*.5)
  b.arc(p,r*sat(t*3.6),0,TAU,1.6,0x64e852,fade*.82,2,true)
  const leaves=lod(s,14,6)
  for(let i=0;i<leaves;i++) {
    const v=cycle(t*1.35+i/leaves), a=t*2.4+i*2.399
    const q=polar(p,r*(.18+.72*hash(i+s.seed))*(1-.25*v),a,5+48*v)
    if(!s.reduced && b.sprite('leaves',q,14,16,t*9+i,0x94f24e,fade*(1-v),a,true)) {
      b.glow(q,5,0xc8ff8c,fade*(1-v)*.45)
    } else {
      b.ink.link(q,polar(q,5,a,6),2.2,0x557d2c,fade*(1-v))
      b.glow(q,5.5,0x7cf056,fade*(1-v)*.78)
    }
  }
}

// AEtq — Keeper Tranquility: gentle vertical rain of glowing emerald-cyan droplets & lily ripples.
function tranquility(b,s,p,t,f) {
  const r=Math.max(80,s.radius||330)
  const drops=lod(s,22,10)
  for(let i=0;i<drops;i++) {
    const clock=t*1.05+hash(i+s.seed)
    const k=Math.floor(clock)*97+i*29+s.seed
    const u=cycle(clock), q=floorSpread(b,p,r*.93,k,2)
    if(u<.7) {
      const v=u/.7, head=lift(q,(118+44*hash(k+3))*(1-v))
      b.line(lift(head,22),head,.9,0x68f08e,0,1.7,.78*f)
      b.glow(head,6.5,0xc8ffe0,.74*f)
      if(!s.reduced && i%2===0) b.sprite('leaves',polar(head,5,i,6),11,13,t*6+i,0x9cf866,.68*f,t+i,true)
    } else {
      const v=(u-.7)/.3, fade=(1-v)*f
      b.arc(q,5+v*18,0,TAU,.72,0x9effc8,fade*.85,0,true)
      b.glow(lift(q,5),9,0x66eb88,fade*.62)
    }
  }
  lightPulse(b,s,p,0x64e87c,4.4*f,Math.min(240,r))
}

// AEst (PotM Owl Scout) vs Aesn (Huntress Sentinel tree perch).
function owlScout(b,s,p,t,f) {
  const sentinel=s.id==='Aesn'
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const h=sentinel?46-10*u:18+64*u
  const core=lift(p,h)
  // Twin moonlit owl-wings & fluttering silver feathers.
  for(const side of [-1,1]) {
    const wing=polar(core,18*side,t*.5,7*Math.sin(t*14))
    b.line(core,wing,2,0x58fff4,fade*.92,.4,0)
  }
  b.arc(p,20*sat(t*4),0,TAU,.9,0x9effff,fade*.68,sentinel?28:4)
  b.glow(core,15,0x48f6eb,fade*.82)
}

// AEbl — Warden Blink: shadow-cloak implosion at `s.start` + dash streak + star-flash arrival at `p`.
function wardenBlink(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*sat(1-t/.52)
  const from=b.floor(s.start.clone(),2)
  // Origin implosion & dark cloak puff.
  const shrink=24*(1-sat(t*4.5))
  if(shrink>2) {
    b.ink.glow(lift(from,20),20,0x1d1136,fade*.78)
    b.arc(from,shrink,0,TAU,1.3,0x9678ff,fade,14)
  }
  if(t<.18 && safeSpan(from,p)>12) {
    b.line(lift(from,20),lift(p,20),1.5,0xcbe6ff,(1-t/.18)*fade*.65,.3,0)
  }
  // Arrival crescent-star flash.
  const burst=26*sat(t*5.2), arrive=lift(p,21)
  b.arc(p,burst,0,TAU,1.6,0x8e76ff,fade*.88,3,true)
  for(let i=0;i<lod(s,6,4);i++) {
    const a=i*TAU/6+s.seed*.3
    b.line(arrive,polar(arrive,10+18*u,a,4*Math.sin(i*2)),1.35,0xe4f4ff,fade,.2,0)
  }
  b.glow(arrive,19,0x8b74ff,fade*.85)
}

// AEsv / Avng — Spirit of Vengeance: dark-indigo avatar rising from spectral crescent blades.
function vengeanceSummon(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  b.ink.glow(lift(p,28),26,0x19102e,fade*.82)
  const blades=lod(s,6,3)
  for(let i=0;i<blades;i++) {
    const a=t*4+i*TAU/blades, q=polar(p,20*(1-.3*u),a,8+38*sat(t*2.6))
    b.arc(q,9,a,a+2.2,1.2,0xbce2ff,fade*.9)
    b.glow(q,7,0x8872ff,fade*.72)
  }
  columnShaft(b,s,p,14,84,[0x8874ff,0xdceeff,0x27164a],fade*.72)
}

// Afae / Afa2 — Faerie Fire: fluttering magenta-moonlit faerie-moths orbiting high overhead.
function faerieFire(b,s,p,t,f) {
  const head=lift(p,46), moths=lod(s,5,3)
  for(let i=0;i<moths;i++) {
    const a=t*3.8+i*TAU/moths
    const m=polar(head,10+3*Math.sin(t*6+i),a,4*Math.sin(t*5+i*1.7))
    const flap=3.5*Math.sin(t*22+i)
    b.line(polar(m,-4,a+1.57,flap),polar(m,4,a+1.57,flap),1.2,0xff82f2,f*.92)
    b.glow(m,5.5,0xd86eff,f*.82)
    b.glow(m,2.4,0xffffff,f*.95)
  }
}

// Aroa / Ara2 (Druid of the Claw Roar) vs Atau / ANta (Mountain Giant Taunt inward pull).
function druidRoar(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.min(125,Math.max(44,s.radius||90)), fade=f*(1-u*.6)
  for(let i=0;i<lod(s,3,2);i++) {
    const w=sat(t*3.2-i*.18)
    if(w>0) b.arc(p,r*w,0,TAU,1.8*(1-w*.5),0xff9f38,fade*(1-w*.6),4+i*8,i===0)
  }
  const head=lift(p,36)
  for(const side of [-1,1]) {
    for(let j=-1;j<=1;j++) {
      const claw=polar(head,14*side,j*.28,8+10*sat(t*4))
      b.line(lift(claw,-10),claw,1.45,0xffe4a6,fade)
    }
  }
  b.glow(head,20,0xf0882e,fade*.76)
}

function mountainTaunt(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.min(130,Math.max(54,s.radius||95)), fade=f*(1-u*.5)
  // Inward-contracting aggro shockwaves pulling attention ONTO the Giant!
  const pull=r*(1-.72*sat(t*2.8))
  b.arc(p,Math.max(14,pull),0,TAU,2.4,0xed842e,fade,3,true)
  const spokes=lod(s,8,4)
  for(let i=0;i<spokes;i++) {
    const a=i*TAU/spokes
    const outer=b.floor(polar(p,Math.max(22,pull*1.15),a),3)
    const inner=b.floor(polar(p,Math.max(10,pull*.45),a),8)
    b.line(outer,inner,1.5,0xffdfa4,fade*.88,.4)
  }
  b.glow(lift(p,24),22,0xe87d28,fade*.74)
}

// Tree & Ancient root interactions: Aeat, Agra, Aro1/Aro2, Aent.
function eatTree(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const chips=lod(s,8,4)
  for(let i=0;i<chips;i++) {
    const a=i*TAU/chips+s.seed, q=polar(p,6+20*u,a,8+22*Math.sin(u*Math.PI))
    b.shard(q,lift(q,5),2.4,[0x8c6238,0xc7f87c,0x4a321a],fade)
    if(!s.reduced && i%2===0) b.sprite('leaves',q,13,15,i,0x86e846,fade*.85,a,true)
  }
  if(safeSpan(p,s.start)>8) {
    flowBeads(b,lift(p,14),lift(s.start,26),u,[0x66e854,0xeaff9e],fade,lod(s,3,1),18,1.2,6.5)
  }
}

function grabTreeClub(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  b.arc(p,26*sat(t*4),0,TAU,1.6,0x9b6e3c,fade*.8,2,true)
  if(safeSpan(p,s.start)>6) {
    const swing=lift(p,16).lerp(lift(s.start,34),sat(t*3.2))
    b.ink.link(lift(p,6),swing,3.6,0x5e4124,fade,2.2)
    b.glow(swing,12,0x78ea52,fade*.72)
  }
}

function ancientRooting(b,s,p,t,f) {
  const r=Math.max(46,(s.radius||38)*1.25), roots=lod(s,8,4)
  for(let i=0;i<roots;i++) {
    const a=i*TAU/roots+s.seed*.11
    const inner=b.floor(polar(p,r*.48,a),3), outer=b.floor(polar(p,r,a+.25),1.5)
    b.ink.link(inner,outer,3.2,0x5b4024,f,1.5)
    b.line(inner,outer,.75,0x76e852,f*.72)
    if(!s.reduced && i%2===0) b.sprite('dust',lift(outer,5),22,16,t*30+i,0x8f7456,f*.52,a,true)
  }
}

function entangleGoldMine(b,s,p,t,f) {
  const r=Math.max(58,s.radius||76), vines=lod(s,7,4), steps=lod(s,8,5)
  for(let i=0;i<vines;i++) {
    const baseA=i*TAU/vines
    let prev=b.floor(polar(p,r,baseA),1.5)
    for(let j=1;j<=steps;j++) {
      const v=j/steps*sat(t*1.8)
      const q=polar(p,r*(1-.42*v),baseA+v*1.4,2+v*34)
      q.y=Math.max(q.y,b.height(q.x,q.z)+1.5)
      b.ink.link(prev,q,3.4*(1-v*.5),0x5a4124,f)
      b.line(prev,q,.85,j%2?0x68e654:0xffd458,f*.8)
      prev=q
    }
    if(!s.reduced) b.sprite('leaves',prev,14,16,t*7+i,0x98f24e,f*.86,i,true)
  }
}

// Druid & Hippogryph morphs: Abrf, Arav, Aco2/Aco3/Adec.
function bearMorph(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  b.arc(p,25*sat(t*4),0,TAU,1.4,0xd88b32,fade*.82,3,true)
  for(let i=0;i<lod(s,7,3);i++) {
    const a=t*4+i*TAU/7, q=polar(p,16*(1-.2*u),a,6+30*u)
    if(!s.reduced) b.sprite('leaves',q,13,15,i,0x94eb48,fade*.85,a,true)
    b.glow(q,5,0xffc668,fade*.76)
  }
}

function crowMorph(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const feathers=lod(s,8,4)
  for(let i=0;i<feathers;i++) {
    const a=t*6+i*TAU/feathers, q=polar(p,10+14*u,a,8+48*u)
    b.line(q,polar(q,8,a+1.2,5),1.15,0xc6f8ff,fade)
    b.glow(q,4.5,0x58e8d8,fade*.75)
  }
}

function hippogryphMount(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  if(safeSpan(s.start,center)>8) {
    waveRibbon(b,s.start,center,t,[0x4ef6ea,0xf0ffff],fade,{
      strands:1,steps:lod(s,8,4),amp:3,arc:22,width:1.4,speed:6,
    })
  }
  b.arc(center,18*sat(t*5),0,TAU,1,0x78fff4,fade*.8)
}

// Aadm (Dryad Abolish Magic) vs Adtn (Wisp Detonate spirit supernova).
function abolishMagic(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  b.arc(center,12+16*u,t*4,t*4+5,1.2,0x48fff2,fade)
  for(let i=0;i<lod(s,6,3);i++) {
    const a=i*TAU/6+u, q=polar(center,8+16*u,a,10*(u-.3))
    b.line(center,q,1.15,0xe6ffff,fade*(1-u),.2,0)
  }
  b.glow(center,16,0x64f4c8,fade*.74)
}

function wispDetonate(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(68,s.radius||115), fade=f*(1-u*.55)
  const wave=r*sat(t*4.2)
  b.arc(p,wave,0,TAU,2.5,0x48fff2,fade,2,true)
  b.arc(p,wave*.72,0,TAU,1.1,0xf4ffff,fade*.9,8,true)
  const core=lift(p,18+16*u)
  b.glow(core,34*(1-u*.4),0x42f6eb,fade)
  b.glow(core,14*(1-u*.5),0xffffff,fade*1.2)
  const rays=lod(s,14,6)
  for(let i=0;i<rays;i++) {
    const a=i*TAU/rays+s.seed*.2
    const tip=polar(p,wave*(.55+.45*hash(i)),a,10+28*u*hash(i*5))
    b.line(core.clone().lerp(tip,.35),tip,1.4,i%2?0x68fff4:0xd8ecff,fade*(1-u*.5),.2,0)
    b.glow(tip,4.5,0xe8ffff,fade*(1-u)*.8)
  }
  lightPulse(b,s,core,0x56fff4,7.5*fade,r*1.5)
}

// Arej — Druid Rejuvenation: gentle orbiting emerald-gold spirals & leaves (no 112-tall pillar!).
function rejuvenation(b,s,p,t,f) {
  const strands=lod(s,2,1), steps=lod(s,12,6)
  for(let k=0;k<strands;k++) {
    let prev
    for(let i=0;i<=steps;i++) {
      const v=i/steps, a=t*3.2+v*TAU+k*Math.PI
      const q=polar(p,17*(.85+.15*Math.sin(v*Math.PI)),a,5+v*34)
      if(prev) b.line(prev,q,1.35,k===0?0x72ee54:0xffe88c,f*.78*Math.sin(v*Math.PI))
      prev=q
    }
  }
  const leaves=lod(s,4,2)
  for(let i=0;i<leaves;i++) {
    const v=cycle(t*.85+i/leaves), q=polar(p,16,t*2.4+i*TAU/leaves,6+34*v)
    if(!s.reduced) b.sprite('leaves',q,11,13,t*6+i,0x9ef656,f*(1-v)*.82,i,true)
    b.glow(q,4,0xdcff9c,f*(1-v)*.72)
  }
}

// Acyc / ACcy — Cyclone: tight spinning wind funnel lifting under airborne unit & leaves at base.
function druidCyclone(b,models,s,p,t,f) {
  const ground=b.floor(p.clone(),1.5)
  models.render('wcfx_s'+s.id,ground,null,t,s.life,.76)
  const height=Math.max(58,p.y-ground.y+36)
  const strands=lod(s,3,2), steps=lod(s,14,8)
  for(let k=0;k<strands;k++) {
    let prev
    for(let i=0;i<=steps;i++) {
      const v=i/steps, r=6+22*v, a=t*11+v*TAU*1.6+k*TAU/strands
      const q=polar(ground,r,a,v*height)
      if(prev) b.line(prev,q,1.35,k%2?0x8ae6ff:0xf2ffff,f*.78*Math.sin(Math.PI*v))
      prev=q
    }
  }
  b.arc(ground,13,t*8,t*8+4.6,.9,0xc8f6ff,f*.72,2,true)
}

// Apsh (Faerie Dragon Phase Shift) vs Ashm (Night Elf Shadowmeld).
function phaseShift(b,s,p,t,f) {
  const center=lift(p,24), twinkle=.5+.5*Math.sin(t*14)
  for(let i=0;i<lod(s,5,3);i++) {
    const a=t*4+i*TAU/5, q=polar(center,13*twinkle+4,a,6*Math.sin(a*2))
    b.glow(q,5.5,i%2?0x4efff2:0xd87cff,f*.82)
    b.line(center,q,.9,0xf4ffff,f*.55*twinkle)
  }
}

function shadowmeld(b,s,p,t,f) {
  const hush=.45+.25*Math.sin(t*2.6)
  b.ink.glow(lift(p,14),19,0x191833,f*hush)
  b.arc(p,16,t*1.2,t*1.2+3.6,.7,0x7e8cff,f*hush,4,true)
}

// Amfl — Faerie Dragon Mana Flare: hovering arcane star-orb (electric) + punish lash (arc).
function manaFlareChannel(b,s,p,t,f) {
  const orb=lift(p,54+4*Math.sin(t*4.5))
  b.glow(orb,20,0x9e74ff,f*.92)
  b.glow(orb,8,0xffffff,f*1.1)
  for(let i=0;i<lod(s,4,2);i++) {
    const a=t*3.2+i*TAU/4
    b.arc(orb,14,a,a+2.2,.9,i%2?0x58fff2:0xe0a6ff,f*.88)
    b.line(orb,polar(orb,17,a+.5,6*Math.sin(t*6+i)),1.1,0xf4ffff,f*.84,.2,0)
  }
}

function manaFlareLash(b,s,center,t,f) {
  const fade=f*sat(1-t/.34), from=lift(s.start,28)
  waveRibbon(b,from,center,t,[0xd65eff,0x74fff4],fade,{
    strands:2,steps:lod(s,11,6),amp:9,arc:10,width:1.6,speed:14,
  })
  b.glow(center,20,0xc856ff,fade*.88)
  for(let i=0;i<lod(s,6,3);i++) {
    const a=i*TAU/6+s.seed, q=polar(center,7+18*sat(t*5),a,6*Math.sin(i*2))
    b.line(center,q,1.3,0x8cfff6,fade,.2,0)
  }
}

// Ambt — Moon Well Replenish: silvery moonwater arc from Moon Well `s.start` to recipient `p`.
function moonWellReplenish(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  if(safeSpan(s.start,center)>8) {
    waveRibbon(b,s.start,center,t,[0x42fff2,0xf0ffff],fade,{
      strands:lod(s,2,1),steps:lod(s,12,6),amp:4,arc:24,width:1.35,speed:7,
    })
    flowBeads(b,s.start,center,u,[0x48f8ec,0xffffff],fade,lod(s,3,1),24,1.3,6.5)
  }
  b.arc(p,20*sat(t*4.5),0,TAU,1.15,0x64fff4,fade*.84,2,true)
  b.glow(center,17,0x46f4e8,fade*.76)
}

// --- Neutral Tavern Heroes & Creeps ---
function healingSpray(b,s,p,t,f) {
  const r=Math.max(48,s.radius||96), drops=lod(s,14,6)
  for(let i=0;i<drops;i++) {
    const u=cycle(t*1.5+i/drops), q=floorSpread(b,p,r*.88,s.seed+i*19,3)
    const mist=lift(q,32*(1-u))
    b.glow(mist,6,i%2?0x22e4b0:0xffe67a,f*(1-u*.5)*.8)
    if(u>.68) b.arc(q,5+(u-.68)*32,0,TAU,.7,0xa6ffe2,f*(1-u)*2.4,0,true)
  }
}

function transmuteGold(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.35)
  b.seal(p,26*sat(t*4),t*2.5,[0xffba2e,0xfff8cf,0x9e5210],fade*.9,lod(s,6,4))
  const coins=lod(s,10,5)
  for(let i=0;i<coins;i++) {
    const a=i*TAU/coins+t*4, q=polar(center,6+18*u,a,28*u-14*u*u+10*hash(i))
    b.glow(q,5.2,0xffc636,fade*.95)
    b.glow(q,2.4,0xffffff,fade)
  }
  lightPulse(b,s,center,0xffc838,5.5*fade)
}

function breathOfFire(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), dir=safeDir(s.start,p)
  const reach=s.wave?.reach ?? Math.max(110,Math.min(260,safeSpan(s.start,p)||187.5))
  const near=s.wave?.near ?? 18, far=s.wave?.far ?? 72
  const puffs=lod(s,14,6)
  for(let i=0;i<puffs;i++) {
    const v=(i+.4)/puffs, k=sat(t*3.1-v)*sat((1-u)*3.6)
    if(k<=0) continue
    const halfW=near+(far-near)*v
    const spread=halfW*.85*(hash(i+s.seed)*2-1)
    const c=polar(polar(s.start,reach*v,dir),spread,dir+1.57,10+12*v)
    c.y=Math.max(c.y,b.height(c.x,c.z)+8)
    const w=16+26*v
    if(!s.reduced && b.sprite('flame',c,w*1.5,w*1.4,t*14+i,0xff741e,f*k*1.1)) {
      b.sprite('dust',lift(c,12),w*1.4,w,u*54,0x4d352c,f*k*.46,i,true)
    } else {
      b.line(s.start.clone().lerp(c,.55),c,w*.24,0xff5a16,f*k*.78,w*.42,.3*f*k)
    }
    b.glow(c,w*.55,0xff9c34,f*k*.72)
  }
}

function drunkenHaze(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(46,s.radius||90), fade=f*(1-u*.55)
  b.arc(p,r*sat(t*3.8),0,TAU,1.6,0xe29a3b,fade*.82,2,true)
  const bubbles=lod(s,10,4)
  for(let i=0;i<bubbles;i++) {
    const q=floorSpread(b,p,r*.85,s.seed+i*13,4)
    const rise=lift(q,6+28*u)
    b.glow(rise,6.5,i%2?0xffbd58:0xb484ff,fade*(1-u*.4)*.78)
    if(!s.reduced && i%2===0) b.sprite('wispy',rise,28,24,i,0xd4a46a,fade*.46,i,true)
  }
}

function pandaTriad(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), rejoin=s.plan.shape==='rejoin'
  const fade=f*(1-u*.45), tones=[0xff621a,0x58c4ff,0xd88834]
  for(let i=0;i<3;i++) {
    const a=t*5+i*TAU/3, rad=rejoin?34*(1-sat(t*3.6)):8+26*sat(t*3.2)
    const orb=polar(p,rad,a,16+18*(rejoin?1-u:u))
    b.glow(orb,14,tones[i],fade*.92)
    b.line(lift(p,16),orb,1.8,tones[i],fade*.85)
  }
  b.arc(p,28,t*3,t*3+TAU,1.3,0xffe8a6,fade*.76,4,true)
}

function rainOfFire(b,s,p,t,f) {
  const r=Math.max(54,s.radius||115), rocks=lod(s,14,6)
  for(let i=0;i<rocks;i++) {
    const clock=t*1.32+hash(i+s.seed), k=Math.floor(clock)*113+i*19+s.seed
    const u=cycle(clock), q=floorSpread(b,p,r*.9,k,2)
    if(u<.62) {
      const v=u/.62, rem=1-v
      const head=polar(q,46*rem,-.5,140*rem)
      const tail=polar(head,26,-.5,38)
      b.line(tail,head,2.8,0xff5614,.3,5.2,.9*f)
      b.line(tail,head,1.1,0xffe694,.4,2.2,f)
      b.glow(head,12,0xff6a1a,.84*f)
    } else {
      const v=(u-.62)/.38, fade=(1-v)*f
      b.arc(q,6+v*20,0,TAU,1.1,0xff741e,fade,0,true)
      if(!s.reduced) b.sprite('flame',lift(q,11),24,30,v*4,0xff8e2c,fade*.9)
      b.glow(lift(q,6),13,0xff5c16,fade*.72)
    }
  }
}

function silenceDome(b,s,p,t,f) {
  const howl=s.id==='ANht'
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(48,s.radius||96), fade=f*(1-u*.6)
  const sweep=r*sat(t*4)
  b.arc(p,sweep,0,TAU,2.1,howl?0xef2856:0x9c78ff,fade,howl?8:2,true)
  for(let i=0;i<lod(s,7,3);i++) {
    const a=i*TAU/7+u, q=polar(p,sweep*.72,a,12+18*u)
    b.line(polar(q,-5,a+.8,-4),polar(q,5,a+.8,4),1.3,0xe4d6ff,fade*(1-u))
  }
}

function forkedLightning(b,s,center,t,f) {
  const fade=f*sat(1-t/.36), d=Math.max(12,safeSpan(s.start,center))
  const steps=lod(s,Math.max(5,Math.min(16,Math.ceil(d/15))),5)
  const frame=s.seed+Math.floor(t*28)*37
  let prev=s.start
  for(let i=1;i<=steps;i++) {
    const u=i/steps, jag=Math.sin(Math.PI*u)*Math.min(16,d*.13)
    const q=s.start.clone().lerp(center,u)
    q.x+=(hash(frame+i*7)-.5)*2*jag
    q.y+=(hash(frame+i*11)-.5)*1.6*jag
    q.z+=(hash(frame+i*17)-.5)*2*jag
    b.line(prev,q,2.8,0x1ea8ff,.32*fade)
    b.line(prev,q,1.15,0xc6ffff,fade)
    prev=q
  }
  b.glow(center,18,0x24b8ff,.82*fade)
}

function clusterRockets(b,s,p,t,f) {
  const r=Math.max(46,s.radius||88), salvos=lod(s,10,5)
  for(let i=0;i<salvos;i++) {
    const clock=t*1.9+i*.11, u=sat(clock)
    if(u<=0 || u>=1) continue
    const target=floorSpread(b,p,r*.88,s.seed+i*23,3)
    if(u<.64) {
      const v=u/.64
      const pos=s.start.clone().lerp(target,v)
      pos.y+=4*v*(1-v)*(56+24*hash(i))
      const back=s.start.clone().lerp(target,Math.max(0,v-.14))
      back.y+=4*Math.max(0,v-.14)*(1-Math.max(0,v-.14))*(56+24*hash(i))
      b.line(back,pos,1.5,0xff7b24,f,.6)
      b.glow(pos,7,0xfff0b2,f*.9)
    } else {
      const v=(u-.64)/.36, fade=(1-v)*f
      if(!s.reduced) b.sprite('blast',lift(target,10),36,36,v*56,0xffe0a4,fade)
      b.arc(target,6+16*v,0,TAU,1.1,0xff9636,fade,0,true)
      b.glow(lift(target,8),13,0xff6a1a,fade*.8)
    }
  }
}

function beastSummon(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const hawk=s.id==='ANsw', quill=s.id==='ANsq'
  const hue=hawk?0x6cd8ff:quill?0xff9d3b:0xc97c36
  b.arc(p,24*sat(t*4),0,TAU,1.4,hue,fade*.85,hawk?24:2,!hawk)
  for(let i=0;i<lod(s,7,3);i++) {
    const a=i*TAU/7+t*3, q=polar(p,14+10*u,a,(hawk?22:4)+26*u)
    b.shard(lift(q,-5),q,2.4,[hue,0xfff2c8,0x4d2c18],fade)
  }
}

function pocketFactory(b,s,p,center,t,f) {
  const spawn=s.plan.shape==='burst'
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  const at=spawn?p:p
  b.arc(at,(spawn?18:32)*sat(t*4.5),t*2,t*2+5.2,1.5,0xffb34e,fade,3,true)
  for(let i=0;i<lod(s,6,3);i++) {
    const a=i*TAU/6+t*3.5, q=polar(at,spawn?13:24,a,8+16*u)
    b.line(q,polar(q,5,a+1.57,0),1.6,0xfff3d4,fade)
    if(!s.reduced && i%2===0) b.sprite('wispy',lift(q,8),22,22,i,0xd8d0c6,fade*.52,a,true)
  }
}

function goblinBlast(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(38,s.radius||68), fade=f*(1-u*.6)
  b.arc(p,r*sat(t*5),0,TAU,2,0xff6e1c,fade,0,true)
  if(!s.reduced) b.sprite('blast',lift(p,14),52,52,u*58,0xffe4a8,fade)
  b.glow(lift(p,12),24*(1-u*.4),0xff6818,fade)
}

function darkCharm(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  if(safeSpan(s.start,center)>8) {
    waveRibbon(b,s.start,center,t,[0xd052ff,0xfde0ff],fade,{
      strands:2,steps:lod(s,12,6),amp:8,arc:15,width:1.4,speed:8,
    })
  }
  crownHalo(b,p,42,12,-t*3.4,[0xca4fff,0xfee6ff],fade,5,4)
}

function chemicalOrRobo(b,s,p,t,f) {
  const robo=s.id==='ANrg'
  const hue=robo?0xffb352:0xb85cff, hot=robo?0xfff6dc:0xffe48c
  const puffs=lod(s,4,2)
  for(let i=0;i<puffs;i++) {
    const v=cycle(t*1.8+i/puffs), a=t*2.6+i*TAU/puffs
    const q=polar(p,15,a,10+26*v)
    b.glow(q,5.5,hue,f*(1-v)*.82)
    b.line(q,polar(q,4,a+1.57,0),1.3,hot,f*(1-v))
  }
}

function manaShieldFollow(b,s,p,t,f) {
  for(let i=0;i<lod(s,3,2);i++) {
    const a=t*2.6+i*TAU/3
    b.arc(p,21,a,a+1.5,.85,0x38b6ff,f*.72,18+6*Math.sin(a))
  }
}

function tornadoArrival(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  b.arc(p,34*sat(t*4),0,TAU,1.8,0x4da4ff,fade,2,true)
  const steps=lod(s,12,6)
  let prev=p
  for(let i=1;i<=steps;i++) {
    const v=i/steps, q=polar(p,8+26*v,t*10+v*TAU*1.5,v*78*sat(t*3))
    b.line(prev,q,1.8,i%2?0x58acff:0xeaffff,fade*.86)
    prev=q
  }
}

function lavaSplit(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  if(safeSpan(s.start,p)>4) {
    waveRibbon(b,lift(s.start,12),lift(p,12),t,[0xff5414,0xffe486],fade,{
      strands:2,steps:lod(s,8,4),amp:4,arc:16,width:1.7,speed:8,
    })
  }
  b.arc(p,18*sat(t*4.5),0,TAU,1.4,0xff6218,fade,2,true)
  b.glow(lift(p,12),16,0xff5a16,fade*.85)
}

export function drawNightElfSpellField(b,models,s,p,center,t,f) {
  switch(s.id+':'+s.plan.shape) {
    case 'AEim:fire': immolationBurst(b,s,p,t,f); return true
    case 'AEme:echo': metamorphosis(b,s,p,t,f); return true
    case 'AEfn:summon': forceOfNature(b,s,p,t,f); return true
    case 'AEtq:renew': tranquility(b,s,p,t,f); return true
    case 'AEst:flare':
    case 'Aesn:flare': owlScout(b,s,p,t,f); return true
    case 'AEbl:gate': wardenBlink(b,s,p,t,f); return true
    case 'AEsv:summon':
    case 'Avng:summon': vengeanceSummon(b,s,p,t,f); return true
    case 'Afae:curse':
    case 'Afa2:curse': faerieFire(b,s,p,t,f); return true
    case 'Aroa:warcry':
    case 'Ara2:warcry': druidRoar(b,s,p,t,f); return true
    case 'Atau:warcry':
    case 'ANta:warcry': mountainTaunt(b,s,p,t,f); return true
    case 'Aeat:roots': eatTree(b,s,p,t,f); return true
    case 'Agra:roots': grabTreeClub(b,s,p,t,f); return true
    case 'Aro1:roots':
    case 'Aro2:roots': ancientRooting(b,s,p,t,f); return true
    case 'Aent:roots': entangleGoldMine(b,s,p,t,f); return true
    case 'Abrf:echo': bearMorph(b,s,p,t,f); return true
    case 'Arav:echo': crowMorph(b,s,p,t,f); return true
    case 'Aco2:echo':
    case 'Aco3:echo':
    case 'Adec:echo': hippogryphMount(b,s,p,center,t,f); return true
    case 'Aadm:dispel': abolishMagic(b,s,p,center,t,f); return true
    case 'Adtn:dispel': wispDetonate(b,s,p,t,f); return true
    case 'Arej:renew': rejuvenation(b,s,p,t,f); return true
    case 'Acyc:tornado':
    case 'ACcy:tornado': druidCyclone(b,models,s,p,t,f); return true
    case 'Apsh:veil': phaseShift(b,s,p,t,f); return true
    case 'Ashm:veil': shadowmeld(b,s,p,t,f); return true
    case 'Amfl:electric': manaFlareChannel(b,s,p,t,f); return true
    case 'Amfl:arc': manaFlareLash(b,s,center,t,f); return true
    case 'Ambt:holy': moonWellReplenish(b,s,p,center,t,f); return true
    // Neutral Tavern & creep signatures
    case 'ANhs:renew': healingSpray(b,s,p,t,f); return true
    case 'ANtm:burst': transmuteGold(b,s,p,center,t,f); return true
    case 'ANbf:breath': breathOfFire(b,s,p,t,f); return true
    case 'ANdh:curse': drunkenHaze(b,s,p,t,f); return true
    case 'ANef:summon':
    case 'ANef:rejoin': pandaTriad(b,s,p,t,f); return true
    case 'ANrf:shower':
    case 'ACrf:shower': rainOfFire(b,s,p,t,f); return true
    case 'ANht:curse':
    case 'ANsi:curse': silenceDome(b,s,p,t,f); return true
    case 'ANfl:arc': forkedLightning(b,s,center,t,f); return true
    case 'ANcs:barrage': clusterRockets(b,s,p,t,f); return true
    case 'ANsg:summon':
    case 'ANsq:summon':
    case 'ANsw:summon': beastSummon(b,s,p,t,f); return true
    case 'ANsy:summon':
    case 'ANsy:burst': pocketFactory(b,s,p,center,t,f); return true
    case 'ANlm:summon':
    case 'ANlm:burst': lavaSplit(b,s,p,t,f); return true
    case 'Asdg:burst':
    case 'Asd2:burst':
    case 'Asd3:burst':
    case 'ANia:burst': goblinBlast(b,s,p,t,f); return true
    case 'ANch:link': darkCharm(b,s,p,center,t,f); return true
    case 'ANcr:rage':
    case 'ANrg:rage': chemicalOrRobo(b,s,p,t,f); return true
    case 'ANms:shell': manaShieldFollow(b,s,p,t,f); return true
    case 'ANto:summon': tornadoArrival(b,s,p,t,f); return true
    default: return false
  }
}

export function drawNightElfSpellTravel(b,s,p,dir,skin,age,trail) {
  if(s.id==='AEsh') {
    // Warden Shadow Strike: spinning poisoned dagger trailing emerald-violet venom motes.
    const steps=lod(s,6,3)
    for(let i=1;i<=steps;i++) {
      const q=trail(i/steps), fade=(1-i/(steps+1))*.84
      const drop=polar(q,3+i*.8,age*16+i*2.1,-i*.6)
      b.glow(drop,4.8-i*.4,i%2?0x72f436:0xb456ff,fade)
      if(!s.reduced) b.sprite('whisp',drop,16,18,age*45+i*4,0x78ee3e,fade*.65)
    }
    if(!skin) {
      const back=p.clone().addScaledVector(dir,-14)
      b.ink.link(back,p,2.2,0x271438,.95,.4)
      b.line(back,p,.95,0xa8ff6e,1)
    }
    b.glow(p,15,0x6ee834,.78)
    return true
  }
  if(s.id==='ANab') {
    // Alchemist Acid Bomb: tumbling green flask trailing corrosive yellow-green bubbles.
    const steps=lod(s,5,3)
    for(let i=1;i<=steps;i++) {
      const q=trail(i/steps), fade=(1-i/(steps+1))*.8
      b.glow(polar(q,3,age*12+i*2,i),5.5-i*.5,0x98f838,fade)
    }
    if(!skin) b.shard(p.clone().addScaledVector(dir,-10),p,4.5,[0x84f636,0xf2ff9e,0x285614],.95)
    b.glow(p,14,0x82f435,.82)
    return true
  }
  if(s.id==='ANfa') {
    // Naga Frost Arrow: crystalline ice arrow with cold wake.
    const back=trail(1)
    b.line(back,p,1.6,0x58dcff,.68,.4,.15)
    b.line(p.clone().addScaledVector(dir,-16),p,.65,0xf0ffff,1)
    if(!skin) b.shard(p.clone().addScaledVector(dir,-7),p,2.4,[0x58dcff,0xf2ffff,0x2454b8],1)
    if(!s.reduced) b.sprite('cold',p,13,22,age*20,0xc8f6ff,.85)
    return true
  }
  if(s.id==='ACtb') {
    // Creep Hurl Boulder: heavy spinning granite rock & grit trail.
    if(!skin) b.shard(p.clone().addScaledVector(dir,-14),p,6.5,s.pal,1)
    if(!s.reduced) b.sprite('dust',trail(.5),24,20,age*36,0x9e8268,.55,age,true)
    return true
  }
  return false
}

export function drawNightElfSpellLanding(b,s,p,age) {
  const u=sat(age/.34), fade=(1-u)**2
  if(s.id==='AEsh') {
    // Toxic green-violet dagger burst & dripping venom fangs.
    b.glow(p,20,0x6ee834,fade)
    for(let i=0;i<lod(s,7,4);i++) {
      const a=i*TAU/7+s.seed, q=polar(p,6+22*u,a,10*(1-u)-8*u)
      b.line(p,q,1.45,i%2?0x84f842:0xc65eff,fade,.2,0)
      b.glow(q,4.2,0xc8ff82,fade*.82)
    }
    return true
  }
  if(s.id==='AHfa') {
    // PotM Searing Arrows: blazing solar-moonlight arrow streak + fiery star burst!
    if(age<.15 && safeSpan(s.start,p)>8) {
      b.line(s.start,p,2.1,0xff681a,(1-age/.15)*.78,.7)
      b.line(s.start,p,.7,0xfff2b0,1-age/.15)
    }
    b.glow(p,17,0xff6e1c,fade)
    for(let i=0;i<lod(s,5,3);i++) {
      const a=i*TAU/5+s.seed, q=polar(p,5+17*u,a,4+8*u)
      b.line(p,q,1.2,0xffe48e,fade,.2,0)
    }
    if(!s.reduced) b.sprite('flame',p,22,26,u*4,0xff8e2c,fade*.9)
    return true
  }
  if(s.id==='ANab') {
    // Alchemist Acid Bomb: 82-radius foaming acid splash ring!
    const r=Math.max(48,s.radius||82), foot=b.floor(p.clone(),2)
    b.arc(foot,r*sat(u*2.2),0,TAU,2,0x86f636,fade,0,true)
    for(let i=0;i<lod(s,9,4);i++) {
      const a=i*TAU/9+s.seed, q=polar(foot,r*(.25+.7*u)*hash(i+3),a,4+14*Math.sin(u*Math.PI))
      b.glow(q,6,0xd6ff86,fade*.85)
    }
    b.glow(p,22,0x78f032,fade*.88)
    return true
  }
  if(s.id==='ANfa') {
    b.glow(p,16,0x58dcff,fade)
    if(!s.reduced) b.sprite('ice',p,34,22,0,0xc6f8ff,fade*.85)
    for(let i=0;i<lod(s,5,3);i++) {
      const q=polar(p,5+16*u,s.seed+i*1.25,6*Math.sin(u*Math.PI))
      b.shard(p,q,2.2,[0x58dcff,0xf2ffff,0x2454b8],fade)
    }
    return true
  }
  if(s.id==='ANdo') {
    // Pit Lord Doom: burning crimson-fel pentagram seal & hellfire eruption!
    const foot=b.floor(p.clone(),2), r=30*sat(u*3.5+.3)
    b.seal(foot,r,age*2,[0xff3b18,0xffe48a,0x6e0d08],fade*.95,5)
    columnShaft(b,s,foot,13,78,[0xff4416,0xffe896,0x740e08],fade)
    return true
  }
  if(s.id==='ANso' || s.id==='ANia') {
    const soul=s.id==='ANso'
    b.arc(p,16+10*u,age*8,age*8+4.8,1.2,soul?0xff581a:0xff8624,fade)
    if(!s.reduced) b.sprite('flame',p,26,32,u*4,0xff7b22,fade*.92)
    b.glow(p,18,0xff5216,fade*.86)
    return true
  }
  if(s.id==='ACtb') {
    const foot=b.floor(p.clone(),2)
    b.arc(foot,24*sat(u*2.5),0,TAU,1.6,0xd88432,fade,0,true)
    for(let i=0;i<lod(s,6,3);i++) {
      const a=i*TAU/6+s.seed, q=polar(foot,8+18*u,a,8*Math.sin(u*Math.PI))
      b.shard(foot,q,3,s.pal,fade)
    }
    return true
  }
  return false
}
