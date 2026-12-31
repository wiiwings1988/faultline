import * as T from 'three'
import {D, MEDIC, placementRadius, findOpenGeyser, isGasExtractorKind, siteAllowed, hasRelief} from '../../domain/shared.ts'
import {sc2CastPreview} from '../models/sc2-cast/preview.ts'
import {SC2_PLACEMENT_MODELS} from '../sc2/manifest.ts'
import {isSc2ProtossKind} from '../../units/sc2-terran.ts'
import {isWc3Kind} from '../../units/wc3-catalog.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {PushGuide} from './push-guide.mjs'
import {GhostGuide} from './ghost-guide.mjs'
import {WcCastGuide} from './wc3-cast-guide.mjs'
import {WcRallyFlags} from './wc3-rally.mjs'
import {Sc2RallyPoints} from './sc2-rally.mjs'
import {OrderQueueGuide} from './order-queue.mjs'
import {OrderClickLayer} from './order-clicks.mjs'
import {OrderFeedbackRig, applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {safeCompile,safeInitTexture} from './renderer.mjs'
import {elevation} from './camera.mjs'

// Match makePad's outer strip (43 + 94) and its Z compression. The front
// access ramp is separate from the elliptical deck.
const PAD_RADIUS = 137, PAD_DEPTH = PAD_RADIUS * .91

const SHARED_UNIT_CYL_OUTER = new T.CylinderGeometry(1, 1, 1, 8)
const SHARED_UNIT_CYL_CORE = new T.CylinderGeometry(0.36, 0.36, 1, 6)
const SHARED_RING_GEO = new T.RingGeometry(0.93, 1, 32)
const SHARED_BLAST_GEO = new T.IcosahedronGeometry(1, 1)
for (const g of [SHARED_UNIT_CYL_OUTER, SHARED_UNIT_CYL_CORE, SHARED_RING_GEO, SHARED_BLAST_GEO]) {
  g.userData.shared = true
}
const _ribbonUp = new T.Vector3(0, 1, 0)
const _ribbonDelta = new T.Vector3()
const _fxStart = new T.Vector3()
const _fxEnd = new T.Vector3()

function ribbon(a, b, r, color) {
  _ribbonDelta.subVectors(b, a)
  const len = Math.max(0.1, _ribbonDelta.length())
  _ribbonDelta.multiplyScalar(1 / len)
  const group = new T.Group()
  group.position.lerpVectors(a, b, .5)
  group.quaternion.setFromUnitVectors(_ribbonUp, _ribbonDelta)
  const outer = new T.Mesh(
    SHARED_UNIT_CYL_OUTER,
    new T.MeshBasicMaterial({color, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending}),
  )
  outer.scale.set(r, len, r)
  const core = new T.Mesh(
    SHARED_UNIT_CYL_CORE,
    new T.MeshBasicMaterial({color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending}),
  )
  core.scale.set(r, len, r)
  group.add(outer, core)
  group.userData.mats = [outer.material, core.material]
  return group
}

function release(node) {
  node.removeFromParent()
  node.traverse?.(child => {
    if (child.geometry && !child.geometry.userData?.shared) child.geometry.dispose()
    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose())
    else child.material?.dispose()
  })
}

function fitRing(mesh, heightAt) {
  const {x, z} = mesh.position, r = mesh.scale.x, h = heightAt(x, z)
  const p = mesh.geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = heightAt(x + p.getX(i) * r, z - p.getY(i) * r)
    p.setZ(i, (y - h) / r)
  }
  p.needsUpdate = true
  mesh.geometry.computeBoundingSphere()
}

/** Short-lived combat & SC2 weapon/ability visuals anchored in space and aged in match time. */
export class Effects {
  active = []
  constructor(scene, groundHeightAt = () => 0, onSc2Event = null, onHeroBlast = null) {
    this.scene = scene
    this.groundHeightAt = groundHeightAt
    this.onSc2Event = onSc2Event
    this.onHeroBlast = onHeroBlast
  }

  #pushItem(item) {
    this.scene.add(item.mesh)
    this.active.push(item)
  }

  add(f, t, muzzle = null) {
    if (f.type === 'hurt' || f.type === 'ambush') return
    const floor = this.groundHeightAt(f.x, f.y)
    if (muzzle) _fxStart.set(muzzle.x, muzzle.y, muzzle.z)
    else _fxStart.set(f.x, floor + (f.type === 'mine' ? 12 : 20), f.y)
    const endFloor = f.tx !== undefined ? this.groundHeightAt(f.tx, f.ty) : floor
    if (f.tx !== undefined) _fxEnd.set(f.tx, endFloor + 16, f.ty)
    else _fxEnd.copy(_fxStart)

    // Route all SC2 weapons, 3D missiles, beams, abilities, mining & construction events
    // directly to the data-driven CASC Sc2VfxRuntime (never fallback to untextured Three.js shapes).
    if ((f.style || f.weaponEffect) && this.onSc2Event) {
      this.onSc2Event(f, _fxStart, _fxEnd, t)
      return
    }
    if (f.type === 'shot' && this.onSc2Event && this.onSc2Event(f, _fxStart, _fxEnd, t)) {
      return
    }

    // --- Legacy Faultline Classic / Training Archetypes Only ---
    const mine = f.type === 'mine', blast = f.type === 'blast', ready = f.type === 'ready'
    if (blast && f.tx === undefined && this.onHeroBlast?.(f.x, floor + 14, f.y, Math.max(0.85, (f.radius ?? 28) / 28), t)) {
      return
    }
    let mesh
    if (f.tx !== undefined) {
      _fxEnd.set(f.tx, endFloor + 15, f.ty)
      mesh = ribbon(_fxStart, _fxEnd, mine ? .85 : 1.5, mine ? 0x42d6ff : f.team ? 0xff421d : 0xffb93b)
    } else {
      mesh = new T.Mesh(
        ready ? new T.RingGeometry(.93, 1, 32) : SHARED_BLAST_GEO,
        new T.MeshBasicMaterial({color: ready ? 0x3caeff : blast ? 0xff6e22 : 0xffd152, transparent: true, depthWrite: false}),
      )
      mesh.position.set(f.x, floor + (ready ? 2 : 16), f.y)
      if (ready) mesh.rotation.x = -Math.PI / 2
    }
    mesh.renderOrder = ready ? RENDER_ORDER.GROUND_GUIDE : RENDER_ORDER.VFX_PROJECTILE
    this.#pushItem({
      mesh, t, ready,
      life: blast ? .48 : ready ? .5 : mine ? .22 : .14,
      size: f.tx !== undefined ? 0 : blast ? 28 : ready ? 58 : 8,
    })
  }

  draw(time) {
    if (this.active.length === 0) return
    let write = 0
    for (let i = 0; i < this.active.length; i++) {
      const item = this.active[i]
      const {mesh, t, life, size, ready, step} = item
      const u = Math.max(0, (time - t) / life)
      if (u >= 1) { release(mesh); continue }
      if (step) {
        step(u)
      } else {
        const op = 1 - u * u
        if (mesh.userData.mats) {
          for (const m of mesh.userData.mats) m.opacity = op
        } else if (mesh.material) {
          mesh.material.opacity = op
        }
        if (size) mesh.scale.setScalar(size * (.2 + u))
        if (ready) fitRing(mesh, this.groundHeightAt)
      }
      this.active[write++] = item
    }
    this.active.length = write
  }

  reset() {
    this.active.forEach(a => release(a.mesh))
    this.active = []
  }
}

/** Footprints and directions use the same data and ground axes as the rules. */
export class Guides {
  lines = new T.Group()
  #tacticalBeacons = []
  #activeTacticalCount = 0
  #previewKind = ''
  #previewHolo = null
  #lastPreviewTime = null
  #discFitKey = ''
  #abilityPlacements=new Set()

  constructor(scene, sc2Factory = null, loader = null, wcFactory = null, rings = null) {
    this.scene = scene
    this.sc2 = sc2Factory
    this.cast = new WcCastGuide(scene,loader)
    this.rally = new WcRallyFlags(scene,loader,wcFactory)
    this.scRally = new Sc2RallyPoints(scene,loader)
    this.orders = new OrderQueueGuide(scene,loader,wcFactory)
    this.clicks = new OrderClickLayer(scene,loader,rings)
    this.push = new PushGuide(scene)
    this.ghost = new GhostGuide(scene)
    this.orderRig = new OrderFeedbackRig(scene)
    this.lines.renderOrder = RENDER_ORDER.GROUND_GUIDE
    scene.add(this.lines)
    this.disc = new T.Mesh(
      new T.RingGeometry(.09, 1, 48, 10),
      applyTacticalGroundDepthBias(
        new T.MeshBasicMaterial({transparent: true, opacity: .42, depthWrite: false}),
        6.8,
      ),
    )
    this.disc.renderOrder = RENDER_ORDER.GROUND_GUIDE
    this.disc.rotation.x = -Math.PI / 2
    scene.add(this.disc)

    this.gridPad = new T.Mesh(
      new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      applyTacticalGroundDepthBias(
        new T.MeshBasicMaterial({transparent: true, opacity: 0.16, depthWrite: false}),
        6.8,
      ),
    )
    this.gridPad.renderOrder = RENDER_ORDER.PLACEMENT_PAD
    this.gridPad.visible = false
    scene.add(this.gridPad)

    // A depth-tested ring lets the roof and passing units occlude the far arc.
    this.baseGuide = new T.Mesh(
      new T.RingGeometry(.992, 1.008, 160),
      applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
        color: 0xffe076, transparent: true, depthWrite: false, toneMapped: false, fog: false,
      }), 1.5),
    )
    this.baseGuide.rotation.x = -Math.PI / 2
    this.baseGuide.scale.set(PAD_RADIUS, PAD_DEPTH, 1)
    this.baseGuide.renderOrder = RENDER_ORDER.GROUND_GUIDE
    this.baseGuide.visible = false
    scene.add(this.baseGuide)
  }

  showBaseGuide(base, groundY, clearance) {
    this.baseGuide.visible = !!base
    this.baseId = base?.id
    if (!base) return
    this.padHeight = 1 + (clearance?.(base.x, base.y, PAD_RADIUS) ?? 0)
    this.baseGuide.position.set(base.x, groundY(base.x, base.y) + this.padHeight, base.y)
  }

  padEllipse(id, camera) {
    if (!this.baseGuide.visible || id !== this.baseId) return
    const {x, z} = this.baseGuide.position
    return {...camera.project(x, z, this.padHeight), onPad: true,
      rx: PAD_RADIUS * camera.scale, ry: PAD_DEPTH * Math.sin(elevation) * camera.scale}
  }

  #clearHoloPreview() {
    if (this.#previewHolo) {
      this.#previewHolo.dispose()
      this.#previewHolo = null
    }
    this.#previewKind = ''
    this.#lastPreviewTime = null
  }

  #prepareAbilityPlacement(kind) {
    if (!kind || this.#abilityPlacements.has(kind) || !this.sc2?.hasPlacementModel?.(kind)) return
    const key=SC2_PLACEMENT_MODELS[kind]?.modelKey
    if (!key) return
    this.#abilityPlacements.add(kind)
    return this.sc2.preloadModels?.([key])
  }

  #syncHoloPreview(kind, pos, allowed, time) {
    if (!this.sc2 || !this.sc2.hasPlacementModel(kind)) {
      this.#clearHoloPreview()
      return false
    }
    if (this.#previewKind !== kind) {
      this.#clearHoloPreview()
      this.#previewKind = kind
    }
    if (!this.#previewHolo) {
      this.#previewHolo = this.sc2.createPlacementHologram(kind)
      if (this.#previewHolo) {
        this.scene.add(this.#previewHolo.root)
      }
    }
    const groundY = this.heightAt?.(pos.x, pos.y) ?? 0
    if (this.#previewHolo) {
      const dt = this.#lastPreviewTime === null ? 0.016 : Math.max(0, Math.min(0.1, time - this.#lastPreviewTime))
      this.#lastPreviewTime = time
      this.#previewHolo.root.position.set(pos.x, groundY, pos.y)
      this.#previewHolo.root.rotation.y = this.sc2.buildingFacingYaw?.(kind) ?? 0
      this.#previewHolo.update({
        dt,
        opacity: allowed ? null : 0.68,
        invalid: !allowed,
        scaleRatio: 1,
      })
    }

    const r = D[kind] ? placementRadius(kind) : 40
    const gridColor = allowed ? 0x16df84 : 0xee2c1d
    this.gridPad.visible = true
    this.gridPad.position.set(pos.x, 0.9 + groundY, pos.y)
    this.gridPad.scale.setScalar(r)
    this.gridPad.material.color.setHex(gridColor)

    const cells = Math.max(2, Math.min(6, Math.round((r * 2) / 30)))
    const step = (r * 2) / cells
    const segs = this.relief ? 6 : 1
    for (let i = 0; i <= cells; i++) {
      const offset = -r + i * step
      this.line(
        Array.from({length: segs + 1}, (_, s) => [pos.x - r + (2 * r * s) / segs, pos.y + offset]),
        gridColor,
      )
      this.line(
        Array.from({length: segs + 1}, (_, s) => [pos.x + offset, pos.y - r + (2 * r * s) / segs]),
        gridColor,
      )
    }
    return true
  }
  line(points, color) {
    let line = this.lines.children[this.n++]
    if (!line) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array(3 * 66), 3))
      line = new T.Line(geo, applyTacticalGroundDepthBias(new T.LineBasicMaterial(), 6.8))
      line.renderOrder = RENDER_ORDER.GROUND_GUIDE
      line.frustumCulled = false
      this.lines.add(line)
    }
    if (line.geometry.attributes.position.count < points.length) {
      line.geometry.dispose()
      line.geometry = new T.BufferGeometry()
      const capacity = T.MathUtils.ceilPowerOfTwo(points.length)
      line.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(3 * capacity), 3))
    }
    const attr = line.geometry.attributes.position
    points.forEach(([x, y], i) => attr.setXYZ(i, x, 1.3 + (this.heightAt?.(x, y) ?? 0), y))
    attr.needsUpdate = true
    line.geometry.setDrawRange(0, points.length)
    line.material.color.setHex(color)
    line.visible = true
  }
  circle(p, r, color) {
    const n = this.relief ? Math.max(64, Math.ceil(Math.PI * r / 4)) : 64
    this.line(Array.from({length: n + 1}, (_, i) => [p.x + r * Math.cos(i * 2 * Math.PI / n), p.y + r * Math.sin(i * 2 * Math.PI / n)]), color)
  }
  hasActivePings() {
    return this.clicks.active.length>0 || this.orderRig.hasActivePings() || this.#activeTacticalCount > 0
  }

  #ensureTacticalBeacon(index) {
    let item = this.#tacticalBeacons[index]
    if (item) return item
    const root = new T.Group()
    root.renderOrder = RENDER_ORDER.GROUND_GUIDE
    const pulseMat = applyTacticalGroundDepthBias(
      new T.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        toneMapped: false,
        blending: T.AdditiveBlending,
      }),
      6.8,
    )
    const pulseRing = new T.Mesh(SHARED_RING_GEO, pulseMat)
    pulseRing.rotation.x = -Math.PI / 2
    pulseRing.renderOrder = RENDER_ORDER.GROUND_GUIDE

    const innerMat = applyTacticalGroundDepthBias(
      new T.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
      6.8,
    )
    const innerRing = new T.Mesh(SHARED_RING_GEO, innerMat)
    innerRing.rotation.x = -Math.PI / 2
    innerRing.renderOrder = RENDER_ORDER.GROUND_GUIDE

    const beamMat = new T.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
    })
    const beam = new T.Mesh(SHARED_UNIT_CYL_OUTER, beamMat)
    beam.renderOrder = RENDER_ORDER.VFX_PROJECTILE

    const coreMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
    })
    const core = new T.Mesh(SHARED_BLAST_GEO, coreMat)
    core.renderOrder = RENDER_ORDER.VFX_PROJECTILE

    root.add(pulseRing, innerRing, beam, core)
    this.scene.add(root)
    item = {root, pulseRing, innerRing, beam, core, pulseMat, innerMat, beamMat, coreMat}
    this.#tacticalBeacons[index] = item
    return item
  }

  #drawTacticalPings(tacticalPings, heightAt) {
    const list = tacticalPings ?? []
    let active = 0
    for (let i = 0; i < list.length && active < 8; i++) {
      const tp = list[i]
      const age = tp.ageSec ?? 0
      const fade = age < 4.2 ? 1 : Math.max(0, 1 - (age - 4.2) / 1.3)
      if (fade <= 0.01) continue
      const beacon = this.#ensureTacticalBeacon(active++)
      const hex = tp.kind === 'attack' ? 0xff4538 : tp.kind === 'defend' ? 0x2ee8a5 : 0xffd84a
      const gy = heightAt?.(tp.x, tp.y) ?? 0
      const wave = (age * 1.35) % 1
      const bob = Math.sin(age * 5.2) * 5

      beacon.root.visible = true
      beacon.root.position.set(tp.x, gy + 1.2, tp.y)

      beacon.pulseMat.color.setHex(hex)
      beacon.pulseMat.opacity = fade * (1 - wave) * 0.82
      beacon.pulseRing.scale.setScalar(26 + wave * 96)

      beacon.innerMat.color.setHex(hex)
      beacon.innerMat.opacity = fade * 0.9
      beacon.innerRing.scale.setScalar(22 + Math.sin(age * 6.5) * 3)

      const beamH = 148
      beacon.beamMat.color.setHex(hex)
      beacon.beamMat.opacity = fade * (0.28 + 0.14 * (1 - wave))
      beacon.beam.position.set(0, beamH * 0.5, 0)
      beacon.beam.scale.set(4.5, beamH, 4.5)

      beacon.coreMat.color.setStyle(tp.color || '#ffffff')
      beacon.coreMat.opacity = fade * 0.92
      beacon.core.position.set(0, 26 + bob, 0)
      beacon.core.scale.set(6.5, 11, 6.5)
    }
    this.#activeTacticalCount = active
    for (let i = active; i < this.#tacticalBeacons.length; i++) {
      this.#tacticalBeacons[i].root.visible = false
    }
  }
  draw(view, ping, heightAt, time, nowSec = time, poses = null, hoverId = undefined) {
    const {mode, cursor, selection, frame, scenario, playerRace, tacticalPings}=view
    this.heightAt = heightAt
    this.relief = hasRelief(frame.map)
    this.n = 0
    this.disc.visible = false
    this.gridPad.visible = false
    let usedHoloPreview = false
    const race = scenario === 'sc2' ? (frame.playerRace ?? playerRace ?? 'terran') : 'terran'
    const rallyPoints = []
    let aoe = null
    const sc2Plan=sc2CastPreview(view,poses ?? frame.entities,hoverId)
    const casting=this.cast.draw(view,poses ?? frame.entities,hoverId,heightAt,time,this,sc2Plan)
    // Captured or scripted units may need an additional projection rig.
    for (const e of selection) {
      if (e.team!==(frame.viewerTeam??0)) continue
      if (e.kind==='sc2_raven') this.#prepareAbilityPlacement('sc2_auto_turret')
      if (e.kind==='sc2_queen' || e.kind==='sc2_creep_tumor') this.#prepareAbilityPlacement('sc2_creep_tumor')
    }
    let hasRallyModel=false
    this.rally.begin()
    this.scRally.begin()
    for (const e of selection) if (e.rally) {
      // Reforged marks the destination with a flag alone. SC2 owns its
      // textured route. Keep the generic line only in the legacy scenario.
      if (scenario!=='sc2' && !isWc3Kind(e.kind)) {
        const dx=e.rally.x-e.x, dz=e.rally.y-e.y
        const n=this.relief ? Math.max(1,Math.ceil(Math.hypot(dx,dz)/8)) : 1
        this.line(Array.from({length:n+1},(_,i)=>[e.x+dx*i/n,e.y+dz*i/n]),0x3aa8e8)
      }
      if (this.rally.place(e,time,heightAt,view.playing && !view.modal && frame.winner==null) ||
          scenario==='sc2' && this.scRally.place(e,race,time,this.relief ? heightAt : null)) hasRallyModel=true
      else rallyPoints.push(e.rally)
    }
    this.rally.end()
    this.scRally.end()
    this.orders.draw(view,poses ?? frame.entities,time,this.relief ? heightAt : null,race)
    // Active Liberator Defender Zones & Orbital Scanner Sweeps are rendered in 3D shader space by `TacticalFieldVfx`.
    if (cursor && mode.startsWith('build:')) {
      const kind = mode.slice(6), r = placementRadius(kind)
      const snappedGeyser = isGasExtractorKind(kind) ? findOpenGeyser(cursor, frame.entities) : undefined
      const previewPos = snappedGeyser ?? cursor
      const selfTeam = frame.viewerTeam ?? 0
      const allowed = siteAllowed(kind, cursor, frame.entities, selfTeam, frame.map, frame.creep, Boolean(frame.cheats?.mapRevealed), frame.lingeringSight, frame.allyTeams, frame.blightZones, frame.blight)
      const color = allowed ? 0x098758 : 0xcf2a19
      // Show friendly Pylon power fields when placing Protoss structures!
      if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator') {
        for (const e of frame.entities) {
          if (e.team === selfTeam && e.hp > 0 && (e.build ?? 1) >= 1) {
            if (e.kind === 'sc2_pylon') this.circle(e, 212, 0x2fb9ff)
            else if (e.kind === 'sc2_warp_prism_phasing') this.circle(e, 132, 0x2fb9ff)
          }
        }
      }
      usedHoloPreview = this.#syncHoloPreview(kind, previewPos, allowed, time)
      if (!usedHoloPreview) {
        this.disc.visible = true
        this.disc.position.set(previewPos.x, 1 + (this.heightAt?.(previewPos.x, previewPos.y) ?? 0), previewPos.y)
        this.disc.scale.setScalar(r)
        if (this.relief || this.discRaised) {
          const discFitKey = `${this.relief ? 1 : 0}:${Math.round(previewPos.x * 2)}:${Math.round(previewPos.y * 2)}:${r}`
          if (discFitKey !== this.#discFitKey) {
            fitRing(this.disc, this.relief ? heightAt : () => 0)
            this.#discFitKey = discFitKey
          }
        }
        this.discRaised = this.relief
        this.disc.material.color.setHex(color)
        this.circle(previewPos, r, color)
      }
      if (
        kind === 'turret' || kind === 'sc2_missile_turret' || kind === 'sc2_planetary_fortress' ||
        kind === 'sc2_photon_cannon' || kind === 'sc2_spine_crawler' || kind === 'sc2_spore_crawler'
      ) {
        this.circle(previewPos, D[kind].range, color)
      }
      if (kind === 'wc3_etrp') this.circle(previewPos, D[kind].range, color)
      if (kind === 'sc2_pylon') this.circle(previewPos, 212, 0x38d0ff)
      if (kind === 'sc2_bunker') this.circle(previewPos, 6 * 32, color)
    } else if (mode === 'heal') {
      const selfTeam = frame.viewerTeam ?? 0
      for (const e of selection) {
        if (e.kind === 'medic' && e.team === selfTeam) this.circle(e, MEDIC.range, 0x76e4da)
      }
    } else if (sc2Plan?.placement) {
      const {kind,center,allowed}=sc2Plan.placement
      usedHoloPreview=this.#syncHoloPreview(kind,center,allowed,time)
      if (!usedHoloPreview) this.circle(center,D[kind].r,allowed ? 0x098758 : 0xcf2a19)
    } else if (!casting && cursor && mode.startsWith('ability:')) {
      const abilityId = mode.slice(8)
      const caster = selection.find(e=>e.heroView?.actions.some(a=>a.id===abilityId))
      const skill = caster?.heroView.actions.find(a=>a.id===abilityId)
      if (caster && skill?.range && skill.range < 1200) this.circle(caster,skill.range,0x93cbeb)
      if (skill?.radius) {
        aoe = {pos:cursor,radius:skill.radius,offensive:skill.aim!=='ally'}
      } else if (abilityId==='hero:cast:Aent') {
        const free = findOpenGeyser(cursor,frame.entities)
        this.circle(free ?? cursor,free?.resource?.radius ?? 38,free ? 0x47d582 : 0xcf2a19)
      }
    }
    if (!usedHoloPreview && this.#previewKind) {
      this.#clearHoloPreview()
    }
    const nativeClick=this.clicks.draw(view,ping,poses ?? frame.entities,race,nowSec,heightAt)
    this.orderRig.update({
      ping:nativeClick || (hasRallyModel && ping?.kind==='rally') ? null : ping,
      race,
      nowSec,
      time,
      heightAt,
      relief: this.relief,
      poses: poses ?? frame.entities,
      rallyPoints,
      aoe,
    })
    this.#drawTacticalPings(tacticalPings, heightAt)
    const selfTeam = frame.viewerTeam ?? 0
    this.push.draw(selection, mode === 'push' ? cursor : null, time, heightAt, selfTeam)
    this.ghost.draw(selection, mode === 'ability:ghost_deploy' ? cursor : null, heightAt, selfTeam)
    for (let i = this.n; i < this.lines.children.length; i++) this.lines.children[i].visible = false
  }
  #prewarmed = false

  /** Pre-compile placement grid lines, gridPad, disc, baseGuide, and OrderFeedbackRig behind the loading screen. */
  async prewarm(renderer, camera, scene, fieldTarget = null, race = 'terran') {
    if (!renderer || !camera || !scene) return
    this.orderRig.prepareOrderTextures(race,tex=>safeInitTexture(renderer,tex))
    if (race==='terran') await this.#prepareAbilityPlacement('sc2_auto_turret')
    if (race==='zerg') await this.#prepareAbilityPlacement('sc2_creep_tumor')
    if (this.#prewarmed) return
    this.#prewarmed = true
    this.n = 0
    this.line([[0, 0], [10, 0]], 0x16df84)
    const sampleLine = this.lines.children[0]
    const prevDiscVis = this.disc.visible
    const prevPadVis = this.gridPad.visible
    const prevBaseVis = this.baseGuide.visible
    const holder = new T.Group()
    const tempNodes = [this.disc, this.gridPad, this.baseGuide, sampleLine].filter(Boolean)
    const prevParents = tempNodes.map(n => n.parent)
    const prevCulls = tempNodes.map(n => n.frustumCulled)
    for (const n of tempNodes) {
      n.visible = true
      n.frustumCulled = false
      holder.add(n)
    }
    await safeCompile(renderer, holder, camera, scene, fieldTarget)
    holder.clear()
    for (let i = 0; i < tempNodes.length; i++) {
      tempNodes[i].frustumCulled = prevCulls[i]
      prevParents[i]?.add(tempNodes[i])
    }
    this.disc.visible = prevDiscVis
    this.gridPad.visible = prevPadVis
    this.baseGuide.visible = prevBaseVis
    if (sampleLine) sampleLine.visible = false
    this.n = 0
    await this.orderRig.prewarm(renderer, camera, scene, fieldTarget, safeCompile, race)
  }

  dispose() {
    this.#clearHoloPreview()
    this.push.dispose()
    this.ghost.dispose()
    this.cast.dispose()
    this.rally.dispose()
    this.scRally.dispose()
    this.orders.dispose()
    this.clicks.dispose()
    this.orderRig.dispose()
    for (const b of this.#tacticalBeacons) release(b.root)
    this.#tacticalBeacons.length = 0
    this.#activeTacticalCount = 0
    release(this.disc)
    release(this.gridPad)
    release(this.baseGuide)
    for (const line of [...this.lines.children]) release(line)
    this.lines.removeFromParent()
  }
}
