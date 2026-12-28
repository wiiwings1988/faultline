// PLACEHOLDER_WC3: bespoke Alliance (Human) hero & unit spell compositions.
// Keeps the 4 P0 signatures (AHbz, AHfs, AHhb, AHtb) in spell-art.mjs while
// separating previously colliding shells, dispels, wards, morphs and channels.
import {polar,sat,hash} from './brush.mjs'
import {
  TAU,cycle,lift,lod,floorSpread,safeDir,safeSpan,
  waveRibbon,flowBeads,crownHalo,columnShaft,lightPulse,
} from './spell-shared.mjs'

// AHwe — Summon Water Elemental: rising tidal vortex & splashing droplets.
function waterElemental(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), rise=Math.sin(Math.PI*sat(t*1.25))
  const r=Math.min(46,Math.max(24,s.radius||32))
  b.arc(p,r*(.45+.55*u),0,TAU,1.4,0x2fb7ff,f*(1-u*.55),0,true)
  b.arc(p,r*(.25+.42*u),0,TAU,.75,0xc8ffff,f*(1-u*.4),0,true)
  const strands=lod(s,3,2), steps=lod(s,14,8)
  for(let k=0;k<strands;k++) {
    let prev
    for(let j=0;j<=steps;j++) {
      const v=j/steps, ang=t*6.2+v*TAU*1.2+k*TAU/strands
      const rad=r*(.76-.42*v)*(.7+.3*rise)
      const q=polar(p,rad,ang,2+v*64*rise)
      if(prev) b.line(prev,q,2.1*(1-v*.5),k%2?0x24a5ff:0xbdfaff,.84*f)
      prev=q
    }
  }
  const drops=lod(s,10,4)
  for(let i=0;i<drops;i++) {
    const a=i*TAU/drops+s.seed, v=cycle(t*1.8+i*.19)
    const arcH=Math.sin(v*Math.PI)*(26+16*hash(i+s.seed))
    const q=polar(p,8+v*r*.85,a,3+arcH)
    b.glow(q,4.5,0x8fe8ff,(1-v)*f*.85)
    if(!s.reduced) b.sprite('cold',q,10,16,i,0xbdf6ff,(1-v)*f*.65,a)
  }
  lightPulse(b,s,p,0x2eaaff,4.2*f)
}

// AHmt — Mass Teleport: twin counter-rotating arcane astrolabes at origin & arrival.
function massTeleport(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.min(68,Math.max(34,s.radius||48))
  const sites=[b.floor(s.start.clone(),1.5),p]
  for(let idx=0;idx<sites.length;idx++) {
    const q=sites[idx], arriving=idx===1
    const spin=(arriving?1:-1)*t*3.2
    const ringR=r*(arriving?.55+.45*sat(t*3.5):1-.35*u)
    b.seal(q,ringR,spin,s.pal,f*.88,lod(s,8,5))
    b.arc(q,ringR*.64,-spin*1.3,-spin*1.3+4.8,1.1,0xdfffff,f*.82,2,true)
    const pillars=lod(s,6,3)
    for(let i=0;i<pillars;i++) {
      const a=spin+i*TAU/pillars
      const base=polar(q,ringR*.78,a,2)
      const h=(arriving?24+74*sat(t*2.8):92*(1-u*.7))
      b.line(base,lift(base,h),1.55,0x7ce4ff,.85*f,.35,0)
      b.glow(lift(base,h*.65),6.5,0xe6ffff,.75*f)
    }
    columnShaft(b,s,q,17,arriving?108:86,[0x5ce0ff,0xf0ffff,0x2455c4],f*(arriving?1:.82))
  }
}

// AHpx — Phoenix: blazing solar-wing eruption & rising ember feathers.
function phoenixSummon(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), rise=sat(t*2.8)
  const core=lift(p,18+44*rise)
  b.arc(p,36*(.4+.7*u),0,TAU,1.8,0xff6a1a,f*(1-u*.5),0,true)
  columnShaft(b,s,p,15,96,[0xff6818,0xfff0a6,0x9e1906],f*(1-u*.35))
  // Twin sweeping flame-wings unfurling left and right.
  const feathers=lod(s,7,4)
  for(const side of [-1,1]) {
    let prev=core
    for(let i=1;i<=feathers;i++) {
      const v=i/feathers
      const span=(14+38*v)*rise
      const arch=14*Math.sin(v*Math.PI*1.1)+18*v*rise
      const tip=polar(core,span,s.seed+side*(.35+v*.85),arch)
      b.line(prev,tip,3.4*(1-v*.55),0xff5916,.88*f)
      b.line(tip,lift(tip,-10-8*v),1.25,0xffe48f,.85*f,.2,0)
      if(!s.reduced && i%2===1) b.sprite('flame',tip,22,30,t*9+i,0xff9636,.85*f)
      prev=tip
    }
  }
  if(!s.reduced) {
    for(let i=0;i<8;i++) {
      const v=cycle(t*1.6+i*.17), q=polar(p,10+26*v,t*3+i*2.2,8+68*v)
      b.sprite('amber',q,8,10,v*7,0xffd66b,(1-v)*f,i)
      b.glow(q,4,0xff9b2f,(1-v)*f*.8)
    }
  }
  lightPulse(b,s,core,0xff741c,5.8*f,135)
}

// AHbn — Banish: translucent emerald-jade ethereal prison & floating diamond prism.
function banishVeil(b,s,p,t,f) {
  const onset=sat(1-t/.35)
  if(onset>0) b.arc(p,24*(1.2-.35*onset),0,TAU,1.2,0x9effdf,onset*f,0,true)
  const ribs=lod(s,5,3)
  for(let i=0;i<ribs;i++) {
    const a=t*1.9+i*TAU/ribs, v=cycle(t*.85+i/ribs)
    const low=polar(p,15,a,4+v*10), high=polar(p,11,a+.55,22+v*20)
    b.line(low,high,1.5,0x24e8b5,.68*f*(1-v*.4),.4,.15*f)
    b.glow(high,5.5,0xcffff0,.58*f*Math.sin(v*Math.PI))
  }
  crownHalo(b,p,44+Math.sin(t*3.2)*3,10,-t*2.1,[0x28ebb8,0xe3fff5],f*.82,4,4)
}

// AHdr — Siphon Mana: continuous braided tide-blue conduit (drain) + directional pulse (burst).
function siphonManaTether(b,s,center,t,f) {
  const pulse=.78+.22*Math.sin(t*TAU)
  waveRibbon(b,s.start,center,t,[0x22a6ff,0xd6ffff],f*pulse,{
    strands:lod(s,3,2),steps:lod(s,15,8),amp:6,arc:13,width:1.25,speed:6.4,
  })
  b.arc(s.start,11,t*4,t*4+4.4,.75,0x7ce6ff,f*.72)
  b.arc(center,13,-t*4,-t*4+4.6,.85,0x29a6ff,f*.82)
  b.glow(center,16,0x249eff,f*.66)
}

function siphonManaPulse(b,s,center,t,f) {
  // In hero-combat.ts, phase='hit' passes `origin = from` (s.start) and `at = to` (p/center).
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.65)
  if(safeSpan(s.start,center)>6) {
    flowBeads(b,s.start,center,u*.85,[0x28aeff,0xe8ffff],fade,lod(s,3,1),15,1.15,7.5)
  }
  b.arc(b.floor(center.clone(),2),10+18*u,0,TAU,1.1,0x7ee6ff,fade*(1-u),0,true)
  b.glow(center,18*(1-u*.5),0x36b5ff,fade*.8)
}

// AHds — Divine Shield: impervious golden spherical dome & orbiting paladin crosses.
function divineShield(b,s,p,t,f) {
  const onset=sat(t*6), mid=lift(p,22), r=23*(.75+.25*onset)
  const latitudes=lod(s,3,2)
  for(let i=0;i<latitudes;i++) {
    const ang=t*1.6+i*Math.PI/latitudes
    b.arc(p,r*Math.sin(.55+i*.32),ang,ang+TAU,.72,0xffcc4d,f*.64,12+i*11)
  }
  // Vertical meridian ribs forming a clear protective sphere instead of a ground cone.
  const ribs=lod(s,4,2)
  for(let i=0;i<ribs;i++) {
    const a=t*1.3+i*TAU/ribs
    const low=polar(p,r*.78,a,5), eq=polar(p,r,a,22), top=polar(p,r*.42,a,40)
    b.line(low,eq,1.1,0xffe48e,.68*f)
    b.line(eq,top,1.1,0xfff8cf,.74*f,.35,.2*f)
  }
  const sigil=polar(mid,r*.92,t*2.4,2)
  b.line(lift(sigil,-5),lift(sigil,5),1.25,0xfffbe0,f*.92)
  b.line(polar(sigil,-3.8,t*2.4+1.57),polar(sigil,3.8,t*2.4+1.57),1.25,0xfffbe0,f*.92)
  b.glow(mid,25,0xffbe3b,f*.32)
}

// AHav — Avatar: forged dwarven stone-bronze bastion pillars & grounded anvil seal.
function avatarBastion(b,s,p,t,f) {
  const onset=sat(1-t/.55)
  const r=26
  b.seal(p,r,t*.45,[0xd99b4e,0xfff0c4,0x5f4633],f*.72,6)
  if(onset>0) {
    columnShaft(b,s,p,19,82,[0xe0a24c,0xfff2c9,0x5c422c],onset*f)
    b.arc(p,r*(.6+.9*sat(t*3)),0,TAU,1.8,0xffcf78,onset*f,0,true)
  }
  const plates=lod(s,4,2)
  for(let i=0;i<plates;i++) {
    const a=t*.9+i*TAU/plates
    const base=polar(p,r*.82,a,3), shoulder=polar(p,r*.68,a,28)
    b.ink.link(base,shoulder,2.6,0x6a5849,f*.62,1.6)
    b.line(base,shoulder,.85,0xffd792,f*.74)
  }
}

// Adef — Footman Defend: compact metallic shield-wall burst (continuous arc lives in auras.mjs).
function footmanDefend(b,s,p,t,f) {
  const onset=sat(1-t/.45)
  const r=17
  b.arc(p,r,-.95,.95,1.35,0xffd57b,f*(.42+.52*onset),15)
  b.arc(p,r*.88,-.8,.8,.65,0xfff8dc,f*(.38+.55*onset),21)
  if(onset>0) {
    for(let i=-1;i<=1;i++) {
      const q=polar(p,r,i*.65,16)
      b.line(q,polar(p,r+7,i*.65,20),1.1,0xfff3c4,onset*f,.2,0)
    }
  }
}

// Ainf / ACif — Inner Fire: overhead radiant sun-crown & brief golden ignition rise.
function innerFire(b,s,p,t,f) {
  const onset=sat(1-t/.42)
  if(onset>0) {
    const rise=sat(t*4)
    for(let i=0;i<lod(s,6,3);i++) {
      const a=i*TAU/6+t*3, q=polar(p,14*(1-.3*rise),a,6+34*rise)
      b.line(lift(q,-9),q,1.15,0xffba38,onset*f,.35,0)
      if(!s.reduced) b.sprite('amber',q,7,9,i,0xffe48a,onset*f*.8,a)
    }
  }
  crownHalo(b,p,45+Math.sin(t*3.6)*2,9.5,t*2.1,[0xffae2b,0xfff6c7],f*.88,lod(s,6,4),4.5)
}

// AHtc / ACtc — Thunder Clap: slamming storm-anvil shockwave & ground lightning cracks.
function thunderClap(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), spread=sat(t*4.6), fade=f*(1-u*.82)
  const r=Math.max(46,s.radius||85), storm=s.id==='AHtc'
  const hue=storm?0x58a8ff:0xe08a38, hot=storm?0xe8ffff:0xffe4b5
  b.arc(p,r*spread,0,TAU,2.4,hue,fade,0,true)
  b.arc(p,r*spread*.62,0,TAU,.95,hot,fade*.84,0,true)
  const forks=lod(s,storm?10:8,4)
  for(let i=0;i<forks;i++) {
    const a=i*TAU/forks+s.seed*.23
    const mid=b.floor(polar(p,r*.48*spread,a+(hash(i+s.seed)-.5)*.28),2)
    const tip=b.floor(polar(p,r*(.78+.22*hash(i*7))*spread,a),2)
    b.line(lift(p,4),mid,2.1,hue,fade*.9)
    b.line(mid,tip,1.35,hot,fade*.95,.25,0)
    if(!s.reduced) {
      if(storm) b.sprite('volts',tip,20,20,t*18+i,hot,fade*.75,a)
      b.sprite('dust',lift(mid,6+u*10),28,18,u*52,0x8d8276,fade*.52,a,true)
    }
  }
  b.glow(lift(p,10),28*(1-u*.4),hue,fade*.82)
  lightPulse(b,s,p,hue,5.4*fade,r*1.35)
}

// AHre — Resurrection: cathedral golden columns descending on fallen comrades & winged sigil.
function resurrection(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(64,s.radius||120), fade=f*(1-u*.45)
  columnShaft(b,s,p,22,132,[0xffbe3d,0xfff8cf,0x9f4b12],fade)
  const crest=lift(p,58+16*sat(t*2.4))
  for(const side of [-1,1]) {
    for(let i=1;i<=3;i++) {
      const tip=polar(crest,side*(10+i*8),0,5+i*5-u*4)
      b.line(crest,tip,2.1-.35*i,0xfff2b8,fade*.9,.3,0)
    }
  }
  const beams=lod(s,6,3)
  for(let i=0;i<beams;i++) {
    const a=i*TAU/beams+s.seed*.31
    const q=b.floor(polar(p,r*(.34+.46*hash(i+5)),a),2)
    const delay=sat((t-i*.05)*2.4)
    if(delay<=0) continue
    const h=84*(1-.3*u)
    b.line(q,lift(q,h),3.2,0xffc247,.52*fade*delay,.8,0)
    b.line(q,lift(q,h*.75),1.1,0xfff9da,.88*fade*delay,.2,0)
    b.arc(q,15*delay,0,TAU,.8,0xffe89c,.66*fade,0,true)
    b.glow(lift(q,12+delay*24),9,0xfff0b2,.75*fade)
  }
  lightPulse(b,s,p,0xffc648,6.2*fade,r*1.2)
}

// Ahea — Priest Heal (also Anh1/Anh2): gentle warm-gold mend sparkle, 1/3 Paladin Holy Light scale.
function priestHeal(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  const [edge,hot]=s.pal
  const core=lift(p,22+14*u)
  b.arc(p,18*sat(t*5),0,TAU,.85,edge,.62*fade,0,true)
  b.line(lift(core,-8),lift(core,8),1.35,hot,fade)
  b.line(polar(core,-6.5,0),polar(core,6.5,0),1.35,hot,fade)
  b.glow(core,14,edge,.68*fade)
  const motes=lod(s,5,2)
  for(let i=0;i<motes;i++) {
    const a=i*TAU/motes+t*2.6, q=polar(p,8+7*u,a,8+34*u+4*hash(i))
    b.glow(q,3.4,hot,(1-u)*fade*.85)
  }
}

// Adis — Priest Dispel Magic: expanding silver-gold purifying ring & arcane vapour dispersal.
function dispelField(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(42,s.radius||96), fade=f*(1-u*.7)
  const sweep=r*sat(t*3.6)
  b.arc(p,sweep,0,TAU,2.1,0xffe08c,fade,0,true)
  b.arc(p,sweep*.78,0,TAU,.85,0xe6f8ff,fade*.88,4,true)
  const wisps=lod(s,10,4)
  for(let i=0;i<wisps;i++) {
    const a=i*TAU/wisps+u*.8, q=floorSpread(b,p,r*.86,s.seed+i*13)
    const rise=lift(q,6+36*u)
    b.line(lift(q,3),rise,1.25,i%2?0xfff1b8:0xa8ebff,fade*(1-u),.2,0)
    b.glow(rise,5.5,0xfff6cf,fade*(1-u)*.75)
  }
}

// Asps — Spell Breaker Spell Steal: twin counter-arcing glaive ribbons ripping buffs across.
function spellSteal(b,s,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  if(safeSpan(s.start,center)>8) {
    waveRibbon(b,center,s.start,t,[0xffb845,0xfff6d0],fade,{
      strands:2,steps:lod(s,12,7),amp:11,arc:16,width:1.3,speed:8,
    })
    flowBeads(b,center,s.start,u,[0x70d8ff,0xfff5c8],fade,lod(s,3,1),16,1.4,6.5)
  }
  b.arc(center,16*(1-.3*u),t*5,t*5+4.5,1.15,0xffc34d,fade)
  b.glow(center,15,0xffe39e,fade*.72)
}

// Acmg — Spell Breaker Control Magic: dominating golden arcane crown clamping onto summon.
function controlMagic(b,s,p,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), clamp=sat(t*4), fade=f*(1-u*.45)
  if(safeSpan(s.start,center)>8 && t<.28) {
    b.line(s.start,center,1.6,0xffbe42,fade*(1-t/.28),.6)
  }
  const r=26*(1.35-.45*clamp)
  b.seal(p,r,-t*2.8,s.pal,fade*.86,lod(s,6,4))
  for(let i=0;i<lod(s,4,2);i++) {
    const a=i*TAU/4+t*2.2
    b.line(polar(p,r,a,38*(1-.4*clamp)),polar(p,r*.55,a,4),1.4,0xfff0b5,fade*.88)
  }
  crownHalo(b,p,42,12,t*3,[0xffb738,0xfff8d9],fade,4,5)
}

// Aply — Sorceress Polymorph: arcane sheep-cloud puff + whimsical star-spiral & model.
function polymorphHex(b,models,s,p,t,f) {
  const head=lift(p,40+Math.sin(t*4)*3), onset=sat(1-t/.45)
  models.render('wcfx_sAply',head,null,t,s.life)
  if(onset>0) {
    const puffs=lod(s,7,3)
    for(let i=0;i<puffs;i++) {
      const a=i*TAU/puffs+s.seed, q=polar(lift(p,18),8+18*(1-onset),a,6*(1-onset))
      if(!s.reduced) b.sprite('wispy',q,26,24,i,0xe8f6ff,onset*f*.72,a,true)
      b.glow(q,9,0xbcecff,onset*f*.68)
    }
  }
  b.arc(head,12,t*2.4,t*2.4+5.1,.75,0x8de2ff,f*.78)
  for(let i=0;i<lod(s,3,2);i++) {
    const a=t*3+i*TAU/3, q=polar(head,12,a,3*Math.sin(a*2))
    b.line(lift(q,-3.5),lift(q,3.5),.95,0xf2ffff,f*.86)
    b.line(polar(q,-3.5,0),polar(q,3.5,0),.95,0xf2ffff,f*.86)
  }
}

// Aslo / ACsw — Sorceress Slow: ground-hugging weighted amber-frost drag rings at the feet.
function slowShackle(b,s,p,t,f) {
  const r=18+2*Math.sin(t*3.2)
  b.arc(p,r,t*1.4,t*1.4+2.4,1.15,0x58d4ff,f*.78,2,true)
  b.arc(p,r,t*1.4+Math.PI,t*1.4+Math.PI+2.4,1.15,0xffc966,f*.72,2,true)
  const spokes=lod(s,4,2)
  for(let i=0;i<spokes;i++) {
    const a=-t*1.5+i*TAU/spokes
    const outer=polar(p,r,a,2.5), inner=polar(p,r*.42,a+.5,6)
    b.line(outer,inner,1.05,0xd8f8ff,f*.68,.3,.2*f)
  }
}

// Aivs — Sorceress Invisibility: shimmering violet-indigo refraction veil.
function invisibilityVeil(b,s,p,t,f) {
  const shimmer=.55+.45*Math.sin(t*5.2)
  const panes=lod(s,4,2)
  for(let i=0;i<panes;i++) {
    const a=t*1.2+i*TAU/panes
    const low=polar(p,15,a,5), high=polar(p,12,a+.45,34)
    b.line(low,high,1.3,0x9e88ff,f*.48*shimmer,.25,0)
  }
  b.arc(p,16,t*2,t*2+3.8,.65,0xdfd6ff,f*.52*shimmer,18)
}

// Aclf — Dragonhawk Cloud: dense silver-cyan sky-fog blanketing enemy towers.
function cloudField(b,s,p,t,f) {
  const r=Math.max(48,s.radius||120), banks=lod(s,14,6)
  for(let i=0;i<banks;i++) {
    const u=cycle(t*.42+i/banks), a=i*2.399+t*.22
    const q=polar(p,r*(.15+.72*hash(i+s.seed)),a,18+16*Math.sin(u*Math.PI))
    if(!s.reduced && b.sprite('wispy',q,52,36,i,0xb8e6ff,.48*f*Math.sin(u*Math.PI),a*.3,true)) {
      b.glow(q,16,0x6bd2ff,.32*f*Math.sin(u*Math.PI))
    } else {
      b.ink.glow(q,r*.28,0x375878,.36*f*Math.sin(u*Math.PI))
      b.glow(q,18,0x8ae4ff,.44*f*Math.sin(u*Math.PI))
    }
  }
  b.arc(p,r*.58,t*.8,t*.8+4.2,.9,0xbdf4ff,f*.46,24)
}

// Amls — Dragonhawk Aerial Shackles: golden energy-rope tether + spinning shackle rings.
function aerialShackles(b,models,s,p,center,t,f) {
  models.render('wcfx_sAmls',center,null,t,s.life)
  if(safeSpan(s.start,center)>10) {
    waveRibbon(b,s.start,center,t,[0xffb838,0xfff6cb],f*.88,{
      strands:lod(s,2,1),steps:lod(s,10,5),amp:3.5,arc:6,width:1.15,speed:7,
    })
  }
  for(let i=0;i<lod(s,3,2);i++) {
    const a=t*4.2+i*2.1
    b.arc(center,16-i*3,a,a+4.6,.95,i%2?0xfff3c0:0xffaa2b,f*.9,(i-1)*5)
  }
  b.glow(center,17,0xffb836,f*.55)
}

// Afla — Mortar Flare: rising mortar shell to suspended high-altitude sun-star & reveal cone.
function mortarFlare(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), climb=sat(t*3.4)
  const apex=lift(p,118-16*Math.max(0,u-.3))
  if(t<.32 && safeSpan(s.start,p)>12) {
    const shell=s.start.clone().lerp(apex,climb)
    b.line(s.start,shell,1.4,0xffa630,f*(1-t/.32),.4)
    b.glow(shell,11,0xfff1b5,f)
  }
  const star=f*(.65+.35*Math.sin(t*16))*sat(t*5)
  columnShaft(b,s,p,26,apex.y-p.y,[0xffbc42,0xfff9d6,0x9b4712],star*.52)
  b.glow(apex,22,0xffb733,star*.95)
  b.glow(apex,9,0xffffff,star*1.2)
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2+t*.8
    b.line(polar(apex,-15,a),polar(apex,15,a),1.2,0xfffbe0,star)
  }
  b.arc(p,Math.max(36,s.radius||72)*sat(t*2.8),0,TAU,1.1,0xffcf6e,f*.58,0,true)
  lightPulse(b,s,apex,0xffc952,6.5*star,190)
}

// AHta — Arcane Tower Reveal: crystalline all-seeing arcane lens sweeping the ground.
function arcaneReveal(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(38,s.radius||75), fade=f*(1-u*.45)
  const eye=lift(p,46+4*Math.sin(t*4))
  b.seal(p,r*sat(t*4),t*.9,[0x6cd4ff,0xfff7cf,0x2c5cb8],fade*.74,lod(s,8,4))
  // Eye contour above revealed area.
  for(const sign of [-1,1]) {
    let prev=polar(eye,16,0,0)
    for(let i=1;i<=8;i++) {
      const v=i/8, x=16*(1-2*v), h=sign*7*Math.sin(v*Math.PI)
      const q=polar(eye,x,0,h)
      b.line(prev,q,1.25,0xfff1b8,fade*.92)
      prev=q
    }
  }
  b.glow(eye,10,0x66dcff,fade*.95)
  b.glow(eye,4,0xffffff,fade)
}

// Amic / Amil — Call to Arms: bronze town-bell soundwave rings & crossed arms rally sigil.
function callToArms(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.6)
  const bell=lift(p,48)
  for(let i=0;i<lod(s,3,2);i++) {
    const wave=cycle(t*2.2+i/3)
    b.arc(p,18+wave*46,0,TAU,1.4*(1-wave),0xffc84e,fade*(1-wave),12+wave*18)
  }
  // Crossed militia blade & hammer emblem above the hall / worker.
  b.line(polar(bell,-11,.7,-8),polar(bell,11,.7,8),1.6,0xfff3c4,fade)
  b.line(polar(bell,-11,2.44,-8),polar(bell,11,2.44,8),1.6,0xffbc3b,fade)
  b.glow(bell,16,0xffb732,fade*.72)
}

export function drawHumanSpellField(b,models,s,p,center,t,f) {
  switch(s.id+':'+s.plan.shape) {
    case 'AHwe:summon': waterElemental(b,s,p,t,f); return true
    case 'AHmt:gate': massTeleport(b,s,p,t,f); return true
    case 'AHpx:summon': phoenixSummon(b,s,p,t,f); return true
    case 'AHbn:veil': banishVeil(b,s,p,t,f); return true
    case 'AHdr:drain': siphonManaTether(b,s,center,t,f); return true
    case 'AHdr:burst': siphonManaPulse(b,s,center,t,f); return true
    case 'AHds:shell': divineShield(b,s,p,t,f); return true
    case 'AHav:shell': avatarBastion(b,s,p,t,f); return true
    case 'Adef:shell': footmanDefend(b,s,p,t,f); return true
    case 'Ainf:shell':
    case 'ACif:shell': innerFire(b,s,p,t,f); return true
    case 'AHtc:shock':
    case 'ACtc:shock': thunderClap(b,s,p,t,f); return true
    case 'AHre:raise': resurrection(b,s,p,t,f); return true
    case 'Ahea:holy':
    case 'Anh1:holy':
    case 'Anh2:holy': priestHeal(b,s,p,t,f); return true
    case 'Adis:dispel': dispelField(b,s,p,t,f); return true
    case 'Asps:dispel': spellSteal(b,s,center,t,f); return true
    case 'Acmg:dispel': controlMagic(b,s,p,center,t,f); return true
    case 'Aply:hex': polymorphHex(b,models,s,p,t,f); return true
    case 'Aslo:hex':
    case 'ACsw:hex': slowShackle(b,s,p,t,f); return true
    case 'Aivs:veil': invisibilityVeil(b,s,p,t,f); return true
    case 'Aclf:cloud': cloudField(b,s,p,t,f); return true
    case 'Amls:net': aerialShackles(b,models,s,p,center,t,f); return true
    case 'Afla:flare': mortarFlare(b,s,p,t,f); return true
    case 'AHta:flare': arcaneReveal(b,s,p,t,f); return true
    case 'Amic:warcry':
    case 'Amil:warcry': callToArms(b,s,p,t,f); return true
    default: return false
  }
}
