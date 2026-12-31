import {hash,polar,sat} from './brush.mjs'
import {spark} from './flight.mjs'
import {TAU,lift,lod,safeDir,columnShaft} from './spell-shared.mjs'

// Bright rims and interrupted outlines leave the ground and armies legible.
// Never change the actual ground radius according to camera distance or LOD.
export function rim(b,p,r,pal,f,phase=0,n=6) {
  const span=TAU/n
  for(let i=0;i<n;i++){
    const a=i*span+phase
    b.arc(p,r,a,a+span*.74,1,pal[0],f*.75,1,true)
    b.arc(p,r,a,a+span*.09,1.3,pal[1],f*.9,1,true)
  }
}

export function detonate(b,s,u,r=s.radius,hot=true){
  const {p,pal,seed}=s,f=(1-u)**2,expansion=Math.sqrt(u)
  const centre=lift(p,Math.min(21,7+r*.09))
  const size=Math.min(65,r*.76)
  spark(b,centre,pal,u,size,seed,lod(s,14,5))
  b.arc(p,Math.max(2,r*expansion),0,TAU,1.6+u*3,pal[0],f,0,true)
  if(hot)b.sprite('blast',lift(centre,u*14),size*2.5,size*2.2,u*62,0xffd7aa,1-u)
  if(s.reduced)return
  const count=hot?8:6
  for(let i=0;i<count;i++){
    const a=i*TAU/count+hash(seed+2*i)*.24
    const start=b.floor(polar(p,r*(.18+.5*hash(i+seed))*expansion,a),1.5)
    const end=polar(start,r*.2*u,a,(5+r*hash(seed+i*7)*.4)*Math.sin(Math.PI*u))
    b.line(start,end,1.8,pal[0],f,.3,0)
    if(hot)b.sprite('dust',end,size,size*.6,u*52,0x755337,.55*(1-u),a,true)
    else b.shard(start,end,1.5+2.5*hash(i+seed),pal,f)
  }
}

export function shot(b,s,u,r){
  const {start,p,pal,seed}=s, to=s.impact??lift(p,16),f=(1-u)**2
  const direction=safeDir(start,to)+Math.PI/2
  b.line(start,to,3*r,pal[0],f*.16,1.7*r,f*.3)
  b.line(start,to,r,pal[1],f,r*.45,f)
  if(!s.reduced)for(const sign of [-1,1]){
    const a=polar(start,sign*r*(2+u*4),direction)
    b.line(a,to,.52,pal[0],f)
  }
  spark(b,to,pal,u,18,seed,lod(s,7,3))
}

export function renewal(b,s,t,u,f){
  const {p,pal,seed}=s, count=lod(s,9,4)
  const r=Math.max(15,Math.min(35,s.radius*.8))
  const opening=sat(t*5)
  for(let i=0;i<count;i++){
    const phase=(u+hash(seed+i))%1
    const a=i*2.4+t*2.1,alpha=Math.sin(Math.PI*phase)*f
    const q=polar(p,r*(1-phase*.4),a,phase*53)
    b.line(q,lift(q,-12),1.5,pal[1],alpha,.3,0)
    b.glow(q,5,pal[0],alpha)
  }
  b.arc(p,r*opening,0,TAU,.9,pal[1],.65*f,3)
  if(!s.reduced)b.glow(lift(p,13),r,pal[0],.44*f,.86)
}

export function shell(b,s,t,u,f){
  const {p,pal}=s
  const r=23*(.5+.5*sat(t*6)),n=lod(s,6,3)
  for(let i=0;i<n;i++){
    const a=TAU*i/n+t*1.8
    const lower=polar(p,r*.68,a,3),middle=polar(p,r,a,21),upper=polar(p,r*.72,a+.18,39)
    b.line(lower,middle,1.6,pal[0],f*.25,.76,f*.88)
    b.line(middle,upper,.76,pal[0],f*.88,.28,0)
    b.arc(p,r,a,a+TAU/n*.68,.74,pal[1],f*.76,21)
    if(!s.reduced)b.glow(middle,6,pal[0],f*.48)
  }
  b.arc(p,r*.76,0,TAU,1,pal[0],.7*f,4)
}

// Only the activation shimmer; concealment itself belongs to the actor.
export function phaseIn(b,s,t,u,f){
  const {p,pal}=s
  const q=lift(p,45*u)
  b.arc(q,21-u*5,t*5,t*5+TAU,.95,pal[1],f*.83)
  b.glow(q,28,pal[0],f*.58,.16)
  if(!s.reduced)columnShaft(b,s,p,21,52,pal,f*(1-u)*.4)
}

export function trail(b,s,t,u,f){
  const {p,start,pal}=s,a=safeDir(start,p)+Math.PI/2
  // Movement lasts seven simulation steps. Do not arrive two steps early.
  const tip=start.clone().lerp(lift(p,17),u)
  const tail=start.clone().lerp(tip,u*u)
  for(let i=-1;i<=1;i++){
    const end=polar(tip,10*i,a,3*i),q=polar(tail,14*i,a,3*i)
    b.line(q,end,1,pal[0],0,5,f*.58)
    b.line(q,end,.56,pal[1],.25*f,1.2,f)
  }
  b.glow(tip,17,pal[0],.66*f)
}
