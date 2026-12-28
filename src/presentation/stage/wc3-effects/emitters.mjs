// PLACEHOLDER_WC3. Fixed-rate PRE2 envelopes from the local reference,
// replayed on the stage clock using the same world-space effect batches.
import {hash,polar,sat} from './brush.mjs'
import {battlePages} from './sheets.mjs'

const tau=2*Math.PI
const defaultMist={life:1.6,speed:30,rate:12,limit:12,split:.55,
  alpha:[.8,.7,0],size:[15,19,23],brightness:[1,1,.65],spread:2,variance:0,width:4,length:4,gravity:0,sheet:'dust'}
const mist=battlePages.emitters?.plague?.[0]??defaultMist

function envelope(values,split,u) {
  const i=u<split?0:1
  const k=i===0?u/split:(u-split)/Math.max(.0001,1-split)
  return values[i]+(values[i+1]-values[i])*k
}

// Solve a bounded set of live births analytically. Neither pausing nor
// culling can advance a random stream or leave an expanding particle list.
export function eachParticle(layer,age,seed,emit) {
  const rate=Math.min(layer.rate,layer.limit/layer.life)
  const last=Math.floor(age*rate)
  const first=Math.max(0,last-layer.limit+1)
  for(let n=first;n<=last;n++){
    const sec=age-n/rate, u=sec/layer.life
    if(u<0 || u>=1)continue
    const nonce=n*37+seed*13
    const alpha=envelope(layer.alpha,layer.split,u)*envelope(layer.brightness,layer.split,u)*
      sat(u*8)*sat((1-u)*6)
    if(alpha<.012)continue
    emit(nonce,sec,u,alpha,envelope(layer.size,layer.split,u))
  }
}

export function diseaseCloud(b,origin,age,seed,radius,opacity=1) {
  if(opacity<=0)return
  eachParticle(mist,age,seed,(n,sec,u,alpha,size)=>{
    const a=hash(n)*tau, v=mist.speed*(.55+.65*hash(n+1))
    const spread=Math.min(radius*.93,Math.sin(hash(n+2)*mist.spread)*sec*v+radius*.26*hash(n+3))
    const q=polar(origin,spread,a+.23*u,0)
    b.floor(q,4+u*(9+hash(n+4)*20)+3*Math.sin(a+sec*2))
    const w=size*(1.6+hash(n+5))*(.8+u*.45)
    const f=opacity*alpha
    if(!b.sprite(mist.sheet,q,w*1.32,w,u*63,0x47652a,.52*f,a+.25*u,true))
      b.ink.glow(q,w*.48,0x345325,.32*f,.7)
    b.glow(q,w*.36,0x98c339,.17*f,.76)
    if(hash(n+6)>.65){
      const mote=polar(q,6,a,u*12)
      if(!b.sprite('amber',mote,6,8,u*7,0xbbef42,.64*f,a))b.glow(mote,2.2,0xc7ef55,.5*f)
    }
  })
}

// Secondary pieces of a visible spell or weapon only. The existing layer owns the
// radius, exact launch and arrival, actor visibility, and channel cancellation.
export function nativeAccents(b,s,age) {
  const weapon=!s.id
  if(weapon && (!s.travel || !s.weaponRaw || !s.weaponSlot || s.orb))return
  const layers=weapon?battlePages.weapons?.[s.weaponRaw+':'+s.weaponSlot]:battlePages.emitters?.[s.id]
  if(!layers || !b.ready)return
  const fade=sat((s.life-age)*5)
  for(const layer of layers)eachParticle(layer,age,s.seed,(n,sec,u,alpha,size)=>{
    const angle=hash(n)*tau
    let q
    if(s.flight){
      const born=age-sec
      if(!s.travel || born>s.travel)return
      const k=sat(born/s.travel)
      if(s.emitterPoint)q=s.emitterPoint(k)
      else{
        q=s.start.clone().lerp(s.p,k)
        q.y+=4*(s.emitterArch??s.arch)*k*(1-k)
      }
    }else{
      const field=s.id==='AHbz' || s.id==='AHfs' || s.id==='AOeq' || s.id==='AEsf'
      const r=field ? Math.sqrt(hash(n+1))*s.radius*.83 : 0
      q=polar(s.p,r,angle,0)
      q.x+=(hash(n+2)-.5)*layer.width
      q.z+=(hash(n+3)-.5)*layer.length
      if(field)b.floor(q,1)
    }
    const angleUp=hash(n+4)*layer.spread
    const speed=layer.speed*(1+layer.variance*(hash(n+5)*2-1))
    const reach=Math.sin(angleUp)*speed*sec
    q.x+=Math.cos(angle)*reach
    q.z+=Math.sin(angle)*reach
    q.y+=Math.cos(angleUp)*speed*sec-.5*layer.gravity*sec*sec
    const floor=b.height(q.x,q.z)
    if(q.y<floor-1)return
    q.y=Math.max(q.y,floor+2)
    const scale=weapon?Math.min(22,Math.max(1,size*1.16)):Math.max(1,size*1.5)
    const dark=layer.sheet==='wispy'||layer.sheet==='grit'
    const frames=['dust','whisp'].includes(layer.sheet)?64:layer.sheet==='grit'?9:layer.sheet==='amber'?8:layer.sheet==='leaves'?16:4
    const cell=layer.sheet==='grit'?Math.floor(9*hash(n+6)):u*(frames-.01)
    b.sprite(layer.sheet,q,scale,scale,cell,dark?0x9c896d:s.pal[0],alpha*fade*(weapon?.34:dark?.54:.48),angle+u*1.7,dark)
  })
}

// Ground fields use the position, lifetime and radius of the actual shell.
// No new dynamic lights, ground meshes or timers are allocated per field.
export function groundResidue(b,s,age){
  const fade=sat(age*6)*sat((s.life-age)*2)
  if(s.id==='Apts'){
    diseaseCloud(b,s.p,age,s.seed,s.radius,fade)
    return
  }
  for(let i=0;i<10;i++){
    const k=s.seed+i*17
    const a=tau*hash(k)
    const p=b.floor(polar(s.p,s.radius*.79*Math.sqrt(hash(k+1)),a),1.4)
    const pulse=age*2.3+hash(k+2)
    const u=pulse-Math.floor(pulse)
    b.ink.glow(p,14,0x29130b,fade*.52,.61)
    b.glow(p,10,0xf35410,fade*(1-u)*.59,.7)
    const tip=polar(p,u*4,a,4+u*12)
    b.sprite('flame',tip,12,22,u*4,0xffb65b,fade*(1-u),.16*Math.sin(a+age))
  }
}
