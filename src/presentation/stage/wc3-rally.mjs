// PLACEHOLDER_WC3. RallyIndicatorDst uses a skinned flag, separate from
// the temporary command confirmation and the generic SC ground reticle.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {normalizeSkinnedRigs} from '../models/sc2/index.mjs'
import {wc3RallyPacks} from '../models/wc3/assets.ts'
import {loadWc3Pack,disposeRig} from '../models/wc3/load.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'

export function createWcFlag(gltf,factory) {
  const root=clone(gltf.scene)
  normalizeSkinnedRigs(root)
  const meshes=[],skeletons=new Set()
  root.traverse(mesh=>{
    if (!mesh.isMesh) return
    // The viewer's own rally flags and waypoint flags share the field tint.
    mesh.material=factory.material(mesh.material,0,false,'',true)
    mesh.castShadow=false
    mesh.receiveShadow=true
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    meshes.push(mesh)
    if (mesh.skeleton) skeletons.add(mesh.skeleton)
  })
  const mixer=new T.AnimationMixer(root)
  const action=name=>mixer.clipAction(gltf.animations.find(c=>name.test(c.name)))
  const birth=action(/^birth\b/i).setLoop(T.LoopOnce,1)
  const stand=action(/^stand\b/i)
  const duration=birth.getClip().duration
  let active,raisedAt=-Infinity
  function sample(time,age=time-raisedAt) {
    const clip=age>=0 && age<duration ? birth : stand
    if (active!==clip) {
      active?.stop()
      active=clip.reset().play()
    }
    clip.time=clip===birth ? age :
      (Number.isFinite(age) ? Math.max(0,age-duration) : time)%clip.getClip().duration
    mixer.update(0)
    for (const mesh of meshes) mesh.visible=mesh.scale.x>.001
  }
  sample(0)
  return {root,meshes,
    // A queued target can move. Its motion must not restart the Birth clip.
    showWaypoint(pt,age,heightAt) {
      root.position.set(pt.x,heightAt?.(pt.x,pt.y) ?? 0,pt.y)
      sample(age,age)
    },
    show(pt,time,heightAt,raise) {
      if (raise) raisedAt=time
      else if (!root.visible || root.position.x!==pt.x || root.position.z!==pt.y || time<raisedAt) raisedAt=-Infinity
      root.position.set(pt.x,heightAt?.(pt.x,pt.y) ?? 0,pt.y)
      root.visible=true
      sample(time)
    },
    dispose() {
      root.removeFromParent()
      mixer.stopAllAction()
      mixer.uncacheRoot(root)
      for (const skeleton of skeletons) skeleton.dispose()
    }}
}

export class WcRallyFlags {
  pools=new Map()
  jobs=new Map()
  disposed=false
  constructor(scene,loader,factory) {
    this.scene=scene
    this.loader=loader
    this.factory=factory
  }

  prepare(race) {
    const pack=wc3RallyPacks[race]
    if (!pack || !this.loader?.loadModule || !this.factory || this.disposed) return
    if (this.jobs.has(race)) return this.jobs.get(race)
    const job=loadWc3Pack(this.loader,pack).then(gltf=>{
      if (this.disposed || this.factory.disposed) {disposeRig(gltf);return}
      try {
        const first=createWcFlag(gltf,this.factory)
        first.root.visible=false
        this.pools.set(race,{gltf,flags:[first],used:0})
      } catch (error) {
        disposeRig(gltf)
        throw error
      }
    }).catch(error=>console.warn('本地集结旗载入失败，保留地面标记',race,error))
    this.jobs.set(race,job)
    return job
  }

  async prewarm(renderer,camera,scene,target,race) {
    await this.prepare(race)
    const pool=this.pools.get(race)
    if (!pool || pool.warm || this.disposed) return
    const holder=new T.Group()
    for (const mesh of pool.flags[0].meshes) {
      for (const tex of Object.values(mesh.material)) if (tex?.isTexture) safeInitTexture(renderer,tex)
      const proxy=mesh.clone(false)
      proxy.visible=true
      holder.add(proxy)
    }
    try {
      await safeCompile(renderer,holder,camera,scene,target)
      pool.warm=true
    } finally {holder.clear()}
  }

  begin() {
    for (const pool of this.pools.values()) pool.used=0
  }

  place(e,time,heightAt,playing) {
    const race=!e.ugcModel && WC3_UNIT_SPECS[e.kind]?.race
    if (!race) return false
    const pool=this.pools.get(race)
    if (!pool) {this.prepare(race);return false}
    const pt=e.rally
    for (let i=0;i<pool.used;i++) {
      const p=pool.flags[i].root.position
      if (p.x===pt.x && p.z===pt.y) return true
    }
    const slot=pool.flags[pool.used++] ?? this.add(pool)
    const p=slot.root.position
    // Selecting a building shows its existing flag immediately. Only moving
    // the destination of a selected building replays the raising sequence.
    const raise=playing && slot.root.visible && slot.owner===e.id && (p.x!==pt.x || p.z!==pt.y)
    if (!slot.root.parent) this.scene.add(slot.root)
    slot.show(pt,time,heightAt,raise)
    slot.owner=e.id
    return true
  }

  add(pool) {
    const next=createWcFlag(pool.gltf,this.factory)
    pool.flags.push(next)
    return next
  }

  end() {
    for (const pool of this.pools.values()) for (let i=pool.used;i<pool.flags.length;i++) {
      const root=pool.flags[i].root
      if (root.visible) {
        root.visible=false
        root.removeFromParent()
      }
    }
  }

  dispose() {
    this.disposed=true
    for (const {flags,gltf} of this.pools.values()) {
      for (const item of flags) item.dispose()
      disposeRig(gltf)
    }
    this.jobs.clear()
    this.pools.clear()
  }
}
