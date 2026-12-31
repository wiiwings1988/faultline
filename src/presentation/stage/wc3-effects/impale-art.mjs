// PLACEHOLDER_WC3. The AUim and BUim meshes have disjoint, rigidly bound
// triangles. One instanced draw per original joint carries every live cast.
import * as T from 'three'
import {wc3ImpalePack} from '../../models/wc3/assets.ts'
import {ImpaleParticles} from './impale-particles.mjs'
const axis=new T.Vector3()

const up=new T.Vector3(0,1,0), unitScale=new T.Vector3(1,1,1)
const slots={miss:80,hit:160}

async function decode(url) {
  const image=new Image()
  image.src=url
  await image.decode()
  return image
}

function track(rows,Type) {
  return new Type('Birth',rows.map(r=>r[0]),rows.flatMap(r=>r.slice(1))).createInterpolant()
}

function part(group,raw,material,capacity) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(raw.vertices,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(raw.normal,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(raw.uv,2))
  geometry.setIndex(raw.indices)
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.name=raw.name
  mesh.raycast=()=>{}
  mesh.frustumCulled=false
  mesh.receiveShadow=mesh.castShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count=0
  mesh.visible=false
  group.add(mesh)
  return {
    mesh,pivot:new T.Vector3().fromArray(raw.pivot),
    position:track(raw.position,T.VectorKeyframeTrack),
    rotation:track(raw.rotation,T.QuaternionKeyframeTrack),
  }
}

function rig(group,raw,images,kind,textures) {
  const texture={}
  for(const [name,image] of Object.entries(images)){
    const map=new T.Texture(image)
    if(name==='diffuse'||name==='emissive')map.colorSpace=T.SRGBColorSpace
    map.flipY=false
    map.needsUpdate=true
    texture[name]=map
    textures.push(map)
  }
  const material=new T.MeshStandardMaterial({
    map:texture.diffuse,normalMap:texture.normal,aoMap:texture.orm,
    metalness:1,roughness:1,metalnessMap:texture.orm,roughnessMap:texture.orm,
    emissiveMap:texture.emissive ?? null,emissive:texture.emissive?0xffffff:0,
    alphaTest:raw.material.filter===1?.5:0,
  })
  const joints=raw.joints.map(j=>part(group,j,material,slots[kind]))
  return {material,joints,emitter:raw.emitter,duration:raw.duration,
    dispose(){
      material.dispose()
      for(const {mesh} of joints) {
        mesh.dispose()
        mesh.geometry.dispose()
      }
    },
  }
}

async function imagesFor(raw) {
  const result={}
  await Promise.all(Object.entries(raw.material.textures).map(async ([k,url])=>{
    result[k]=await decode(url)
  }))
  return result
}

function overlaps(a,b) {
  // One footprint of ImpaleMissTarget is about 46 by 44 world units.
  // Keep other directions, later casts, and hits outside that footprint.
  return Math.abs(a.born-b.born)<=.12 && Math.cos(a.yaw-b.yaw)>.97 &&
    (a.x-b.x)**2+(a.z-b.z)**2<=23**2
}

export class ImpaleArt {
  ready=false
  disposed=false
  root=new T.Group()
  textures=[]
  rigs=[]
  active=[]
  pool=[]
  position=new T.Vector3()
  rotation=new T.Quaternion()
  matrix=new T.Matrix4()

  constructor(scene,loader) {
    this.scene=scene
    this.loader=loader
    this.root.name='AUim · ImpaleMissTarget / ImpaleHitTarget'
    this.root.visible=false
  }

  prepare() {
    if(this.disposed || this.failed || !wc3ImpalePack || !this.loader?.loadModule)return Promise.resolve(false)
    return this.job ??= this.load().catch(error=>{
      this.failed=true
      this.reset()
      this.release()
      console.warn('穿刺效果载入失败',error)
      return false
    })
  }

  async load() {
    const {default:data}=await this.loader.loadModule(wc3ImpalePack)
    if(this.disposed)return false
    const [miss,hit,fx]=await Promise.all([imagesFor(data.miss),imagesFor(data.hit),decode(data.particles.url)])
    if(this.disposed)return false
    this.rigs.push(this.missRig=rig(this.root,data.miss,miss,'miss',this.textures))
    this.rigs.push(this.hitRig=rig(this.root,data.hit,hit,'hit',this.textures))
    this.rider=track(data.hit.lift,T.NumberKeyframeTrack)
    this.particles=new ImpaleParticles(this.root,fx,data.particles.pages)
    this.textures.push(this.particles.map)
    this.ready=true
    return true
  }

  lift(age) {
    return this.ready && age>=0 && age<this.hitRig.duration ? this.rider.evaluate(age)[0] : 0
  }

  async warmup(holder,uploadTexture) {
    if(!await this.prepare() || this.disposed)return
    for(const map of this.textures)uploadTexture?.(map)
    this.start()
    for(const rig of this.rigs) {
      this.sample(rig,{x:0,z:0,ground:0,heights:[],yaw:0,heading:new T.Quaternion()},.4)
    }
    this.finish()
    this.warming=holder
    holder.add(this.root)
    // Compile and upload the actual reusable geometry. No prototype clones
    // or graph changes when the first real victim is added to the queue.
    return ()=>{
      this.warming=undefined
      if(this.root.parent!==holder)return
      this.root.removeFromParent()
      this.root.visible=false
      this.changed=true
    }
  }

  miss(x,z,yaw,born,heightAt) {this.enqueue('miss',x,z,yaw,born,heightAt)}
  hit(x,z,yaw,born,heightAt) {this.enqueue('hit',x,z,yaw,born,heightAt)}

  enqueue(kind,x,z,yaw,born,heightAt) {
    if(this.disposed || this.failed || !wc3ImpalePack || !this.loader?.loadModule)return
    if(!this.job)this.prepare()
    if(this.active.length>=slots.miss+slots.hit) {
      const stale=this.active.findIndex(e=>e.suppressed || born-e.born>=1.4)
      if(stale<0)return
      this.pool.push(this.active.splice(stale,1)[0])
    }
    const event=this.pool.pop() ?? {heading:new T.Quaternion(),heights:[]}
    event.kind=kind
    event.x=x
    event.z=z
    event.yaw=yaw
    event.born=born
    // If the visible impact reaches us first, do not reintroduce the
    // smaller cluster on the same spot when its cast record follows.
    for(const other of this.active){
      if(other.kind===kind || !overlaps(event,other))continue
      if(kind==='miss'){this.pool.push(event);return}
      other.suppressed=true
    }
    event.suppressed=false
    event.heightAt=heightAt
    event.ground=heightAt?.(x,z) ?? 0
    event.heights.length=0
    event.heading.setFromAxisAngle(up,Math.PI*.5-yaw)
    this.active.push(event)
    this.changed=true
  }

  start(){
    for(const rig of this.rigs) {
      rig.count=0
      for(const joint of rig.joints)joint.mesh.count=0
    }
    this.particles.begin()
  }

  sample(rig,event,t) {
    const {position,rotation,matrix}=this
    const index=rig.count++
    for(let i=0;i<rig.joints.length;i++){
      const joint=rig.joints[i]
      // Set each root pivot on its own terrain sample. Preserve native
      // negative bind heights so the ground occludes both entry and exit.
      if(event.heights[i]===undefined){
        position.copy(joint.pivot).applyQuaternion(event.heading)
        event.heights[i]=event.heightAt?.(event.x+position.x,event.z+position.z) ?? event.ground
      }
      position.fromArray(joint.position.evaluate(t)).add(joint.pivot).applyQuaternion(event.heading)
      position.x+=event.x
      position.y+=event.heights[i]
      position.z+=event.z
      rotation.fromArray(joint.rotation.evaluate(t)).premultiply(event.heading)
      joint.mesh.setMatrixAt(index,matrix.compose(position,rotation,unitScale))
      joint.mesh.count=index+1
    }
    const key=rig===this.hitRig?'impalehittarget':'impalemisstarget'
    if(!this.pkb?.render(key,position.set(event.x,event.ground,event.z),axis.set(0,0,1).applyQuaternion(event.heading),
        t,rig.duration,1,event.born+'@'+event.x+','+event.z)){
      this.particles.emit(event,rig.emitter,t,rig===this.hitRig)
    }
  }

  finish(){
    for(const rig of this.rigs)for(const {mesh} of rig.joints){
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
      mesh.instanceMatrix.needsUpdate=true
    }
    this.particles.end()
    this.root.visible=this.rigs.some(rig=>rig.count>0)
  }

  draw(time,bounds) {
    if(!this.ready || this.disposed)return
    if(this.warming && this.root.parent===this.warming)return
    if(!this.active.length && !this.root.visible)return
    if(this.root.parent!==this.scene)this.scene.add(this.root)
    if(!this.pkb?.enabled && !this.changed && this.time===time && bounds?.x===this.x && bounds?.y===this.z &&
       bounds?.w===this.w && bounds?.h===this.h)return
    this.time=time
    this.x=bounds?.x
    this.z=bounds?.y
    this.w=bounds?.w
    this.h=bounds?.h
    this.changed=false
    this.start()
    let kept=0
    for(const event of this.active){
      const rig=event.kind==='hit'?this.hitRig:this.missRig
      const age=time-event.born
      if(event.suppressed || age>=rig.duration) {
        event.heightAt=undefined
        this.pool.push(event)
        continue
      }
      this.active[kept++]=event
      if(age<0 || rig.count>=slots[event.kind])continue
      if(bounds && (event.x<bounds.x-64 || event.x>bounds.x+bounds.w+64 ||
        event.z<bounds.y-64 || event.z>bounds.y+bounds.h+200))continue
      this.sample(rig,event,age)
    }
    this.active.length=kept
    this.finish()
  }

  reset(){
    this.active.length=0
    this.pool.length=0
    this.root.visible=false
    this.changed=true
  }

  release(){
    this.ready=false
    this.warming=undefined
    this.root.removeFromParent()
    this.root.clear()
    this.particles?.dispose()
    this.particles=undefined
    for(const rig of this.rigs)rig.dispose()
    for(const tex of this.textures)tex.dispose()
    this.rigs.length=this.textures.length=0
    this.missRig=this.hitRig=this.rider=undefined
  }

  dispose(){
    this.disposed=true
    this.reset()
    this.release()
  }
}
