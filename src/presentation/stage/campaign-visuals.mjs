// PLACEHOLDER_SC2: 3D Campaign Stage Layer (instanced Mar Sara doodads, target reticles,
// overhead TalkIcon indicators, Holoboard hologram beams, and fiery Terran Drop Pods).
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {SC2_CAMPAIGN_DOODAD_PACKS} from '../sc2/campaign-doodad-manifest.ts'

const _mat = new T.Matrix4()
const _pos = new T.Vector3()
const _quat = new T.Quaternion()
const _scl = new T.Vector3()
const _yAxis = new T.Vector3(0, 1, 0)

function toArrayBuffer(bytes) {
  if (bytes instanceof ArrayBuffer) return bytes
  if (ArrayBuffer.isView(bytes)) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  }
  return null
}

export class CampaignVisuals {
  #scene
  #chunkLoader
  #gltfLoader = new GLTFLoader()
  #root = new T.Group()
  #doodadRoot = new T.Group()
  #overlayRoot = new T.Group()
  #dropPodRoot = new T.Group()

  #doodadLoadTicket = 0
  #doodadCache = new Map() // key -> Promise<THREE.Group | null>
  #doodadMeshes = []

  // Reticles & TalkIcons keyed by reticle.id
  #reticlePool = new Map()
  // Holoboard hologram cones keyed by entity.id
  #holoBeams = new Map()
  // Tactical rescue beacons keyed by entity.id
  #beaconRings = new Map()
  // Active Drop Pod VFX keyed by dropPod.seq
  #dropPods = new Map()
  #seenDropPodSeqs = new Set()

  // Shared geometries & materials
  #ringGeo = new T.RingGeometry(0.84, 1.0, 40)
  #innerRingGeo = new T.RingGeometry(0.56, 0.64, 32)
  #talkGeo = new T.OctahedronGeometry(7.5, 0)
  #holoConeGeo = new T.CylinderGeometry(16, 4.5, 58, 20, 1, true)
  #podBodyGeo = new T.CylinderGeometry(11, 16, 44, 8)
  #podCapGeo = new T.ConeGeometry(11, 16, 8)
  #podFireGeo = new T.ConeGeometry(17, 68, 10, 1, true)
  #shockGeo = new T.RingGeometry(0.75, 1.0, 32)

  #redMat = new T.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.88,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  #redInnerMat = new T.MeshBasicMaterial({
    color: 0xff9500,
    transparent: true,
    opacity: 0.55,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  #talkMat = new T.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  #holoMat = new T.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  #beaconMat = new T.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.72,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  #podMetalMat = new T.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.75,
    roughness: 0.35,
  })
  #podFireMat = new T.MeshBasicMaterial({
    color: 0xff6b1a,
    transparent: true,
    opacity: 0.9,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })

  constructor(scene, chunkLoader) {
    this.#scene = scene
    this.#chunkLoader = chunkLoader
    this.#ringGeo.rotateX(-Math.PI / 2)
    this.#innerRingGeo.rotateX(-Math.PI / 2)
    this.#shockGeo.rotateX(-Math.PI / 2)
    this.#root.name = 'campaign-visuals'
    this.#root.add(this.#doodadRoot, this.#overlayRoot, this.#dropPodRoot)
    this.#scene.add(this.#root)
  }

  #loadDoodadGltf(key) {
    if (this.#doodadCache.has(key)) return this.#doodadCache.get(key)
    const info = SC2_CAMPAIGN_DOODAD_PACKS[key]
    if (!info || !this.#chunkLoader?.loadModule) {
      const p = Promise.resolve(null)
      this.#doodadCache.set(key, p)
      return p
    }
    const p = this.#chunkLoader.loadModule(info.pack)
      .then(mod => {
        const raw = mod?.default ?? mod
        const buf = toArrayBuffer(raw)
        if (!buf) return null
        return this.#gltfLoader.parseAsync(buf, '')
      })
      .then(gltf => {
        if (!gltf?.scene) return null
        gltf.scene.updateMatrixWorld(true)
        const parts = []
        gltf.scene.traverse(n => {
          if (!n.isMesh || !n.geometry) return
          const g = n.geometry.clone()
          g.applyMatrix4(n.matrixWorld)
          const mats = Array.isArray(n.material) ? n.material : [n.material]
          const mat = mats[0]
          if (mat) {
            mat.side = mat.transparent || mat.alphaTest > 0 ? T.DoubleSide : mat.side
          }
          parts.push({geometry: g, material: mat})
        })
        return {parts, info}
      })
      .catch(() => null)
    this.#doodadCache.set(key, p)
    return p
  }

  clearDoodads() {
    this.#doodadLoadTicket++
    for (const im of this.#doodadMeshes) {
      this.#doodadRoot.remove(im)
      im.dispose?.()
    }
    this.#doodadMeshes.length = 0
  }

  async setDoodads(doodads, groundHeightAt) {
    this.clearDoodads()
    if (!doodads || !doodads.length) return
    const ticket = this.#doodadLoadTicket

    const byType = new Map()
    for (let i = 0; i < doodads.length; i++) {
      const d = doodads[i]
      if (!SC2_CAMPAIGN_DOODAD_PACKS[d.t]) continue
      let list = byType.get(d.t)
      if (!list) {
        list = []
        byType.set(d.t, list)
      }
      list.push(d)
    }

    const entries = [...byType.entries()]
    // Load in batches of 5 so browser frame pacing stays smooth
    for (let i = 0; i < entries.length; i += 5) {
      if (ticket !== this.#doodadLoadTicket) return
      const slice = entries.slice(i, i + 5)
      const loaded = await Promise.all(slice.map(([key]) => this.#loadDoodadGltf(key)))
      if (ticket !== this.#doodadLoadTicket) return

      for (let j = 0; j < slice.length; j++) {
        const [, items] = slice[j]
        const res = loaded[j]
        if (!res || !res.parts.length || !items.length) continue
        const {parts, info} = res
        const minY = info.minY ?? 0
        const baseScale = info.scale ?? 32

        for (const part of parts) {
          if (!part.material) continue
          const im = new T.InstancedMesh(part.geometry, part.material, items.length)
          im.castShadow = true
          im.receiveShadow = true
          im.frustumCulled = false
          for (let k = 0; k < items.length; k++) {
            const d = items[k]
            const sc = (d.s || 1) * baseScale
            const gy = groundHeightAt ? groundHeightAt(d.x, d.y) : 0
            // Ground slightly into terrain so props never float on Mar Sara slopes
            _pos.set(d.x, gy - minY * sc - 0.6, d.y)
            _quat.setFromAxisAngle(_yAxis, Math.PI / 2 - (d.r || 0))
            _scl.set(sc, sc, sc)
            _mat.compose(_pos, _quat, _scl)
            im.setMatrixAt(k, _mat)
          }
          im.instanceMatrix.needsUpdate = true
          this.#doodadRoot.add(im)
          this.#doodadMeshes.push(im)
        }
      }
    }
  }

  #createReticleMesh(style) {
    const grp = new T.Group()
    if (style === 'talk') {
      const gem = new T.Mesh(this.#talkGeo, this.#talkMat)
      grp.add(gem)
      return {group: grp, style}
    }
    const radius = style === 'red_large' ? 68 : style === 'red_small' ? 25 : 44
    const outer = new T.Mesh(this.#ringGeo, this.#redMat)
    outer.scale.setScalar(radius)
    const inner = new T.Mesh(this.#innerRingGeo, this.#redInnerMat)
    inner.scale.setScalar(radius)
    grp.add(outer, inner)
    return {group: grp, outer, inner, radius, style}
  }

  #spawnDropPod(dp, groundHeightAt, nowSec) {
    const grp = new T.Group()
    const pod = new T.Group()
    const body = new T.Mesh(this.#podBodyGeo, this.#podMetalMat)
    body.position.y = 22
    body.castShadow = true
    const cap = new T.Mesh(this.#podCapGeo, this.#podMetalMat)
    cap.position.y = 52
    const fire = new T.Mesh(this.#podFireGeo, this.#podFireMat)
    fire.position.y = 74
    pod.add(body, cap, fire)

    const shockMat = new T.MeshBasicMaterial({
      color: 0xffa73b,
      transparent: true,
      opacity: 0,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    const shock = new T.Mesh(this.#shockGeo, shockMat)
    shock.position.y = 2.5
    grp.add(pod, shock)

    const gy = groundHeightAt ? groundHeightAt(dp.x, dp.y) : 0
    grp.position.set(dp.x, gy, dp.y)
    this.#dropPodRoot.add(grp)
    this.#dropPods.set(dp.seq, {
      group: grp,
      pod,
      fire,
      shock,
      shockMat,
      bornAt: nowSec,
    })
  }

  update(frame, poses, groundHeightAt, nowSec) {
    const camp = frame?.campaign
    if (!camp) {
      if (this.#reticlePool.size || this.#holoBeams.size || this.#dropPods.size) {
        this.resetEffects()
      }
      return
    }

    const poseById = new Map()
    for (let i = 0; i < poses.length; i++) {
      poseById.set(poses[i].id, poses[i])
    }

    // 1. Target reticles & TalkIcons
    const activeReticleIds = new Set()
    const reticles = camp.reticles ?? []
    for (let i = 0; i < reticles.length; i++) {
      const r = reticles[i]
      const ent = poseById.get(r.unitId)
      if (!ent || ent.hp <= 0) continue
      activeReticleIds.add(r.id)
      let rec = this.#reticlePool.get(r.id)
      if (!rec || rec.style !== r.style) {
        if (rec) this.#overlayRoot.remove(rec.group)
        rec = this.#createReticleMesh(r.style)
        this.#overlayRoot.add(rec.group)
        this.#reticlePool.set(r.id, rec)
      }
      const gy = groundHeightAt ? groundHeightAt(ent.x, ent.y) : 0
      if (r.style === 'talk') {
        const bob = Math.sin(nowSec * 5.2) * 4.5
        rec.group.position.set(ent.x, gy + 64 + bob, ent.y)
        rec.group.rotation.y = nowSec * 2.4
      } else {
        const pulse = 1 + Math.sin(nowSec * 4.8) * 0.08
        rec.group.position.set(ent.x, gy + 2.2, ent.y)
        rec.group.rotation.y = nowSec * 1.4
        rec.group.scale.set(pulse, 1, pulse)
      }
    }
    for (const [id, rec] of this.#reticlePool) {
      if (!activeReticleIds.has(id)) {
        this.#overlayRoot.remove(rec.group)
        this.#reticlePool.delete(id)
      }
    }

    // 2. Holoboard holographic projection cones
    const activeHolos = new Set()
    for (let i = 0; i < poses.length; i++) {
      const ent = poses[i]
      if (ent.kind !== 'sc2_camp_holoboard' || ent.hp <= 0) continue
      activeHolos.add(ent.id)
      let beam = this.#holoBeams.get(ent.id)
      if (!beam) {
        beam = new T.Mesh(this.#holoConeGeo, this.#holoMat)
        this.#overlayRoot.add(beam)
        this.#holoBeams.set(ent.id, beam)
      }
      const gy = groundHeightAt ? groundHeightAt(ent.x, ent.y) : 0
      beam.position.set(ent.x, gy + 44, ent.y)
      beam.rotation.y = nowSec * 0.9 + ent.id
      const flicker = 0.92 + Math.sin(nowSec * 11 + ent.id) * 0.08
      beam.scale.set(flicker, 1, flicker)
    }
    for (const [id, beam] of this.#holoBeams) {
      if (!activeHolos.has(id)) {
        this.#overlayRoot.remove(beam)
        this.#holoBeams.delete(id)
      }
    }

    // 2b. Tactical rescue beacon ground rings (TRaynor03 / campaign beacons)
    const activeBeacons = new Set()
    for (let i = 0; i < poses.length; i++) {
      const ent = poses[i]
      if (ent.kind !== 'sc2_camp_beacon' || ent.hp <= 0) continue
      activeBeacons.add(ent.id)
      let ring = this.#beaconRings.get(ent.id)
      if (!ring) {
        ring = new T.Mesh(this.#ringGeo, this.#beaconMat)
        this.#overlayRoot.add(ring)
        this.#beaconRings.set(ent.id, ring)
      }
      const gy = groundHeightAt ? groundHeightAt(ent.x, ent.y) : 0
      const pulse = 36 + Math.sin(nowSec * 3.8 + ent.id) * 5
      ring.position.set(ent.x, gy + 2.4, ent.y)
      ring.scale.set(pulse, 1, pulse)
      ring.rotation.y = -nowSec * 1.1
    }
    for (const [id, ring] of this.#beaconRings) {
      if (!activeBeacons.has(id)) {
        this.#overlayRoot.remove(ring)
        this.#beaconRings.delete(id)
      }
    }

    // 3. Fiery Terran Drop Pods
    const pods = camp.dropPods ?? []
    for (let i = 0; i < pods.length; i++) {
      const dp = pods[i]
      if (!this.#seenDropPodSeqs.has(dp.seq)) {
        this.#seenDropPodSeqs.add(dp.seq)
        this.#spawnDropPod(dp, groundHeightAt, nowSec)
      }
    }
    for (const [seq, rec] of this.#dropPods) {
      const age = nowSec - rec.bornAt
      if (age > 4.2) {
        this.#dropPodRoot.remove(rec.group)
        rec.shockMat.dispose()
        this.#dropPods.delete(seq)
        continue
      }
      const fallDur = 0.7
      if (age < fallDur) {
        const u = age / fallDur
        const eased = u * u
        rec.pod.position.set((1 - eased) * -90, (1 - eased) * 520, (1 - eased) * -60)
        rec.pod.rotation.set(0.18 * (1 - eased), 0, -0.22 * (1 - eased))
        rec.fire.visible = true
        rec.fire.scale.set(1 + Math.sin(nowSec * 36) * 0.14, 1.2, 1 + Math.cos(nowSec * 36) * 0.14)
        rec.shockMat.opacity = 0
      } else {
        const after = age - fallDur
        rec.pod.position.set(0, -4, 0)
        rec.pod.rotation.set(0, 0, 0)
        rec.fire.visible = after < 0.25
        if (after < 0.85) {
          const su = after / 0.85
          const r = 18 + su * 78
          rec.shock.scale.setScalar(r)
          rec.shockMat.opacity = (1 - su) * 0.85
        } else {
          rec.shockMat.opacity = 0
        }
        if (after > 2.6) {
          const fade = Math.max(0.01, 1 - (after - 2.6) / 0.9)
          rec.pod.scale.setScalar(fade)
        }
      }
    }
  }

  resetEffects() {
    for (const rec of this.#reticlePool.values()) this.#overlayRoot.remove(rec.group)
    this.#reticlePool.clear()
    for (const beam of this.#holoBeams.values()) this.#overlayRoot.remove(beam)
    this.#holoBeams.clear()
    for (const ring of this.#beaconRings.values()) this.#overlayRoot.remove(ring)
    this.#beaconRings.clear()
    for (const rec of this.#dropPods.values()) {
      this.#dropPodRoot.remove(rec.group)
      rec.shockMat.dispose()
    }
    this.#dropPods.clear()
    this.#seenDropPodSeqs.clear()
  }

  dispose() {
    this.clearDoodads()
    this.resetEffects()
    this.#root.removeFromParent()
    this.#ringGeo.dispose()
    this.#innerRingGeo.dispose()
    this.#talkGeo.dispose()
    this.#holoConeGeo.dispose()
    this.#podBodyGeo.dispose()
    this.#podCapGeo.dispose()
    this.#podFireGeo.dispose()
    this.#shockGeo.dispose()
    this.#redMat.dispose()
    this.#redInnerMat.dispose()
    this.#talkMat.dispose()
    this.#holoMat.dispose()
    this.#beaconMat.dispose()
    this.#podMetalMat.dispose()
    this.#podFireMat.dispose()
  }
}
