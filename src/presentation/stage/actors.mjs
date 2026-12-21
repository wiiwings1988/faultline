import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {isSc2Kind, sc2ModelKeyForEntity} from '../../units/sc2-terran.ts'
import {sc2AttackActorForWeapon} from '../../units/sc2-gamedata.generated.ts'
import {isBiologicalKind} from '../sc2/vfx-runtime.mjs'
import {RecoveryAura} from '../models/medic/recovery.mjs'
import {IndustrialFactory} from '../models/industrial/index.mjs'
import {Sc2ModelFactory, sc2ChassisHeading, sc2MorphModelKeyForTarget} from '../models/sc2/index.mjs'
import {awaitPendingLocalHdPacks, upgradeHumanEnamelMaps} from '../sc2/shared-textures.ts'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {Casualty} from '../effects/casualty.mjs'
import {Remains} from '../effects/remains.mjs'
import {Rupture} from '../effects/rupture.mjs'
import {Impacts} from '../effects/impacts.mjs'
import {profiles, response} from '../effects/responses.mjs'
import {readSoles} from './foot-contacts.mjs'
import {RENDER_ORDER} from '../render-order.mjs'
import {SelectionRingKit} from './selection-rings.mjs'

export const FLY_ELEVATION = 62

const heading = e => sc2ChassisHeading(e)
const LOW_BACK = 'sc2:marauder:01b3'

function fitFootprint(mesh, base, heightAt) {
  const p = mesh.geometry.attributes.position, r = mesh.scale.x
  for (let i = 0; i < p.count; i++) {
    const y = heightAt(base.x + p.getX(i) * r, base.z + p.getZ(i) * r)
    p.setY(i, (y - base.y) / r)
  }
  p.needsUpdate = true
  mesh.geometry.computeBoundingSphere()
}

const ALL_AUTHORED_KEYS = ['firebat', 'marine', 'scv', 'medic', 'reaper']

function createPendingBody() {
  return {
    root: new T.Group(),
    contactDecal: false,
    pending: true,
    update() {},
    dispose() {},
  }
}

export class ActorLayer {
  industrial = new IndustrialFactory()
  volume = new VolumeAsset()
  firebat = null
  marine = null
  scv = null
  medic = null
  reaper = null
  #authoredJobs = new Map()
  #authoredListeners = new Map()
  #authoredDeathQueue = ['industrial']
  #pinnedAuthoredRemains = []
  #pinnedRupture = null
  #volumePrewarmed = false
  #compilingAuthoredDeath = false
  #passengers = new Set()
  #patientPoint = new T.Vector3()
  sc2
  skinMode = 'custom'
  #skinRevision = 0
  upgrades = new Set()
  actors = new Map()
  fallen = new Map()
  ventTail = 0
  rings = new SelectionRingKit()

  constructor(scene, windAt, surfaceHeightAt, chunkLoader, crispVfx = null) {
    this.scene = scene
    this.crispVfx = crispVfx
    this.surfaceHeightAt = surfaceHeightAt
    this.chunkLoader = chunkLoader
    this.authored = []
    this.sc2 = new Sc2ModelFactory(chunkLoader, surfaceHeightAt)
    this.sc2.vfx.setCrispVfx(crispVfx)
    this.impacts = new Impacts(scene, surfaceHeightAt)
    this.windAt = (x, z) => windAt?.(x, z, this.time)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    const shadow = ctx.createRadialGradient(32, 32, 4, 32, 32, 32)
    shadow.addColorStop(0, '#0a1321b8')
    shadow.addColorStop(.62, '#0a132157')
    shadow.addColorStop(1, '#0a132100')
    ctx.fillStyle = shadow
    ctx.fillRect(0, 0, 64, 64)
    this.contact = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.shade = new T.MeshBasicMaterial({map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false})
  }

  onAuthoredReady(key, callback) {
    if (this[key]) {
      callback(this[key])
      return
    }
    const list = this.#authoredListeners.get(key) ?? []
    list.push(callback)
    this.#authoredListeners.set(key, list)
  }

  ensureAuthored(key) {
    if (this[key]) return Promise.resolve(this[key])
    const hit = this.#authoredJobs.get(key)
    if (hit) return hit
    const job = (async () => {
      let factory
      if (key === 'firebat') {
        const mod = await import('../models/firebat/index.mjs')
        factory = new mod.FirebatFactory(this.volume)
      } else if (key === 'marine') {
        const mod = await import('../models/marine/index.mjs')
        factory = new mod.MarineFactory()
      } else if (key === 'scv') {
        const mod = await import('../models/scv/index.mjs')
        factory = new mod.ScvFactory()
      } else if (key === 'medic') {
        const mod = await import('../models/medic/index.mjs')
        factory = new mod.MedicFactory()
      } else if (key === 'reaper') {
        const mod = await import('../models/reaper/index.mjs')
        factory = new mod.ReaperFactory(this.volume, this.surfaceHeightAt)
      } else {
        return null
      }
      await factory.load()
      if (this.disposed) {
        factory.dispose()
        return null
      }
      this[key] = factory
      this.authored.push(factory)
      this.#authoredDeathQueue.push(key)
      if (key === 'firebat' || key === 'medic' || key === 'scv' || key === 'reaper') {
        upgradeHumanEnamelMaps(factory.maps ?? factory.asset?.maps, this.chunkLoader, () => {
          this.#skinRevision++
        })
      }
      this.#skinRevision++
      const listeners = this.#authoredListeners.get(key)
      if (listeners) {
        this.#authoredListeners.delete(key)
        for (const fn of listeners) fn(factory)
      }
      return factory
    })().catch(err => {
      this.#authoredJobs.delete(key)
      throw err
    })
    this.#authoredJobs.set(key, job)
    return job
  }

  async load(authoredKeys = ALL_AUTHORED_KEYS, races = undefined, sc2ModelKeys = undefined) {
    this.sc2.vfx.ensureLoaded()
    await Promise.all([
      this.sc2.preloadBuildRigs(races),
      this.sc2.preloadModels(sc2ModelKeys),
      sc2ModelKeys?.includes('marauder') && this.skinMode === 'custom' && this.sc2.loadMarauderField(),
      ...authoredKeys.map(key => this.ensureAuthored(key)),
    ])
    await awaitPendingLocalHdPacks()
  }
  [Symbol.iterator]() { return this.actors.values() }

  get revision() { return (this.sc2?.revision ?? 0) + this.#skinRevision }

  setSkinMode(mode) {
    if ((mode !== 'custom' && mode !== 'sc2') || this.skinMode === mode) return
    this.skinMode = mode
    this.#skinRevision++
    for (const a of this.actors.values()) this.#refreshBodyIfChanged(a, a.e)
  }

  #wantedTag(e) {
    if (e.kind === 'medic') return 'native:medic'
    if (e.kind === 'sc2_marauder' && this.skinMode === 'custom') return LOW_BACK
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    if (morphKey) return 'sc2:' + morphKey
    const sc2Key = sc2ModelKeyForEntity(e.kind, this.skinMode)
    if (sc2Key) return 'sc2:' + sc2Key
    if (e.kind === 'sc2_reaper') return 'native:reaper'
    if (e.kind === 'sc2_scv') return 'native:scv'
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') return 'native:firebat'
    if (e.kind === 'marine' || e.kind === 'sc2_marine') return 'native:marine'
    return 'native:' + e.kind
  }

  #createBody(e) {
    if (e.kind === 'medic') {
      if (!this.medic) {
        void this.ensureAuthored('medic')
        return {tag: 'pending:medic', body: createPendingBody(), soleKind: 'medic'}
      }
      return {tag: 'native:medic', body: this.medic.create(e.team), soleKind: 'medic'}
    }
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    const sc2Key = morphKey ?? sc2ModelKeyForEntity(e.kind, this.skinMode)
    if (sc2Key) {
      const lowBack = e.kind === 'sc2_marauder' && this.skinMode === 'custom'
      return {tag: lowBack ? LOW_BACK : 'sc2:' + sc2Key,
        body: this.sc2.create(sc2Key, e.kind, e.team, e.id, e, lowBack), soleKind: e.kind}
    }
    if (e.kind === 'sc2_reaper') {
      if (!this.reaper) {
        void this.ensureAuthored('reaper')
        return {tag: 'pending:reaper', body: createPendingBody(), soleKind: 'reaper'}
      }
      return {tag: 'native:reaper', body: this.reaper.create(e.team), soleKind: 'reaper'}
    }
    if (e.kind === 'sc2_scv') {
      if (!this.scv) {
        void this.ensureAuthored('scv')
        return {tag: 'pending:scv', body: createPendingBody(), soleKind: 'scv'}
      }
      return {tag: 'native:scv', body: this.scv.create(e.team), soleKind: 'scv'}
    }
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') {
      if (!this.firebat) {
        void this.ensureAuthored('firebat')
        return {tag: 'pending:firebat', body: createPendingBody(), soleKind: 'firebat'}
      }
      return {tag: 'native:firebat', body: this.firebat.create('firebat', e.team), soleKind: 'firebat'}
    }
    if (e.kind === 'marine' || e.kind === 'sc2_marine') {
      if (!this.marine) {
        void this.ensureAuthored('marine')
        return {tag: 'pending:marine', body: createPendingBody(), soleKind: 'marine'}
      }
      return {tag: 'native:marine', body: this.marine.create('marine', e.team), soleKind: 'marine'}
    }
    return {tag: 'native:' + e.kind, body: this.industrial.create(e.kind, e.team), soleKind: e.kind}
  }

  add(e) {
    const {tag, body, soleKind} = this.#createBody(e)
    const relief = !!this.groundHeightAt
    const base = new T.Group()
    base.add(body.root)
    let shadow
    if (body.contactDecal !== false) {
      const steps = Math.ceil(D[e.kind].r / 4)
      shadow = new T.Mesh(relief ? new T.PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2) : this.contact, this.shade)
      shadow.scale.setScalar(D[e.kind].r * 1.46)
      shadow.position.y = .48
      shadow.renderOrder = RENDER_ORDER.GROUND_DECAL
      shadow.visible = e.started !== false
      base.add(shadow)
    }
    const ring = this.rings.createMesh(e, relief)
    const ringScale = this.rings.ringScaleFor(e.kind)
    base.add(ring)
    const actor = {
      modelTag: tag, body, base, ring, ringScale, shadow, e, relief,
      soles: body.soles?.bind(body) ?? readSoles(body.root, soleKind),
      flyLift: e.flying ? FLY_ELEVATION : 0,
      lastMorphTarget: e.morphTarget ?? '',
    }
    if (e.x !== undefined && e.y !== undefined) {
      this.place(actor, e.x, e.y, heading(e))
    }
    this.scene.add(base)
    this.actors.set(e.id, actor)
  }

  #refreshBodyIfChanged(a, e) {
    const wantedTag = this.#wantedTag(e)
    if (a.modelTag === wantedTag) return
    if (wantedTag.startsWith('native:')) {
      const nativeKey = wantedTag.slice(7)
      if ((nativeKey === 'firebat' || nativeKey === 'marine' || nativeKey === 'scv' || nativeKey === 'medic' || nativeKey === 'reaper') && !this[nativeKey]) {
        void this.ensureAuthored(nativeKey)
        return
      }
    }
    if (wantedTag.startsWith('sc2:')) {
      const wantedSc2Key = wantedTag === LOW_BACK ? 'marauder' : wantedTag.slice(4)
      if (wantedTag === LOW_BACK && !this.sc2.marauderField) {
        void this.sc2.loadMarauderField()
        return
      }
      // Keep the live unit mesh visible while a dedicated morph/target GLB finishes streaming (never flash fallback cylinder)
      if (!this.sc2.getResolvedGltf(wantedSc2Key)) {
        this.sc2.loadGltf(wantedSc2Key).then(loaded => {
          if (loaded) this.#skinRevision++
        }).catch(() => {})
        return
      }
      if (a.modelTag !== LOW_BACK && wantedTag !== LOW_BACK &&
          a.modelTag.startsWith('sc2:') && a.body.retargetMorph?.(wantedSc2Key, e.kind)) {
        a.modelTag = wantedTag
        a.ringScale = this.rings.ringScaleFor(e.kind)
        a.ring.scale.set(a.ringScale, 1, a.ringScale)
        if (a.shadow) a.shadow.scale.setScalar(D[e.kind].r * 1.46)
        a.soles = readSoles(a.body.root, e.kind)
        a.placed = false
        return
      }
    }
    a.body.dispose()
    const {tag, body, soleKind} = this.#createBody(e)
    a.modelTag = tag
    a.body = body
    a.base.add(body.root)
    a.ringScale = this.rings.ringScaleFor(e.kind)
    a.ring.scale.set(a.ringScale, 1, a.ringScale)
    if (a.shadow) a.shadow.scale.setScalar(D[e.kind].r * 1.46)
    a.soles = body.soles?.bind(body) ?? readSoles(body.root, soleKind)
    a.placed = false
  }

  place(a, x, z, yaw) {
    const p = a.base.position
    const flying = !!a.e.flying
    if (a.relief && (!a.placed || p.x !== x || p.z !== z)) {
      const sample = this.groundHeightAt
      p.set(x, sample(x, z), z)
      if (a.shadow) fitFootprint(a.shadow, p, sample)
      this.rings.fitRelief(a.ring, p, a.ringScale, sample)
      a.body.fitGround?.(x, p.y, z, yaw, sample)
      a.placed = true
      if (!flying && D[a.e.kind].speed) {
        const d = D[a.e.kind].r * .68
        a.dx = (sample(x + d, z) - sample(x - d, z)) / (2 * d)
        a.dz = (sample(x, z + d) - sample(x, z - d)) / (2 * d)
      } else {
        a.dx = a.dz = undefined
      }
    }
    if (!a.relief) p.set(x, 0, z)
    if (D[a.e.kind]?.building && a.flyLift !== undefined) {
      const targetLift = flying ? FLY_ELEVATION : 0
      if (Math.abs(targetLift - a.flyLift) < 0.35) a.flyLift = targetLift
      else a.flyLift += (targetLift - a.flyLift) * 0.14
      a.body.root.position.y = a.flyLift
    } else if (a.e.morphTarget === 'sc2_viking_assault') {
      a.flyLift = FLY_ELEVATION * (1 - T.MathUtils.smoothstep(a.e.morphProgress ?? 0, 0.12, 0.92))
      a.body.root.position.y = a.flyLift
    } else if (a.e.morphTarget === 'sc2_viking_fighter') {
      a.flyLift = FLY_ELEVATION * T.MathUtils.smoothstep(a.e.morphProgress ?? 0, 0.08, 0.88)
      a.body.root.position.y = a.flyLift
    } else {
      a.flyLift = flying ? FLY_ELEVATION : 0
      a.body.root.position.y = a.flyLift
    }
    const rotation = a.body.root.rotation
    if (a.dx === undefined || flying || a.e.cliffProgress!=null) rotation.set(0, yaw, 0)
    else {
      const s = Math.sin(yaw), c = Math.cos(yaw)
      const tilt = v => Math.atan(T.MathUtils.clamp(v, -.48, .48))
      rotation.set(-tilt(s * a.dx + c * a.dz), yaw, tilt(c * a.dx - s * a.dz), 'YXZ')
    }
  }

  releaseFootprint(a) {
    if (!a.relief) return
    a.shadow?.geometry.dispose()
    a.ring.geometry.dispose()
  }

  remove(id) {
    const a = this.actors.get(id)
    if (!a) return
    this.releaseFootprint(a)
    a.recovery?.dispose()
    a.body.dispose()
    a.base.removeFromParent()
    this.actors.delete(id)
  }

  previewExplosion(ids, style) {
    for (const id of ids) {
      const actor = this.actors.get(id)
      if (actor) actor.preview ??= style
    }
  }

  respond(events, time, playAt, ended = false) {
    if (!events.length) return
    const lethal = new Set(), shown = new Set()
    for (const f of events) if (f.type === 'blast' && f.subject) lethal.add(f.subject.id)
    for (const f of events) {
      if (!f.subject) continue
      const {id, kind} = f.subject
      // A swallowed round and a real hit can occur in the same simulation step.
      // The mirror must not consume the normal hit/death budget for that actor.
      if (f.type === 'mirror') continue
      const loss = f.type === 'blast'
      if (shown.has(id) || (!loss && lethal.has(id))) continue
      shown.add(id)
      const {surface, height} = profiles[kind] ?? {surface: 'machine', height: 32}
      const preview = loss && f.cause === 'explosive' ? this.actors.get(id)?.preview : undefined
      const ordinaryReaper = loss && this.skinMode === 'custom' && kind === 'sc2_reaper' && f.deathType === 'normal'
      const style = ordinaryReaper ? 'collapse' : preview ?? response(surface, f.cause, loss, f.deathType)
      const groundY = (this.groundHeightAt?.(f.x, f.y) ?? 0) +
        (kind === 'sc2_reaper' && f.subject.flying ? FLY_ELEVATION : 0)
      if (loss && style !== 'rupture' && style !== 'shatter') {
        const dt = f.deathType ?? (f.cause === 'fire' ? 'fire' : f.cause === 'explosive' ? 'blast' : 'normal')
        if (isBiologicalKind(kind)) {
          if (dt === 'eviscerate') {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 16, f.y, id, time, 14)
          } else if (isSc2Kind(kind) && (dt === 'normal' || dt === 'blast' || dt === 'squish' || dt === 'eat') &&
            !(this.skinMode === 'custom' && kind === 'sc2_firebat' && (dt === 'squish' || dt === 'eat'))) {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 16, f.y, id, time, dt === 'blast' ? 9 : 6)
          } else if ((isSc2Kind(kind) || kind === 'firebat') && dt === 'silentkill') {
            this.sc2.vfx.emitBloodSquirt(this.scene, f.x, groundY + 18, f.y, id, time, 2)
          }
        }
        const jetPackBurst = this.skinMode === 'custom' && kind === 'sc2_reaper' && dt === 'blast'
        const isBuilding = Boolean(D[kind]?.building)
        if (isSc2Kind(kind) && !(this.skinMode === 'custom' && style === 'char') && (!isBiologicalKind(kind) || isBuilding || jetPackBurst)) {
          const burstDelay = isBuilding ? 0 : this.sc2.getUnitDeathBurstDelay(kind, id, dt)
          this.sc2.vfx.emitUnitDeathExplosion(this.scene, kind, f.x, groundY, f.y, id, time + burstDelay, dt, heading(f.subject))
        } else if (!isSc2Kind(kind) && style === 'explode') {
          this.sc2.vfx.emitHeroExplosion(
            this.scene,
            f.x,
            groundY + 14,
            f.y,
            Math.max(0.9, Math.min(2.6, (D[kind]?.r ?? 22) / 24)),
            'orange',
            id,
            time,
          )
        }
        this.fall(f, time, style, height, playAt)
      } else {
        const birth = ended && loss
          ? time - .2
          : (!loss && f.weaponEffect === 'GuassRifle' ? time + .064 : time)
        if (loss && (style === 'rupture' || f.cause === 'explosive')) {
          this.sc2.vfx.emitHeroExplosion(
            this.scene,
            f.x,
            groundY + 12,
            f.y,
            Math.max(0.82, Math.min(2.2, (D[kind]?.r ?? 18) / 24)),
            'orange',
            id,
            birth,
          )
        }
        const atkActor = !loss && f.weaponEffect ? sc2AttackActorForWeapon(f.weaponEffect) : undefined
        const usedSc2Vfx = !loss && (atkActor || isSc2Kind(kind))
          ? this.sc2.vfx.emitImpact(this.scene, f, birth, groundY)
          : false
        if (!usedSc2Vfx) {
          this.impacts.emit(style, f, D[kind].r, height, id, birth, groundY)
          if (!loss && style === 'sparks') {
            this.crispVfx?.emitSparkSpray(f.x, groundY + height * 0.56, f.y, 0, 0, 6, 'orange', id, birth, 2.4)
          }
        }
        if (style !== 'singe') {
          const cue = atkActor?.impactSoundKey ?? (loss ? 'blast' : 'hit')
          playAt?.(cue, f)
        }
      }
    }
  }

  fall(event, time, style, height, playAt) {
    const {id, kind} = event.subject
    if (this.fallen.has(id)) return
    if (!this.actors.has(id)) this.add({id, kind, team: event.team, build: event.subject.build ?? 1, flying:event.subject.flying})
    const a = this.actors.get(id)
    this.actors.delete(id)
    a.recovery?.dispose()
    a.recovery = null
    a.ring.removeFromParent()
    this.place(a, event.x, event.y, heading(event.subject))
    const casualty = new Casualty(a, event, time, style, height, this.volume)
    // Attach corrosive acid or high-voltage arc rig even on bespoke custom units without dedicated SC2 Death*.m3
    if (!a.modelTag.startsWith('sc2:') && !casualty.extraRig) {
      const anchor=casualty.motion?.anchor
      const cue=name=>{if (casualty.failure!==name)playAt?.(name,event)}
      if (event.deathType === 'disintegrate') {
        this.sc2.vfx.ensureLoaded()
        casualty.extraRig = this.sc2.vfx.createAcidDeathRig(a.body.root,anchor)
        cue('sc2:death_acid')
      } else if (event.deathType === 'electrocute') {
        this.sc2.vfx.ensureLoaded()
        casualty.extraRig = this.sc2.vfx.createElectrocuteDeathRig(a.body.root,anchor)
      } else if (event.deathType === 'eviscerate') {
        cue('sc2:death_eviscerate')
      } else if (event.deathType === 'silentkill') {
        cue('sc2:death_silent')
      } else if (event.deathType === 'eat') {
        cue('sc2:death_eat')
      }
    }
    this.fallen.set(id, casualty)
  }

  absorb(id, time, side) {
    this.actors.get(id)?.body.absorb?.(time, side)
  }

  fire(id, time, style, targetAir) {
    const a = this.actors.get(id)
    if (!a) return null
    // The launch sockets follow the arm bones. Resolve them against the
    // visible firing tick, before the next frame interpolates movement.
    if (a.e.mirrorArmor || a.modelTag === LOW_BACK) this.place(a, a.e.x, a.e.y, heading(a.e))
    if (a.modelTag === 'native:reaper') a.body.fire(time, style, targetAir)
    else a.body.fire?.(time)
    return a.body.muzzleWorld?.() ?? null
  }

  muzzle(id) {
    const a = this.actors.get(id)
    return a?.body.workToolWorld?.() ?? a?.body.muzzleWorld?.() ?? null
  }

  sync(entities, upgrades, time = this.time ?? 0) {
    if (upgrades) this.upgrades = new Set(upgrades)
    const alive = new Set(entities.map(e => e.id))
    for (const id of this.actors.keys()) if (!alive.has(id)) this.remove(id)
    for (const e of entities) {
      if (!this.actors.has(e.id)) {
        this.add(e)
        if (e.kind === 'sc2_reaper' && this.#passengers.has(e.id)) this.actors.get(e.id).body.unload?.(time)
      }
      if (e.kind === 'sc2_marauder') {
        const actor = this.actors.get(e.id)
        actor.e = e
        actor.body.syncMirror?.(e.mirrorArmor)
      }
    }
    this.#passengers.clear()
    for (const e of entities) if (e.passengerIds) for (const id of e.passengerIds) this.#passengers.add(id)
  }

  draw(entities, time, selection, playAt, ended = false) {
    this.animate(entities, time, selection, false)
    this.finish(time, playAt, ended)
  }

  animate(entities, time, selection, snow, nowSec = time, hoverId = undefined, selectSeq = 0) {
    this.time = time
    this.ventTail = 0
    this.shade.visible = !snow
    this.rings.beginFrame(selection, nowSec, selectSeq)
    const hasShield = this.upgrades.has('combat_shield')
    const poses = snow ? entities.slice() : entities
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      const a = this.actors.get(e.id)
      if (!a) continue
      this.#refreshBodyIfChanged(a, e)
      a.e = e
      // Only a visible treatment link in the current snapshot can re-enable it.
      if (a.recovery) a.recovery.root.visible = false
      this.place(a, e.x, e.y, heading(e))
      if (a.shadow) a.shadow.visible = !snow && e.started !== false
      // SC2 structures have real Build A-D scaffolding animations; only procedural legacy buildings squash Y.
      a.body.root.scale.y = a.modelTag.startsWith('sc2:') ? 1 : .075 + .925 * (e.build ?? 1)
      this.rings.updateActorRing(a, e, selection.has(e.id), hoverId === e.id)
      a.ring.position.y = .82
      const entityForBody = a.modelTag === 'native:firebat' && !e.firebat
        ? {...e, firebat: {mode: e.firing ? 'basic' : 'idle', heat: 0, yaw: e.angle, timer: 0}}
        : e
      a.body.update(entityForBody, time, this.windAt, hasShield)
      if (a.modelTag === 'native:firebat') {
        const fb = entityForBody.firebat
        if (fb?.mode === 'basic' || fb?.mode === 'push') {
          const isPush = fb.mode === 'push'
          const yaw = fb.yaw ?? e.angle ?? 0
          const reach = isPush ? 52 : 40
          const lx = e.x + Math.cos(yaw) * reach
          const lz = e.y + Math.sin(yaw) * reach
          const ly = (this.groundHeightAt?.(lx, lz) ?? 0) + 18
          const flicker = 0.88 + 0.14 * Math.sin(time * 47 + e.id * 1.9)
          const hotCol = (fb.heat ?? 0) >= 65 ? 0xff4812 : 0xff7e1c
          this.crispVfx?.pulseContinuousLight(lx, ly, lz, hotCol, (isPush ? 11.2 : 8.2) * flicker, isPush ? 168 : 132)
        }
      }
      if (snow && a.soles && !e.flying) poses[i] = {...e, soles: a.soles()}
      this.ventTail = Math.max(this.ventTail, a.body.ventTail ?? 0)
    }
    // Resolve both ends only after every visible actor has moved onto the
    // current terrain. The simulation alone chooses a patient.
    for (const e of entities) if (e.kind === 'medic' && e.healingTarget != null) {
      const target = this.actors.get(e.healingTarget)
      const medic = this.actors.get(e.id)?.body
      if (!medic || typeof medic.link !== 'function') continue
      if (!target) {
        medic.link(null, 0, time)
        continue
      }
      const point = this.#patientPoint
      // A custom body may be attached to the corresponding SC2 rules unit.
      // Keep the treatment footprint in the visible suit's proportions.
      const kind = target.modelTag === 'native:firebat' ? 'firebat'
        : target.modelTag === 'native:marine' ? 'marine' : target.e.kind
      const height = target.modelTag === 'native:reaper'
        ? (target.e.flying ? 43 : 34) : (profiles[kind]?.height ?? 32)
      if (target.body.healingPoint) target.body.healingPoint(point)
      else {
        target.body.root.getWorldPosition(point)
        point.y += height * .62
      }
      // Approximate the near armour surface without raycasting skinned
      // geometry for every medic. Cap it for short or broad ground units.
      const radius = Math.min(D[kind].r * .77, height * .40)
      medic.link(point, radius, time)
      this.crispVfx?.pulseContinuousLight(point.x, point.y + 4, point.z, 0x4af2c8, 3.6, 76)
      // Each medic owns its nozzle. The patient owns just one full-body
      // effect even when several medics converge on the same patient.
      if (!target.recovery) {
        const aura = target.recovery = new RecoveryAura()
        aura.root.rotation.y = target.e.id * 2.39996
        aura.root.visible = false
        target.base.add(aura.root)
      }
      if (!target.recovery.root.visible) {
        target.recovery.root.visible = true
        if (target.e.kind === 'sc2_reaper') {
          // The ring stays on the map. Track the patient's upper body
          // throughout the climb instead of leaving the envelope at its feet.
          const centre = target.recovery.root.position.copy(point)
          target.base.worldToLocal(centre)
          centre.y -= height * (target.e.flying ? .52 : .62)
        }
        target.recovery.update(time, height, D[kind].r)
      }
    }
    return poses
  }

  emitFieldEvent(f, startVec, endVec, time, groundHeightAt) {
    if (f.type === 'shot') {
      if (f.targetAir) endVec.y += FLY_ELEVATION
      const shooter = f.shooterId !== undefined ? this.actors.get(f.shooterId) : null
      // A single attack event owns both hits. Only split its visual tracers.
      if (shooter?.body.flight && f.targetAir && f.weaponEffect === 'TwinGatlingCannons') {
        this.sc2.vfx.emitFieldEvent(this.scene, f, shooter.body.flight.muzzle(true,1), endVec.clone(), time, groundHeightAt)
      }
      const isMarineShot = f.weaponEffect === 'GuassRifle' ||
        (!f.weaponEffect && !f.style && (shooter?.e.kind === 'marine' || shooter?.e.kind === 'sc2_marine'))
      if (isMarineShot) {
        const victimId = f.mirrorTargetId ?? shooter?.e.target
        let victim = victimId !== undefined ? this.actors.get(victimId) : null
        if (!victim && f.tx !== undefined && f.ty !== undefined) {
          let bestD = Infinity
          for (const cand of this.actors.values()) {
            if (cand.e.id === f.shooterId) continue
            const d = Math.hypot(cand.e.x - f.tx, cand.e.y - f.ty)
            if (d <= (D[cand.e.kind]?.r ?? 16) + 18 && d < bestD) {
              bestD = d
              victim = cand
            }
          }
        }
        return this.sc2.vfx.emitFieldEvent(
          this.scene,
          {
            ...f,
            isMarineBurst: true,
            hadFieldShooter: Boolean(shooter),
            isMultiShooterContainer: shooter?.e.kind === 'sc2_bunker',
            emitFirstImpact: !f.weaponEffect,
            targetId: victim?.e.id,
            victimKind: victim?.e.kind,
          },
          startVec,
          endVec,
          time,
          groundHeightAt,
        )
      }
    }
    return this.sc2.vfx.emitFieldEvent(this.scene, f, startVec, endVec, time, groundHeightAt)
  }

  hasActiveSelectionPulses(nowSec) {
    return this.rings.hasActivePulses(nowSec)
  }

  finish(time, playAt, ended, selectionHeight, simSpeed = 1) {
    for (const a of this.actors.values()) {
      const e = a.e
      if (selectionHeight && a.ring.visible && !a.relief) {
        a.ring.position.y = selectionHeight(e.x, e.y, a.ringScale) + .82
      }
      const mt = e.morphTarget ?? ''
      if (mt !== a.lastMorphTarget) {
        if (mt && (e.morphProgress ?? 0) < 0.38) {
          if (mt === 'sc2_siege_tank_sieged') playAt?.('sc2:siege_morph', e)
          else if (mt === 'sc2_siege_tank') playAt?.('sc2:tank_morph', e)
          else if (mt === 'sc2_viking_assault') playAt?.('sc2:viking_land', e)
          else if (mt === 'sc2_viking_fighter') playAt?.('sc2:viking_lift', e)
        }
        a.lastMorphTarget = mt
      }
    }
    this.impacts.draw(time)
    this.sc2.vfx.draw(time, id => this.actors.get(id), playAt, simSpeed)
    for (const [id, loss] of this.fallen) {
      if (!loss.update(time, this.windAt, playAt, ended)) {
        this.releaseFootprint(loss.actor)
        loss.dispose()
        this.fallen.delete(id)
      } else {
        this.ventTail = Math.max(this.ventTail, loss.actor.body.ventTail ?? 0)
        const burst=loss.motion?.splatter
        if(burst&&!loss.emittedSplatter&&loss.previous>=burst.at){
          loss.emittedSplatter=true
          if(loss.previous-burst.at<.32){
            const point=new T.Vector3().setFromMatrixPosition(burst.bone.matrixWorld)
            loss.motion.skin.localToWorld(point)
            this.sc2.vfx.emitBloodSquirt(this.scene,point.x,point.y,point.z,id,time,burst.count)
          }
        }
      }
    }
  }

  pick(p, camera) {
    let closest, best = 1.25
    for (const {e,body} of this.actors.values()) {
      const prof = profiles[e.kind] ?? {height: 32}
      const height = prof.height * (.075 + .925 * (e.build ?? 1))
      const lift = e.flying ? FLY_ELEVATION : body.vault ? body.local.position.y : 0
      const low = camera.project(e.x, e.y, lift + 2)
      const high = camera.project(e.x, e.y, lift + height * .8)
      const radius = Math.max(9, D[e.kind].r * camera.scale)
      const dy = Math.max(0, high.y - p.y, p.y - low.y)
      const d = Math.hypot((p.x - low.x) / radius, dy / (radius * .68))
      if (d < best) { closest = e; best = d }
    }
    return closest
  }

  reset() {
    this.#passengers.clear()
    for (const id of this.actors.keys()) this.remove(id)
    for (const loss of this.fallen.values()) {
      this.releaseFootprint(loss.actor)
      loss.dispose()
    }
    this.fallen.clear()
    this.impacts.reset()
    this.sc2.vfx.reset()
    this.ventTail = 0
  }

  pumpGpuPrewarm(renderer, camera, frameDtMs = 16, fieldTarget = null) {
    if (!renderer || !camera) return
    // Pre-upload 128^3 3D flow texture & pre-compile Rupture volumetric smoke/spark shaders against `fieldTarget`
    if (!this.#volumePrewarmed) {
      this.#volumePrewarmed = true
      renderer.initTexture(this.volume.field)
      const holder = new T.Group()
      const rup = new Rupture(
        this.volume,
        holder,
        1,
        new T.Vector3(0, 1, 0),
        new T.Vector3(0, 0.05, 0),
        0,
        'explode',
      )
      rup.smoke.visible = true
      if (rup.sparks) rup.sparks.visible = true
      this.#pinnedRupture = rup
      const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
      try {
        if (fieldTarget) renderer.setRenderTarget(fieldTarget)
        if (typeof renderer.compileAsync === 'function') {
          renderer.compileAsync(holder, camera, this.scene).catch(() => {})
        } else {
          renderer.compile(holder, camera, this.scene)
        }
      } finally {
        if (fieldTarget) renderer.setRenderTarget(prevTarget)
      }
      return
    }

    // Pre-compile `Remains` + `remains-depth-v2` shaders for authored custom & industrial units (1 per idle frame)
    if (!this.#compilingAuthoredDeath && this.#authoredDeathQueue.length > 0 && frameDtMs <= 24) {
      const key = this.#authoredDeathQueue.shift()
      const factory = key === 'industrial' ? this.industrial : this[key]
      if (factory) {
        const dummy = key === 'industrial'
          ? factory.create('striker', 0)
          : (key === 'firebat' || key === 'marine' ? factory.create(key, 0) : factory.create(0))
        const saved = []
        dummy.root.traverse(node => {
          if (node.isMesh) saved.push({node, liveMat: node.material})
        })
        const warmRemains = new Remains(dummy.root, false, undefined, false)
        for (const item of saved) {
          const mats = Array.isArray(item.node.material) ? [...item.node.material] : [item.node.material]
          if (warmRemains.depth) mats.push(warmRemains.depth)
          item.node.material = mats
        }
        this.#compilingAuthoredDeath = true
        const done = () => {
          warmRemains.bindings.length = 0
          for (const item of saved) item.node.material = item.liveMat
          dummy.dispose()
          if (this.disposed) warmRemains.dispose()
          else this.#pinnedAuthoredRemains.push(warmRemains)
          this.#compilingAuthoredDeath = false
        }
        const prevTarget = fieldTarget ? renderer.getRenderTarget() : null
        try {
          if (fieldTarget) renderer.setRenderTarget(fieldTarget)
          if (typeof renderer.compileAsync === 'function') {
            renderer.compileAsync(dummy.root, camera, this.scene).then(done, done)
          } else {
            renderer.compile(dummy.root, camera, this.scene)
            done()
          }
        } finally {
          if (fieldTarget) renderer.setRenderTarget(prevTarget)
        }
        return
      }
    }

    this.sc2?.pumpGpuPrewarm(renderer, this.scene, camera, frameDtMs, fieldTarget)
  }

  dispose() {
    this.disposed = true
    this.#authoredListeners.clear()
    this.#authoredDeathQueue.length = 0
    this.reset()
    for (const wr of this.#pinnedAuthoredRemains) wr?.dispose()
    this.#pinnedAuthoredRemains.length = 0
    this.#pinnedRupture?.dispose()
    this.#pinnedRupture = null
    this.industrial.dispose()
    for (const factory of this.authored) factory.dispose()
    this.sc2.dispose()
    this.volume.dispose()
    this.impacts.dispose()
    this.rings.dispose()
    this.contact.dispose()
    this.shade.map.dispose()
    this.shade.dispose()
  }
}
