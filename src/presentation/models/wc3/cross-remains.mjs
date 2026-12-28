// PLACEHOLDER_SC2. Standard deaths keep their own timeline. If the rules
// still expose an interactable corpse afterwards, sample a settled pose once
// per model and share its static geometry until the end of the match.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import {D, HZ} from '../../../domain/shared.ts'
import {sc2DataActorForKind} from '../../../units/sc2-gamedata.generated.ts'
import {SC2_SCALE, SC2_TERRAN_STATS, isSc2Kind} from '../../../units/sc2-terran.ts'
import {isWc3Kind} from '../../../units/wc3-catalog.ts'

const sampleTime = {
  marine_death:3.1, marauder_death:3.5, ghost_death:2.8, firebat_death:1.8, reaper_death:.2,
  zergling_death:5, baneling_ex1_death:.18, queen_death:4.1, hydralisk_death:4.2,
  ravager_death:.2, ultralisk_death_alt:3.2, roach_death:4.6, drone_death:3.5,
  zealot_death:.4, dark_templar_death:.44, high_templar_death:.32, adept_death:.32,
}
const restingRotations = {
  zealot_death:[-Math.PI/2,-Math.PI/2,0], dark_templar_death:[-Math.PI/2,0,0],
  high_templar_death:[0,.32,-Math.PI/2], adept_death:[-Math.PI/2,0,0],
}

export function remainsKey(kind) {
  if (!isSc2Kind(kind) || isWc3Kind(kind)) return
  if (kind==='sc2_ultralisk') return 'ultralisk_death_alt'
  return sc2DataActorForKind(kind)?.deaths?.Normal?.modelKey ?? SC2_TERRAN_STATS[kind].modelKey
}

export function freezeRemains(gltf,key,kind) {
  const clip = gltf.animations.find(c=>c.name==='Death') ?? gltf.animations.find(c=>/^Death /.test(c.name))
  if (!clip) return
  const rig = cloneRig(gltf.scene)
  const mixer = new T.AnimationMixer(rig)
  const at = Math.min(clip.duration*.98,sampleTime[key] ?? Math.min(3.4,clip.duration*.76))
  mixer.clipAction(clip).play()
  mixer.setTime(at)
  rig.updateMatrixWorld(true)
  const root = new T.Group()
  const bones = new Set()
  const point = new T.Vector3(), bounds = new T.Box3()
  const resting = restingRotations[key]
  const tilt = resting ? new T.Matrix4().makeRotationFromEuler(new T.Euler(...resting,'YXZ')) : null
  rig.traverse(node=>{
    if (!node.isMesh) return
    if (node.skeleton) bones.add(node.skeleton)
    const m=node.material
    if (!m?.map || m.transparent || m.userData?.sc2Additive) return
    const keys=m.userData?.sc2Dissolve?.seqs?.[clip.name]?.mid
    if (keys?.length && (keys.findLast(pair=>pair[0]<=at) ?? keys[0])[1]<0) return
    const geo=node.geometry.clone()
    geo.deleteAttribute('skinWeight')
    geo.deleteAttribute('skinIndex')
    const pos=geo.attributes.position
    for (let i=0;i<pos.count;i++) {
      node.getVertexPosition(i,point).applyMatrix4(node.matrixWorld)
      if (tilt) point.applyMatrix4(tilt)
      pos.setXYZ(i,point.x,point.y,point.z)
    }
    geo.computeBoundingSphere()
    if (!(geo.boundingSphere.radius>.01)) {geo.dispose();return}
    geo.computeBoundingBox()
    geo.computeVertexNormals()
    bounds.union(geo.boundingBox)
    const mat=new T.MeshStandardMaterial({map:m.map,color:0xb2a9a2,roughness:.95,side:m.side,alphaTest:m.alphaTest})
    const mesh=new T.Mesh(geo,mat)
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
  })
  mixer.stopAllAction()
  mixer.uncacheRoot(rig)
  for(const skeleton of bones)skeleton.dispose()
  if (!root.children.length) return
  const c=bounds.getCenter(point)
  const scale=Math.min(SC2_SCALE,D[kind].r*3.6/Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z))
  for (const mesh of root.children) mesh.position.set(-c.x,-bounds.min.y,-c.z)
  root.scale.setScalar(scale)
  return root
}

export class CrossRemains {
  actors = new Map()
  records = new Map()
  templates = new Map()
  jobs = new Map()

  constructor(scene,factory,height) {
    this.scene=scene
    this.factory=factory
    this.height=height
  }

  request(kind,key) {
    if (this.jobs.has(key) || this.templates.has(key)) return
    const jobs=this.jobs
    const work=this.factory.loadGltf(key).then(gltf=>{
      if (this.jobs!==jobs || !gltf) return
      this.templates.set(key,freezeRemains(gltf,key,kind))
      for (const record of this.records.values()) {
        if (remainsKey(record.kind)===key && !this.fallen?.has(record.id)) this.show(record,key)
      }
    }).catch(err=>console.error('遗骸模型加载失败',key,err))
    jobs.set(key,work)
  }

  sync(frame,fallen,discard) {
    if (!frame?.rules) return
    this.tick=frame.tick
    this.fallen=fallen
    this.records.clear()
    for (const record of frame.corpses ?? []) {
      const {kind,id,until,x,y}=record
      if (until<=frame.tick) continue
      const key=remainsKey(kind)
      if (!key) continue
      this.records.set(id,record)
      this.request(kind,key)
      const loss=fallen.get(id)
      if (loss && (loss.event.x!==x || loss.event.y!==y)) discard(id,loss)
      if (!fallen.has(id)) this.show(record,key)
    }
    for (const [id,root] of this.actors) if (!this.records.has(id)) {
      root.removeFromParent()
      this.actors.delete(id)
    }
    for (const [id,loss] of fallen) if (loss.event.corpseUntil && remainsKey(loss.event.subject.kind) && !this.records.has(id)) {
      discard(id,loss)
    }
  }

  show({kind,id,x,y,angle,until},key) {
    let root=this.actors.get(id)
    if (!root) {
      const template=this.templates.get(key)
      if (!template) return
      root=template.clone()
      this.scene.add(root)
      this.actors.set(id,root)
    }
    const depth=Math.max(0,1-(until-this.tick)/(2*HZ))
    root.position.set(x,(this.height?.(x,y) ?? 0)+.07-depth*D[kind].r*1.8,y)
    root.rotation.y=Math.PI/2-(angle ?? 0)
  }

  reset() {
    this.records.clear()
    this.fallen=undefined
    for (const root of this.actors.values()) root.removeFromParent()
    this.actors.clear()
    this.jobs=new Map()
    for (const root of this.templates.values()) root?.traverse(mesh=>{
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      mesh.material.dispose()
    })
    this.templates.clear()
  }
}
