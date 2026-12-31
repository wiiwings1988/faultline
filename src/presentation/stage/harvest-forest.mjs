// Native Warcraft III layouts load local HD tree walls (PLACEHOLDER_WC3).
// Offline builds without that pack retain the previous PLACEHOLDER_SC2 fallback.
// StarCraft layouts plant authored alien xeno-flora (XT-01..XT-03) loaded on demand.
import * as T from 'three'
import {isBlighted} from '../../domain/shared.ts'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import classicTreeBytes from '../../../assets/placeholder-sc2/campaign/doodads/dood_tree.glb'
import {findTreeProfile,groveTint,indexTreePlacements,loadTreeKit,treePlacement,treePickScore} from './wc3-harvest-trees.mjs'

const axis = new T.Vector3(0, 1, 0)
const classicCell = p => Math.floor(p.y / 512) * 64 + Math.floor(p.x / 512)
const harvestCell = p => Math.floor(p.y / 768) * 64 + Math.floor(p.x / 768)
const xenoCell = p => Math.floor(p.y / 1024) * 32 + Math.floor(p.x / 1024)
const size = e => 19 + (e.id * 41 % 7)
const xenoSpeciesIndex = (e, count) =>
  (((e.id * 7) + (Math.floor(e.x / 64) * 3) + (Math.floor(e.y / 64) * 5)) % count + count) % count
const withered = new T.Color(.4,.29,.37)
const ordinary = new T.Color(1,1,1)
const working = new T.Color(.93,1.35,1.09)
const selected = new T.Color(1.88,1.68,.86)

function extractGroundedVariant(root) {
  const parts = []
  let minY = Infinity
  root.traverse(node => {
    if (!node.isMesh) return
    const geometry = node.geometry.clone()
    geometry.applyMatrix4(node.matrixWorld)
    geometry.computeBoundingBox()
    if (geometry.boundingBox) minY = Math.min(minY, geometry.boundingBox.min.y)
    parts.push({geometry, material: node.material})
  })
  if (Number.isFinite(minY) && minY !== 0) {
    for (const part of parts) {
      part.geometry.translate(0, -minY, 0)
      part.geometry.computeBoundingBox()
    }
  }
  return parts
}

export class HarvestForest {
  #scene
  #surface
  #classicVariants = []
  #treeKit = null
  #treeKinds = new Set()
  #skinKey = ''
  #loadedKey
  #fallbackJob = null
  #placements
  #placementIndex = new Map()
  #xenoVariants = []
  #classicJob = null
  #xenoJob = null
  #trees = new Map()
  #batches = new Map()
  #slots = new Map()
  #worked = new Set()
  #withered = new Set()
  #highlights = new Map()
  revision = 0
  loading = null
  #disposed = false

  constructor(scene, surfaceHeightAt) {
    this.#scene = scene
    this.#surface = surfaceHeightAt
  }

  #refreshLoading() {
    const jobs = [this.#classicJob, this.#xenoJob].filter(Boolean)
    this.loading = jobs.length ? Promise.all(jobs) : null
  }

  #ensureClassic() {
    if (this.#classicJob && this.#loadedKey===this.#skinKey) return
    this.#loadedKey=this.#skinKey
    const kinds=this.#treeKinds
    const job=(async()=>{
      let kit
      if (kinds.size) {
        try {
          const {treePack}=await import('./wc3-tree-pack.mjs')
          kit=await loadTreeKit(treePack,kinds)
        } catch(error) {
          console.error('原图林木资源未能装配，使用现有树模型',error)
        }
      }
      if (!kit || kit.profiles.size<kinds.size) await this.#ensureFallback()
      if (this.#disposed || this.#classicJob!==job) {
        kit?.dispose()
        return
      }
      const old=this.#treeKit
      this.#treeKit=kit
      this.#rebuild(true)
      old?.dispose()
    })()
    this.#classicJob=job
    job.catch(error=>console.error('可采集树木加载失败',error))
    this.#refreshLoading()
  }

  #ensureFallback() {
    this.#fallbackJob ??= (async()=>{
      const bytes=classicTreeBytes.buffer.slice(classicTreeBytes.byteOffset,classicTreeBytes.byteOffset+classicTreeBytes.byteLength)
      const gltf=await new GLTFLoader().parseAsync(bytes,'')
      gltf.scene.updateMatrixWorld(true)
      const parts=extractGroundedVariant(gltf.scene)
      if (parts.length) this.#classicVariants=[parts]
      if (this.#disposed) this.dispose()
    })()
    return this.#fallbackJob
  }

  #ensureXeno() {
    if (this.#xenoVariants.length || this.#xenoJob) return
    this.#xenoJob = (async () => {
      const {default: bytes} = await import('../models/packs/xeno-trees-glb.ts')
      const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : bytes.slice().buffer
      const gltf = await new GLTFLoader().parseAsync(ab, '')
      gltf.scene.updateMatrixWorld(true)
      const roots = gltf.scene.children.filter(child => child.children?.length || child.isMesh)
      const variants = (roots.length ? roots : [gltf.scene])
        .map(root => extractGroundedVariant(root))
        .filter(parts => parts.length > 0)
      if (variants.length) this.#xenoVariants = variants
      if (this.#disposed) this.dispose()
      else this.#rebuild()
    })().catch(error => console.error('异星可采集林木加载失败', error))
    this.#refreshLoading()
  }

  #partsFor(item) {
    const isXeno = item.resource?.treeStyle === 'xeno'
    if (isXeno) {
      if (!this.#xenoVariants.length) return null
      const idx = xenoSpeciesIndex(item, this.#xenoVariants.length)
      return {key: `xeno.${idx}.${xenoCell(item)}`, parts: this.#xenoVariants[idx]}
    }
    if (this.#treeKit) {
      const skin=findTreeProfile(item,this.#placementIndex,this.#treeKit.profiles)
      if (skin) {
        const pose=treePlacement(item,this.#placementIndex,skin.variants,skin)
        const state=this.#withered.has(item.id)?'blight':'normal'
        pose.tint=groveTint(item.x,item.y,state==='blight')
        return {key:`${pose.kindId}.${pose.variant}.${state}.${harvestCell(item)}`,parts:skin[state][pose.variant],pose}
      }
    }
    if (!this.#classicVariants.length) return null
    return {key: `classic.0.${classicCell(item)}`, parts: this.#classicVariants[0]}
  }

  #rebuild(force=false) {
    this.revision++
    const groups = new Map()
    for (const item of this.#trees.values()) {
      const spec = this.#partsFor(item)
      if (!spec) continue
      let group = groups.get(spec.key)
      if (!group) groups.set(spec.key, group = {parts: spec.parts, list: [],poses:[]})
      group.list.push(item)
      group.poses.push(spec.pose)
    }
    for (const [key, group] of this.#batches) {
      const nextGroup = groups.get(key)
      const list = nextGroup?.list
      if (!force && list && list.length === group.ids.length && list.every((e, i) => group.ids[i] === e.id)) {
        groups.delete(key)
        continue
      }
      for (const mesh of group.meshes) {
        mesh.removeFromParent()
        mesh.dispose()
      }
      for (const id of group.ids) {
        this.#slots.delete(id)
        this.#highlights.delete(id)
      }
      this.#batches.delete(key)
    }
    const pos = new T.Vector3(), q = new T.Quaternion(), scale = new T.Vector3(), matrix = new T.Matrix4()
    for (const [key, {parts, list,poses}] of groups) {
      const meshes = parts.map(({geometry, material}) => {
        const mesh = new T.InstancedMesh(geometry, material, list.length)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = 'resource.tree.' + key
        list.forEach((e, i) => {
          const pose=poses[i]
          pos.set(e.x, this.#surface(e.x,e.y) - (pose ? 0 : 1.2),e.y)
          q.setFromAxisAngle(axis,pose?.yaw ?? e.id*2.39996)
          if (pose) scale.set(pose.sx,pose.sy,pose.sz)
          else scale.setScalar(size(e))
          mesh.setMatrixAt(i, matrix.compose(pos, q, scale))
          mesh.setColorAt(i, pose?.tint ?? ordinary)
        })
        mesh.computeBoundingSphere()
        this.#scene.add(mesh)
        return mesh
      })
      this.#batches.set(key, {ids: list.map(e => e.id), meshes})
      list.forEach((e, index) => this.#slots.set(e.id,{meshes,index,pose:poses[index]}))
    }
  }

  sync(entities,blight,treePlacements) {
    let force=treePlacements!==this.#placements
    if (force) {
      this.#placements=treePlacements
      this.#placementIndex=indexTreePlacements(treePlacements)
      this.#treeKinds=new Set([...this.#placementIndex.values()].map(row=>row.kindId))
      this.#skinKey=[...this.#treeKinds].sort().join(',')
    }
    const previousBlight=this.#withered
    this.#withered=new Set()
    const next = new Map()
    this.#worked.clear()
    let changed = false
    let needClassic = false
    let needXeno = false
    for (const e of entities) {
      if (e.gathering && e.target != null) this.#worked.add(e.target)
      if (e.resource?.appearance !== 'tree' || e.hp <= 0) continue
      next.set(e.id, e)
      if (e.resource?.treeStyle === 'xeno') needXeno = true
      else needClassic = true
      const onBlight=!!blight && isBlighted(e,blight)
      if (onBlight) this.#withered.add(e.id)
      if (this.#treeKit && onBlight!==previousBlight.has(e.id)) changed=true
      const prev = this.#trees.get(e.id)
      if (prev && (prev.x!==e.x || prev.y!==e.y)) force=true
      if (!prev || prev.resource?.treeStyle !== e.resource?.treeStyle) changed = true
    }
    changed ||= this.#trees.size !== next.size
    this.#trees = next
    if (needClassic) this.#ensureClassic()
    if (needXeno) this.#ensureXeno()
    if ((changed || force) && (this.#treeKit || this.#classicVariants.length || this.#xenoVariants.length || !next.size)) {
      this.#rebuild(force)
    }
  }

  at(id) { return this.#trees.get(id) }

  highlight(selection, hoverId) {
    if (!this.#slots.size) return
    const marks = new Map()
    for(const id of this.#withered)if(this.#slots.has(id) && !this.#slots.get(id).pose)marks.set(id,withered)
    for (const id of this.#worked) if (this.#slots.has(id)) marks.set(id,working)
    for (const id of selection) if (this.#slots.has(id)) marks.set(id,selected)
    if (this.#slots.has(hoverId)) marks.set(hoverId,selected)
    const paint = (id, color) => {
      const slot = this.#slots.get(id)
      if (!slot) return
      for (const mesh of slot.meshes) {
        mesh.setColorAt(slot.index,color)
        mesh.instanceColor.needsUpdate = true
      }
    }
    for (const [id,color] of marks) if (color !== this.#highlights.get(id)) paint(id,color)
    for (const id of this.#highlights.keys()) if (!marks.has(id)) paint(id,this.#slots.get(id)?.pose?.tint ?? ordinary)
    this.#highlights = marks
  }

  pickWithScore(p, camera) {
    let chosen, best = Infinity
    const bounds = camera.bounds()
    for (const e of this.#trees.values()) {
      if (e.x < bounds.x - 64 || e.x > bounds.x + bounds.w + 64 ||
          e.y < bounds.y - 128 || e.y > bounds.y + bounds.h + 280) continue
      const pose=this.#slots.get(e.id)?.pose
      if (pose) {
        const score=treePickScore(p,camera,e,pose)
        if (score < 1 && score < best) {chosen=e;best=score}
        continue
      }
      const isXeno = e.resource?.treeStyle === 'xeno'
      const foot = camera.project(e.x, e.y, 1)
      const base = Math.hypot(p.x - foot.x, p.y - foot.y) / Math.max(6, (e.resource?.radius ?? 12) * .85 * camera.scale)
      if (base <= 1) {
        const rootScore = base - 1
        if (rootScore < best) {chosen = e; best = rootScore}
        continue
      }
      const s = size(e)
      const crest = camera.project(e.x, e.y, s * (isXeno ? 2.32 : 1.92))
      const crown = Math.hypot((p.x-crest.x)/Math.max(10,s*(isXeno ? 1.34 : 1.29)*camera.scale),
        (p.y-crest.y)/Math.max(10,s*(isXeno ? 1.52 : 1.23)*camera.scale))
      const trunk = Math.hypot(p.x-foot.x,Math.max(0,crest.y-p.y,p.y-foot.y))/Math.max(7,s*(isXeno ? .54 : .38)*camera.scale)
      const score = Math.min(crown,trunk)
      if (score < 1 && score < best) {chosen = e; best = score}
    }
    return chosen ? {entity: chosen, score: best} : undefined
  }

  pick(p, camera) {
    return this.pickWithScore(p, camera)?.entity
  }

  reset() {
    this.#placements=undefined
    this.#placementIndex.clear()
    this.#treeKinds=new Set()
    this.#skinKey=''
    this.#withered.clear()
    this.#trees.clear()
    this.#worked.clear()
    this.#highlights.clear()
    this.#rebuild()
  }

  dispose() {
    this.#disposed = true
    this.reset()
    this.#treeKit?.dispose()
    this.#treeKit=null
    const materials = new Set()
    const textures = new Set()
    for (const variants of [this.#classicVariants, this.#xenoVariants]) {
      for (const parts of variants) {
        for (const {geometry, material} of parts) {
          geometry.dispose()
          const mats = Array.isArray(material) ? material : [material]
          for (const mat of mats) {
            if (!mat) continue
            materials.add(mat)
            for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value)
          }
        }
      }
      variants.length = 0
    }
    for (const tex of textures) tex.dispose()
    for (const mat of materials) mat.dispose()
  }
}
