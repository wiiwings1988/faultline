import {point,polar,sat,hash} from './brush.mjs'
import {drawSpellLanding,drawSpellTravel} from './spell-art.mjs'
import {orbArt} from './pkb-cues.mjs'
import {searingFlight} from './searing-arrow.mjs'
import {drawWeaponProjectile} from './weapon-art.mjs'
import {drawOrbFlightAccent,drawOrbContactAccent} from './weapon-shared.mjs'
import {Vector3} from 'three'
const head=new Vector3(),tangent=new Vector3()

const TAU=Math.PI*2
// WC elemental contacts may land on a SC actor. Use the hit supplied by
// Observer instead of manufacturing an impact from the victim's race.
export function contact(b,s,age) {
  const t=sat(age/s.life), fade=(1-t)**2
  const {p,radius:r,pal,seed,reason}=s
  if (reason==='squish') {
    const radius=r*(.65+1.7*t)
    b.arc(p,radius,0,TAU,1.45,pal[1],fade,1,true)
    for(let i=0;i<7;i++) {
      const q=polar(p,radius*.8,seed+i*TAU/7,4+t*7)
      b.sprite('dust',q,24,15,t*30,0xb99373,fade*.7,0,true)
    }
    return
  }
  const centre=s.center ?? point(p.x,p.y+r,p.z)
  if (reason==='silentkill'||reason==='eviscerate') {
    const a=s.bearing??0
    const span=r*(reason==='silentkill'?.58:1.23)
    const line=a+Math.PI/2
    b.line(polar(centre,-span,line,span*.7),polar(centre,span,line,-span*.7),1.45,pal[1],fade)
    b.glow(centre,r,pal[0],fade*.62)
    return
  }
  spark(b,centre,pal,t,r*.7,seed,s.reduced?3:6)
  if(s.element==='frost'){
    b.sprite('cold',centre,r*1.8,r*2.4,t*24,pal[1],fade)
    const shards=s.reduced?2:4
    for(let i=0;i<shards;i++){
      const a=seed+i*TAU/shards
      b.shard(polar(centre,r*.2,a,1),polar(centre,r*(.45+.55*t),a,3+5*(1-t)),r*.14,pal,.8*fade)
    }
  }
  if(s.element==='death'||s.element==='poison'){
    b.sprite('whisp',centre,r*2,r*2,t*24,pal[0],fade)
    if(s.element==='death')b.ink.glow(centre,r*.55,0x1a2e16,.65*fade)
    else if(!s.reduced){
      for(let i=0;i<3;i++){
        const a=seed+i*TAU/3, q=polar(centre,r*(.3+.55*t),a,r*(.2-.7*t*t))
        b.glow(q,r*.22,pal[0],.78*fade)
      }
    }
  }
  if(s.element==='holy'){
    b.line(point(centre.x,centre.y-r*.65,centre.z),point(centre.x,centre.y+r*.65,centre.z),1.1*fade,pal[1],.92*fade)
    b.arc(centre,r*(.35+.75*t),0,TAU,.75,pal[1],.72*fade)
  }
}

export function spark(b,p,pal,t,size=28,seed=1,count=11){
  if(t<0 || t>=1)return
  const [hue,hot]=pal, f=(1-t)**2
  b.sprite('flash',p,size*2.9,size*2.4,0,hot,f,seed)
  b.glow(p,size*1.4,hue,f)
  b.glow(p,size*.4,hot,f*1.6)
  for(let i=0;i<count;i++){
    const a=i*2.4+seed, speed=.4+hash(seed+i*17)
    const r=size*speed*t, h=size*t*(hash(i+seed)*1.6-.8*t)
    const end=polar(p,r,a,h), start=polar(p,r*.66,a,h*.75)
    end.y=Math.max(end.y,b.height(end.x,end.z)+1.2)
    b.line(start,end,size*.028+.2,i%3?hue:hot,f+.08,.12)
  }
  b.pulse(p,hue,f*size*.24,size*4)
}

export function bolt(b,from,to,pal,seed,alpha,width=1.35,curve=0){
  const d=from.distanceTo(to),h=Math.min(20,d*.125), n=Math.max(4,Math.min(23,Math.ceil(d/14)))
  if(d>18&&pal[0]===0x51a0ff && b.lightning(from,to,0xffffff,seed,alpha*1.25,Math.max(24,d*.32))){
    b.sprite('sparks',to,64,64,seed,pal[1],alpha)
    b.sprite('flash',to,64,64,0,pal[1],alpha)
    return
  }
  let prev=from
  for(let i=1;i<=n;i++){
    const t=i/n, w=Math.sin(t*Math.PI)
    const p=from.clone().lerp(to,t)
    if(i<n){
      p.x+=w*h*(hash(seed+i*13)-.5)
      p.y+=w*(h*(hash(seed+i*19)-.38)+curve)
      p.z+=w*h*(hash(seed+i*23)-.5)
    }
    b.line(prev,p,width*2.3,pal[0],.14*alpha)
    b.line(prev,p,width*.67,pal[1],alpha)
    if(i%3===2) {
      const fork=polar(p,h*.95,seed+i*2,w*h*.65)
      b.line(p,fork,width*.65,pal[0],alpha*.85,.12,.08)
    }
    prev=p
  }
}

function arcPoint(s,t,to){
  const p=s.start.clone().lerp(to,t)
  p.y+=4*s.arch*t*(1-t)
  return p
}

export function projectile(b,models,s,to,age,heroArt) {
  if((s.attackSpellId??s.id)==='AHfa')return searingFlight(b,s,to,age,heroArt)
  const original=s.key && s.travel>0 && heroArt?.pkb?.ready(s.key)
  if(s.attackSpellId || s.projectileKey || original){
    const impact=age-s.travel
    if(impact>=0 && s.missed)return
    const u=s.travel>0?sat(age/s.travel):1
    head.lerpVectors(s.start,to,u)
    head.y+=4*s.arch*u*(1-u)
    tangent.subVectors(to,s.start)
    tangent.y+=4*s.arch*(1-2*u)
    tangent.normalize()
    const nativeKey=s.projectileKey || (original?s.key:null)
    if(nativeKey && heroArt?.enabled &&
        heroArt.particles.render(nativeKey,head,tangent,age,impact<0?Infinity:Math.max(.0001,s.travel),1,s.seed,s.pkbTint)){
      if(!s.projectileKey && original){
        s.pkbPlayed=true
        if(impact<0)models.render(s.key,head,tangent,age,s.travel,1)
      }
      // A real equipment orb can supplement a physical arrow. The colour
      // marker for an autocast attack is not a second equipment payload.
      if(!s.id && !s.attackSpellId && s.orb){
        const key=orbArt[s.orb]?.[impact<0?0:1]
        if(!key || !heroArt.pkb?.render(key,head,tangent,impact<0?age:impact,impact<0?Infinity:.35,1,s.seed)){
          if(impact<0)drawOrbFlightAccent(b,head,tangent,age,s,bolt)
          else drawOrbContactAccent(b,to,impact/.28,s,bolt)
        }
      }
      if(impact>=0 && (s.id||s.attackSpellId))heroArt.landing(s,to,impact)
      return
    }
    if(s.attackSpellId){
      if(impact<0 && heroArt?.travel(s,head,tangent,age))return
      if(impact>=0 && heroArt?.landing(s,to,impact))return
      // Cold pack or no optional artwork. Keep one compact projectile
      // rather than re-entering the base weapon's trail and impact.
      if(impact<0){
        b.glow(head,8,s.pal[0],.74)
        b.shard(tangent.multiplyScalar(-10).add(head),head,2,s.pal,1)
      }else if(impact<.25)spark(b,to,s.pal,impact/.25,12,s.seed,s.reduced?3:5)
      return
    }
  }
  if(drawWeaponProjectile(b,models,s,to,age,spark,bolt))return
  const {start,plan:{shape},pal,travel,seed,key}=s
  const t=sat(age/Math.max(.01,travel)), impact=age-travel
  const large=shape==='stone'||shape==='hammer'||shape==='coil'
  const size=large?13:shape==='arrow'?5:shape==='bullet'?3:10
  if(shape==='bullet'){
    const a=sat(1-age/.16)
    b.line(start,to,.68,pal[1],a,.42,a*.62)
    b.glow(start,16,pal[0],a)
    if(s.missed)return
  }
  if(t<1 && travel>0){
    const p=arcPoint(s,t,to), prev=arcPoint(s,t-.01,to)
    const dir=p.clone().sub(prev).normalize()
    if(s.id && heroArt?.travel(s,p,dir,age))return
    // The installed ensnare model is a stationary enclosure. Throw the
    // bundled net in flight and unfold the model only after attachment.
    const skin=shape!=='net' && key && models.render(key,p,dir,age,travel,1)
    const tail=Math.min(t,.095/travel)
    if(drawSpellTravel(b,s,p,dir,skin,age,fraction=>arcPoint(s,t-tail*fraction,to)))return
    if(shape==='net') {
      for(let i=0;i<4;i++) {
        const a=age*8+i*Math.PI/2
        const r=3+8*t*t
        const q=polar(p,r,a,r*.4)
        b.line(q,polar(p,r,a+Math.PI/2,r*.4),.8,pal[1],.95)
        b.line(q,polar(p,0,a,-r),.72,pal[0],.9)
      }
    }
    let last=p
    for(let j=1;j<=6;j++){
      const trail=arcPoint(s,t-tail*j/6,to)
      const width=(1-j/7)*size
      b.line(last,trail,width*.52,pal[0],.36,.4*width,.12)
      b.line(last,trail,Math.max(.15,width*.135),pal[1],1-j/7)
      if(shape==='blight'||shape==='coil'||shape==='flame'){
        b.glow(polar(trail,3+j*.9,age*12+j*2.1,j*.7),width,pal[0],.7)
      }
      last=trail
    }
    if(!skin && shape==='arrow'){
      const back=p.clone().addScaledVector(dir,-23)
      b.ink.link(back,p,.92,pal[2],1)
      b.line(back,p,.4,pal[1],1)
      b.shard(p.clone().addScaledVector(dir,-6),p,2.1,pal,1)
    }
    if(shape==='arc'||shape==='hammer')bolt(b,last,p,pal,seed+Math.floor(age*28),.95,.96)
    if(shape==='blight'||shape==='coil'||shape==='flame')b.sprite('whisp',p,42,46,age*58,pal[0],1)
    if(shape==='glaive') b.arc(p,16,age*14,age*14+4,.94,pal[1],.85)
    if(!skin && (shape==='stone'||shape==='frost'))b.shard(prev.clone().addScaledVector(dir,-16),p,6,pal,1)
    b.glow(p,size*1.6,pal[0],skin?.53:1.12)
    if(!skin)b.glow(p,size*.76,pal[1],1)
    if(large)b.pulse(p,pal[0],2.6)
  }
  if(impact>=0 && !s.missed) {
    // Instant spell damage has already landed. Leave a short trace
    // instead of scheduling an invented second impact after the hit.
    if(s.id && !s.missed && travel===0 && impact<.14 && !s.projectileKey)b.glow(to,9,pal[1],1-impact/.14)
    if(!s.attackSpellId && heroArt?.landing(s,to,impact))return
    if(drawSpellLanding(b,s,to,impact))return
    spark(b,to,pal,impact/.34,large?38:shape==='bullet'?12:19,seed,large?15:7)
    if(large && s.radius>0)b.arc(to,s.radius*sat(impact/.29),0,TAU,1.8,pal[0],sat(1-impact/.34),0,true)
  }
}
