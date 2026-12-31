// PLACEHOLDER_WC3. The owning spell chooses visible endpoints and timing.
// Replay source-time samples analytically, so a pause or low framerate can
// neither drop a squirt nor keep creating particles on a frozen frame.
import * as T from 'three'
import {wc3HeroParticlePacks} from '../../models/wc3/assets.ts'
import {projectileLayer} from './projectile-layers.mjs'
import {searingLayer} from './searing-arrow.mjs'
import {loadParticlePack} from './hero-particles-batch.mjs'

const {clamp,lerp}=T.MathUtils
const hash=n=>{const v=Math.sin(n*13.679+3.09)*22371.15;return v-Math.floor(v)}
const tau=2*Math.PI
const axis=new T.Vector3(0,0,1),forward=new T.Vector3()
const q=new T.Quaternion(),rotation=new T.Quaternion(),origin=new T.Vector3()
const p=new T.Vector3(),tail=new T.Vector3(),velocity=new T.Vector3(),color=new T.Color()
const edgeA=new T.Vector3(),edgeB=new T.Vector3(),lastA=new T.Vector3(),lastB=new T.Vector3()
const history=128

// Non-model-space particles and ribbons keep the source transform at birth.
// Samples come from actual calls to render(), including curved projectiles.
class Motion {
  samples=new Float32Array(history*8)
  index=0
  count=0
  last=-Infinity
  update(point,dir,age,frame) {
    const a=this.samples
    if(age<this.last || age-this.last>.22 || frame-this.frame>1)this.count=0
    this.frame=frame
    const i=this.index*8
    if(this.count && age===this.last && a[i+1]===point.x && a[i+2]===point.y && a[i+3]===point.z)return
    if(!this.count || age-this.last>=1/40) {
      this.index=(this.index+1)%history
      this.count=Math.min(this.count+1,history)
      this.last=age
    }
    const j=this.index*8
    a[j]=age
    a[j+1]=point.x
    a[j+2]=point.y
    a[j+3]=point.z
    if(dir && forward.copy(dir).lengthSq()>1e-8)rotation.setFromUnitVectors(axis,forward.normalize())
    else rotation.identity()
    rotation.toArray(a,j+4)
  }
  read(time) {
    const a=this.samples
    let lo=0,hi=this.count-1
    while(lo<hi) {
      const mid=(lo+hi)>>1
      if(a[(this.index+history-mid)%history*8]>time)lo=mid+1
      else hi=mid
    }
    const i=(this.index+history-lo)%history*8,j=lo===0?i:(i+8)%(history*8)
    const f=clamp((time-a[i])/Math.max(1e-6,a[j]-a[i]),0,1)
    origin.set(lerp(a[i+1],a[j+1],f),lerp(a[i+2],a[j+2],f),lerp(a[i+3],a[j+3],f))
    rotation.fromArray(a,i+4)
    if(i!==j)rotation.slerp(q.fromArray(a,j+4),f)
  }
}

function firstEvent(rows,ms) {
  let lo=0,hi=rows.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(rows[mid][0]<ms)lo=mid+1
    else hi=mid
  }
  return lo
}

function spriteFrame(layer,u,isTail) {
  const offset=(isTail?6:0)+(u<layer.split?0:3)
  const arr=layer.uv
  const f=u<layer.split?u/layer.split:(u-layer.split)/Math.max(.0001,1-layer.split)
  const range=arr[offset+1]-arr[offset]
  const slot=arr[offset]+(range>0?Math.floor(f*range*Math.max(1,arr[offset+2]))%range:0)
  return clamp(slot,0,layer.cols*layer.rows-1)
}

function particles(layer,events,t,until,actor,phase,rate) {
  const {batch,life,flags,rgb,alpha,sizes,split}=layer
  const first=firstEvent(events,t-life*1000)
  const end=firstEvent(events,Math.min(t,until)+.0001)
  const cap=layer.source==='PREM'?28:48
  const skip=Math.max(1,Math.ceil((end-first)/cap))
  let drawn=0
  for(let i=end-1;i>=first && drawn<cap && !batch.full;i--){
    if(i%skip)continue
    const e=events[i],sec=(t-e[0])*.001,u=sec/life
    if(u<0 || u>=1)continue
    const j=u<split?0:1
    const f=j===0?u/split:(u-split)/Math.max(.0001,1-split)
    const opacity=lerp(alpha[j],alpha[j+1],f)*actor.fade
    const size=lerp(sizes[j],sizes[j+1],f)*actor.scale*1.6
    if(opacity<=.004 || size<.01)continue
    color.fromArray(rgb,j*3).lerp(actor.tint.fromArray(rgb,j*3+3),f)
    const modelSpace=!!(flags&0x80000)
    actor.motion.read(modelSpace?actor.age:actor.age-sec/rate)
    q.set(e[5],e[6],e[7],e[8]).premultiply(rotation)
    const limit=Math.min(e[1],cap-drawn)
    for(let h=0;h<limit && !batch.full;h++){
      const seed=actor.seed+i*17+h*39+phase*.085
      const azimuth=flags&0x20000 ? (hash(seed)<.5?0:Math.PI) : tau*hash(seed)
      const theta=e[13]*hash(seed+1)
      const speed=e[12]*(1+(hash(seed+2)*2-1)*layer.variance)*actor.scale
      const lateral=Math.sin(theta)*speed
      velocity.set(Math.cos(azimuth)*lateral,Math.cos(theta)*speed,Math.sin(azimuth)*lateral).applyQuaternion(q)
      p.set((hash(seed+3)-.5)*e[15]*e[9],0,(hash(seed+4)-.5)*e[14]*e[11]).applyQuaternion(q)
      p.add(tail.set(e[2],e[3],e[4]).applyQuaternion(rotation)).multiplyScalar(actor.scale).add(origin)
      p.addScaledVector(velocity,sec)
      const gravity=layer.gravity*actor.scale
      p.y-=.5*gravity*sec*sec
      if(layer.tail!==1) {
        const floor=!!(flags&0x100000)
        batch.sprite(layer,spriteFrame(layer,u,false),p,size,size,0,color,opacity,floor)
      }
      if(layer.tail!==0) {
        const len=Math.min(sec,layer.tailSec)
        tail.copy(p).addScaledVector(velocity,-len)
        tail.y+=gravity*len*(sec-.5*len)
        batch.tail(layer,spriteFrame(layer,u,true),p,tail,size,color,opacity)
      }
      drawn++
    }
  }
}

function ribbon(layer,events,t,until,actor,rate) {
  const first=firstEvent(events,t-layer.life*1000)
  let prev=-Infinity,previousU=0
  for(let j=first;j<events.length && !layer.batch.full;j++) {
    const e=events[j]
    if(e[0]>Math.min(t,until))break
    const sec=(t-e[0])*.001,u=sec/layer.life
    actor.motion.read(actor.age-sec/rate)
    edgeA.fromArray(e,1).applyQuaternion(rotation).multiplyScalar(actor.scale).add(origin)
    edgeB.fromArray(e,4).applyQuaternion(rotation).multiplyScalar(actor.scale).add(origin)
    edgeA.y-=.5*layer.gravity*sec*sec*actor.scale
    edgeB.y-=.5*layer.gravity*sec*sec*actor.scale
    if(e[0]-prev<1500/layer.rate) {
      const opacity=layer.alpha*actor.fade*(1-u*u)
      layer.batch.quad(layer,layer.slot,lastA,edgeA,edgeB,lastB,layer.color,opacity,previousU,u)
    }
    lastA.copy(edgeA)
    lastB.copy(edgeB)
    previousU=u
    prev=e[0]
  }
}

function accent(layer,events,ms,duration,actor) {
  if(ms<0 || ms>duration)return
  const index=Math.min(events.length-1,firstEvent(events,ms))
  const a=events[Math.max(0,index-1)],b=events[index]
  const f=clamp((ms-a[0])/Math.max(.001,b[0]-a[0]),0,1)
  const weight=lerp(a[4],b[4],f)
  if(weight<=0)return
  actor.motion.read(actor.age)
  p.set(lerp(a[1],b[1],f),lerp(a[2],b[2],f),lerp(a[3],b[3],f))
    .applyQuaternion(rotation).multiplyScalar(actor.scale).add(origin)
  const {style}=layer
  const floor=style==='floor'||style==='wave'||style==='crack'
  const u=ms/duration,frame=Math.floor(u*(layer.rows*layer.cols-.001))
  let size=layer.diameter*actor.scale
  let alpha=actor.fade*layer.gain*clamp(weight,0,1)
  if(style==='wave'){size*=.2+.85*Math.sqrt(u);alpha*=1-u*u}
  if(style==='flash'){size*=1-.45*u;alpha*=1-u}
  if(style==='light'||style==='floor')alpha*=.89+.11*Math.sin(actor.age*5)
  if(style==='beam'){p.y+=size*1.35;alpha*=Math.sin(Math.PI*u)}
  if(style==='crack'){
    if(layer.delay && actor.age<layer.delay)return
    alpha*=Math.min(1,(1-u)*2.5)
  }
  if(floor)p.y+=1.5
  layer.batch.sprite(layer,frame,p,size,style==='beam'?size*3:size,
    style==='floor' ? .22*actor.age : 0,layer.color,alpha,floor)
}

function visit(layer,key,t,until,actor,phase,rate=1) {
  const events=layer.events[key]
  if(!events || t<0 || layer.batch.full)return
  if(layer.source==='CORN'){
    if(t<=until)accent(layer,events,t,layer.clips[key],actor)
  }else if(layer.source==='RIBB')ribbon(layer,events,t,until,actor,rate)
  else particles(layer,events,t,until,actor,phase,rate)
}

function replay(layer,actor) {
  const {birth=0,stand=0,death=0}=layer.clips
  const t=actor.age*1000,span=actor.life*1000
  // A projectile can explicitly switch from an infinite flight to its
  // finite travel time on contact. In that case Death starts at impact.
  const impact=t>=span
  const tail=!impact && stand && death ? Math.min(death,Math.max(0,span-birth)*.4) : 0
  const stop=span-tail
  const decay=(layer.life??0)*1000
  if(t<=birth+decay)visit(layer,'birth',t,Math.min(birth,span),actor,0)
  if(stand && t>=birth && t<=stop+decay) {
    const last=Math.floor((Math.min(stop,t)-birth)/stand)
    const first=Math.max(0,last-8,Math.floor((t-birth-decay)/stand))
    for(let i=last;i>=first;i--){
      const start=birth+i*stand
      if(start<stop)visit(layer,'stand',t-start,Math.min(stand,stop-start),actor,start)
    }
  }
  if(death && t>=stop && (impact || tail>0)) {
    const rate=tail?death/tail:1
    visit(layer,'death',(t-stop)*rate,death,actor,stop,rate)
  }
}

export class HeroParticles {
  packs=new Map()
  jobs=new Map()
  tracks=new Map()
  idle=[]
  frame=0
  disposed=false
  actor={tint:new T.Color()}
  constructor(scene,loader){this.scene=scene;this.loader=loader}

  load(file) {
    if(this.disposed || !this.loader?.loadModule || !file)return
    if(this.jobs.has(file))return this.jobs.get(file)
    const job=this.loader.loadModule(file).then(async ({default:data})=>{
      if(this.disposed)return
      const pack=await loadParticlePack(data,this.scene)
      if(this.disposed){pack.dispose();return}
      this.packs.set(file,pack)
    }).catch(error=>{
      this.jobs.delete(file)
      console.warn('英雄技能粒子加载失败，保留已有效果',file,error)
    })
    this.jobs.set(file,job)
    return job
  }

  async prepare(keys) {
    const files=new Set(keys.map(key=>wc3HeroParticlePacks[key]).filter(Boolean))
    await Promise.all(Array.from(files,file=>this.load(file)))
  }

  async warmup(keys,holder,upload) {
    await this.prepare(keys)
    if(this.disposed)return
    if(keys.length && !this.idle.length && !this.tracks.size){
      for(let i=0;i<32;i++)this.idle.push(new Motion())
    }
    for(const file of new Set(keys.map(key=>wc3HeroParticlePacks[key]))) {
      this.packs.get(file)?.warm(holder,upload)
    }
  }

  has(key){return this.pkb?.ready(key) || !!this.packs.get(wc3HeroParticlePacks[key])?.models.has(key)}

  begin(camera){
    this.frame++
    for(const pack of this.packs.values())pack.begin(camera)
  }

  render(key,point,dir,age,life,scale=1,seed=1,tint) {
    if(this.pkb?.render(key,point,dir,age,life,scale,seed,tint))return true
    const file=wc3HeroParticlePacks[key]
    if(!file || this.disposed)return false
    const layers=this.packs.get(file)?.models.get(key)
    if(!layers){this.load(file);return false}
    if(!(age>=0) || !Number.isFinite(age) || !point || !(scale>0))return false
    const id=key+'#'+seed
    let motion=this.tracks.get(id)
    if(!motion){
      if(this.tracks.size>=384){
        const old=this.tracks.keys().next().value
        this.idle.push(this.tracks.get(old))
        this.tracks.delete(old)
      }
      motion=this.idle.pop()??new Motion()
      motion.count=0
      this.tracks.set(id,motion)
    }
    motion.update(point,dir,age,this.frame)
    const actor=this.actor
    actor.age=age
    actor.life=life>0?life:Infinity
    actor.scale=scale
    actor.motion=motion
    actor.fade=age<actor.life?Math.min(1,(actor.life-age)*12):1
    const base=Number(seed)||1
    for(let i=0;i<layers.length;i++) {
      actor.seed=base+i*71
      const layer=layers[i]
      if(layer.source==='MISSILE')projectileLayer(layer,actor,origin,rotation)
      else if(key==='searingarrowmissile' && layer.source==='CORN')searingLayer(layer,actor,origin)
      else replay(layer,actor)
    }
    return true
  }

  finish(){
    for(const pack of this.packs.values())pack.finish()
    for(const [id,track] of this.tracks)if(track.frame!==this.frame){
      if(this.idle.length<128)this.idle.push(track)
      this.tracks.delete(id)
    }
  }

  reset(){
    this.tracks.clear()
    this.begin()
    this.finish()
  }

  dispose(){
    this.disposed=true
    this.tracks.clear()
    this.idle.length=0
    for(const pack of this.packs.values())pack.dispose()
    this.packs.clear()
    this.jobs.clear()
  }
}
