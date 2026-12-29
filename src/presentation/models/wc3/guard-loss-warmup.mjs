// PLACEHOLDER_SC2. Pre-warm normal-death main-pass shaders and remains rigs for
// currently seen SC2 / bespoke Terran units in a Warcraft mixed battle.
// Temporary rigs stay inside an offscreen compile holder and never touch live
// actors, scene children, combat clocks, damage timing, or simulation state.
import * as T from 'three'
import {Remains} from '../../effects/remains.mjs'
import {Rupture} from '../../effects/rupture.mjs'
import {safeInitTexture} from '../../stage/renderer.mjs'
import {ReferencePlates} from '../marauder/reference-plate.mjs'
import {AUTHORED_GUARD_KEYS, collectGuardLossTargets} from './guard-loss-targets.mjs'

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'metalnessMap',
  'roughnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'specularColorMap',
  'sheenColorMap',
]

function releaseClonedSkins(root) {
  const released = new Set()
  root?.traverse(node => {
    const skin = node.skeleton
    if (!node.isSkinnedMesh || !skin || released.has(skin)) return
    released.add(skin)
    skin.dispose()
  })
}

function createNativeDummy(actors, nativeKey, vTeam) {
  if (AUTHORED_GUARD_KEYS.has(nativeKey)) {
    const factory = actors[nativeKey]
    if (!factory) return null
    if (nativeKey === 'firebat' || nativeKey === 'marine') {
      return factory.create(nativeKey, vTeam)
    }
    return factory.create(vTeam)
  }
  try {
    return actors.industrial?.create?.(nativeKey, vTeam) ?? null
  } catch {
    return null
  }
}

function resolveNativeSkinRoot(nativeKey, dummy) {
  if (!dummy?.root) return null
  if (nativeKey === 'firebat') {
    let suitMesh = null
    dummy.root.traverse(node => {
      if (!suitMesh && node.isSkinnedMesh) suitMesh = node
    })
    return suitMesh ?? dummy.root
  }
  if (nativeKey === 'reaper') {
    dummy.thrusters?.dispose?.()
    dummy.thrusters = null
    return dummy.local ?? dummy.root
  }
  return dummy.local ?? dummy.root
}

export class GuardLossWarmup {
  variants = new Set()
  disposed = false
  #retainedMaterials = new Set()
  #uploadedTextures = new WeakSet()
  #pinnedRupture = null

  #uploadTreeTextures(renderer, root) {
    if (!renderer || !root) return
    root.traverse(node => {
      if (!node.isMesh || !node.material) return
      const mats = Array.isArray(node.material) ? node.material : [node.material]
      for (const m of mats) {
        if (!m) continue
        for (const slot of TEXTURE_SLOTS) {
          const tex = m[slot]
          if (!tex?.isTexture || !tex.image || this.#uploadedTextures.has(tex)) continue
          this.#uploadedTextures.add(tex)
          safeInitTexture(renderer, tex)
        }
      }
    })
  }

  #prepareRemains(root, isStructure) {
    // All meshes belong to detached previews. Remains.dispose restores
    // materials and parks the compiled variants in its per-source pool.
    root.traverse(node=>{ if(node.isMesh)node.frustumCulled=false })
    const surfaces = new Remains(root, false, undefined, isStructure)
    return () => surfaces.dispose()
  }

  /**
   * Stage offscreen normal-death meshes for all currently seen SC2 units into `holder`
   * so they compile in the same `safeCompile` pass as `ActorLayer.prewarmWarcraft`.
   * Returns a `release()` callback to invoke in `finally` before `holder.clear()`.
   */
  async stage(actors, holder, renderer, wantedTag) {
    if (this.disposed || !actors || actors.disposed || !holder) return undefined
    const targets = collectGuardLossTargets(actors, wantedTag)
    const pendingSc2 = targets.sc2Deaths.filter(t => !this.variants.has(t.variantKey))
    const pendingFallbacks = targets.sc2EmbeddedFallbacks.filter(t => !this.variants.has(t.variantKey))
    const pendingNative = targets.nativeUnits.filter(t => !this.variants.has(t.variantKey))
    const pendingCorpses = targets.corpseRemains.filter(t => !this.variants.has(t.variantKey))
    const wantRupture = targets.needsRupture && !this.#pinnedRupture

    if (
      !pendingSc2.length &&
      !pendingFallbacks.length &&
      !pendingNative.length &&
      !pendingCorpses.length &&
      !wantRupture
    ) {
      return undefined
    }

    const sc2 = actors.sc2
    const loadJobs = []
    const requestedGltfs = new Set()
    const requestedSuits = new Set()
    const requestedAuthored = new Set()

    for (const item of pendingSc2) {
      if (sc2 && !sc2.getResolvedGltf(item.modelKey) && !requestedGltfs.has(item.modelKey)) {
        requestedGltfs.add(item.modelKey)
        loadJobs.push(sc2.loadGltf(item.modelKey, 'idle'))
      }
      if (sc2 && item.suitVer && !sc2.suitField(item.suitVer) && !requestedSuits.has(item.suitVer)) {
        requestedSuits.add(item.suitVer)
        loadJobs.push(sc2.loadMarauderField(item.suitVer))
      }
    }
    for (const item of pendingFallbacks) {
      if (sc2 && !sc2.getResolvedGltf(item.modelKey) && !requestedGltfs.has(item.modelKey)) {
        requestedGltfs.add(item.modelKey)
        loadJobs.push(sc2.loadGltf(item.modelKey, 'idle'))
      }
    }
    for (const item of pendingNative) {
      if (
        AUTHORED_GUARD_KEYS.has(item.nativeKey) &&
        !actors[item.nativeKey] &&
        typeof actors.ensureAuthored === 'function' &&
        !requestedAuthored.has(item.nativeKey)
      ) {
        requestedAuthored.add(item.nativeKey)
        loadJobs.push(actors.ensureAuthored(item.nativeKey))
      }
    }
    for (const item of pendingCorpses) {
      const cr = actors.crossRemains
      if (cr) {
        cr.request(item.kind, item.modelKey)
        const job = cr.jobs?.get(item.modelKey)
        if (job) loadJobs.push(job)
      }
    }

    for(const result of await Promise.allSettled(loadJobs)){
      if(result.status==='rejected')console.warn('死亡模型预热失败，保留按需加载',result.reason)
    }
    if (this.disposed || actors.disposed) return undefined

    const cleanups = []
    const warmedKeys = []

    // 1. Standard SC2 DeathArray.Normal GLBs (+ Marauder custom suit / mirror plates + authentic shrapnel)
    if (sc2 && !sc2.isDisposed) {
      for (const item of pendingSc2) {
        if (this.variants.has(item.variantKey)) continue
        const deathGltf = sc2.getResolvedGltf(item.modelKey)
        if (!deathGltf?.scene) continue
        if (item.suitVer && !sc2.suitField(item.suitVer)) continue

        sc2.enqueueDeathPrewarm?.(item.modelKey, item.vTeam === 1 ? 1 : 0, item.kind)
        const rig = sc2.acquireDeathRig(item.modelKey, deathGltf, item.vTeam, item.kind)
        if (!rig?.deathRoot) continue

        let mountedSuit = null
        let refPlates = null
        if (item.suitVer) {
          const suitField = sc2.suitField(item.suitVer)
          if (suitField) {
            mountedSuit = suitField.mount(rig.deathRoot, null, item.vTeam, false, true, 0, true)
            mountedSuit.mirror?.equip(item.mirrorArmor)
            mountedSuit.mirror?.update(0)
            for (const part of mountedSuit.rack?.lids?.parts ?? []) {
              if (part?.mesh) part.mesh.frustumCulled = false
            }
          }
        } else if (item.mirrorArmor) {
          refPlates = new ReferencePlates(rig.deathRoot, 0, true)
          refPlates.equip(true)
          refPlates.update(0)
        }

        const group = new T.Group()
        group.name = `wc3.guard-loss.${item.modelKey}`
        group.add(rig.deathRoot)
        if (rig.shrapnelRig) {
          rig.shrapnelRig.setPrewarmVisible(true)
          group.add(rig.shrapnelRig.holder)
          rig.shrapnelRig.addPrewarmVariants(group)
        }

        this.#uploadTreeTextures(renderer, group)
        const detachRemains = this.#prepareRemains(group, item.isStructure)
        holder.add(group)
        warmedKeys.push(item.variantKey)

        cleanups.push(() => {
          detachRemains()
          rig.shrapnelRig?.setPrewarmVisible(false)
          rig.shrapnelRig?.dispose()
          mountedSuit?.mirror?.dispose?.()
          refPlates?.dispose?.()
          rig.deathRoot.traverse(node => {
            if (!node.isMesh || !node.material) return
            const mats = Array.isArray(node.material) ? node.material : [node.material]
            for (const m of mats) {
              if (!m || m.userData?.sc2Shared) continue
              if (mountedSuit && !mountedSuit.rack && mountedSuit.body.material===m) continue
              if (this.disposed) m.dispose()
              else this.#retainedMaterials.add(m)
            }
          })
          releaseClonedSkins(rig.deathRoot)
          group.removeFromParent()
          group.clear()
        })
      }

      // 2. Embedded Death clip fallback for SC2 rigs without a separate deaths.Normal GLB
      for (const item of pendingFallbacks) {
        if (this.variants.has(item.variantKey)) continue
        const liveGltf = sc2.getResolvedGltf(item.modelKey)
        if (!liveGltf?.scene) continue
        let sampleLiveRoot = null
        for (const a of actors.actors?.values?.() ?? []) {
          if (a?.e?.kind === item.kind && a.body?.root) {
            sampleLiveRoot = a.body.root
            break
          }
        }
        if (!sampleLiveRoot) continue
        const proxyGroup = new T.Group()
        let added = 0
        sampleLiveRoot.traverse(node => {
          if (!node.isMesh || !node.visible || !node.material || node.userData?.skipRemains) return
          if (node.name?.startsWith('sc2.splat.')) return
          const proxy = node.clone(false)
          proxy.visible = true
          proxy.frustumCulled = false
          proxyGroup.add(proxy)
          added++
        })
        if (!added) continue
        this.#uploadTreeTextures(renderer, proxyGroup)
        const detachRemains = this.#prepareRemains(proxyGroup, item.isStructure)
        holder.add(proxyGroup)
        warmedKeys.push(item.variantKey)
        cleanups.push(() => {
          detachRemains()
          proxyGroup.removeFromParent()
          proxyGroup.clear()
        })
      }
    }

    // 3. Bespoke authored & industrial units (exact per-team palette Remains, e.g. neutral camp team=2 Marine)
    for (const item of pendingNative) {
      if (this.variants.has(item.variantKey)) continue
      const dummy = createNativeDummy(actors, item.nativeKey, item.vTeam)
      if (!dummy?.root) continue
      const skinRoot = resolveNativeSkinRoot(item.nativeKey, dummy)
      if (!skinRoot) {
        dummy.dispose?.()
        continue
      }
      const airDummy = item.flying && item.nativeKey === 'reaper'
        ? actors.reaper?.air?.create?.(item.vTeam) ?? null
        : null
      airDummy?.rig?.stopJets?.()

      const nativeGroup = new T.Group()
      nativeGroup.name = `wc3.guard-loss.native.${item.nativeKey}`
      nativeGroup.add(skinRoot)
      if (airDummy?.root) nativeGroup.add(airDummy.root)

      this.#uploadTreeTextures(renderer, nativeGroup)
      const detachRemains = this.#prepareRemains(nativeGroup, item.isStructure)
      holder.add(nativeGroup)
      warmedKeys.push(item.variantKey)

      cleanups.push(() => {
        detachRemains()
        nativeGroup.removeFromParent()
        nativeGroup.clear()
        airDummy?.dispose?.()
        dummy.dispose?.()
      })
    }

    // 4. CrossRemains frozen corpse templates (shown in WC3 rules after Casualty finishes)
    if (actors.crossRemains?.templates) {
      for (const item of pendingCorpses) {
        if (this.variants.has(item.variantKey)) continue
        const tpl = actors.crossRemains.templates.get(item.modelKey)
        if (!tpl) continue
        const corpseGroup = new T.Group()
        corpseGroup.name = `wc3.guard-loss.corpse.${item.modelKey}`
        tpl.traverse(mesh => {
          if (!mesh.isMesh || !mesh.material) return
          const proxy = mesh.clone(false)
          proxy.visible = true
          proxy.frustumCulled = false
          corpseGroup.add(proxy)
        })
        if (!corpseGroup.children.length) continue
        this.#uploadTreeTextures(renderer, corpseGroup)
        holder.add(corpseGroup)
        warmedKeys.push(item.variantKey)
        cleanups.push(() => {
          corpseGroup.removeFromParent()
          corpseGroup.clear()
        })
      }
    }

    // 5. Volumetric Rupture (Soot cloudMaterial + instanced HotFragments with instanceColor)
    if (wantRupture && !this.#pinnedRupture) {
      const vol = actors.volume
      if (vol?.field) {
        safeInitTexture(renderer, vol.field)
        const rupGroup = new T.Group()
        rupGroup.name = 'wc3.guard-loss.rupture'
        const rup = new Rupture(
          vol,
          rupGroup,
          1,
          new T.Vector3(0, 1, 0),
          new T.Vector3(0, 0.05, 0),
          0,
          'explode',
        )
        rup.update(0.04)
        rup.smoke.visible = true
        if (rup.sparks) rup.sparks.visible = true
        this.#pinnedRupture = rup
        holder.add(rupGroup)
        cleanups.push(() => {
          rupGroup.removeFromParent()
          rupGroup.clear()
        })
      }
    }

    if (!cleanups.length) return undefined
    holder.updateMatrixWorld(true)

    let released = false
    return (markWarmed = true) => {
      if (released) return
      released = true
      for (const fn of cleanups) fn()
      if (markWarmed && !this.disposed) {
        for (const key of warmedKeys) this.variants.add(key)
      }
    }
  }

  dispose() {
    this.disposed = true
    this.variants.clear()
    this.#pinnedRupture?.dispose()
    this.#pinnedRupture = null
    for (const mat of this.#retainedMaterials) mat?.dispose()
    this.#retainedMaterials.clear()
  }
}
