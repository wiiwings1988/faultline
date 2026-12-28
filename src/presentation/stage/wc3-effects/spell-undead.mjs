// PLACEHOLDER_WC3: bespoke Scourge (Undead) hero, unit & item spell compositions.
// Keeps the 4 P0 signatures (AUdc, AUfn, AUdd, AUcs) in spell-art.mjs while
// eliminating Human crosses on Undead necromancy and distinguishing Impale,
// Inferno, Locust Swarm, Possession, Cripple, Curse, Frost Armor, Web and Statue pulses.
import {polar,sat,hash} from './brush.mjs'
import {
  TAU,cycle,lift,lod,floorSpread,safeDir,safeSpan,
  waveRibbon,flowBeads,crownHalo,columnShaft,lightPulse,
} from './spell-shared.mjs'

// AUim — Impale: sequential row of curved Nerubian chitin spikes bursting from dirt mounds.
function nerubianImpale(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), dir=safeDir(s.start,p)
  const reach=s.wave?.reach ?? Math.max(90,Math.min(310,safeSpan(s.start,p)||262.5))
  const spread=Math.min(26,(s.wave?.near ?? 28)*.32)
  const spikes=lod(s,11,6)
  for(let i=0;i<spikes;i++) {
    const v=(i+.5)/spikes
    const local=sat(t*3.4-v*1.15)*sat((1-u)*3.8)
    if(local<=0) continue
    const base=polar(s.start,reach*v,dir)
    const mound=b.floor(polar(base,(hash(i+s.seed)*2-1)*spread,dir+Math.PI/2),1.5)
    const rise=Math.sin(Math.min(1,local)*Math.PI*.72)
    const h=(28+24*hash(i*7))*rise
    const tip=polar(mound,7*rise,dir,h)
    b.shard(mound,tip,4.4*rise+.8,[0xc99c6e,0xfff0d2,0x3d281c],f*local)
    b.arc(mound,11*rise,0,TAU,.9,0x9e744e,f*local*.65,1,true)
    if(!s.reduced && i%2===0) {
      b.sprite('dust',lift(mound,9+14*rise),30,22,u*55,0x8b6c50,f*local*.66,dir,true)
      b.sprite('grit',lift(mound,14+18*rise),15,15,i,0xa38567,f*local*.7,i,true)
    }
  }
}

// Arai — Raise Dead: emerald necromantic soul-flames & bone shards erupting from corpse.
function raiseSkeletons(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  b.arc(p,24*sat(t*4.2),0,TAU,1.35,0x6ef038,fade*.85,1,true)
  for(const side of [-1,1]) {
    const grave=b.floor(polar(p,11*side,s.seed*.4),1.5)
    const h=54*sat(t*3.2)
    b.line(grave,lift(grave,h),2.4,0x58db28,fade*.82,.5,0)
    b.line(grave,lift(grave,h*.7),1,0xe4ffa8,fade*.95,.2,0)
    if(!s.reduced) b.sprite('whisp',lift(grave,h*.45),24,32,u*60,0x85f644,fade*.78)
    for(let j=0;j<lod(s,3,1);j++) {
      const a=side+j*2.1+t*2, bone=polar(grave,8+10*u,a,5+22*u)
      b.shard(bone,lift(bone,6),2,[0xdce3c8,0xf6ffe4,0x3c4a32],fade*(1-u*.5))
    }
  }
  lightPulse(b,s,p,0x72ee36,4.2*fade)
}

// AUcb — Carrion Beetles: dark soil burrow eruption & emerald chitinous husks.
function carrionBeetles(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.5)
  b.ink.glow(lift(p,4),20,0x231d19,fade*.68)
  const clods=lod(s,9,4)
  for(let i=0;i<clods;i++) {
    const a=i*TAU/clods+s.seed, d=(6+22*u)*(.6+.4*hash(i))
    const q=polar(p,d,a,3+Math.sin(u*Math.PI)*(18+12*hash(i*3)))
    b.shard(q,polar(q,5,a,5),2.6,[0x6ae236,0xd8ff98,0x2e221b],fade)
    if(!s.reduced && i%2===0) b.sprite('dust',q,22,18,u*50,0x5f4d3f,fade*.65,a,true)
  }
  b.glow(lift(p,10),16,0x6be834,fade*.72)
}

// AUan — Animate Dead: six dark-emerald tomb columns & spiraling unholy legion runes.
function animateDead(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(68,s.radius||130), fade=f*(1-u*.4)
  columnShaft(b,s,p,20,118,[0x68ee34,0xe8ffb0,0x1d4b14],fade)
  const tombs=lod(s,6,3)
  for(let i=0;i<tombs;i++) {
    const a=i*TAU/tombs+s.seed*.27
    const tomb=b.floor(polar(p,r*(.35+.48*hash(i+9)),a),2)
    const rise=sat((t-i*.04)*2.8)
    if(rise<=0) continue
    b.ink.glow(lift(tomb,5),15,0x1b2b18,fade*.58)
    b.line(tomb,lift(tomb,74*rise),2.8,0x62e830,fade*.76,.6,0)
    b.arc(tomb,16*rise,t*3,t*3+4.5,1,0xdcff9a,fade*.82,3,true)
    if(!s.reduced) b.sprite('whisp',lift(tomb,28*rise),26,36,u*62,0x86f848,fade*.75)
  }
  lightPulse(b,s,p,0x6ef036,6*fade,r*1.2)
}

// AUls — Locust Swarm: wide darting dark-winged locusts across `s.radius` & green life-return threads.
function locustSwarm(b,s,p,t,f) {
  const r=Math.min(185,Math.max(58,s.radius||140))
  const bugs=lod(s,20,9)
  for(let i=0;i<bugs;i++) {
    const u=cycle(t*(.48+.36*hash(i))+hash(i+11))
    const orbit=r*(.18+.76*Math.sin(u*Math.PI))
    const an=i*2.399+t*(1.9+hash(i*3)*1.4)
    const bug=polar(p,orbit,an,14+22*hash(i*5)+9*Math.sin(t*9+i))
    bug.y=Math.max(bug.y,b.height(bug.x,bug.z)+8)
    const flap=5*Math.sin(t*26+i)
    for(const d of [-1,1]) {
      b.ink.tri(bug,polar(bug,d*7.5,an,flap),polar(bug,5,an-1.57,-1.5),0x1f2d16,f*.9)
      b.line(bug,polar(bug,d*7,an,flap),.72,0x92f648,f*.82)
    }
    b.glow(bug,4.2,0x78f034,f*.75)
    // Periodic green essence return thread back to Crypt Lord.
    if(i%4===0 && u>.62) {
      const ret=bug.clone().lerp(lift(p,22),(u-.62)/.38)
      b.glow(ret,5,0xc6ff82,f*.78)
      b.line(bug,ret,.85,0x6be832,f*.42)
    }
  }
}

// AUdp (Death Pact — green/crimson life stream) vs AUdr (Dark Ritual — icy-violet mana stream).
function undeadSacrifice(b,s,p,center,t,f) {
  const mana=s.id==='AUdr'
  const pal=mana?[0x66c8ff,0xeeffff,0x3c1b78]:[0x72f038,0xeaffa8,0x7a1026]
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  // Imploding sacrificial vortex on the consumed undead minion at `p`.
  const ringR=26*(1-.65*u)
  b.arc(p,Math.max(5,ringR),0,TAU,1.4,pal[0],fade,4+18*u)
  b.ink.glow(center,18*(1-.4*u),pal[2],fade*.64)
  if(safeSpan(center,s.start)>8) {
    waveRibbon(b,center,s.start,t,pal,fade,{
      strands:2,steps:lod(s,12,6),amp:7,arc:20,width:1.45,speed:8,
    })
    flowBeads(b,center,s.start,u,pal,fade,lod(s,3,1),20,1.25,7)
  }
  b.glow(s.start,15*u+6,pal[0],fade*.82)
}

// Amel / Amed — Meat Wagon Get / Drop Corpse: compact iron hook & bone-dust clatter.
function corpseWagon(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), load=s.id==='Amel', fade=f*(1-u*.6)
  const r=load?24*(1-.55*u):10+18*u
  b.arc(p,r,0,TAU,1.1,0x9fb87a,fade*.72,3,true)
  for(let i=0;i<lod(s,5,2);i++) {
    const a=i*TAU/5+s.seed, q=polar(p,r,a,5+10*(load?1-u:u))
    if(!s.reduced) b.sprite('dust',q,20,16,u*40,0x766c5e,fade*.55,a,true)
    b.shard(q,lift(q,5),1.9,[0xd9dec6,0xf4f8e8,0x49443c],fade*.8)
  }
}

// AUsl — Dreadlord Sleep: dark-violet nightmare mist & drifting crescent moon / dream runes.
function dreadlordSleep(b,s,p,t,f) {
  const head=lift(p,44+Math.sin(t*2.4)*3)
  b.ink.glow(head,15,0x27173f,f*.55)
  // Crescent nightmare moon floating above head.
  b.arc(head,9,.6,4.2,1.15,0xb896ff,f*.88)
  b.arc(polar(head,2.5,.7,1),7.2,.8,4,.65,0xf0e8ff,f*.82)
  const runes=lod(s,3,2)
  for(let i=0;i<runes;i++) {
    const v=cycle(t*.65+i/runes)
    const z=polar(head,4+10*v,t*1.2+i*2.1,2+20*v)
    const w=2.2+2*v
    b.line(polar(z,-w,0,w),polar(z,w,0,w),.75,0xdfd4ff,f*(1-v))
    b.line(polar(z,w,0,w),polar(z,-w,0,-w),.75,0x9e7eff,f*(1-v))
    b.line(polar(z,-w,0,-w),polar(z,w,0,-w),.75,0xdfd4ff,f*(1-v))
  }
}

// AUin — Dreadlord Inferno: diagonal blazing fel-green meteor slamming into crater & fel pillars.
function dreadlordInferno(b,s,p,t,f) {
  const fall=sat(t/.32), r=Math.max(64,s.radius||104)
  if(fall<1) {
    const sky=pointFromMeteor(p,1-fall)
    const tail=pointFromMeteor(p,Math.min(1.25,1-fall+.24))
    b.line(tail,sky,7,0x64f02c,.85,15,1)
    b.line(tail,sky,2.8,0xefffad,.95,6,1)
    b.ink.glow(sky,22,0x1f2a18,.78)
    b.glow(sky,38,0x6ef432,1)
    if(!s.reduced) {
      b.sprite('flame',sky,48,58,t*18,0x8eff42,1)
      b.sprite('dust',tail,44,40,t*35,0x34382c,.72,0,true)
    }
    // Pre-impact ominous fel shadow ring tightening on ground.
    b.arc(p,r*(1.15-.45*fall),0,TAU,1.1,0x6cf235,.48*fall,1,true)
    return
  }
  const after=t-.32, u=sat(after/Math.max(.2,s.life-.32)), fade=f*(1-u*.72)
  const spread=sat(after*4.5)
  b.arc(p,r*spread,0,TAU,2.8,0x72f636,fade,0,true)
  b.ink.glow(lift(p,6),r*.45,0x1b2b14,fade*.62)
  const pillars=lod(s,10,4)
  for(let i=0;i<pillars;i++) {
    const a=i*TAU/pillars+s.seed*.3
    const q=b.floor(polar(p,r*(.35+.6*hash(i+3))*spread,a),2)
    const h=(24+34*hash(i*7))*(1-u*.6)
    b.shard(q,polar(q,8,a,h*.65),4.5,[0x76f636,0xefffad,0x2b3622],fade)
    if(!s.reduced) b.sprite('flame',lift(q,h*.45),28,h*1.15,after*12+i,0x88ff3e,fade*.92)
    b.glow(lift(q,8),14,0x68ee30,fade*.76)
  }
  lightPulse(b,s,p,0x78f838,7.4*fade,r*1.5)
}
function pointFromMeteor(p,rem) {
  return polar(p,96*rem,-.55,225*rem)
}

// AUfu — Lich Frost Armor: close-fitting hexagonal ice crystal plates & drifting frost motes.
function frostArmor(b,s,p,t,f) {
  const onset=sat(1-t/.4)
  if(onset>0) {
    b.arc(p,22*sat(t*5),0,TAU,1.4,0x8ce8ff,onset*f,3,true)
    if(!s.reduced) b.sprite('ice',lift(p,4),44,26,0,0xc6f6ff,onset*f*.75)
  }
  const plates=lod(s,4,2)
  for(let i=0;i<plates;i++) {
    const a=t*1.5+i*TAU/plates
    const c=polar(p,15,a,20+3*Math.sin(t*3+i))
    b.shard(lift(c,-7),lift(c,7),2.8,[0x5ce0ff,0xf2ffff,0x2254b8],f*.82)
    if(!s.reduced) b.sprite('snow',polar(c,4,a+1,5),7,7,i,0xe0ffff,f*.62,t+i)
  }
  b.arc(p,16,t*1.8,t*1.8+4.2,.65,0xbff6ff,f*.62,20)
}

// Ablp — Sacrificial Skull Blight Placement: low ground-creeping necrotic soil wave.
function blightSkull(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(54,s.radius||120), fade=f*(1-u*.55)
  const wave=r*sat(t*3)
  b.arc(p,wave,0,TAU,2,0x9b54c8,fade*.82,1,true)
  const spores=lod(s,10,4)
  for(let i=0;i<spores;i++) {
    const q=floorSpread(b,p,wave*.92,s.seed+i*17,2)
    b.ink.glow(lift(q,3),18,0x2b2230,fade*.58)
    b.glow(lift(q,5),9,0x7ab846,fade*.48)
  }
}

// Advm (Destroyer Devour Magic implosion) vs Adsm (Doom Guard Dispel shockwave).
function devourMagic(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(48,s.radius||90), fade=f*(1-u*.45)
  // Ring contracts inward and pulls devoured magic motes UP to Destroyer (`s.start`).
  const ring=r*(1-.68*u)
  b.arc(p,Math.max(8,ring),0,TAU,2,0xc84fff,fade,2,true)
  b.ink.glow(lift(p,12),r*.35*(1-.4*u),0x231136,fade*.62)
  const shards=lod(s,9,4)
  const sink=safeSpan(s.start,p)>8?s.start:lift(p,54)
  for(let i=0;i<shards;i++) {
    const from=floorSpread(b,p,r*.88,s.seed+i*11,4)
    const cur=from.clone().lerp(sink,sat(u*1.25))
    cur.y+=16*Math.sin(u*Math.PI)
    b.glow(cur,6,i%2?0xd96eff:0x5be8ff,fade*.88)
    b.line(from.clone().lerp(sink,Math.max(0,u*1.25-.14)),cur,1.25,0xf2c8ff,fade*.82)
  }
}

function doomDispel(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(44,s.radius||80), fade=f*(1-u*.65)
  const sweep=r*sat(t*3.8)
  b.arc(p,sweep,0,TAU,2.1,0xd052ff,fade,0,true)
  for(let i=0;i<lod(s,8,4);i++) {
    const a=i*TAU/8+t*2, q=polar(p,sweep*.8,a,4+20*u)
    b.line(q,lift(q,14),1.3,0xff9e68,fade*(1-u),.2,0)
  }
}

// Three distinct `drain / decay / tether` spells: Aabs, Aps2, ANdr.
function absorbMana(b,s,center,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.4)
  // Flows strictly from friendly statue (`center`) INTO Destroyer (`s.start`).
  waveRibbon(b,center,s.start,t,[0x4ac8ff,0xf4d8ff],fade,{
    strands:2,steps:lod(s,11,6),amp:6,arc:14,width:1.4,speed:9,
  })
  flowBeads(b,center,s.start,u,[0x5ce0ff,0xffffff],fade,lod(s,4,2),14,1.6,6.8)
  b.glow(s.start,15,0xb85eff,fade*.8)
}

function bansheePossession(b,s,p,center,t,f) {
  // 4.5s channel: a spectral Banshee soul-front advances from 0 -> 1 along the
  // chord so both players can read exact completion progress & interrupt window!
  const prog=sat(t/Math.max(.5,s.life))
  waveRibbon(b,s.start,center,t,[0xc84fff,0xfbe0ff],f*.88,{
    strands:lod(s,3,2),steps:lod(s,15,8),amp:9*(1-.4*prog),arc:18,width:1.4,speed:6,
  })
  const soul=s.start.clone().lerp(center,prog)
  soul.y+=18*Math.sin(Math.PI*prog)
  b.ink.glow(soul,16,0x2e1049,f*.72)
  b.glow(soul,18,0xd45cff,f*.95)
  b.glow(soul,7,0xffffff,f)
  if(!s.reduced) b.sprite('whisp',soul,30,36,t*42,0xe59eff,f*.85)
  // Tightening spectral chains around the paralysed host.
  for(let i=0;i<lod(s,3,2);i++) {
    const a=t*3.5+i*2.1
    b.arc(p,20-6*prog,a,a+4.4,1.05,0xdf7cff,f*(.55+.45*prog),10+i*11)
  }
}

function darkRangerLifeDrain(b,s,center,t,f) {
  // Flows strictly from victim (`center`) BACK to Dark Ranger (`s.start`).
  waveRibbon(b,center,s.start,t,[0x6ef03c,0xd86bff],f*.88,{
    strands:lod(s,3,2),steps:lod(s,14,8),amp:6.5,arc:13,width:1.3,speed:7.2,
  })
  flowBeads(b,center,s.start,t,[0x7cf542,0xf6d6ff],f,lod(s,4,2),13,1.45,6.8)
  b.ink.glow(center,14,0x2a1438,f*.55)
  b.glow(s.start,13,0x74f03a,f*.75)
}

// Auns (Unsummon Building) vs Asac / Alam (Sacrifice Acolyte -> Shade).
function unsummonBuilding(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=Math.max(36,s.radius||54), fade=f*(1-u*.35)
  b.seal(p,r*(1-.45*u),-t*2.6,[0x18dfac,0xd6fff0,0x2f184b],fade*.86,lod(s,7,4))
  const wisps=lod(s,6,3)
  for(let i=0;i<wisps;i++) {
    const a=-t*3.2+i*TAU/wisps, q=polar(p,r*(.85-.55*u),a,4+48*u)
    b.line(lift(q,-12),q,1.4,0x24e5b2,fade,.3,0)
    b.glow(q,6,0xcaffef,fade*.8)
  }
}

function sacrificeShade(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.45)
  b.ink.glow(lift(p,24+18*u),22,0x171326,fade*.76)
  for(let i=0;i<lod(s,5,3);i++) {
    const a=t*3+i*TAU/5, q=polar(p,14*(1-.3*u),a,6+42*u)
    b.line(lift(p,4),q,1.3,0x22dfb0,fade*.78,.2,0)
  }
  if(!s.reduced) b.sprite('whisp',lift(p,28+14*u),30,42,u*60,0x7cf5d4,fade*.72)
}

// Aam2 — Banshee Anti-Magic Shell: orbiting emerald rune-ward band at chest height.
function antiMagicShell(b,s,p,t,f) {
  const onset=sat(1-t/.38)
  if(onset>0) b.arc(p,23*sat(t*5),0,TAU,1.3,0x82f842,onset*f,18)
  b.arc(p,19,t*2.2,t*2.2+2.5,1.05,0x78f635,f*.78,21)
  b.arc(p,19,t*2.2+Math.PI,t*2.2+Math.PI+2.5,1.05,0xdfff9e,f*.74,21)
  const wards=lod(s,3,2)
  for(let i=0;i<wards;i++) {
    const a=-t*2.6+i*TAU/wards, q=polar(p,19,a,21+3*Math.sin(t*4+i))
    b.glow(q,5.5,0x7ef63c,f*.78)
  }
}

// Acrs (Curse — overhead purple jinx eye) vs Acri / ACcr (Cripple — heavy leg shackles).
function bansheeCurse(b,s,p,t,f) {
  const head=lift(p,46+Math.sin(t*4)*2)
  b.arc(head,9,t*2.4,t*2.4+5,.75,0xd45cff,f*.82)
  // Crossed miss-jinx slash marks overhead.
  b.line(polar(head,-7,t*.6+.7,-3),polar(head,7,t*.6+.7,3),1.25,0xfce0ff,f*.9)
  b.line(polar(head,-7,t*.6+2.3,-3),polar(head,7,t*.6+2.3,3),1.25,0xc84eff,f*.9)
  b.glow(head,9,0xbe48f5,f*.6)
}

function necromancerCripple(b,s,p,t,f) {
  const r=19
  b.ink.glow(lift(p,6),18,0x2a0f36,f*.55)
  b.arc(p,r,0,TAU,1.35,0xc848ff,f*.82,3,true)
  const chains=lod(s,5,3)
  for(let i=0;i<chains;i++) {
    const a=i*TAU/chains+Math.sin(t*2+i)*.2
    b.ink.link(polar(p,r*1.1,a,2),polar(p,r*.45,a+.4,15),2.1,0x49185e,f*.85,1.1)
    b.line(polar(p,r*1.1,a,2),polar(p,r*.45,a+.4,15),.7,0xf0b8ff,f*.82)
  }
}

// Astn (Gargoyle Stone Form) vs Aave (Obsidian Statue -> Destroyer morph).
function gargoyleStoneForm(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), fade=f*(1-u*.55)
  b.arc(p,24*sat(t*4.5),0,TAU,1.5,0xa89f96,fade*.8,2,true)
  const chips=lod(s,8,4)
  for(let i=0;i<chips;i++) {
    const a=i*TAU/chips+s.seed, q=polar(p,8+16*u,a,18*(1-u)+6*Math.sin(u*Math.PI))
    b.shard(q,lift(q,5),2.8,[0xb8b0a6,0xebe5dc,0x47423e],fade)
    if(!s.reduced && i%2===0) b.sprite('dust',lift(q,3),24,18,u*48,0x8c847c,fade*.65,a,true)
  }
}

function destroyerMorph(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), rise=sat(t*3.2), fade=f*(1-u*.45)
  const core=lift(p,22+26*rise)
  b.ink.glow(core,24,0x1d1030,fade*.78)
  for(const side of [-1,1]) {
    const wing=polar(core,32*side*rise,s.seed*.2,16*rise)
    b.ink.tri(core,wing,lift(wing,-14),0x2b1745,fade*.88)
    b.line(core,wing,1.8,0xd662ff,fade*.95)
  }
  for(let i=0;i<lod(s,8,4);i++) {
    const a=i*TAU/8+u, q=polar(core,10+26*u,a,12*(hash(i)-.4))
    b.shard(q,lift(q,6),2.6,[0xc652ff,0x58e0ff,0x1f142e],fade)
  }
  lightPulse(b,s,core,0xc852ff,5.2*fade)
}

// Acan / Acn2 — Cannibalize: low visceral crimson gore & rising blood-vitality droplets.
function cannibalizeFeed(b,s,p,t,f) {
  const chew=cycle(t*2.4)
  b.ink.glow(lift(p,4),16,0x4a0c18,f*.56)
  const splats=lod(s,7,3)
  for(let i=0;i<splats;i++) {
    const v=cycle(t*1.6+i/splats), a=i*TAU/splats+s.seed
    const q=polar(p,6+12*Math.sin(v*Math.PI),a,3+20*v)
    b.glow(q,4.5*(1-v*.4),0xef1b44,f*(1-v)*.86)
    if(i%2===0) b.line(lift(p,4),q,1.15,0xff7b6b,f*(1-v)*.75,.2,0)
  }
  b.arc(p,14+5*chew,0,TAU,.85,0xd9183b,f*(1-chew)*.65,2,true)
}

// Auhf — Unholy Frenzy: dark crimson-emerald sacrificial frenzy runes & feverish sparks.
function unholyFrenzy(b,s,p,t,f) {
  b.arc(p,17,t*5,t*5+3.8,1.05,0xef1d46,f*.76,4,true)
  const sparks=lod(s,5,3)
  for(let i=0;i<sparks;i++) {
    const v=cycle(t*2.3+i/sparks), a=-t*3.2+i*TAU/sparks
    const q=polar(p,13,a,8+26*v)
    b.line(lift(q,-7),q,1.25,i%2?0xef1e46:0x7af43a,f*(1-v),.2,0)
    b.glow(q,4,0xffa67a,f*(1-v)*.78)
  }
}

// Arpl (Essence of Blight HP wave) vs Arpm (Spirit Touch Mana wave): clean statue pulses!
function obsidianPulse(b,s,p,t,f) {
  const mana=s.id==='Arpm'
  const hue=mana?0x22a8ff:0x1ee2ac, hot=mana?0xd6ffff:0xd8fff0
  const u=sat(t/Math.max(.1,s.life)), r=Math.min(170,Math.max(58,s.radius||150)), fade=f*(1-u*.65)
  const wave=r*sat(t*3.4)
  b.arc(p,wave,0,TAU,1.8,hue,fade*.85,3,true)
  b.arc(p,wave*.68,0,TAU,.75,hot,fade*.68,6,true)
  const motes=lod(s,10,4)
  for(let i=0;i<motes;i++) {
    const a=i*TAU/motes+u*.5, q=b.floor(polar(p,wave*(.35+.58*hash(i+3)),a),4+18*u)
    b.glow(q,5,hot,fade*(1-u)*.82)
  }
  b.glow(lift(p,26),18,hue,fade*.76)
}

// Aweb — Crypt Fiend Web (instant burst fallback + travel & landing silk).
function webBurst(b,s,p,t,f) {
  const u=sat(t/Math.max(.1,s.life)), r=22*(1.2-.35*u), fade=f*(1-u*.45)
  const spokes=lod(s,7,4)
  for(let i=0;i<spokes;i++) {
    const a=i*TAU/spokes, next=a+TAU/spokes
    b.line(lift(p,18),polar(p,r,a,4),.8,0xeaffff,fade)
    b.line(polar(p,r*.65,a,9),polar(p,r*.65,next,9),.7,0x8ae6ff,fade*.85)
  }
}

export function drawUndeadSpellField(b,models,s,p,center,t,f) {
  switch(s.id+':'+s.plan.shape) {
    case 'AUim:spikes': nerubianImpale(b,s,p,t,f); return true
    case 'Arai:raise': raiseSkeletons(b,s,p,t,f); return true
    case 'AUcb:raise': carrionBeetles(b,s,p,t,f); return true
    case 'AUan:raise': animateDead(b,s,p,t,f); return true
    case 'AUls:swarm': locustSwarm(b,s,p,t,f); return true
    case 'AUdp:sacrifice':
    case 'AUdr:sacrifice': undeadSacrifice(b,s,p,center,t,f); return true
    case 'Amel:sacrifice':
    case 'Amed:sacrifice': corpseWagon(b,s,p,t,f); return true
    case 'AUsl:sleep': dreadlordSleep(b,s,p,t,f); return true
    case 'AUin:meteor': dreadlordInferno(b,s,p,t,f); return true
    case 'AUfu:shell': frostArmor(b,s,p,t,f); return true
    case 'Ablp:decay': blightSkull(b,s,p,t,f); return true
    case 'Advm:dispel': devourMagic(b,s,p,t,f); return true
    case 'Adsm:dispel': doomDispel(b,s,p,t,f); return true
    case 'Aabs:drain': absorbMana(b,s,center,t,f); return true
    case 'Aps2:drain': bansheePossession(b,s,p,center,t,f); return true
    case 'ANdr:drain': darkRangerLifeDrain(b,s,center,t,f); return true
    case 'Auns:sacrifice': unsummonBuilding(b,s,p,t,f); return true
    case 'Asac:sacrifice':
    case 'Alam:sacrifice': sacrificeShade(b,s,p,t,f); return true
    case 'Aam2:shell': antiMagicShell(b,s,p,t,f); return true
    case 'Acrs:curse': bansheeCurse(b,s,p,t,f); return true
    case 'Acri:curse':
    case 'ACcr:curse': necromancerCripple(b,s,p,t,f); return true
    case 'Astn:echo': gargoyleStoneForm(b,s,p,t,f); return true
    case 'Aave:echo': destroyerMorph(b,s,p,t,f); return true
    case 'Acan:sacrifice':
    case 'Acn2:sacrifice': cannibalizeFeed(b,s,p,t,f); return true
    case 'Auhf:rage': unholyFrenzy(b,s,p,t,f); return true
    case 'Arpl:renew':
    case 'Arpm:renew': obsidianPulse(b,s,p,t,f); return true
    case 'Aweb:burst': webBurst(b,s,p,t,f); return true
    default: return false
  }
}

export function drawUndeadSpellTravel(b,s,p,age,trail) {
  if(s.id!=='Aweb') return false
  // Unfurling white-cyan arachnid silk radial web in flight (never calls models.render).
  const u=sat(age/Math.max(.05,s.travel)), r=4+11*u*u, spin=age*10
  const spokes=lod(s,6,4)
  for(let i=0;i<spokes;i++) {
    const a=spin+i*TAU/spokes, next=spin+(i+1)*TAU/spokes
    const rim=polar(p,r,a,r*.3), adj=polar(p,r,next,r*.3)
    b.line(p,rim,.78,0xf2ffff,.94)
    b.line(rim,adj,.65,0x9beaff,.86)
  }
  b.line(trail(1),p,.9,0xd6fbff,.52,.2,.08)
  return true
}

export function drawUndeadSpellLanding(b,s,p,age) {
  const u=sat(age/.34), fade=(1-u)**2
  if(s.id==='Aweb') {
    const r=14+15*u, spokes=lod(s,7,4)
    for(let i=0;i<spokes;i++) {
      const a=i*TAU/spokes
      b.line(p,polar(p,r,a,3*(1-u)),.85,0xf0ffff,fade)
      b.line(polar(p,r*.7,a,2),polar(p,r*.7,a+TAU/spokes,2),.68,0x98e8ff,fade*.85)
    }
    return true
  }
  if(s.id==='Afak') {
    // Destroyer Orb of Annihilation: obsidian-violet ray + 72-radius void shockwave!
    const r=Math.max(46,s.radius||72)
    if(age<.16 && safeSpan(s.start,p)>8) {
      b.line(s.start,p,2.6,0xb842ff,(1-age/.16)*.72,1.1)
    }
    const foot=b.floor(p.clone(),2)
    b.arc(foot,r*sat(u*2.1),0,TAU,2,0xc84eff,fade,0,true)
    b.ink.glow(p,22*(1-.3*u),0x1c0d2e,fade*.78)
    b.glow(p,26,0xd058ff,fade*.92)
    for(let i=0;i<lod(s,8,4);i++) {
      const a=i*TAU/8+s.seed, q=polar(p,8+r*.62*u,a,8*Math.sin(u*Math.PI))
      b.shard(p.clone().lerp(q,.55),q,2.8,[0xd25eff,0x7ce8ff,0x211036],fade)
    }
    lightPulse(b,s,p,0xc84fff,4.8*fade,r*1.3)
    return true
  }
  if(s.id==='ANba') {
    // Dark Ranger Black Arrow: dark necrotic fletching streak + skeleton-curse brand.
    if(age<.15 && safeSpan(s.start,p)>8) {
      b.ink.link(s.start,p,1.6,0x221033,1-age/.15)
      b.line(s.start,p,.85,0xd268ff,1-age/.15)
    }
    b.ink.glow(p,16,0x1d0e2b,fade*.75)
    b.arc(p,15*sat(u*3),0,TAU,1.05,0xc852ff,fade)
    for(let i=0;i<lod(s,5,3);i++) {
      const a=i*TAU/5+s.seed, q=polar(p,6+16*u,a,5+10*u)
      b.line(p,q,1.15,0xe6a8ff,fade,.2,0)
    }
    return true
  }
  return false
}
