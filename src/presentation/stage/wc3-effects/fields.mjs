import {point,polar,sat,hash} from './brush.mjs'
import {bolt,spark} from './flight.mjs'
import {airOrdnance,stampede,volcano} from './epics.mjs'
import {drawSpellField} from './spell-art.mjs'

const TAU=2*Math.PI
const cycle=n=>n-Math.floor(n)
const lift=(p,h)=>point(p.x,p.y+h,p.z)
const lod=(s,full,low=Math.max(2,Math.ceil(full*.45)))=>s?.reduced?low:full

// A shaft is two intersecting tapered planes with independent edge fades.
// Their base is a world coordinate; the camera never owns the effect.
function shaft(b,p,r,h,pal,alpha,reduced=false) {
  const top=lift(p,h)
  for(const a of (reduced?[0]:[0,Math.PI/2])){
    b.light.quad(polar(p,r,a),polar(p,-r,a),polar(top,-r*.53,a),polar(top,r*.53,a),pal[0],alpha*.28,0)
  }
  b.glow(lift(p,8),r*1.8,pal[0],alpha*.58)
  if(!reduced)b.sprite('flash',lift(p,h*.39),r*3.5,h*.8,0,pal[1],alpha*.38)
  b.line(p,top,r*.14,pal[1],alpha,.6,0)
}
function swirl(b,p,r,h,phase,pal,alpha,n=2,up=false,reduced=false){
  const strands=reduced?Math.max(1,Math.ceil(n*.5)):n
  const steps=reduced?10:20
  for(let i=0;i<strands;i++) {
    let prev
    for(let j=0;j<=steps;j++){
      const u=j/steps, a=phase+TAU*(u*1.12+i/strands)
      const q=polar(p,r*(up?.16+.84*u:.72+.23*Math.sin(Math.PI*u)),a,u*h)
      if(prev)b.line(prev,q,1.35,pal[i%2],Math.sin(Math.PI*u)*alpha)
      if(!reduced && j%5===3)b.glow(q,6,pal[1],.9*alpha)
      prev=q
    }
  }
}
function rain(b,s,p,r,t,f,n=20) {
  const {seed,pal,plan:{tone}}=s
  const stars=tone==='moon'||tone==='night',ice=tone==='ice'
  const count=lod(s,n)
  for(let i=0;i<count;i++){
    const phase=t*(stars?1.25:1.42)+hash(i+seed)
    const k=seed+i*7+Math.floor(phase)*61, a=hash(k)*TAU
    const u=cycle(phase)
    const end=b.floor(polar(p,(.12+.83*Math.sqrt(hash(k+3)))*r,a),3)
    const high=125+hash(k+8)*89
    const at=v=>{
      return point(end.x+(1-v)*(stars?14:50),end.y+high*(1-v),end.z+(1-v)*22)
    }
    if(u<.68){
      const q=at(u/.68),prev=at(u/.68-(stars?.34:.18))
      b.line(prev,q,1,pal[0],0,stars?6:3.8,.85*f)
      b.line(prev,q,.18,pal[1],0,1.2,f)
      if(ice){
        if(!b.sprite('cold',q,9+hash(k)*5,22+hash(k)*10,i,0xc6f8ff,f,-.32,true))b.shard(prev,q,3,pal,f)
        if(!s.reduced)b.sprite('snow',polar(q,13,i*2.4,8),7,7,i,0xd0ffff,.6*f,t+i)
      }
      if(!s.reduced && tone==='ember') b.sprite('blast',q,32,46,u*46,0xffffff,f)
      if(stars) {
        b.line(polar(q,6,0),polar(q,-6,0),.68,pal[1],f)
        b.line(lift(q,-8),lift(q,8),1,pal[1],f)
      }
      b.glow(q,stars?13:10,pal[0],f)
    }else {
      const off=(u-.68)/.32
      b.glow(lift(end,6),12,pal[0],(1-off)*f)
      if(ice)b.sprite('ice',lift(end,5),40+off*28,25+off*12,0,0xaaeeff,(1-off)*f)
      else if(i%3===1)b.arc(end,off*16,0,TAU,1,pal[1],(1-off)*f,0,true)
    }
  }
}
function flames(b,s,p,r,t,f) {
  const count=lod(s,24,10)
  for(let i=0;i<count;i++){
    const a=2.4*i+t*.22, rad=r*(.14+.72*hash(i+27))
    const phase=t*(1.35+hash(i)) + i*.715
    const u=cycle(phase), h=(1-rad/(r*1.4))*(74+hash(i+53)*55)
    const bottom=b.floor(polar(p,rad,a),3)
    const flare=polar(bottom,7*Math.sin(phase*4),a,h*(.6+.33*Math.sin(phase*3)))
    const mid=polar(bottom,8*Math.cos(phase*5),a+.6,h*.27)
    const w=(8+7*hash(i+13))*Math.min(1,r/45)
    const c=lift(bottom,h*.29)
    if(b.sprite('flame',c,w*4.9,h*1.36,Math.floor(phase*5),s.pal[0],f*1.65,.16*Math.sin(phase*3))) {
      const tint=s.plan.tone==='grove'?0x6bf14d:0xffb171
      if(!s.reduced) {
        b.sprite('whisp',c,w*5,h*1.25,phase*51,tint,f*1.12)
        b.sprite('blast',lift(bottom,10),w*4,w*3,phase*58,tint,f*.74)
        b.sprite('dust',lift(c,h*.54),w*5,h*.82,phase*30,0x773f30,f*.48,.16,true)
      }
      b.glow(lift(bottom,7),w*2,s.pal[0],.48*f)
    } else {
      b.line(bottom,mid,w*.57,s.pal[0],.64*f,w*.44,.66*f)
      b.line(mid,flare,w*.44,s.pal[0],.66*f,.2,0)
      b.line(bottom,lift(bottom,h*.35),w*.26,s.pal[1],.74*f,.15,0)
    }
    if(!s.reduced)b.glow(polar(bottom,14*u,a+1,h*u+10),3*(1-u)+1,s.pal[1],(1-u)*f)
  }
  if(!s.reduced)b.pulse(p,s.pal[0],(10+Math.sin(t*17))*f,r*1.65)
}
function blades(b,s,p,r,t,f){
  const arms=s.reduced?2:4, steps=s.reduced?9:16
  for(let i=0;i<arms;i++){
    const a=t*12+i*TAU/arms
    let prev
    for(let j=0;j<=steps;j++){
      const u=j/steps,an=a-u*3.4
      const tip=polar(p,r*(.94-.25*u),an,26+Math.sin(an+i*5)*14)
      if(prev) {
        b.line(prev,tip,5*(1-u),s.pal[0],.8*f*(1-u))
        b.line(lift(prev,4),lift(tip,4),1.2,s.pal[1],(1-u)*f)
      }
      prev=tip
    }
  }
}
function roots(b,p,r,t,f,pal,reduced=false) {
  const vines=reduced?4:7, steps=reduced?6:11
  for(let i=0;i<vines;i++){
    let last=b.floor(polar(p,r,i),1)
    if(!reduced)b.sprite('leaves',lift(last,17+Math.sin(t+i)*12),14,18,t*8+i,pal[1],f,t+i,true)
    for(let j=0;j<steps;j++){
      const u=j/(steps-1)*sat(t*3)
      const end=polar(p,r*(1-u*.72),i+u*3,4+u*29+6*Math.sin(u*8+i+t*3))
      b.ink.link(last,end,3.4*(1-u)+.8,pal[2],f)
      b.line(last,end,.55,pal[0],f*.65)
      if(!reduced && j%3===0)b.shard(end,polar(end,6,i,7),2.7,pal,f)
      last=end
    }
  }
}
function shock(b,p,r,t,u,f,pal,n,reduced=false) {
  const growth=sat(t*3.8), count=reduced?Math.max(4,Math.ceil(n*.45)):n
  b.arc(p,r*growth,0,TAU,2+u*4,pal[0],(1-u)*f,0,true)
  for(let i=0;i<count;i++){
    const a=i*TAU/count+Math.sin(i*7)*.15
    const base=b.floor(polar(p,r*(.65+hash(i+27)*.35)*growth,a),1)
    const top=polar(base,10,a,Math.sin(u*Math.PI)*(17+hash(i)*38))
    if(pal[0]===0x4ad9ff && b.ready){
      const h=top.y-base.y
      b.sprite('cold',lift(base,h*.42),10+hash(i)*12,h,i,pal[1],f,-.38*Math.cos(a),true)
      if(!reduced)b.sprite('ice',lift(base,4),28,14,0,pal[1],.7*f)
    }else b.shard(base,top,4+hash(i)*5,pal,f)
    if(!reduced)b.glow(lift(base,5),13,pal[0],.78*f)
  }
}
function swarm(b,s,p,r,t,f) {
  const bats=s.plan.shape==='bats',base=s.start, count=lod(s,17,8)
  for(let i=0;i<count;i++){
    const u=cycle(t*(.6+hash(i)*.64)+hash(i+5))
    const q=bats?base.clone().lerp(p,sat(t*2-i*.012)):p
    const an=i*2.4+t*(2+hash(i))
    const local=polar(q,(.13+.7*Math.sin(u*Math.PI))*r,an,16+18*hash(i)+Math.sin(u*11)*12)
    const up=7*Math.sin(t*18+i)
    if(bats && b.sprite('bat',local,31,24,t*18+i,0xffffff,f,Math.sin(an)*.76,true)){
      if(!s.reduced)b.glow(local,12,s.pal[0],f*.36)
      continue
    }
    for(const d of [-1,1]){
      b.ink.tri(local,polar(local,d*10,an,up),polar(local,6,an-1.57,-2),s.pal[2],f)
      b.line(local,polar(local,d*9,an,up),.86,s.pal[0],.85*f,.16)
    }
    b.glow(local,4,s.pal[0],f)
  }
}

export function field(b,models,s,p,t,f) {
  const {plan:{shape,mode,tone},pal,seed,life,radius:r,id,start,reduced}=s
  const u=sat(t/life), rot=t*1.5, short=sat(1-t*1.85)
  const [edge,hot,dark]=pal
  const center=s.center ?? lift(p,19)
  if(shape==='rail') {
    const alpha=(1-u)**2
    b.line(start,center,1.6,edge,alpha*.48)
    b.line(start,center,.5,hot,alpha)
    spark(b,center,pal,u,14,seed,reduced?3:6)
    return
  }
  const stun=shape==='hex'||shape==='sleep'||shape==='curse'
  if(id==='Agyb'||id==='Aroc'){airOrdnance(b,models,s,p,t);return}
  if(shape==='stampede'||shape==='volcano'){
    b.arc(p,r,0,TAU,.54,edge,.34*f,0,true)
    if(shape==='stampede')stampede(b,models,s,p,t,f)
    else volcano(b,models,s,p,t,f)
    return
  }
  if(id==='ANst' && shape==='burst'){
    b.sprite('blast',center,50,50,u*56,0xffd9a7,.8*f)
    if(!reduced)b.sprite('dust',center,74,44,u*45,0xba916e,.76*f,0,true)
    spark(b,center,pal,u,25,seed,reduced?4:9)
    return
  }
  if(mode==='field'||mode==='aura'||shape==='shock'||shape==='raise') {
    // A broad aura keeps a thin, exact range marker. Its emblem stays near
    // the caster rather than scaling a small texture across the whole fight.
    const rune=shape==='fire'?'fire':tone==='grove'?'elvish':tone==='decay'||tone==='plague'||shape==='ward'?'spirit':'moon'
    const broad=r>100
    const size=(broad?Math.min(96,66+.09*r):r)*(.83+.17*sat(t*6))
    const painted=b.ground(rune,p,size,edge,f*(broad?.27:.46)*(.92+.08*Math.sin(t*6)),t*.16)
    if(!painted)b.seal(p,size,t*.16,pal,f*.38,reduced?5:(shape==='fire'?6:9))
    if(painted||broad)b.arc(p,r,0,TAU,broad?.54:.72,edge,(broad?.31:.48)*f,0,true)
  }
  if(drawSpellField(b,models,s,p,center,t,f))return
  if(short && mode!=='tether' && shape!=='echo')spark(b,center,pal,1-short,21,seed,reduced?3:8)
  if(shape==='echo'){
    const burrow=['Abur','Abu2','Abu3'].includes(id)
    const size=burrow?19:26
    const tint=burrow?0xbd935b:edge, count=lod(s,11,5)
    for(let i=0;i<count;i++){
      const a=i*2.4+rot*.64,spread=size*(.78+.48*u+.24*hash(i))
      const v=cycle(t*1.7+i*.37)
      const q=b.floor(polar(p,spread,a),3)
      const height=burrow?12:44
      const raised=lift(q,height*v)
      if(burrow) {
        if(!reduced)b.sprite('dust',raised,13,15,v*26,0x998069,(1-u)*.66,0,true)
        b.ink.tri(q,polar(q,3,a-.5),lift(q,7*Math.sin(v*Math.PI)),0x433731,.87*f)
      } else {
        b.line(raised,lift(raised,-6*v),1,tint,.7*f,.21,0)
        b.glow(raised,5.6,tint,(1-v)*.64*f)
      }
      b.arc(p,spread,a,a+.35,.7,tint,.42*f,1,true)
    }
    return
  }
  if(shape==='shower'||shape==='barrage') {
    rain(b,s,p,r,t,f,shape==='barrage'?11:22)
    return
  }
  if(shape==='fire'){flames(b,s,p,r,t,f);return}
  if(shape==='blades'){blades(b,s,p,r,t,f);return}
  if(shape==='swarm'||shape==='bats'){swarm(b,s,p,r,t,f);return}
  if(shape==='roots') {
    models.render('wcfx_s'+id,p,null,t,life,1.14)
    const footprint=['Aro1','Aro2','Aent'].includes(id)
    roots(b,p,footprint?Math.max(64,r*1.3):Math.max(25,Math.min(r,50)),t,f,pal,reduced)
    return
  }
  if(shape==='net'){
    const at=shape==='net'&&id==='Amls'?center:p
    models.render('wcfx_s'+id,at,null,t,life)
    const cords=reduced?4:8
    for(let i=0;i<cords;i++) {
      const a=i*TAU/cords
      b.line(lift(p,39),polar(p,21,a,5),.64,hot,.68*f)
    }
    for(let i=0;i<(reduced?2:4);i++)b.arc(p,i*5+5,0,TAU,.78,edge,f,31-7*i)
    return
  }
  if(shape==='tornado'){
    models.render('wcfx_s'+id,p,null,t,life,.73)
    swirl(b,p,Math.min(58,r),125,t*9,pal,f,4,true,reduced)
    if(!reduced)for(let i=0;i<12;i++)b.glow(polar(p,9+i*3,t*7+i*.92,5+i*8),19,edge,.22*f)
    return
  }
  if(shape==='quake'||shape==='shock'||shape==='frost'){
    models.render('wcfx_s'+id,p,null,t,life,Math.min(2.5,r/(shape==='quake'?95:40)))
    const age=mode==='field'?cycle(t):u
    shock(b,p,r,age,age,f,pal,shape==='frost'?19:13,reduced)
    return
  }
  if(shape==='wave'||shape==='spikes'||shape==='breath'){
    const distance=start.distanceTo(p), dir=Math.atan2(p.z-start.z,p.x-start.x)
    const steps=lod(s,15,7)
    for(let i=0;i<steps;i++) {
      const v=i/steps, k=sat(t*2.7-v)*sat((1-u)*4)
      if(!k)continue
      const x=b.floor(polar(start,distance*v,dir),2)
      const width=shape==='breath'?8+v*r:17
      for(const side of [-1,1]){
        const q=b.floor(polar(x,width*.55,dir+side*1.57),2)
        b.shard(q,polar(q,11,dir,(18+hash(i)*40)*k),5*k,pal,k)
        if(!reduced)b.glow(q,16,edge,.52*k)
        if(shape==='breath')b.line(start,q,width*.12,edge,k*.18,width*.32)
      }
    }
    return
  }
  if(shape==='fan'){
    const count=lod(s,18,8)
    for(let i=0;i<count;i++){
      const a=i*TAU/count
      const base=polar(center,r*sat(t*2.3),a)
      b.shard(polar(base,-14,a),base,3,pal,f)
      b.line(center,base,.5,edge,0,1.4,.8*f)
    }
    return
  }
  if(shape==='arc'||shape==='drain'||shape==='link'){
    if(shape==='arc')bolt(b,start,center,pal,seed+Math.floor(t*25),f,1.8,14)
    else {
      const strands=reduced?2:3, segs=reduced?8:15
      for(let i=0;i<strands;i++){
        let last=start
        for(let j=1;j<=segs;j++){
          const v=j/segs
          const q=polar(start.clone().lerp(center,v),Math.sin(Math.PI*v)*7,t*5+i*2.1+v*10,Math.sin(Math.PI*v)*17)
          b.line(last,q,1.3,pal[i%2],f*.8)
          last=q
        }
        b.glow(start.clone().lerp(center,cycle(i/strands-t*1.6)),9,hot,f)
      }
    }
    b.glow(center,25,edge,f*.84)
    return
  }
  if(shape==='electric'){
    const arcs=reduced?2:3
    for(let i=0;i<arcs;i++){
      const a=t*3.8+i*TAU/arcs
      const q=polar(center,r*.82,a,7*Math.sin(a*3))
      bolt(b,q,polar(center,r*.82,a+TAU/arcs),pal,i+Math.floor(t*19),f,.83,14)
      b.glow(q,12,edge,f)
    }
    return
  }
  if(shape==='shell'||shape==='ward'||shape==='veil'||shape==='wind'||shape==='rage'){
    const size=shape==='ward'?Math.min(r,44):Math.min(50,r)
    const height=shape==='rage'?58:44
    swirl(b,p,size,height,t*3.4,pal,f*.84,shape==='shell'?3:2,false,reduced)
    if(shape==='shell'||shape==='ward'){
      const faces=reduced?8:16
      for(let i=0;i<faces;i++){
        const a=i*TAU/faces,low=polar(p,size,a,3),next=polar(p,size,a+TAU/faces,3)
        b.light.tri(low,next,lift(p,height+8),edge,.2*f,.2*f,0)
      }
    }
    if(shape==='ward')shaft(b,p,13,86,pal,f,reduced)
    if(shape==='rage')for(let i=0;i<(reduced?3:6);i++)b.shard(polar(p,17,i),polar(p,23,i,37),4,pal,f)
    return
  }
  if(stun){
    const head=lift(p,45+Math.sin(t*4)*4)
    if(id==='Aply')models.render('wcfx_sAply',head,null,t,life)
    b.arc(head,13,rot,rot+5.8,.8,edge,f)
    const gems=reduced?2:4
    for(let i=0;i<gems;i++) {
      const a=i*TAU/gems+rot*1.9
      const q=polar(head,13,a,4*Math.sin(a*2))
      b.shard(lift(q,-5),lift(q,5),2.6,pal,f)
      b.glow(q,9,edge,.8*f)
    }
    if(shape==='curse')swirl(b,p,18,39,-rot,pal,f*.58,2,false,reduced)
    return
  }
  if(shape==='decay'||shape==='cloud') {
    const puffs=lod(s,18,8)
    for(let i=0;i<puffs;i++){
      const u=cycle(t*.56+i*.31)
      const q=polar(p,r*(.15+.71*hash(i)),t*.38+i*2.4,7+u*35)
      b.ink.glow(q,r*.43,dark,.58*f*(1-u))
      b.glow(q,18,edge,.48*f*(1-u))
      if(shape==='decay')b.line(q,lift(q,19),1.8,edge,.71*f,0,0)
    }
    return
  }
  if(shape==='holy'||shape==='renew'||shape==='raise'){
    const wide=r>58
    if(shape==='holy'||!wide) {
      shaft(b,p,18,112,pal,f,reduced)
      const q=lift(p,45+13*sat(t*3))
      if(!reduced)b.sprite('flash',q,71,108,0,hot,f)
      b.line(lift(q,-16),lift(q,13),1.36,hot,f)
      b.line(polar(q,-10,0),polar(q,10,0),1.44,hot,f)
      b.glow(q,20,edge,.84*f)
    }
    const motes=lod(s,wide?18:7,wide?8:3)
    for(let i=0;i<motes;i++){
      const v=cycle(t*1.05+i*.324)
      const q=b.floor(polar(p,r*(.16+.72*hash(i+2)),i*2.4+rot*.18),3)
      const h=lift(q,v*67)
      b.glow(h,7,hot,(1-v)*f)
      b.line(h,lift(h,-12),.82,edge,(1-v)*f,.35,0)
      if(!reduced && i%4===0 && wide)shaft(b,q,9,47,pal,f*(1-v),reduced)
    }
    return
  }
  if(shape==='meteor'){
    const fall=sat(t*3.2)
    const q=lift(p,210*(1-fall))
    if(fall<1){b.glow(q,48,edge,1);b.line(q,lift(q,68),16,hot,1,3,0)}
    else shock(b,p,r,t-.31,sat((t-.31)*2),f,pal,15,reduced)
    return
  }
  if(shape==='sacrifice'){
    swirl(b,p,r*.47,48,-rot*4,pal,f,2,false,reduced)
    const orbs=lod(s,13,6)
    for(let i=0;i<orbs;i++)b.glow(polar(center,(1-u)*r,i*2.4+rot),8,edge,.86*f)
    return
  }
  if(shape==='burst'||shape==='dispel'||shape==='warcry'||shape==='flare'){
    const size=r*sat(t*3.2)
    b.arc(p,size,0,TAU,2.3,edge,f,0,true)
    b.arc(p,size*.74,0,TAU,.8,hot,f,0,true)
    if(shape==='flare')shaft(b,p,9,105,pal,f,reduced)
    if(shape==='warcry')swirl(b,p,32,52,-rot,pal,f,2,false,reduced)
    if(shape!=='warcry' && shape!=='burst')spark(b,center,pal,u,Math.min(24,r*.44),seed,reduced?5:12)
    return
  }
  // Summoning and teleportation keep the base circle attached to the terrain.
  for(const q of shape==='gate'?[b.floor(start.clone()),p]:[p]){
    b.seal(q,Math.min(64,r),rot,pal,f,reduced?4:7)
    shaft(b,q,22,94,pal,f,reduced)
    swirl(b,q,Math.min(r,42),71,rot*4,pal,f,shape==='echo'?4:2,true,reduced)
  }
}
