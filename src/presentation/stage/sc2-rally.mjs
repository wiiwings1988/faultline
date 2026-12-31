// PLACEHOLDER_SC2. Play the local CommandUIHarnessRally Stand models on
// the battlefield clock. No camera, emitter timers or gameplay events here.
import * as T from 'three'
import {isSc2Kind,sc2RaceForKind,SC2_SCALE} from '../../units/sc2-terran.ts'
import {sc2RallyPacks} from '../sc2/rally-assets.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'
import {rallyPath} from './sc2-rally-path.mjs'

function curve(data,Track=T.NumberKeyframeTrack) {
  if (data.times.length===1) {
    const value=data.values[0]
    return ()=>value
  }
  const track=new Track('Stand',data.times,data.values.flat())
  const interpolant=track.createInterpolant()
  return Track===T.NumberKeyframeTrack ? ms=>interpolant.evaluate(ms)[0] : ms=>interpolant.evaluate(ms)
}

async function loadMap(url) {
  const image=new Image()
  image.src=url
  await image.decode()
  const map=new T.Texture(image)
  map.colorSpace=T.SRGBColorSpace
  map.flipY=false
  map.needsUpdate=true
  return map
}

async function loadLayer(layer) {
  const map=await loadMap(layer.url)
  return {map,gain:curve(layer.gain),brightness:curve(layer.brightness),source:layer}
}

// Each Zerg triangle has one full-weight joint. Its vertices were transformed
// by the inverse rest matrix at export. The four original joints are roots.
function joint(part) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(part.vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(part.uv,2))
  geometry.setIndex(part.indices)
  const location=curve(part.location,T.VectorKeyframeTrack)
  const rotation=curve(part.rotation,T.QuaternionKeyframeTrack)
  const scale=curve(part.scale,T.VectorKeyframeTrack)
  return {geometry,layer:part.layer,name:part.name,sample(mesh,ms) {
    mesh.position.fromArray(location(ms))
    mesh.quaternion.fromArray(rotation(ms))
    mesh.scale.fromArray(scale(ms))
    return 1
  }}
}

function triple(values,middle,f) {
  return f<middle ? T.MathUtils.lerp(values[0],values[1],f/middle) :
    T.MathUtils.lerp(values[1],values[2],(f-middle)/(1-middle))
}

// Terran and Protoss contain only a Star2Part emitter. At most two pulses
// overlap in the supplied files. Evaluate their ages analytically so a slow
// frame cannot drop a pulse and a pause cannot accumulate new ones.
export function pulseAt(p,seconds,i) {
  const period=1/p.rate
  const age=(seconds%period)+i*period
  if (age>=p.life) return
  const f=age/p.life
  return {age,size:triple(p.sizes,p.sizeMiddle,f),alpha:triple(p.alpha,p.alphaMiddle,f)}
}

function pulses(p) {
  const count=Math.min(p.limit,Math.ceil(p.rate*p.life))
  return Array.from({length:count},(_,i)=>{
    const geometry=new T.PlaneGeometry(2,2,8,8).rotateX(-Math.PI/2)
    return {geometry,layer:p.layer,name:'Star2Part01',sample(mesh,ms,seconds) {
      const pulse=pulseAt(p,seconds,i)
      if (!pulse) return 0
      mesh.position.fromArray(p.location)
      mesh.position.y+=pulse.age*p.speed
      mesh.scale.setScalar(pulse.size)
      return pulse.alpha
    }}
  })
}

function createMarker(channels,layers) {
  const root=new T.Group()
  root.scale.setScalar(SC2_SCALE)
  const point=new T.Vector3()
  const pieces=channels.map(channel=>{
    const layer=layers[channel.layer]
    const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
      map:layer.map,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
      blending:layer.source.blend===2 || layer.source.blend===3 ? T.AdditiveBlending : T.NormalBlending,
    }),6.8)
    material.forceSinglePass=true
    const geometry=channel.geometry.clone()
    const original=channel.geometry.attributes.position
    const position=geometry.attributes.position.setUsage(T.DynamicDrawUsage)
    const mesh=new T.Mesh(geometry,material)
    mesh.name='SC2 rally '+channel.name
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    mesh.renderOrder=6+layer.source.priority*.01
    root.add(mesh)
    return {mesh,channel,layer,original,position,conformed:false}
  })
  return {root,show(pt,seconds,duration,heightAt) {
    const ms=(seconds*1000)%duration
    const ground=heightAt?.(pt.x,pt.y) ?? 0
    root.position.set(pt.x,ground,pt.y)
    for (const item of pieces) {
      const {mesh,layer,channel,original,position}=item
      const alpha=channel.sample(mesh,ms,seconds)
      const gain=layer.source.emission*layer.gain(ms)*layer.brightness(ms)
      mesh.visible=alpha>0 && gain>0
      if (!mesh.visible) continue
      mesh.material.opacity=alpha
      mesh.material.color.setScalar(gain)
      if (heightAt && mesh.scale.y>0) {
        // Only the ground cards conform. Preserve the animated height and
        // tilt of the Zerg pillar above its original point of attachment.
        if (channel.name==='Cylinder01') continue
        mesh.updateMatrix()
        for (let i=0;i<position.count;i++) {
          point.fromBufferAttribute(original,i).applyMatrix4(mesh.matrix)
          const y=heightAt(pt.x+point.x*SC2_SCALE,pt.y+point.z*SC2_SCALE)
          position.setY(i,original.getY(i)+(y-ground)/(SC2_SCALE*mesh.scale.y))
        }
        position.needsUpdate=true
        item.conformed=true
      } else if (item.conformed) {
        position.copyArray(original.array)
        position.needsUpdate=true
        item.conformed=false
      }
    }
  },dispose(){
    root.removeFromParent()
    for (const {mesh} of pieces) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }}
}

export class Sc2RallyPoints {
  jobs=new Map()
  pools=new Map()
  disposed=false
  constructor(scene,loader) {
    this.scene=scene
    this.loader=loader
  }

  prepare(race) {
    const pack=sc2RallyPacks[race]
    if (!pack || !this.loader?.loadModule || this.disposed) return
    if (this.jobs.has(race)) return this.jobs.get(race)
    const job=this.loader.loadModule(pack).then(async ({default:data})=>{
      if (this.disposed) return
      const [layers,pathMap]=await Promise.all([
        Promise.all(data.layers.map(loadLayer)),
        data.route && loadMap(data.route.url).catch(error=>console.warn('集结路线加载失败，保留集结点',error)),
      ])
      if (this.disposed) {for (const l of layers) l.map.dispose();pathMap?.dispose();return}
      const channels=data.emitter ? pulses(data.emitter) : data.parts.map(joint)
      const pool={layers,channels,duration:data.duration,markers:[],used:0,warmed:false,
        pathMap,route:data.route,paths:[],pathCount:0}
      if (pathMap) {
        pathMap.wrapT=T.RepeatWrapping
        pathMap.anisotropy=4
        pool.paths.push(rallyPath(pathMap,data.route))
      }
      this.pools.set(race,pool)
      this.add(pool)
    }).catch(error=>{
      console.warn('星际集结点载入失败，保留地面标记',race,error)
    })
    this.jobs.set(race,job)
    return job
  }

  add(pool) {
    const marker=createMarker(pool.channels,pool.layers)
    pool.markers.push(marker)
    return marker
  }

  async prewarm(renderer,camera,scene,target,race) {
    await this.prepare(race)
    const pool=this.pools.get(race)
    if (!pool || pool.warmed || this.disposed) return
    const marker=pool.markers[0]
    if (marker.root.parent) return
    marker.show({x:0,y:0},.1,pool.duration)
    for (const layer of pool.layers) safeInitTexture(renderer,layer.map)
    // Compile all channels, even those that are dark at the start of Stand.
    for (const mesh of marker.root.children) mesh.visible=true
    const holder=new T.Group()
    for (const mesh of marker.root.children) holder.add(mesh.clone(false))
    if (pool.pathMap) {
      safeInitTexture(renderer,pool.pathMap)
      holder.add(pool.paths[0].mesh.clone(false))
    }
    try {await safeCompile(renderer,holder,camera,scene,target)}
    finally {holder.clear()}
    pool.warmed=true
  }

  begin() {
    for (const pool of this.pools.values()) pool.used=pool.pathCount=0
  }

  place(e,race,time,heightAt) {
    if (e.ugcModel || !isSc2Kind(e.kind) || e.kind.startsWith('wc3_')) return false
    // ActorData chooses the marker by player race, not production building.
    if (!sc2RallyPacks[race]) race=sc2RaceForKind(e.kind)
    const pool=this.pools.get(race)
    if (!pool) {this.prepare(race);return false}
    const pt=e.rally
    // A squad of producers can share the marker, but each has its own route.
    if (pool.pathMap) {
      const slot=pool.pathCount++
      // tutorial_zerg.ogv at 00:59 shows two chevron pairs passing per
      // second, one complete WayPointLine tile. V increases toward the
      // marker, so scroll the lookup backwards once per shared texture,
      // even when every path can reuse its cached terrain geometry.
      if (slot===0) pool.pathMap.offset.y=-(time%1)
      const path=pool.paths[slot] ??= rallyPath(pool.pathMap,pool.route)
      path.fit(e,time,heightAt)
      if (!path.mesh.parent) this.scene.add(path.mesh)
    }
    for (let i=0;i<pool.used;i++) {
      const position=pool.markers[i].root.position
      if (position.x===pt.x && position.z===pt.y) return true
    }
    const marker=pool.markers[pool.used++] ?? this.add(pool)
    const root=marker.root
    if (!root.parent || root.position.x!==pt.x || root.position.z!==pt.y || time<marker.start) marker.start=time
    if (!root.parent) this.scene.add(root)
    marker.show(pt,time-marker.start,pool.duration,heightAt)
    return true
  }

  end() {
    for (const pool of this.pools.values()) {
      for (let i=pool.used;i<pool.markers.length;i++) pool.markers[i].root.removeFromParent()
      for (let i=pool.pathCount;i<pool.paths.length;i++) pool.paths[i].mesh.removeFromParent()
    }
  }

  dispose() {
    this.disposed=true
    for (const pool of this.pools.values()) {
      for (const marker of pool.markers) marker.dispose()
      for (const path of pool.paths) path.dispose()
      pool.pathMap?.dispose()
      for (const channel of pool.channels) channel.geometry.dispose()
      for (const layer of pool.layers) layer.map.dispose()
    }
    this.pools.clear()
    this.jobs.clear()
  }
}
