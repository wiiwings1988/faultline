import * as T from 'three'
import {D, MEDIC, findOpenGeyser, isGasExtractorKind, isOnSc2Creep, siteAllowed, hasRelief} from '../../domain/shared.ts'
import {SC2_ABILITIES, isSc2ProtossKind, isSc2ZergKind} from '../../units/sc2-terran.ts'
import {RENDER_ORDER} from '../render-order.mjs'
import {PushGuide} from './push-guide.mjs'
import {GhostGuide} from './ghost-guide.mjs'
import {OrderFeedbackRig, applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {elevation} from './camera.mjs'

const UTILITY_AOE_ABILITIES = new Set(['scanner_sweep', 'blinding_cloud', 'guardian_shield'])

// Match makePad's outer strip (43 + 94) and its Z compression. The front
// access ramp is separate from the elliptical deck.
const PAD_RADIUS = 137, PAD_DEPTH = PAD_RADIUS * .91

function ribbon(a, b, r, color) {
  const d = b.clone().sub(a)
  const len = Math.max(0.1, d.length())
  const dir = d.normalize()
  const group = new T.Group()
  group.position.lerpVectors(a, b, .5)
  group.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
  const outer = new T.Mesh(
    new T.CylinderGeometry(r, r, len, 8),
    new T.MeshBasicMaterial({color, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending}),
  )
  const core = new T.Mesh(
    new T.CylinderGeometry(r * 0.36, r * 0.36, len, 6),
    new T.MeshBasicMaterial({color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending}),
  )
  group.add(outer, core)
  group.userData.mats = [outer.material, core.material]
  return group
}

function release(node) {
  node.removeFromParent()
  node.traverse?.(child => {
    child.geometry?.dispose()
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
    const startVec = muzzle
      ? new T.Vector3(muzzle.x, muzzle.y, muzzle.z)
      : new T.Vector3(f.x, floor + (f.type === 'mine' ? 12 : 20), f.y)
    const endFloor = f.tx !== undefined ? this.groundHeightAt(f.tx, f.ty) : floor
    const endVec = f.tx !== undefined ? new T.Vector3(f.tx, endFloor + 16, f.ty) : startVec.clone()

    // Route all SC2 weapons, 3D missiles, beams, abilities, mining & construction events
    // directly to the data-driven CASC Sc2VfxRuntime (never fallback to untextured Three.js shapes).
    if ((f.style || f.weaponEffect) && this.onSc2Event) {
      this.onSc2Event(f, startVec, endVec, t)
      return
    }
    if (f.type === 'shot' && this.onSc2Event && this.onSc2Event(f, startVec, endVec, t)) {
      return
    }

    // --- Legacy Faultline Classic / Training Archetypes Only ---
    const mine = f.type === 'mine', blast = f.type === 'blast', ready = f.type === 'ready'
    if (blast && f.tx === undefined && this.onHeroBlast?.(f.x, floor + 14, f.y, Math.max(0.85, (f.radius ?? 28) / 28), t)) {
      return
    }
    let mesh
    if (f.tx !== undefined) {
      const b = new T.Vector3(f.tx, endFloor + 15, f.ty)
      mesh = ribbon(startVec, b, mine ? .85 : 1.5, mine ? 0x42d6ff : f.team ? 0xff421d : 0xffb93b)
    } else {
      mesh = new T.Mesh(
        ready ? new T.RingGeometry(.93, 1, 32) : new T.IcosahedronGeometry(1, 1),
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
    this.active = this.active.filter(item => {
      const {mesh, t, life, size, ready, step} = item
      const u = Math.max(0, (time - t) / life)
      if (u >= 1) { release(mesh); return false }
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
      return true
    })
  }

  reset() {
    this.active.forEach(a => release(a.mesh))
    this.active = []
  }
}

/** Footprints and directions use the same data and ground axes as the rules. */
export class Guides {
  lines = new T.Group()
  #previewKind = ''
  #previewHolo = null
  #lastPreviewTime = null

  constructor(scene, sc2Factory = null) {
    this.scene = scene
    this.sc2 = sc2Factory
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

    const r = D[kind]?.r ?? 40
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
    return this.orderRig.hasActivePings()
  }
  draw({mode, cursor, selection, frame, scenario, playerRace}, ping, heightAt, time, nowSec = time, poses = null) {
    this.heightAt = heightAt
    this.relief = hasRelief(frame.map)
    this.n = 0
    this.disc.visible = false
    this.gridPad.visible = false
    let usedHoloPreview = false
    const race = scenario === 'sc2' ? (frame.playerRace ?? playerRace ?? 'terran') : 'terran'
    const rallyPoints = []
    let aoe = null
    for (const e of selection) if (e.rally) {
      const dx = e.rally.x - e.x, dz = e.rally.y - e.y
      const n = this.relief ? Math.max(1, Math.ceil(Math.hypot(dx, dz) / 8)) : 1
      this.line(Array.from({length: n + 1}, (_, i) => [e.x + dx * i / n, e.y + dz * i / n]), 0x3aa8e8)
      rallyPoints.push(e.rally)
    }
    // Active Liberator Defender Zones & Orbital Scanner Sweeps are rendered in 3D shader space by `TacticalFieldVfx`.
    if (cursor && mode.startsWith('build:')) {
      const kind = mode.slice(6), r = D[kind].r
      const snappedGeyser = isGasExtractorKind(kind) ? findOpenGeyser(cursor, frame.entities) : undefined
      const previewPos = snappedGeyser ?? cursor
      const allowed = siteAllowed(kind, cursor, frame.entities, 0, frame.map, frame.creep, Boolean(frame.cheats?.mapRevealed), frame.lingeringSight)
      const color = allowed ? 0x098758 : 0xcf2a19
      // Show friendly Pylon power fields when placing Protoss structures!
      if (isSc2ProtossKind(kind) && kind !== 'sc2_nexus' && kind !== 'sc2_pylon' && kind !== 'sc2_assimilator') {
        for (const e of frame.entities) {
          if (e.team === 0 && e.hp > 0 && (e.build ?? 1) >= 1) {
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
        if (this.relief || this.discRaised) fitRing(this.disc, this.relief ? heightAt : () => 0)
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
      if (kind === 'sc2_pylon') this.circle(previewPos, 212, 0x38d0ff)
      if (kind === 'sc2_bunker') this.circle(previewPos, 6 * 32, color)
    } else if (mode === 'heal') {
      for (const e of selection) {
        if (e.kind === 'medic' && e.team === 0) this.circle(e, MEDIC.range, 0x76e4da)
      }
    } else if (cursor && mode.startsWith('ability:')) {
      const ab = SC2_ABILITIES[mode.slice(8)]
      if (ab?.radius) {
        aoe = {pos: cursor, radius: ab.radius, offensive: !UTILITY_AOE_ABILITIES.has(ab.id)}
      } else if ((mode === 'ability:land_building' || mode === 'ability:root_crawler') && selection[0]) {
        const kind = selection[0].kind, r = D[kind].r
        const others = frame.entities.filter(a => a.id !== selection[0].id)
        const ok = siteAllowed(kind, cursor, others, 0, frame.map, frame.creep, Boolean(frame.cheats?.mapRevealed), frame.lingeringSight) &&
          (mode !== 'ability:root_crawler' || isOnSc2Creep(cursor, others, frame.creep))
        usedHoloPreview = this.#syncHoloPreview(kind, cursor, ok, time)
        if (!usedHoloPreview) {
          this.circle(cursor, r, ok ? 0x098758 : 0xcf2a19)
        }
      } else if ((mode === 'ability:build_creep_tumor' || mode === 'ability:spread_creep_tumor') && selection[0]) {
        const range = ab?.range ?? 320
        this.circle(selection[0], range, 0x9b5cf6)
        const ok = isOnSc2Creep(cursor, frame.entities, frame.creep) &&
          (mode !== 'ability:spread_creep_tumor' || Math.hypot(cursor.x - selection[0].x, cursor.y - selection[0].y) <= range + 20)
        usedHoloPreview = this.#syncHoloPreview('sc2_creep_tumor', cursor, ok, time)
        if (!usedHoloPreview) {
          this.circle(cursor, D.sc2_creep_tumor.r, ok ? 0x098758 : 0xcf2a19)
        }
      }
    }
    if (!usedHoloPreview && this.#previewKind) {
      this.#clearHoloPreview()
    }
    this.orderRig.update({
      ping,
      race,
      nowSec,
      time,
      heightAt,
      relief: this.relief,
      poses: poses ?? frame.entities,
      rallyPoints,
      aoe,
    })
    this.push.draw(selection, mode === 'push' ? cursor : null, time, heightAt)
    this.ghost.draw(selection, mode === 'ability:ghost_deploy' ? cursor : null, heightAt)
    for (const line of this.lines.children.slice(this.n)) line.visible = false
  }
  dispose() {
    this.#clearHoloPreview()
    this.push.dispose()
    this.ghost.dispose()
    this.orderRig.dispose()
    release(this.disc)
    release(this.gridPad)
    release(this.baseGuide)
    for (const line of [...this.lines.children]) release(line)
    this.lines.removeFromParent()
  }
}
