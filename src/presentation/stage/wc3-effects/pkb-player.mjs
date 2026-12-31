// PLACEHOLDER_WC3. World-space PKB replay, keyed by CORN node and instance.
// The host owns visibility, clip selection, transform and target position.
import * as T from 'three'
import {drawPkbCasualties,resetPkbCasualties} from './pkb-casualties.mjs'
import {drawPkbActions} from './pkb-actions.mjs'
import {PkbWorld} from './pkb-world.mjs'
import {drawPkbStructures} from './pkb-structures.mjs'
import {drawPkbSites} from './pkb-sites.mjs'
import {acquireLibrary} from './pkb-library.mjs'
import {PkbBatch} from './pkb-batch.mjs'
import {drawPkbActors,pkbClip,pkbGate,pkbSample} from './pkb-actors.mjs'

const metre=50*.375
const scratch=new Float32Array(20)
const pivot=new T.Vector3(),past=new T.Vector3()
const samples=128
let half
function halfTable(){
  if(half)return half
  half=new Float32Array(65536)
  for(let i=0;i<65536;i++){
    const sign=i&32768?-1:1,exp=i>>10&31,value=i&1023
    half[i]=sign*(exp?(1+value/1024)*2**(exp-15):value*2**-24)
  }
  return half
}

// Keep detached particles at the position of their emitter at birth.
// Fixed storage and a monotonic clock also make paused redraws idempotent.
class Path {
  data=new Float32Array(samples*4)
  constructor(){this.reset()}
  reset(){this.index=0;this.size=0;this.last=-Infinity}
  add(t,p){
    if(t<this.last || t-this.last>.25)this.reset()
    if(t-this.last>=1/60){
      this.index=(this.index+1)%samples
      this.size=Math.min(this.size+1,samples)
      this.last=t
    }
    const i=this.index*4,d=this.data
    d[i]=t;d[i+1]=p.x;d[i+2]=p.y;d[i+3]=p.z
  }
  read(t){
    const d=this.data
    let l=0,r=this.size-1
    while(l<r){
      const m=(l+r)>>1
      if(d[(this.index+samples-m)%samples*4]>t)l=m+1
      else r=m
    }
    const a=(this.index+samples-l)%samples*4,b=l?(a+4)%d.length:a
    const u=T.MathUtils.clamp((t-d[a])/Math.max(1e-6,d[b]-d[a]),0,1)
    return past.set(d[a+1]+u*(d[b+1]-d[a+1]),d[a+2]+u*(d[b+2]-d[a+2]),d[a+3]+u*(d[b+3]-d[a+3]))
  }
}

function tilt(f,i,c,s) {
  const x=f[i],z=f[i+2]
  f[i]=c*x-s*z
  f[i+2]=s*x+c*z
}

export class PkbPlayer {
  activeActors=new Set()
  states=new Map()
  idle=[]
  frame=0
  constructor(scene,loader,portrait=false){
    this.scene=scene
    this.portrait=portrait
    if(!portrait)this.world=new PkbWorld()
    this.library=acquireLibrary(loader)
  }
  get bindings(){return this.library.bindings}
  async prepare(keys){
    await this.library.prepare(keys)
    if(!this.bindings || this.disposed || this.library.disposed || this.batch)return
    halfTable()
    this.batch=new PkbBatch(T,this.scene,this.portrait?2048:32768)
  }
  warm(keys,holder,upload){
    if(this.batch)this.library.warm(keys,this.batch,holder,upload)
  }
  ready(key){
    const row=this.bindings?.effects[key]
    if(!row || !this.batch)return false
    for(const node of row.nodes)if(!this.library.tracks.has(node.path))return false
    return true
  }
  begin(camera,actors,time,bounds,enabled){
    this.activeActors.clear()
    this.frame++
    this.bounds=bounds
    this.batch?.begin(camera)
    this.enabled=!!(this.batch && enabled)
    this.limit=actors?.size>=100?144:actors?.size>=55?256:1024
    if(this.enabled)drawPkbActors(this,actors,time)
    this.time=time
    this.actors=actors
    if(this.portrait || !actors)return
    drawPkbSites(this,actors,time)
    if(this.enabled){
      drawPkbCasualties(this,actors,time)
      drawPkbActions(this,actors,time)
      drawPkbStructures(this,actors,time)
    }
  }
  finish(){
    if(this.enabled)this.world?.paint(this)
    this.batch?.finish()
    for(const [key,state] of this.states)if(state.frame!==this.frame){
      this.states.delete(key)
      if(this.idle.length<192)this.idle.push(state)
    }
  }
  reset(){
    resetPkbCasualties(this)
    this.world?.reset()
    this.states.clear()
    this.activeActors.clear()
    this.enabled=false
    this.batch?.begin()
    this.batch?.finish()
  }
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.reset()
    this.library.dispose()
    this.batch?.dispose()
    this.idle.length=0
  }
  render(key,point,dir,age,life=Infinity,scale=1,seed=1,tint){
    if(!this.enabled || !this.ready(key) || !(age>=0) || !(scale>0))return false
    const binding=this.bindings.effects[key]
    const clip=pkbClip(binding,age,life)
    const yaw=dir?Math.atan2(dir.x,dir.z):0
    const pitch=dir?Math.atan2(dir.y,Math.hypot(dir.x,dir.z)):0
    const sy=Math.sin(yaw),cy=Math.cos(yaw)
    const ms=clip?.ms??0
    let owned=false
    for(const node of binding.nodes){
      const gate=!!clip && pkbGate(node,ms,age,clip.name)
      const v=node.pivot
      const x=v[0]+pkbSample(node.translation,ms,age)
      const y=v[1]+pkbSample(node.translation,ms,age,1)
      const z=v[2]+pkbSample(node.translation,ms,age,2)
      pivot.set(cy*x+sy*z,y,cy*z-sy*x).multiplyScalar(scale).add(point)
      const size=metre*scale*Math.abs(pkbSample(node.scaling,ms,age,0,1))
      const id=key+'#'+seed+'/'+node.oid
      const played=this.play(node,id,pivot,size,yaw,age,gate,pitch,1,tint)
      owned=owned || played
    }
    return owned
  }
  beam(key,start,end,age,seed){
    const node=this.bindings?.beams[key]
    if(!this.enabled || !node)return false
    const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z
    const length=Math.hypot(dx,dy,dz)
    if(length<1)return false
    const track=this.library.tracks.get(node.path)
    if(!track?.target)return false
    return this.play(node,'beam:'+key+'#'+seed,start,metre,Math.atan2(dx,dz),age,true,
      Math.atan2(dy,Math.hypot(dx,dz)),length/(metre*track.target[0]))
  }
  play(node,key,point,scale,yaw,age,gate=true,pitch=0,stretch=1,tint){
    if(!this.enabled || !(scale>1e-6) || !Number.isFinite(age+yaw+pitch+scale))return false
    const track=this.library.tracks.get(node.path)
    if(!track)return false
    let state=this.states.get(key)
    if(!state){
      if(!gate)return false
      state=this.idle.pop()??{}
      state.frame=-1
      this.states.set(key,state)
    }
    const rewind=state.frame<this.frame-1 || age<state.age || state.track!==track
    if(rewind || gate && !state.gate){
      state.start=rewind && age<.1?0:age
      state.stop=undefined
      state.moved=-Infinity
      state.path?.reset()
    }
    if(!gate && state.stop===undefined)state.stop=age
    state.frame=this.frame
    state.age=age
    state.gate=gate
    state.track=track
    const {fps,loopStart,stop,frames,offsets,pages,values}=track
    let tick=(age-state.start)*fps
    if(!gate && loopStart>=0)tick=stop+(age-state.stop)*fps
    else if(tick>=stop && loopStart>=0)tick=loopStart+(tick-stop)%(stop-loopStart)
    // The visible pose represents the end of this simulation step.
    const frame=Math.max(0,Math.floor(tick)),alpha=tick-frame
    if(frame>=frames.length){
      // One-shot CORN clips stay silent until a genuine reactivation.
      // Releasing ownership here would resurrect the hand-drawn fallback.
      return true
    }
    if(!state.path && track.detached)state.path=new Path()
    if(state.path){
      const d=state.path.data,i=state.path.index*4
      if(state.path.size && Math.abs(point.x-d[i+1])+Math.abs(point.z-d[i+3])+Math.abs(point.y-d[i+2])>.001)state.moved=age
      state.path.add(age,point)
    }
    const count=frames[frame],end=offsets[frame+1]
    const stride=track.target?1:Math.max(1,Math.ceil(count/this.limit))
    const f=scratch,c=Math.cos(pitch),s=Math.sin(pitch)
    let last=-1,skip=0
    for(let i=offsets[frame];i<end;i+=20){
      const slot=values[i],page=pages[slot]
      if(page.movingOnly && age-state.moved>.15)continue
      if(stride>1 && page.kind!=='Ribbon'){
        if(slot!==last){last=slot;skip=0}
        if(skip++%stride)continue
      }
      const next=values[i+1]
      f[0]=slot;f[1]=i/20
      if(next && alpha>0){
        const j=end+(next-1)*20
        for(let k=2;k<=18;k++){
          const a=half[values[i+k]],b=half[values[j+k]]
          f[k]=a+(b-a)*alpha
        }
        if(page.kind==='Ribbon'){
          f[7]=half[values[i+7]];f[8]=half[values[i+8]]
        }
      }else for(let k=2;k<=18;k++)f[k]=half[values[i+k]]
      const delay=half[values[i+19]]
      f[19]=delay
      if(tint && page.teamColor){f[14]*=tint.r;f[15]*=tint.g;f[16]*=tint.b}
      if(stretch!==1)f[2]*=stretch
      if(pitch){
        tilt(f,2,c,s)
        if(page.kind!=='Ribbon'){tilt(f,7,c,s);tilt(f,10,c,s)}
      }
      const placed=delay>0 && page.kind!=='Ribbon' && state.path?state.path.read(age-delay/fps):point
      this.batch.draw(page,f,0,placed,scale,yaw)
    }
    this.batch.endInstance()
    return true
  }
}
