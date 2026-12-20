import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {isSc2Kind, sc2ModelKeyForEntity} from '../../units/sc2-terran.ts'
import {sc2AttackActorForWeapon} from '../../units/sc2-gamedata.generated.ts'
import {isBiologicalKind} from '../sc2/vfx-runtime.mjs'
import {FirebatFactory} from '../models/firebat/index.mjs'
import {MarineFactory} from '../models/marine/index.mjs'
import {IndustrialFactory} from '../models/industrial/index.mjs'
import {Sc2ModelFactory, sc2ChassisHeading, sc2MorphModelKeyForTarget} from '../models/sc2/index.mjs'
import {VolumeAsset} from '../effects/volume-asset.mjs'
import {Casualty} from '../effects/casualty.mjs'
import {Impacts} from '../effects/impacts.mjs'
import {profiles, response} from '../effects/responses.mjs'
import {readSoles} from './foot-contacts.mjs'
import {RENDER_ORDER} from '../render-order.mjs'

export const FLY_ELEVATION = 62

const heading = e => sc2ChassisHeading(e)

function fitFootprint(mesh, base, heightAt) {
  const p = mesh.geometry.attributes.position, r = mesh.scale.x
  for (let i = 0; i < p.count; i++) {
    const y = heightAt(base.x + p.getX(i) * r, base.z + p.getZ(i) * r)
    p.setY(i, (y - base.y) / r)
  }
  p.needsUpdate = true
  mesh.geometry.computeBoundingSphere()
}

export class ActorLayer {
  industrial = new IndustrialFactory()
  volume = new VolumeAsset()
  firebat = new FirebatFactory(this.volume)
  marine = new MarineFactory()
  infantry = {firebat: this.firebat, marine: this.marine}
  sc2
  skinMode = 'custom'
  #skinRevision = 0
  upgrades = new Set()
  actors = new Map()
  fallen = new Map()
  ventTail = 0
  ring = new T.RingGeometry(.935, 1, 56).rotateX(-Math.PI / 2)
  colors = [0x0c78df, 0xe44429, 0xf6c25e].map(color => new T.MeshBasicMaterial({color}))

  constructor(scene, windAt, surfaceHeightAt, chunkLoader) {
    this.scene = scene
    this.sc2 = new Sc2ModelFactory(chunkLoader)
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

  async load() {
    this.sc2.vfx.ensureLoaded()
    await Promise.all([
      this.sc2.preloadBuildRigs(),
      ...Object.values(this.infantry).map(factory => factory.load()),
    ])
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
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    if (morphKey) return 'sc2:' + morphKey
    const sc2Key = sc2ModelKeyForEntity(e.kind, this.skinMode)
    if (sc2Key) return 'sc2:' + sc2Key
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') return 'native:firebat'
    if (e.kind === 'marine' || e.kind === 'sc2_marine') return 'native:marine'
    return 'native:' + e.kind
  }

  #createBody(e) {
    const morphKey = e.morphTarget ? sc2MorphModelKeyForTarget(e.morphTarget) : null
    const sc2Key = morphKey ?? sc2ModelKeyForEntity(e.kind, this.skinMode)
    if (sc2Key) {
      return {tag: 'sc2:' + sc2Key, body: this.sc2.create(sc2Key, e.kind, e.team, e.id, e), soleKind: e.kind}
    }
    if (e.kind === 'firebat' || e.kind === 'sc2_firebat') {
      return {tag: 'native:firebat', body: this.firebat.create('firebat', e.team), soleKind: 'firebat'}
    }
    if (e.kind === 'marine' || e.kind === 'sc2_marine') {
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
    const ring = new T.Mesh(relief ? this.ring.clone() : this.ring, this.colors[e.team] ?? this.colors[2])
    ring.scale.setScalar(D[e.kind].r * 1.22)
    ring.position.y = .77
    base.add(ring)
    const actor = {modelTag: tag, body, base, ring, shadow, e, relief, soles: readSoles(body.root, soleKind), flyLift: e.flying ? FLY_ELEVATION : 0, lastMorphTarget: e.morphTarget ?? ''}
    if (e.x !== undefined && e.y !== undefined) {
      this.place(actor, e.x, e.y, heading(e))
    }
    this.scene.add(base)
    this.actors.set(e.id, actor)
  }

  #refreshBodyIfChanged(a, e) {
    const wantedTag = this.#wantedTag(e)
    if (a.modelTag === wantedTag) return
    if (wantedTag.startsWith('sc2:')) {
      const wantedSc2Key = wantedTag.slice(4)
      if (!this.sc2.getResolvedGltf(wantedSc2Key)) {
        this.sc2.loadGltf(wantedSc2Key).then(loaded => {
          if (loaded) this.#skinRevision++
        }).catch(() => {})
        return
      }
      if (a.modelTag.startsWith('sc2:') && a.body.retargetMorph?.(wantedSc2Key, e.kind)) {
        a.modelTag = wantedTag
        a.ring.scale.setScalar(D[e.kind].r * 1.22)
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
    a.ring.scale.setScalar(D[e.kind].r * 1.22)
    if (a.shadow) a.shadow.scale.setScalar(D[e.kind].r * 1.46)
    a.soles = readSoles(body.root, soleKind)
    a.placed = false
  }

  place(a, x, z, yaw) {
    const p = a.base.position
    const flying = !!a.e.flying
    if (a.relief && (!a.placed || p.x !== x || p.z !== z)) {
      const sample = this.groundHeightAt
      p.set(x, sample(x, z), z)
      if (a.shadow) fitFootprint(a.shadow, p, sample)
      fitFootprint(a.ring, p, sample)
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
    if (a.dx === undefined || flying) rotation.set(0, yaw, 0)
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
      const loss = f.type === 'blast'
      if (shown.has(id) || (!loss && lethal.has(id))) continue
      shown.add(id)
      const {surface, height} = profiles[kind] ?? {surface: 'machine', height: 32}
      const preview = loss && f.cause === 'explosive' ? this.actors.get(id)?.preview : undefined
      const style = preview ?? response(surface, f.cause, loss, f.deathType)
      const groundY = this.groundHeightAt?.(f.x, f.y) ?? 0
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
        if (isSc2Kind(kind) && (!isBiologicalKind(kind) || D[kind]?.building)) {
          this.sc2.vfx.emitUnitDeathExplosion(this.scene, kind, f.x, groundY, f.y, id, time, dt, heading(f.subject))
        }
        this.fall(f, time, style, height, playAt)
      } else {
        const birth = ended && loss ? time - .2 : (!loss && f.weaponEffect === 'GuassRifle' ? time + .064 : time)
        const atkActor = !loss && f.weaponEffect ? sc2AttackActorForWeapon(f.weaponEffect) : undefined
        const usedSc2Vfx = !loss && (atkActor || isSc2Kind(kind))
          ? this.sc2.vfx.emitImpact(this.scene, f, birth, groundY)
          : false
        if (!usedSc2Vfx) {
          this.impacts.emit(style, f, D[kind].r, height, id, birth, groundY)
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
    if (!this.actors.has(id)) this.add({id, kind, team: event.team, build: event.subject.build ?? 1})
    const a = this.actors.get(id)
    this.actors.delete(id)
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

  fire(id, time) {
    const a = this.actors.get(id)
    if (!a) return null
    a.body.fire?.(time)
    return a.body.muzzleWorld?.() ?? null
  }

  muzzle(id) {
    const a = this.actors.get(id)
    return a?.body.workToolWorld?.() ?? a?.body.muzzleWorld?.() ?? null
  }

  sync(entities, upgrades) {
    if (upgrades) this.upgrades = new Set(upgrades)
    const alive = new Set(entities.map(e => e.id))
    for (const id of this.actors.keys()) if (!alive.has(id)) this.remove(id)
    for (const e of entities) if (!this.actors.has(e.id)) this.add(e)
  }

  draw(entities, time, selection, playAt, ended = false) {
    this.animate(entities, time, selection, false)
    this.finish(time, playAt, ended)
  }

  animate(entities, time, selection, snow) {
    this.time = time
    this.ventTail = 0
    this.shade.visible = !snow
    const hasShield = this.upgrades.has('combat_shield')
    const poses = snow ? entities.slice() : entities
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      const a = this.actors.get(e.id)
      if (!a) continue
      this.#refreshBodyIfChanged(a, e)
      a.e = e
      this.place(a, e.x, e.y, heading(e))
      if (a.shadow) a.shadow.visible = !snow && e.started !== false
      // SC2 structures have real Build A-D scaffolding animations; only procedural legacy buildings squash Y.
      a.body.root.scale.y = a.modelTag.startsWith('sc2:') ? 1 : .075 + .925 * (e.build ?? 1)
      a.ring.visible = selection.has(e.id)
      a.ring.position.y = .77
      const entityForBody = a.modelTag === 'native:firebat' && !e.firebat
        ? {...e, firebat: {mode: e.firing ? 'basic' : 'idle', heat: 0, yaw: e.angle, timer: 0}}
        : e
      a.body.update(entityForBody, time, this.windAt, hasShield)
      if (snow && a.soles && !e.flying) poses[i] = {...e, soles: a.soles()}
      this.ventTail = Math.max(this.ventTail, a.body.ventTail ?? 0)
    }
    return poses
  }

  emitFieldEvent(f, startVec, endVec, time, groundHeightAt) {
    if (f.type === 'shot') {
      const shooter = f.shooterId !== undefined ? this.actors.get(f.shooterId) : null
      const isMarineShot = f.weaponEffect === 'GuassRifle' ||
        (!f.weaponEffect && !f.style && (shooter?.e.kind === 'marine' || shooter?.e.kind === 'sc2_marine'))
      if (isMarineShot) {
        let victim = shooter?.e.target !== undefined ? this.actors.get(shooter.e.target) : null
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

  finish(time, playAt, ended, selectionHeight, simSpeed = 1) {
    for (const a of this.actors.values()) {
      const {ring, e, relief} = a
      if (selectionHeight && ring.visible && !relief) {
        ring.position.y = selectionHeight(e.x, e.y, ring.scale.x) + .77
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
    for (const {e} of this.actors.values()) {
      const prof = profiles[e.kind] ?? {height: 32}
      const height = prof.height * (.075 + .925 * (e.build ?? 1))
      const lift = e.flying ? FLY_ELEVATION : 0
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

  pumpGpuPrewarm(renderer, camera) {
    this.sc2?.pumpGpuPrewarm(renderer, this.scene, camera)
  }

  dispose() {
    this.reset()
    this.industrial.dispose()
    for (const factory of Object.values(this.infantry)) factory.dispose()
    this.sc2.dispose()
    this.volume.dispose()
    this.impacts.dispose()
    this.ring.dispose()
    this.contact.dispose()
    this.shade.map.dispose()
    this.shade.dispose()
    for (const m of this.colors) m.dispose()
  }
}
