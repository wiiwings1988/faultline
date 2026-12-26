import {MathUtils,Vector4} from 'three'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {sampleArmour,shellPaint} from './erosion-surface.mjs'
import {erosionPaint, releaseErosionMaterial} from './erosion-metal.mjs'

// Only geometry interpolates here. The worker supplies coverage and armour.
const {first,gain}=MISSILE_PODS.erosion
const {smoothstep,lerp}=MathUtils
function sequence(id,at){
  let seed=Math.imul(id,0x9e3779b1)^Math.imul(Math.round(at*1000),0x85ebca6b)
  return ()=>{
    seed=(seed+0x6d2b79f5)|0
    let v=Math.imul(seed^(seed>>>15),seed|1)
    v^=v+Math.imul(v^(v>>>7),v|61)
    return ((v^(v>>>14))>>>0)/4294967296
  }
}

// Match a requested fraction of the sampled silhouette. A shared signed
// distance budget lets neighbouring patches grow together and retreat
// without using mesh density or camera position to decide combat outcomes.
export class ErosionPools {
  sites=Array.from({length:4},()=>new Vector4(0,0,0,-2))
  timing=new Vector4(0,1,0,0)
  fronts=[]
  coverage=0
  changed=0
  lastHit=-Infinity
  duration=.23
  constructor(points,random){
    this.points=points
    this.random=random
    this.phase=random()*6.28
  }
  update(time){
    this.timing.x=this.phase+1.46*time
    this.timing.y=Math.max(0,time-this.lastHit)
    const u=smoothstep(time-this.changed,0,this.duration)
    for(const f of this.fronts)f.site.w=lerp(f.from,f.to,u)
  }
  setCoverage(time,coverage,broken){
    this.timing.w=broken?1:0
    if(coverage===this.coverage)return
    // Reconstruct multiple fronts after a batched volley or re-entering
    // vision. Their endpoint is always the latest visible snapshot.
    while(this.coverage<coverage){
      this.resize(time,Math.min(coverage,this.coverage?this.coverage+gain:first))
    }
    if(this.coverage>coverage)this.resize(time,coverage)
  }
  resize(time,coverage){
    this.update(time)
    const {random,fronts,points}=this
    const growing=coverage>this.coverage
    this.coverage=coverage
    this.changed=time
    this.duration=growing ? .23 : .05
    for(const f of fronts)f.from=f.site.w
    let focus=-1
    if(growing){
      this.lastHit=time
      if(!fronts.length || (fronts.length<this.sites.length && random()<.48)){
        const outside=points.filter((p,i)=>(fronts.length||p.roof!==false) &&
          fronts.every(f=>f.dist[i]>f.to))
        if(outside.length){
          let roll=random()*outside.reduce((sum,p)=>sum+p.weight,0)
          const origin=(outside.find(p=>(roll-=p.weight)<=0)??outside.at(-1)).point
          focus=fronts.length
          const site=this.sites[focus].set(origin.x,origin.y,origin.z,-.04)
          fronts.push({site,from:-.04,to:0,shrink:.77+.23*random(),
            dist:points.map(p=>origin.distanceTo(p.point))})
        }
      }
      if(focus<0)focus=Math.floor(random()*fronts.length)
      this.timing.z=focus
    }
    if(!coverage){
      for(const f of fronts)f.to=-.04
      return
    }
    if(!fronts.length)return
    const rates=fronts.map((f,i)=>growing?(i===focus?1:.24):f.shrink)
    // The Nth closest sample determines the change in radius, including
    // negative steps when the simulation reports a smaller covered area.
    const costs=points.map((_,i)=>{
      let cost=Infinity
      for(let j=0;j<fronts.length;j++)cost=Math.min(cost,(fronts[j].dist[i]-fronts[j].to)/rates[j])
      return cost
    }).sort((a,b)=>a-b)
    const amount=costs[Math.max(0,Math.ceil(coverage*points.length/1000)-1)]
    for(let j=0;j<fronts.length;j++)fronts[j].to=Math.max(-.04,fronts[j].to+rates[j]*amount)
  }
}

// No geometry edits and no aliasing of another soldier's shared materials.
// Material swaps last exactly one synchronous field draw. Animation, cloak,
// weapon attachments and death always receive their original materials.
class Coating {
  swaps=new Map()
  constructor(root,surface,random){
    this.root=root
    this.panels=surface.panels
    this.pools=new ErosionPools(surface.points,random)
  }
  live(root){
    if(root!==this.root)return false
    for(const [mesh,panel] of this.panels){
      if((mesh.geometry.attributes.suitBind??mesh.geometry.attributes.position)!==panel.attribute)return false
      let node=mesh
      while(node && node!==root && node.visible)node=node.parent
      if(node!==root)return false
    }
    return true
  }
  install(){
    for(const [mesh,panel] of this.panels){
      const original=mesh.material
      let swap=this.swaps.get(mesh)
      const materials=Array.isArray(original)?original:[original]
      if(!swap || swap.original!==original || materials.some((m,i)=>m?.version!==swap.versions[i])){
        swap?.dispose()
        const owned=[]
        const mapped=materials.map(m=>{
          if(!shellPaint(m))return m
          const copy=erosionPaint(m,mesh,panel,this.pools.sites,this.pools.timing)
          owned.push(copy)
          return copy
        })
        swap={original,versions:materials.map(m=>m?.version),paint:Array.isArray(original)?mapped:mapped[0],
          dispose:()=>{for(const m of owned)releaseErosionMaterial(m)}}
        this.swaps.set(mesh,swap)
      }
      mesh.material=swap.paint
    }
  }
  restore(){
    for(const [mesh,swap] of this.swaps)if(mesh.material===swap.paint)mesh.material=swap.original
  }
  dispose(){
    this.restore()
    for(const s of this.swaps.values())s.dispose()
    this.swaps.clear()
  }
}

export class MirrorErosion {
  #targets=new Map()
  observe(entity,time,building=false){
    const {id,mirrorCoverage:coverage,mirrorBroken:broken}=entity
    if(!coverage){
      if(this.#targets.has(id))this.remove(id)
      return
    }
    let state=this.#targets.get(id)
    if(!state){
      state={start:time,coat:null,building}
      this.#targets.set(id,state)
    }
    if(state.coverage!==coverage||state.broken!==broken)state.at=time
    state.coverage=coverage
    state.broken=broken
  }
  render(actors,time,draw){
    if(!this.#targets.size)return draw()
    try{
      for(const [id,state] of this.#targets){
        const actor=actors.get(id)
        if(!actor){this.remove(id);continue}
        const root=actor.body.root
        if(!actor.base.visible||!root.visible||actor.body.pending||time<state.start)continue
        if(!state.coat?.live(root)){
          state.coat?.dispose()
          state.coat=null
          const random=sequence(id,state.start)
          const surface=sampleArmour(root,random,state.building)
          if(!surface)continue
          state.coat=new Coating(root,surface,random)
        }
        const pools=state.coat.pools
        pools.setCoverage(state.at,state.coverage,state.broken)
        pools.update(time)
        state.coat.install()
      }
      return draw()
    }finally{
      for(const state of this.#targets.values())state.coat?.restore()
    }
  }
  remove(id){
    this.#targets.get(id)?.coat?.dispose()
    this.#targets.delete(id)
  }
  reset(){
    for(const id of this.#targets.keys())this.remove(id)
  }
}
