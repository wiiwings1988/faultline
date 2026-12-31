import * as T from 'three'
import {uniform} from 'three/tsl'
import {orderWaypointPacks} from '../order-waypoint-assets.ts'
import {orderWaypoints} from '../order-waypoints.ts'
import {safeCloneMaterial} from '../models/tsl-node-material.mjs'
import {loadWc3Pack,disposeRig} from '../models/wc3/load.mjs'
import {createWcFlag} from './wc3-rally.mjs'
import {loadWaypointArt} from './sc2-waypoint-art.mjs'
import {loadOrderLines} from './sc2-order-lines.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'

const waypointAlpha=uniform(1).onObjectUpdate(({object})=>object.waypointAlpha ?? 1)
function alphaAt(curve,t) {
  for (let i=2;i<curve.length;i+=2) {
    if (t<=curve[i]) return T.MathUtils.lerp(curve[i-1],curve[i+1],(t-curve[i-2])/(curve[i]-curve[i-2]))
  }
  return 1
}

// WaypointIndicator uses its own smaller MDX, not a scaled RallyIndicatorDst.
// Keep the human flag's brief material fade independent of every other flag.
function flagArt(gltf,factory) {
  const curve=gltf.scene.userData.wcWaypointBirthAlpha
  const fades=new Map(),textures=new Set()
  function fadeFor(base) {
    if (!fades.has(base)) {
      const mat=safeCloneMaterial(base)
      mat.opacityNode=waypointAlpha
      mat.transparent=true
      mat.depthWrite=false
      mat.alphaTest=0
      fades.set(base,mat)
    }
    return fades.get(base)
  }
  return {
    textures,
    create() {
      const flag=createWcFlag(gltf,factory)
      const pieces=flag.meshes.map(mesh=>{
        const base=mesh.material
        for (const value of Object.values(base)) if (value?.isTexture) textures.add(value)
        return {mesh,base,fade:curve && fadeFor(base)}
      })
      return {root:flag.root,dispose:flag.dispose,show(pt,age,heightAt) {
        flag.showWaypoint(pt,age,heightAt)
        if (curve) {
          const alpha=alphaAt(curve,age)
          for (const {mesh,base,fade} of pieces) {
            mesh.waypointAlpha=alpha
            mesh.material=alpha<1 ? fade : base
          }
        }
      }}
    },
    dispose() {
      for (const mat of fades.values()) mat.dispose()
      disposeRig(gltf)
    },
  }
}

function makePool(art,lines) {
  const free=new Map(),active=new Map()
  const kinds=lines ? ['move','attack','patrol'] : ['flag']
  for (const type of kinds) {
    const list=[]
    free.set(type,list)
    for (let i=0;i<(lines?2:4);i++) list.push(art.create(type))
  }
  function retire(key,slot) {
    slot.marker.root.removeFromParent()
    free.get(slot.type).push(slot.marker)
    active.delete(key)
  }
  return {
    art,lines,free,active,retire,
    reset() {
      for (const [key,slot] of active) retire(key,slot)
      for (const mesh of lines?.meshes ?? []) mesh.removeFromParent()
    },
    dispose() {
      this.reset()
      for (const list of free.values()) for (const marker of list) marker.dispose()
      lines?.dispose()
      art.dispose()
    },
  }
}

// Load only the viewer's interface skin. No speculative orders, hidden
// targets or navmesh vertices are used to populate this layer.
export class OrderQueueGuide {
  pools=new Map()
  jobs=new Map()
  poses=new Map()
  disposed=false
  serial=0
  constructor(scene,loader,factory) {
    this.scene=scene
    this.loader=loader
    this.factory=factory
  }

  prepare(race) {
    const pack=orderWaypointPacks[race]
    if (!pack || !this.loader?.loadModule || this.disposed) return
    if (this.jobs.has(race)) return this.jobs.get(race)
    const job=this.load(pack,race).catch(error=>{
      this.jobs.delete(race)
      console.warn('队列路点加载失败，保留即时指令反馈',race,error)
    })
    this.jobs.set(race,job)
    return job
  }

  async load(pack,race) {
    let art,lines
    if (race.startsWith('wc_')) {
      const gltf=await loadWc3Pack(this.loader,pack)
      if (this.disposed || !this.factory || this.factory.disposed) {disposeRig(gltf);return}
      art=flagArt(gltf,this.factory)
    } else {
      const {default:data}=await this.loader.loadModule(pack)
      if (this.disposed) return
      const results=await Promise.allSettled([loadWaypointArt(data),loadOrderLines(data.route)])
      const failure=results.find(r=>r.status==='rejected')
      if (failure) {
        for (const r of results) if (r.status==='fulfilled') r.value.dispose()
        throw failure.reason
      }
      ;[art,lines]=results.map(r=>r.value)
    }
    if (this.disposed) {lines?.dispose();art.dispose();return}
    this.pools.set(race,makePool(art,lines))
  }

  async prewarm(renderer,camera,scene,target,race) {
    await this.prepare(race)
    const pool=this.pools.get(race)
    if (!pool || pool.warmed || this.disposed) return
    const holder=new T.Group()
    for (const tex of pool.art.textures) safeInitTexture(renderer,tex)
    if (pool.lines) {
      safeInitTexture(renderer,pool.lines.map)
      // Exercise the actual indexed geometry and vertex-colour layout
      // privately before the first order, including the moving head.
      const a={x:0,y:0,follow:1},b={x:64,y:0,style:'move'},c={x:64,y:64,style:'attack'}
      pool.lines.draw([{from:a,to:b},{from:b,to:c}],new Map(),0,null)
      for (const mesh of pool.lines.meshes) holder.add(mesh.clone(false))
    }
    for (const list of pool.free.values()) {
      const item=list[0]
      if (!item) continue
      for (const t of (pool.lines ? [.2] : [.05,.3,6.3])) {
        item.show({x:0,y:0},t,null)
        item.root.traverse(node=>{
          if (!node.isMesh) return
          const sample=node.clone(false)
          sample.visible=true
          sample.frustumCulled=false
          holder.add(sample)
        })
      }
    }
    try {
      await safeCompile(renderer,holder,camera,scene,target)
      pool.warmed=true
    } finally {holder.clear()}
  }

  reset() {
    this.current?.reset()
    this.current=undefined
    this.poses.clear()
  }

  draw(view,poses,time,heightAt,race) {
    const enabled=view.showOrderQueue && !view.modal && view.selection.length && view.scenario==='sc2' &&
      !view.frame.campaign?.missionId?.startsWith('wc3_ugc:')
    const plan=enabled && orderWaypoints(view.frame,view.selection)
    if (!plan || !plan.points.length) {if (this.current) this.reset();return}
    const pool=this.pools.get(race)
    if (this.current!==pool) this.reset()
    if (!pool) {this.prepare(race);return}
    this.current=pool
    const serial=++this.serial
    if (pool.lines || plan.points.some(p=>p.follow!=null)) {
      for (const e of poses) this.poses.set(e.id,e)
    }
    if (pool.lines) {
      for (const mesh of pool.lines.meshes) if (!mesh.parent) this.scene.add(mesh)
      pool.lines.draw(plan.links,this.poses,time,heightAt)
    }
    const box=view.view
    for (const point of plan.points) {
      const p=this.poses.get(point.follow) ?? point
      if (box && (p.x<box.x-100 || p.y<box.y-100 || p.x>box.x+box.w+100 || p.y>box.y+box.h+180)) continue
      const type=pool.lines ? point.style : 'flag'
      let slot=pool.active.get(point.key)
      if (slot && slot.type!==type) {pool.retire(point.key,slot);slot=null}
      if (!slot) {
        const marker=pool.free.get(type).pop() ?? pool.art.create(type)
        slot={type,marker,start:time}
        pool.active.set(point.key,slot)
        this.scene.add(marker.root)
      }
      slot.serial=serial
      if (time<slot.start) slot.start=time
      slot.marker.show(p,time-slot.start,heightAt)
    }
    for (const [key,slot] of pool.active) if (slot.serial!==serial) pool.retire(key,slot)
    this.poses.clear()
  }

  dispose() {
    this.disposed=true
    this.reset()
    for (const pool of this.pools.values()) pool.dispose()
    this.pools.clear()
    this.jobs.clear()
  }
}
