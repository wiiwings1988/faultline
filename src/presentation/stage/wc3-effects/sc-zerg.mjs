import {CAST_EXTENTS} from '../../../domain/shared.ts'
import {hash,polar,sat} from './brush.mjs'
import {TAU,cycle,lift,lod,flowBeads,waveRibbon,safeDir} from './spell-shared.mjs'
import {bolt,spark} from './flight.mjs'
import {diseaseCloud} from './emitters.mjs'
import {detonate,renewal,rim,shell,trail} from './sc-shared.mjs'

function talons(b,s,t,u,f,hit){
  const {p,pal,radius:r}=s
  if(hit){detonate(b,s,u,17,false);return}
  b.arc(p,r,0,TAU,.9,pal[0],f*.72,1,true)
  const n=lod(s,8,5),k=sat(t*5)
  for(let i=0;i<n;i++){
    const a=i*TAU/n+t*.45
    const ground=b.floor(polar(p,r*.95,a),1)
    const knuckle=polar(p,r*.9,a+.23,k*(26+4*Math.sin(t*6+i)))
    const tip=polar(p,r*.38,a+.44,k*(57+7*Math.sin(t*4+i)))
    b.ink.link(ground,knuckle,3.4,pal[2],f,2.2)
    b.line(ground,knuckle,1.1,pal[0],f)
    b.line(knuckle,tip,2.3,pal[1],f,.17,0)
    if(!s.reduced)b.shard(knuckle,tip,2.3,pal,f*.8)
  }
  const wave=cycle(t*2)
  b.arc(p,r*(.9-.62*wave),0,TAU,1.15,pal[1],(1-wave)*.72*f,5+wave*53)
}

// Collapse inwards during channeling, then drive the wave outwards only on hit.
function apocalypse(b,s,t,u,f,hit){
  const {p,pal,radius:r,seed}=s
  const centre=lift(p,31)
  const n=lod(s,15,7)
  if(hit){
    detonate(b,s,u,r,false)
    const reach=r*sat(u*2)
    for(let i=0;i<n;i++){
      const a=TAU*i/n+hash(seed+i)*.16
      const root=b.floor(polar(p,reach,a),3)
      const peak=polar(root,7,a,(.4+.6*hash(seed+i+7))*(1-u)*92)
      b.shard(root,peak,4+hash(i)*5,pal,(1-u)*f)
      if(!s.reduced)b.sprite('wispy',peak,40,64,t*13+i,pal[0],(1-u)*.54,a)
    }
    return
  }
  b.arc(p,r,0,TAU,1.55,pal[0],.76,1,true)
  b.arc(p,CAST_EXTENTS.scx_thorn_r.inner,0,TAU,.83,pal[1],.66,1,true)
  const radius=Math.max(10,(1-u)*r)
  b.arc(p,radius,0,TAU,1.25,pal[1],.79,2,true)
  b.glow(centre,23+21*u,pal[0],.46+.52*u)
  for(let i=0;i<n;i++){
    const a=TAU*i/n+t
    const v=cycle(t*.86+hash(seed+i))
    const q=b.floor(polar(p,r*(1-v*.87),a),2+42*v)
    b.line(q,polar(q,12,a+.26,-13),2,pal[0],.9,.4,0)
    if(!s.reduced && i%4===1)bolt(b,q,centre,pal,seed+i+Math.floor(t*12),u*.63,.95)
  }
}

function tongue(b,s,t,u,f,hit){
  if(hit){detonate(b,s,u,15,false);return}
  const {p,start,pal}=s
  const victim=s.impact??lift(p,16),aim=safeDir(start,victim)
  // Fast launch, one tight coil, then retract to the original mouth position.
  const reach=Math.min(1,u*5,(1-u)*1.52)
  const end=start.clone().lerp(victim,reach)
  const inner=polar(end,6,aim+Math.PI/2)
  b.ink.link(start,end,3.8,0x741728,.97,2.7)
  b.line(lift(start,1.6),lift(end,1.6),1,pal[0],.8)
  b.arc(inner,7,aim-1.57,aim+3.97,2,pal[0],f)
  b.glow(end,9,pal[1],f*.5)
}

function vent(b,s,t,u,f,hit){
  const {p,pal,plan,seed}=s
  const tunnel=plan.shape==='tunnel'
  const r=tunnel?Math.min(55,s.radius):24
  const k=hit?1-u:sat(t*4)
  if(tunnel && !hit){
    // This end is a portal. The collection radius stays at the source.
    rim(b,p,r,pal,.63,t*.48,6)
    b.arc(p,r*(1-u)+3,0,TAU,1.4,pal[1],.83,2,true)
  }
  const n=lod(s,10,5)
  for(let i=0;i<n;i++){
    const a=TAU*i/n+.12*Math.sin(t+i)
    const root=b.floor(polar(p,r*(.78+.18*hash(seed+i)),a),1)
    const tip=polar(root,-r*.32*k,a,(9+hash(seed+i*17)*24)*k)
    b.shard(root,tip,3+r*.052,pal,f)
    if(!s.reduced){
      const v=cycle(t+hash(seed+i))
      const dust=polar(root,v*r*.52,a,10*v)
      b.sprite('dust',dust,29,19,v*55,0x97643b,(1-v)*.68*f,a,true)
    }
  }
  const centre=lift(p,5)
  b.ink.glow(centre,r,0x251623,.86*f,.62)
  b.glow(lift(centre,4),r*.7,pal[0],f*(.43+Math.sin(t*13)*.16))
  if(tunnel && hit)spark(b,centre,pal,u,34,seed,lod(s,12,5))
}

function infestation(b,s,t,u,f,hit){
  const {p,pal}=s
  if(hit){detonate(b,s,u,25,false);return}
  const centre=lift(p,12+u*19)
  b.glow(centre,14,pal[0],.5*f)
  for(let j=0;j<lod(s,6,3);j++){
    const root=b.floor(polar(p,28,j*2.4),2)
    const elbow=polar(p,21,j*2.4+.48,17+8*Math.sin(t*6+j))
    b.ink.link(root,elbow,2.8,pal[2],.92*f,1.7)
    b.line(root,elbow,.84,pal[0],f)
    b.line(elbow,centre,1.1,pal[1],f,.2,0)
  }
}

function toxicNest(b,s,t,u,f,hit){
  // The hidden mine must not leave a persistent range marker after arming.
  if(!hit){infestation(b,s,t,u,f,false);return}
  detonate(b,s,u,s.radius,false)
  if(!s.reduced)diseaseCloud(b,s.p,t+.24,s.seed,s.radius,f)
}

function transfusion(b,s,t,u,f){
  const target=s.impact??lift(s.p,17)
  if(s.start.distanceTo(target)>25) {
    waveRibbon(b,s.start,target,t,s.pal,f,{steps:lod(s,14,7),strands:lod(s,2,1),amp:4,arc:21})
    flowBeads(b,s.start,target,t,s.pal,f,3,21,1.7)
  }
  renewal(b,s,t,u,f)
}

function symbiote(b,s,t,u,f,hit){
  if(hit){
    const tip=s.impact??lift(s.p,18)
    b.line(s.start,tip,1.4,s.pal[0],f,.26,0)
    spark(b,tip,s.pal,u,11,s.seed,4)
    return
  }
  const host=lift(s.p,39+3*Math.cos(t*4))
  b.ink.glow(host,9,0x305412,f)
  b.glow(host,6,s.pal[0],f)
  for(let i=0;i<3;i++) {
    const a=t+TAU*i/3
    const limb=polar(host,10,a,-3)
    b.line(host,limb,1.7,s.pal[1],f,.4)
    b.line(limb,polar(host,7,a+.44,-12),1.2,s.pal[0],f,.25,0)
  }
  if(!s.reduced)shell(b,s,t,u,.42*f)
}

function fury(b,s,t,u,f){
  for(let j=0;j<3;j++){
    const a=s.seed+j*TAU/3+t*6
    const start=polar(s.p,14,a,6),end=polar(s.p,22,a+.43,26+u*14)
    b.line(start,end,2.5,s.pal[0],f,.25,0)
    b.glow(start,6,s.pal[1],f*.68)
  }
}

function restore(b,s,t,u,f,hit){
  if(hit){renewal(b,s,t,u,f);return}
  // A recipient cue owns the heal, including the caster's own heal.
  const spread=cycle(t*.75)
  b.arc(s.p,s.radius*spread,0,TAU,.94,s.pal[0],f*(1-spread),2,true)
}

function evolve(b,s,t,u,f){
  shell(b,s,t,u,f)
  if(s.reduced)return
  const r=28+Math.sin(u*Math.PI)*10
  for(let i=0;i<9;i++){
    const a=TAU*i/9+t
    const tail=polar(s.p,r*.72,a)
    const tip=polar(s.p,r*.38,a+.7,40+20*u)
    b.shard(tail,tip,5,s.pal,.64*f)
  }
}

function jump(b,s,t,u,f,hit){
  if(!hit){trail(b,s,t,u,f);return}
  // A landing is not proof of contact. Damage has its own recipient cue.
  const dust=lift(s.p,6+7*u)
  b.sprite('dust',dust,32+22*u,18+18*u,u*40,0x937459,.65*(1-u),s.seed,true)
}

export const zergSpells={
  leap:jump,
  grip:talons,fury,apocalypse,hatch:vent,transfusion,tumour:infestation,tunnel:vent,
  symbiote,nest:toxicNest,biomass:renewal,evolve,tongue,restore,cliff:jump,brood:evolve,
}
