// PLACEHOLDER_WC3. Spell-only GLBs. Never enter the actor list, selection,
// gameplay animation controller or the unit shadow/health-bar passes.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {wc3HeroMeshPacks} from '../../models/wc3/assets.ts'
import {loadWc3Pack,disposeRig} from '../../models/wc3/load.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'
import {elevation} from '../camera.mjs'

const forward=new T.Vector3(0,0,1), axis=new T.Vector3(), parentRotation=new T.Quaternion()
const fieldView=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-elevation)
const ignorePick=()=>{}
const repeatCounts={
  locust:20,blizzardtarget:6,rainoffiretarget:6,starfalltarget:6,generalauratarget:16,
  tinkerrocketmissile:4,healtarget:6,feralspiritdone:3,thunderclaptarget:6,
  bloodelfball:3,treeoflifeupgradetargetarthand:2,spiritlinktarget:4,spiritlinkzaptarget:4,
  roartarget:6,spirittouchtarget:6,dispelmagictarget:6,rocketmissile:9,spikebarrier:4,
  plaguecloudtarget:4,flaktarget:4,devourmagicbirthmissile:4,
}

// A material track belongs to a sequence interval or to an independent GLBS
// clock. In particular, a Death key must not hide the model during Birth.
function curve(track,phase) {
  if(!track)return
  const {mode,period}=track
  const rows=period>=0 ? track.rows : track.rows.filter(r=>
    r[0]>=phase.start && r[0]<=phase.start+phase.seconds*1000+.001)
  if(!rows.length)return
  return {mode,period,rows,dim:(rows[0].length-1)/(mode>=2?3:1)}
}

function value(curve,ms,elapsed,fallback,i=0) {
  if(!curve)return fallback
  const {rows,mode,period,dim}=curve
  const t=period<0?ms:period?elapsed%period:0
  let a=0,b=rows.length-1
  if(t<=rows[a][0])return rows[a][i+1]
  if(t>=rows[b][0])return rows[b][i+1]
  while(a+1<b) {
    const m=(a+b)>>1
    if(rows[m][0]<=t)a=m
    else b=m
  }
  const left=rows[a],right=rows[b], x=left[i+1],y=right[i+1]
  if(!mode)return x
  const u=(t-left[0])/(right[0]-left[0]),v=1-u
  if(mode===1)return x*v+y*u
  const out=left[i+1+dim*2],into=right[i+1+dim]
  if(mode===2)return x*(1+2*u)*v*v+out*u*v*v-into*u*u*v+y*(1+2*v)*u*u
  return x*v*v*v+3*out*u*v*v+3*into*u*u*v+y*u*u*u
}

function surface(mesh,phases,tier,key) {
  const fx=mesh.userData.wcSurface
  const {mode,flags,wrap}=fx
  const source=mesh.material,add=mode===3||mode===4
  const unlit=add || (flags&1)!==0
  const material=unlit?new T.MeshBasicMaterial({map:source.map}):source.clone()
  material.side=add||(flags&16)?T.DoubleSide:source.side
  material.forceSinglePass=true
  material.fog=false
  material.toneMapped=!unlit
  material.map.wrapS=wrap&1?T.RepeatWrapping:T.ClampToEdgeWrapping
  material.map.wrapT=wrap&2?T.RepeatWrapping:T.ClampToEdgeWrapping
  const ghost=key==='avatarcaster'
  const fractional=track=>track?.rows.some(row=>(row[1]>.001 && row[1]<.999) ||
    (track.mode && row[1]!==track.rows[0][1]))
  material.transparent=mode>=2 || ghost || fractional(fx.fade) || fractional(fx.opacity)
    || fx.layer<1 || fx.alpha<1
  const cutoff=mode===1 && !ghost ? (tier==='hd' ? .5 : .75) : 0
  material.alphaTest=cutoff
  material.depthWrite=!material.transparent
  if(add)material.blending=T.AdditiveBlending
  if(fx.rgb)material.color.fromArray(fx.rgb)
  const tracks=new Map()
  for(const phase of Object.values(phases)) {
    tracks.set(phase,{
      fade:curve(fx.fade,phase),opacity:curve(fx.opacity,phase),tint:curve(fx.tint,phase),
      offset:curve(fx.uv?.offset,phase),rotation:curve(fx.uv?.rotation,phase),scale:curve(fx.uv?.scale,phase),
    })
  }
  return {fx,tracks,material,cutoff,animated:!!(fx.uv||fx.tint||fx.fade||fx.opacity),
    order:add?RENDER_ORDER.VFX_GLOW:material.transparent?RENDER_ORDER.VFX_PROJECTILE:RENDER_ORDER.OPAQUE_WORLD}
}

function paint(part,phase,ms,elapsed) {
  const {mesh,surface}=part,{fx,tracks}=surface
  const {fade,opacity,tint,offset,rotation,scale}=tracks.get(phase)
  const alpha=value(fade,ms,elapsed,fx.alpha??1)*value(opacity,ms,elapsed,fx.layer)
  mesh.visible=alpha>.002
  if(!mesh.visible)return
  const m=mesh.material
  if(m.transparent){
    m.opacity=Math.min(1,alpha)
    // Warcraft cuts out the texture before applying animated layer opacity.
    // Three tests the multiplied alpha, so scale the threshold with it.
    if(surface.cutoff)m.alphaTest=surface.cutoff*m.opacity
  }
  if(fx.tint)m.color.setRGB(value(tint,ms,elapsed,fx.rgb?.[0]??1,0),
    value(tint,ms,elapsed,fx.rgb?.[1]??1,1),value(tint,ms,elapsed,fx.rgb?.[2]??1,2))
  if(fx.uv){
    const tex=m.map
    tex.offset.set(value(offset,ms,elapsed,0,0),value(offset,ms,elapsed,0,1))
    tex.repeat.set(value(scale,ms,elapsed,1,0),value(scale,ms,elapsed,1,1))
    tex.rotation=2*Math.atan2(value(rotation,ms,elapsed,0,2),value(rotation,ms,elapsed,1,3))
    tex.updateMatrix()
  }
}

function entryFor(key,gltf) {
  const {phases,tier,clocks}=gltf.scene.userData
  const nodes=[],byName=new Map(),materials=new Map(),billboards=[]
  gltf.scene.traverse(n=>{
    const index=nodes.push(n)-1
    byName.set(n.name||n.uuid,index)
    if(n.isMesh)materials.set(index,surface(n,phases,tier,key))
    if(n.userData.wcBillboard)billboards.push(index)
  })
  // Pre-bind track interpolants once per GLB. Each sample copies into the
  // private pose immediately so even a whole swarm shares the immutable clips.
  const global=[]
  const animations=new Map()
  for(const clip of gltf.animations) {
    const bindings=clip.tracks.map(track=>{
      const split=track.name.lastIndexOf('.')
      const index=byName.get(track.name.slice(0,split))
      if(index===undefined)throw Error('未找到法术骨骼 '+track.name)
      return {index,path:track.name.slice(split+1),sample:track.createInterpolant()}
    })
    if(clocks[clip.name])global.push({bindings,seconds:clocks[clip.name]})
    else animations.set(clip.name,bindings)
  }
  for(const phase of Object.values(phases))phase.bindings=animations.get(phase.name)??[]
  // Three clones userData recursively. Keep the large curves on the template only.
  delete gltf.scene.userData.phases
  for(const i of materials.keys())delete nodes[i].userData.wcSurface
  return {key,gltf,nodes,materials,billboards,phases,global,pool:[],used:0,attached:0}
}

function instance(entry) {
  const root=clone(entry.gltf.scene),nodes=[],parts=[],skeletons=new Map()
  root.name='WC3 · '+entry.key
  root.traverse(n=>{
    const index=nodes.push(n)-1
    if(!n.isMesh)return
    const surface=entry.materials.get(index)
    const m=surface.animated?surface.material.clone():surface.material
    if(surface.fx.uv){
      m.map=m.map.clone()
      m.map.center.set(.5,.5)
    }
    n.material=m
    n.raycast=ignorePick
    n.frustumCulled=false
    n.castShadow=n.receiveShadow=false
    n.renderOrder=surface.order
    if(n.skeleton) {
      const source=entry.nodes[index].skeleton
      if(skeletons.has(source))n.skeleton=skeletons.get(source)
      else skeletons.set(source,n.skeleton)
    }
    parts.push({mesh:n,surface})
  })
  return {root,nodes,parts,skeletons}
}

function release(rig) {
  rig.root.removeFromParent()
  for(const s of rig.skeletons.values())s.dispose()
  for(const {mesh,surface} of rig.parts){
    if(surface.fx.uv)mesh.material.map.dispose()
    if(surface.animated)mesh.material.dispose()
  }
}

function applyTracks(nodes,bindings,seconds) {
  for(const {index,path,sample} of bindings)nodes[index][path].fromArray(sample.evaluate(seconds))
}

function pose(entry,rig,phase,seconds,age,camera) {
  const {nodes,parts,root}=rig
  if(rig.phase!==phase) {
    // Sparse tracks on a new clip must not inherit the previous occupant's pose.
    if(rig.phase)for(const {index,path} of rig.phase.bindings)nodes[index][path].copy(entry.nodes[index][path])
    rig.phase=phase
  }
  for(const i of entry.billboards)nodes[i].quaternion.copy(entry.nodes[i].quaternion)
  applyTracks(nodes,phase.bindings,seconds)
  for(const clock of entry.global)applyTracks(nodes,clock.bindings,age%clock.seconds)
  for(const i of entry.billboards){
    const bone=nodes[i]
    parentRotation.identity()
    for(let p=bone.parent;p && p!==root.parent;p=p.parent)parentRotation.premultiply(p.quaternion)
    bone.quaternion.premultiply(parentRotation.invert().multiply(camera))
  }
  for(const part of parts)paint(part,phase,phase.start+seconds*1000,age*1000)
}

const reserved=key=>repeatCounts[key]??1
const capacity=key=>key==='locust'||key==='generalauratarget'?48:16

export class HeroMeshes {
  loaded=new Map()
  jobs=new Map()
  failed=new Set()
  pending=[]
  loading=0
  extras=0
  active=new Set()
  view=fieldView
  constructor(scene,loader){this.scene=scene;this.loader=loader}
  has(key){return this.loaded.has(key)}

  request(key){
    const pack=wc3HeroMeshPacks[key]
    if(!pack || this.disposed || !this.loader?.loadModule || this.has(key) || this.failed.has(key))return
    if(this.jobs.has(key))return this.jobs.get(key)
    const job=new Promise(done=>this.pending.push({key,pack,done}))
    this.jobs.set(key,job)
    this.pump()
    return job
  }

  pump(){
    while(!this.disposed && this.loading<3 && this.pending.length) {
      const {key,pack,done}=this.pending.shift()
      this.loading++
      loadWc3Pack(this.loader,pack).then(gltf=>{
        if(this.disposed){disposeRig(gltf);return}
        try{this.loaded.set(key,entryFor(key,gltf))}
        catch(error){disposeRig(gltf);throw error}
      }).catch(error=>{
        if(this.disposed)return
        this.failed.add(key)
        console.warn('本地英雄法术网格加载失败',key,error)
      }).finally(()=>{
        this.loading--
        this.jobs.delete(key)
        done()
        this.pump()
      })
    }
  }

  async prepare(keys){
    await Promise.all(keys.map(key=>this.request(key)))
  }

  stage(keys,holder,upload,prepared) {
    const textures=new Set()
    for(const key of keys){
      const entry=this.loaded.get(key)
      if(!entry || entry.warmed || entry.warming)continue
      const {pool,phases}=entry
      while(pool.length<reserved(key))pool.push(instance(entry))
      const rig=pool[entry.used]
      if(!rig)continue
      entry.warming=rig
      prepared.push(entry)
      pose(entry,rig,phases.birth??phases.stand,0,0,fieldView)
      for(const {mesh} of rig.parts) {
        mesh.visible=true
        for(const v of Object.values(mesh.material))if(v?.isTexture)textures.add(v)
      }
      rig.root.visible=true
      rig.root.updateMatrixWorld(true)
      holder.add(rig.root)
    }
    for(const tex of textures)upload?.(tex)
  }

  async warmup(keys,holder,upload) {
    await this.prepare(keys)
    if(this.disposed)return
    const prepared=[]
    const release=warmed=>{
      for(const entry of prepared) {
        const rig=entry.warming
        if(rig?.root.parent===holder) {
          rig.root.removeFromParent()
          rig.root.visible=false
        }
        entry.warmed=warmed
        entry.warming=null
      }
    }
    try{this.stage(keys,holder,upload,prepared)}
    catch(error){release(false);throw error}
    return ()=>release(true)
  }

  begin(camera){
    this.view=camera?.quaternion??camera?.camera?.quaternion??fieldView
    for(const entry of this.active){
      // Keep live slots attached across frames, detach idle bones after one frame.
      for(let i=0;i<entry.attached;i++) {
        const rig=entry.pool[i]
        if(rig===entry.warming)continue
        if(i<entry.used)rig.root.visible=false
        else rig.root.removeFromParent()
      }
      entry.attached=entry.used
      entry.used=0
      if(!entry.attached)this.active.delete(entry)
    }
  }

  // Preserve the prewarmed copies. Bound the extra copies retained after
  // repeated casts, even in a long match involving every tavern hero.
  grow(entry){
    if(entry.pool.length>=capacity(entry.key))return false
    if(entry.pool.length>=reserved(entry.key)){
      if(this.extras>=128){
        let idle
        for(const other of this.loaded.values()){
          if(!other.warming && !this.active.has(other) && other.pool.length>reserved(other.key)){
            idle=other
            break
          }
        }
        if(!idle)return false
        release(idle.pool.pop())
      }else this.extras++
    }
    entry.pool.push(instance(entry))
    return true
  }

  render(key,point,dir,age,life=Infinity,scale=1,width=scale){
    if(this.disposed || !(age>=0) || !(scale>0))return false
    const entry=this.loaded.get(key)
    if(!entry){this.request(key);return false}
    const {birth,stand,death}=entry.phases
    let phase,seconds
    if(age>=life) {
      if(!death || stand || age-life>=death.seconds)return false
      phase=death
      seconds=age-life
    } else if(birth && age<birth.seconds) {
      phase=birth
      seconds=age
    } else if(stand) {
      const delay=birth?.seconds??0
      const tail=death?Math.min(death.seconds,Math.max(0,life-delay)*.4):0
      if(tail>0 && age>=life-tail) {
        phase=death
        seconds=death.seconds*(age-life+tail)/tail
      } else {
        if(stand.once && age-delay>=stand.seconds)return false
        phase=stand
        seconds=(age-delay)%stand.seconds
      }
    } else return false
    const {pool}=entry
    let index=entry.used
    if(entry.warming && pool[index]===entry.warming)index++
    if(index===pool.length && !this.grow(entry))return false
    const rig=pool[index]
    entry.used=index+1
    entry.attached=Math.max(entry.attached,entry.used)
    this.active.add(entry)
    const {root}=rig
    if(root.parent!==this.scene)this.scene.add(root)
    root.visible=true
    root.position.copy(point)
    root.scale.set(width,scale,scale)
    if(dir && axis.copy(dir).lengthSq()>1e-8)root.quaternion.setFromUnitVectors(forward,axis.normalize())
    else root.quaternion.identity()
    pose(entry,rig,phase,seconds,age,this.view)
    return true
  }

  reset(){
    for(const entry of this.active) {
      for(const rig of entry.pool)if(rig.root.parent===this.scene)rig.root.removeFromParent()
      entry.used=entry.attached=0
    }
    this.active.clear()
  }

  dispose(){
    this.disposed=true
    this.reset()
    for(const {done} of this.pending)done()
    this.pending.length=0
    this.jobs.clear()
    for(const entry of this.loaded.values()) {
      for(const rig of entry.pool)release(rig)
      for(const surface of entry.materials.values())surface.material.dispose()
      disposeRig(entry.gltf)
      entry.warming=null
    }
    this.loaded.clear()
  }
}
