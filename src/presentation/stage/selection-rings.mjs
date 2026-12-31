import * as T from 'three'
import {Fn, cameraProjectionMatrix, float, max, min, modelViewMatrix, positionLocal, vec4} from 'three/tsl'
import {ensureNodeMaterial} from '../models/tsl-node-material.mjs'
import {D} from '../../domain/shared.ts'

const TEAM_PALETTES = [
  // team 0: Balanced SC2 emerald green (50% midpoint: crisp luminous read without additive blowout)
  {rgb: [40, 206, 73], core: [162, 232, 170], hex: 0x28ce49},
  // team 1: Balanced SC2 tactical crimson
  {rgb: [226, 52, 39], core: [242, 158, 144], hex: 0xe23427},
  // team 2: Balanced SC2 resource amber-gold
  {rgb: [224, 178, 53], core: [240, 218, 150], hex: 0xe0b235},
]

const ACTION_PALETTES = {
  move:    {rgb: [42, 210, 77],  core: [168, 234, 174], hex: 0x2ad24d},
  ally:    {rgb: [42, 210, 77],  core: [168, 234, 174], hex: 0x2ad24d},
  attack:  {rgb: [228, 53, 38],  core: [244, 162, 146], hex: 0xe43526},
  patrol:  {rgb: [47, 184, 228], core: [170, 224, 242], hex: 0x2fb8e4},
  rally:   {rgb: [225, 180, 62], core: [242, 220, 160], hex: 0xe1b43e},
  harvest: {rgb: [225, 180, 62], core: [242, 220, 160], hex: 0xe1b43e},
}

const RING_R_UV = 0.90 // Nominal r=1.0 maps to 0.90 of quad half-extent so outer bloom never clips quad border

// Cache vertexNode by biasWorldUnits so all selection rings, placement grid lines,
// order decals, rally beacons, and AoE reticles share the exact same WebGPU pipeline.
const _tacticalBiasVertexNodes = new Map()

/**
 * Biases clip-space depth (`gl_Position.z`) toward the camera along the view ray without shifting screen XY,
 * so grounded selection rings & tactical decals never get sliced by 3D Zerg Creep veins or triangle slope chords
 * while remaining naturally occluded in 3D by unit bodies, structures, and cliff walls.
 */
export function applyTacticalGroundDepthBias(material, biasWorldUnits = 4.8) {
  const mat = ensureNodeMaterial(material)
  let vNode = _tacticalBiasVertexNodes.get(biasWorldUnits)
  if (!vNode) {
    const fBias = float(biasWorldUnits)
    vNode = Fn(() => {
      const mvPos = modelViewMatrix.mul(vec4(positionLocal, 1.0))
      const clipPos = cameraProjectionMatrix.mul(mvPos)
      const biasedClip = cameraProjectionMatrix.mul(vec4(mvPos.x, mvPos.y, min(float(-0.1), mvPos.z.add(fBias)), 1.0))
      const biasedZ = biasedClip.z.mul(clipPos.w.div(max(float(0.0001), biasedClip.w)))
      return vec4(clipPos.x, clipPos.y, biasedZ, clipPos.w)
    })()
    _tacticalBiasVertexNodes.set(biasWorldUnits, vNode)
  }
  mat.vertexNode = vNode
  return mat
}

function fitPlaneFootprint(mesh, baseX, baseY, baseZ, radius, heightAt) {
  const p = mesh.geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const wx = baseX + p.getX(i) * radius
    const wz = baseZ + p.getZ(i) * radius
    p.setY(i, heightAt(wx, wz) - baseY)
  }
  p.needsUpdate = true
  if (!mesh.geometry.userData.staticSphere) {
    mesh.geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 0), 3.5)
    mesh.geometry.userData.staticSphere = true
  }
}

function tierForRadius(r) {
  if (r <= 22) return 'small'
  if (r <= 44) return 'medium'
  return 'large'
}

/** Bake a 512x512 crisp SDF DataTexture for SC2 solid selection or 8-segment pre-selection hover ring. */
function bakeSelectionDataTexture(tier, teamIdx, dashed) {
  const S = tier === 'small' ? 384 : 512
  const data = new Uint8Array(S * S * 4)
  const pal = TEAM_PALETTES[teamIdx] ?? TEAM_PALETTES[2]
  const [mr, mg, mb] = pal.rgb
  const [cr, cg, cb] = pal.core

  const rimW = tier === 'small' ? 0.036 : tier === 'medium' ? 0.023 : 0.0145
  const center = (S - 1) * 0.5
  const invR = 1 / (S * 0.5 * RING_R_UV)
  const twoPi = Math.PI * 2

  // Both the solid ring and the eight-segment hover mask repeat after a
  // quarter turn. Rotate finished RGBA pixels rather than recomputing the
  // radial gradients and angular caps on first hover in the other quadrants.
  const pixels = new Uint32Array(data.buffer)
  for (let y = 0; y < S / 2; y++) {
    const dy = (y - center) * invR
    for (let x = 0; x < S / 2; x++) {
      const dx = (x - center) * invR
      const r = Math.hypot(dx, dy)
      const i = (y * S + x) * 4
      if (r > 1.09 || r < 0.58) continue

      const dRim = (r - 1.0) / rimW
      let rim = Math.exp(-dRim * dRim)
      const dHot = (r - 1.0) / (rimW * 0.45)
      let hot = Math.exp(-dHot * dHot)
      const dUnder = (r - 1.0) / (rimW * 1.65)
      let under = Math.exp(-dUnder * dUnder) * 0.34

      let innerLine = 0
      if (!dashed) {
        const dIn = (r - 0.89) / (rimW * 0.55)
        innerLine = Math.exp(-dIn * dIn) * 0.2
      }

      let fill = 0
      if (r < 1.0 && r > 0.62) {
        const t = (r - 0.62) / 0.38
        fill = t * t * (dashed ? 0.03 : tier === 'large' ? 0.085 : 0.12)
      }

      if (dashed) {
        // SC2 GameUIData: PreselectionSegmentCount=8, PreselectionSegmentPercentSolid=0.80
        const ang = Math.atan2(dy, dx)
        const segPhase = (((ang + Math.PI) / twoPi) * 8) % 1
        const cap = Math.min(segPhase, 0.78 - segPhase) * 34
        const mask = cap <= 0 ? 0 : cap >= 1 ? 1 : cap
        rim *= mask
        hot *= mask
        under *= mask
      }

      const lum = Math.min(1, rim + innerLine + fill)
      const maxOpacity = dashed ? 0.70 : tier === 'large' ? 0.84 : 0.86
      const alpha = Math.min(1, Math.max(under, lum * 1.02)) * maxOpacity
      if (alpha < 0.004) continue

      const colorWeight = Math.min(1, (rim * 1.3 + innerLine * 1.5 + fill * 2.3) / Math.max(0.001, Math.max(under, lum)))
      const hotMix = Math.min(1, hot * 0.58)
      const pr = mr * (1 - hotMix) + cr * hotMix
      const pg = mg * (1 - hotMix) + cg * hotMix
      const pb = mb * (1 - hotMix) + cb * hotMix

      data[i] = Math.min(255, Math.round(6 * (1 - colorWeight) + pr * colorWeight))
      data[i + 1] = Math.min(255, Math.round(9 * (1 - colorWeight) + pg * colorWeight))
      data[i + 2] = Math.min(255, Math.round(10 * (1 - colorWeight) + pb * colorWeight))
      data[i + 3] = Math.min(255, Math.round(alpha * 255))
      const rgba = pixels[i / 4]
      pixels[x * S + S - 1 - y] = rgba
      pixels[(S - 1 - y) * S + S - 1 - x] = rgba
      pixels[(S - 1 - x) * S + y] = rgba
    }
  }

  const tex = new T.DataTexture(data, S, S, T.RGBAFormat)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

/** Bake a 512x512 HD CanvasTexture (with headless DataTexture fallback) for racial click/rally/AoE decals. */
function bakeVectorDecalTexture(size, painter) {
  if (typeof document === 'undefined') {
    const fallback = new Uint8Array(16 * 16 * 4)
    const tex = new T.DataTexture(fallback, 16, 16, T.RGBAFormat)
    tex.needsUpdate = true
    return tex
  }
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    painter(ctx, size)
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

function strokeThreePass(ctx, pal, wMain, drawPath) {
  const [mr, mg, mb] = pal.rgb
  const [cr, cg, cb] = pal.core

  // Pass 1: Moderate tactical glow + dark contrast under-rim
  ctx.save()
  ctx.shadowColor = `rgba(${mr},${mg},${mb},0.48)`
  ctx.shadowBlur = wMain * 0.85
  ctx.strokeStyle = 'rgba(5, 8, 10, 0.58)'
  ctx.lineWidth = wMain * 1.52
  drawPath(ctx)
  ctx.restore()

  // Pass 2: Clean saturated tactical stroke
  ctx.save()
  ctx.strokeStyle = `rgba(${mr},${mg},${mb},0.94)`
  ctx.lineWidth = wMain
  drawPath(ctx)
  ctx.restore()

  // Pass 3: Balanced inner specular core
  ctx.save()
  ctx.strokeStyle = `rgba(${cr},${cg},${cb},0.70)`
  ctx.lineWidth = Math.max(1.4, wMain * 0.38)
  drawPath(ctx)
  ctx.restore()
}

function bakeOrderClickTexture(race, actionKey) {
  const pal = ACTION_PALETTES[actionKey] ?? ACTION_PALETTES.move
  return bakeVectorDecalTexture(512, (ctx, S) => {
    const c = S * 0.5
    const R = S * 0.39

    strokeThreePass(ctx, pal, 11.2, g => {
      if (race === 'zerg') {
        // Zerg: Organic serrated carapace-talon ring + bio-core
        g.beginPath()
        g.arc(c, c, R, 0, Math.PI * 2)
        g.stroke()

        const teeth = 10
        g.beginPath()
        for (let k = 0; k < teeth; k++) {
          const a0 = (k / teeth) * Math.PI * 2
          const aTip = a0 + 0.16
          const a1 = a0 + 0.33
          g.moveTo(c + Math.cos(a0) * (R * 0.98), c + Math.sin(a0) * (R * 0.98))
          g.lineTo(c + Math.cos(aTip) * (R * 0.63), c + Math.sin(aTip) * (R * 0.63))
          g.lineTo(c + Math.cos(a1) * (R * 0.95), c + Math.sin(a1) * (R * 0.95))
        }
        g.stroke()

        g.beginPath()
        g.arc(c, c, R * 0.14, 0, Math.PI * 2)
        g.stroke()
      } else if (race === 'protoss') {
        // Protoss: 3-bladed Khalai rune crest + inner triskelion arcs (LotV con5_void style)
        for (let k = 0; k < 3; k++) {
          const base = (k * 2 * Math.PI) / 3 - Math.PI / 2
          g.beginPath()
          g.arc(c, c, R, base - 0.66, base + 0.66)
          g.stroke()

          g.beginPath()
          g.moveTo(c + Math.cos(base - 0.42) * (R * 0.97), c + Math.sin(base - 0.42) * (R * 0.97))
          g.lineTo(c + Math.cos(base) * (R * 1.19), c + Math.sin(base) * (R * 1.19))
          g.lineTo(c + Math.cos(base + 0.42) * (R * 0.97), c + Math.sin(base + 0.42) * (R * 0.97))
          g.stroke()

          g.beginPath()
          g.arc(c, c, R * 0.52, base + 0.38, base + 1.71)
          g.stroke()
        }
        g.beginPath()
        g.arc(c, c, R * 0.11, 0, Math.PI * 2)
        g.stroke()
      } else {
        // Terran: 4-arc notched tactical ring + 4 chamfered corner brackets + center diamond (con_terran)
        for (let k = 0; k < 4; k++) {
          const base = k * (Math.PI / 2)
          g.beginPath()
          g.arc(c, c, R, base + 0.24, base + Math.PI / 2 - 0.24)
          g.stroke()

          g.beginPath()
          g.moveTo(c + Math.cos(base) * (R * 1.11), c + Math.sin(base) * (R * 1.11))
          g.lineTo(c + Math.cos(base) * (R * 0.72), c + Math.sin(base) * (R * 0.72))
          g.stroke()

          const cr = R * 0.64
          const sx = k === 0 || k === 3 ? 1 : -1
          const sy = k === 0 || k === 1 ? 1 : -1
          g.beginPath()
          g.moveTo(c + sx * cr * 0.42, c + sy * cr)
          g.lineTo(c + sx * cr * 0.82, c + sy * cr)
          g.lineTo(c + sx * cr, c + sy * cr * 0.82)
          g.lineTo(c + sx * cr, c + sy * cr * 0.42)
          g.stroke()
        }
        const d = R * 0.16
        g.beginPath()
        g.moveTo(c, c - d)
        g.lineTo(c + d, c)
        g.lineTo(c, c + d)
        g.lineTo(c - d, c)
        g.closePath()
        g.stroke()
      }
    })
  })
}

function bakeRippleTexture(actionKey) {
  const pal = ACTION_PALETTES[actionKey] ?? ACTION_PALETTES.move
  return bakeVectorDecalTexture(384, (ctx, S) => {
    const c = S * 0.5
    const R = S * 0.42
    const [mr, mg, mb] = pal.rgb
    const grad = ctx.createRadialGradient(c, c, R * 0.54, c, c, R * 1.05)
    grad.addColorStop(0, `rgba(${mr},${mg},${mb},0)`)
    grad.addColorStop(0.80, `rgba(${mr},${mg},${mb},0.14)`)
    grad.addColorStop(0.94, `rgba(${mr},${mg},${mb},0.74)`)
    grad.addColorStop(0.97, `rgba(${pal.core[0]},${pal.core[1]},${pal.core[2]},0.62)`)
    grad.addColorStop(1, `rgba(${mr},${mg},${mb},0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(c, c, R * 1.05, 0, Math.PI * 2)
    ctx.fill()
  })
}

function bakeChevronBladeTexture(actionKey) {
  const pal = ACTION_PALETTES[actionKey] ?? ACTION_PALETTES.move
  return bakeVectorDecalTexture(256, (ctx, S) => {
    const c = S * 0.5
    // Two stacked downward V-chevrons (`waypointmove.m3` / `waypointattack.m3` vertical 3D cue)
    strokeThreePass(ctx, pal, 9.8, g => {
      for (const [yOff, span] of [[-18, 56], [34, 44]]) {
        g.beginPath()
        g.moveTo(c - span, c + yOff - 28)
        g.lineTo(c, c + yOff + 24)
        g.lineTo(c + span, c + yOff - 28)
        g.stroke()
      }
    })
  })
}

function bakeAoeReticleTexture(race, offensive) {
  const pal = offensive
    ? {rgb: [226, 72, 40], core: [242, 176, 150]}
    : race === 'zerg'
      ? {rgb: [72, 210, 70], core: [174, 232, 170]}
      : {rgb: [53, 188, 228], core: [168, 224, 242]}

  return bakeVectorDecalTexture(512, (ctx, S) => {
    const c = S * 0.5
    const R = S * (0.5 * RING_R_UV)
    const [mr, mg, mb] = pal.rgb

    // Subtle interior tactical fill gradient
    const rg = ctx.createRadialGradient(c, c, R * 0.30, c, c, R)
    rg.addColorStop(0, `rgba(${mr},${mg},${mb},0.02)`)
    rg.addColorStop(0.80, `rgba(${mr},${mg},${mb},0.065)`)
    rg.addColorStop(0.98, `rgba(${mr},${mg},${mb},0.20)`)
    rg.addColorStop(1, `rgba(${mr},${mg},${mb},0)`)
    ctx.fillStyle = rg
    ctx.beginPath()
    ctx.arc(c, c, R, 0, Math.PI * 2)
    ctx.fill()

    strokeThreePass(ctx, pal, 7.0, g => {
      g.beginPath()
      g.arc(c, c, R, 0, Math.PI * 2)
      g.stroke()

      if (race === 'zerg') {
        // Zerg organic barbed inner vortex ticks
        const n = 16
        g.beginPath()
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2
          g.moveTo(c + Math.cos(a) * R, c + Math.sin(a) * R)
          g.lineTo(c + Math.cos(a + 0.14) * (R * 0.84), c + Math.sin(a + 0.14) * (R * 0.84))
        }
        g.stroke()
      } else if (race === 'protoss') {
        // Protoss 6-fold Khalai geometric rune ring
        g.beginPath()
        g.arc(c, c, R * 0.88, 0, Math.PI * 2)
        g.stroke()
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2
          g.beginPath()
          g.moveTo(c + Math.cos(a - 0.1) * (R * 0.88), c + Math.sin(a - 0.1) * (R * 0.88))
          g.lineTo(c + Math.cos(a) * (R * 1.04), c + Math.sin(a) * (R * 1.04))
          g.lineTo(c + Math.cos(a + 0.1) * (R * 0.88), c + Math.sin(a + 0.1) * (R * 0.88))
          g.stroke()
        }
      } else {
        // Terran precision degree-ticked outer ring + 4 center crosshair hairlines
        const ticks = 24
        g.beginPath()
        for (let i = 0; i < ticks; i++) {
          const a = (i / ticks) * Math.PI * 2
          const inner = i % 6 === 0 ? R * 0.78 : R * 0.9
          g.moveTo(c + Math.cos(a) * R, c + Math.sin(a) * R)
          g.lineTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner)
        }
        for (let k = 0; k < 4; k++) {
          const a = k * (Math.PI / 2)
          g.moveTo(c + Math.cos(a) * (R * 0.08), c + Math.sin(a) * (R * 0.08))
          g.lineTo(c + Math.cos(a) * (R * 0.24), c + Math.sin(a) * (R * 0.24))
        }
        g.stroke()
      }
    })
  })
}

function createVerticalCrossGeo() {
  const pos = new Float32Array([
    -0.5, 0, 0,  0.5, 0, 0,  0.5, 1, 0,
    -0.5, 0, 0,  0.5, 1, 0, -0.5, 1, 0,
    0, 0, -0.5,  0, 0, 0.5,  0, 1, 0.5,
    0, 0, -0.5,  0, 1, 0.5,  0, 1, -0.5,
  ])
  const uv = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ])
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.computeBoundingSphere()
  return geo
}

/**
 * Manages StarCraft II HD Selection Circles, 8-Segment Rotating Hover Pre-Selection Circles,
 * and Left-Click / Box-Select Snap-Pop Animations for all units, buildings, and resources.
 */
export class SelectionRingKit {
  heroRadius = null
  flatPlane = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  #inactive = new T.MeshBasicMaterial({visible: false})
  #solidMats = new Map()
  #hoverMats = new Map()
  #pulseStart = new Map()
  #prevSelected = new Set()
  #lastSelectSeq = -1
  #nowSec = 0

  #matKey(tier, team) {
    const t = team === 0 || team === 1 ? team : 2
    return `${tier}:${t}`
  }

  getSolidMaterial(radius, team) {
    const tier = tierForRadius(radius)
    const t = team === 0 || team === 1 ? team : 2
    const key = `${tier}:${t}`
    let mat = this.#solidMats.get(key)
    if (!mat) {
      mat = applyTacticalGroundDepthBias(
        new T.MeshBasicMaterial({
          map: bakeSelectionDataTexture(tier, t, false),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
        4.8,
      )
      this.#solidMats.set(key, mat)
    }
    return mat
  }

  getHoverMaterial(radius, team) {
    const tier = tierForRadius(radius)
    const t = team === 0 || team === 1 ? team : 2
    const key = `${tier}:${t}`
    let mat = this.#hoverMats.get(key)
    if (!mat) {
      mat = applyTacticalGroundDepthBias(
        new T.MeshBasicMaterial({
          map: bakeSelectionDataTexture(tier, t, true),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
        4.8,
      )
      this.#hoverMats.set(key, mat)
    }
    return mat
  }

  /** Nominal quad half-extent so the outer luminous rim lands at `entityRadius * 1.22`. */
  ringScaleFor(entityKind) {
    return (D[entityKind]?.r ?? 18) * (1.22 / RING_R_UV)
  }

  #heroRadiusFor(entity,isSelected) {
    if (entity.heroView?.level) return this.heroRadius?.(entity,isSelected)
  }

  selectionRadius(entity,isSelected) {
    return this.#heroRadiusFor(entity,isSelected) ?? (entity.resource?.radius || D[entity.kind]?.r || 18)*1.22
  }

  createMesh(entity, relief) {
    // Invisible rings can share an unmodified plane until the first
    // terrain fit. Keep the original subdivision even across a morph.
    const mesh = new T.Mesh(this.flatPlane, this.#inactive)
    if (relief) {
      const r = D[entity.kind]?.r ?? 18
      mesh.userData.reliefSteps = Math.max(4, Math.min(20, Math.ceil(r / 5)))
    }
    const s = this.ringScaleFor(entity.kind)
    mesh.scale.set(s, 1, s)
    mesh.position.y = 0.82
    mesh.renderOrder = 4
    mesh.visible = false
    return mesh
  }

  fitRelief(mesh, basePos, baseScale, sample) {
    if (mesh.geometry === this.flatPlane) {
      const steps = mesh.userData.reliefSteps
      if (!steps) return
      mesh.geometry = new T.PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2)
    }
    fitPlaneFootprint(mesh, basePos.x, basePos.y, basePos.z, baseScale, sample)
  }

  releaseRelief(mesh) {
    if (mesh.geometry === this.flatPlane) return
    mesh.geometry.dispose()
    mesh.geometry = this.flatPlane
  }

  beginFrame(selectedSet, nowSec, selectSeq = 0) {
    this.#nowSec = nowSec
    const reclicked = selectSeq !== this.#lastSelectSeq && this.#lastSelectSeq !== -1
    this.#lastSelectSeq = selectSeq

    for (const id of selectedSet) {
      if (reclicked || !this.#prevSelected.has(id)) {
        this.#pulseStart.set(id, nowSec)
      }
    }
    for (const id of this.#prevSelected) {
      if (!selectedSet.has(id)) this.#pulseStart.delete(id)
    }
    this.#prevSelected.clear()
    for (const id of selectedSet) this.#prevSelected.add(id)
  }

  updateActorRing(actor, entity, isSelected, isHovered, visualTeam = entity.team) {
    const ring = actor.ring
    if (!isSelected && !isHovered) {
      ring.visible = false
      return
    }

    ring.visible = true
    const r = D[entity.kind]?.r ?? 18
    const heroRadius = this.#heroRadiusFor(entity,isSelected)
    const radius=heroRadius ?? (entity.resource?.radius || r)*1.22
    const style=this.fieldStyle?.pick(radius,!isSelected)
    const baseScale=radius/(style?.fraction ?? RING_R_UV)
    if (style) {
      ring.fieldRingRadius=radius
      ring.fieldRingTime=this.#nowSec
    }
    // A selection or form change can resize a stationary hero's footprint.
    if (baseScale !== actor.ringScale) {
      actor.ringScale = baseScale
      if (actor.relief) actor.ringDirty = true
    }

    if (isSelected) {
      // The halo carries ownership. Green denotes selection for marked heroes.
      const team=heroRadius == null ? visualTeam : 0
      const solidMat=style?.materials[team] ?? this.getSolidMaterial(r,team)
      if (ring.material !== solidMat) ring.material = solidMat
      if (!actor.relief) ring.rotation.y = 0

      let mult = isHovered ? 1.028 : 1.0
      const started = this.#pulseStart.get(entity.id)
      if (started !== undefined) {
        const dt = this.#nowSec - started
        if (dt >= 0 && dt < 0.185) {
          const u = 1 - dt / 0.185
          mult += 0.17 * u * u * u
        } else {
          this.#pulseStart.delete(entity.id)
        }
      }
      // Keep Y scale = 1 so terrain relief Y vertex offsets never distort during snap-pop!
      ring.scale.set(baseScale * mult, 1, baseScale * mult)
    } else {
      const hoverMat = style?.materials[visualTeam] ?? this.getHoverMaterial(r, visualTeam)
      if (ring.material !== hoverMat) ring.material = hoverMat
      // Only spin around Y on flat ground; on relief meshes vertices carry world-aligned heights
      ring.rotation.y = style || actor.relief ? 0 : this.#nowSec * 0.58
      ring.scale.set(baseScale, 1, baseScale)
    }
  }

  hasActivePulses(nowSec) {
    for (const t0 of this.#pulseStart.values()) {
      if (nowSec - t0 < 0.22) return true
    }
    return false
  }

  dispose() {
    this.flatPlane.dispose()
    this.#inactive.dispose()
    for (const m of this.#solidMats.values()) {
      m.map?.dispose()
      m.dispose()
    }
    for (const m of this.#hoverMats.values()) {
      m.map?.dispose()
      m.dispose()
    }
    this.#solidMats.clear()
    this.#hoverMats.clear()
  }
}

/**
 * Manages StarCraft II HD Left-Click / Right-Click Ground & Target-Unit Confirmation Circles,
 * Persistent Racial Rally Beacons, and Rotating Racial Ground AoE Reticles.
 */
export class OrderFeedbackRig {
  root = new T.Group()
  #flatPlane = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  #reliefPlane = new T.PlaneGeometry(2, 2, 10, 10).rotateX(-Math.PI / 2)
  #aoeReliefPlane = new T.PlaneGeometry(2, 2, 18, 18).rotateX(-Math.PI / 2)
  #crossGeo = createVerticalCrossGeo()

  #orderTex = new Map()
  #rippleTex = new Map()
  #bladeTex = new Map()
  #aoeTex = new Map()

  #pings = []
  #rallyPool = []
  #aoeMesh = null
  #lastPingSeq = -1
  #lastLegacyAge = Infinity

  constructor(scene) {
    this.root.renderOrder = 6
    scene.add(this.root)
  }

  #getOrderTex(race, kind) {
    const key = `${race}:${kind}`
    let tex = this.#orderTex.get(key)
    if (!tex) {
      tex = bakeOrderClickTexture(race, kind)
      this.#orderTex.set(key, tex)
    }
    return tex
  }

  #getRippleTex(kind) {
    let tex = this.#rippleTex.get(kind)
    if (!tex) {
      tex = bakeRippleTexture(kind)
      this.#rippleTex.set(kind, tex)
    }
    return tex
  }

  #getBladeTex(kind) {
    let tex = this.#bladeTex.get(kind)
    if (!tex) {
      tex = bakeChevronBladeTexture(kind)
      this.#bladeTex.set(kind, tex)
    }
    return tex
  }

  #getAoeTex(race, offensive) {
    const key = `${race}:${offensive ? 'off' : 'util'}`
    let tex = this.#aoeTex.get(key)
    if (!tex) {
      tex = bakeAoeReticleTexture(race, offensive)
      this.#aoeTex.set(key, tex)
    }
    return tex
  }

  hasActivePings() {
    return this.#pings.length > 0
  }

  #pingPoolFlat = []
  #pingPoolRelief = []
  #aoeFitKey = ''

  #acquirePingRig(relief) {
    const pool = relief ? this.#pingPoolRelief : this.#pingPoolFlat
    if (pool.length > 0) return pool.pop()
    const decalGeo = relief ? this.#reliefPlane.clone() : this.#flatPlane
    const decalMat = applyTacticalGroundDepthBias(
      new T.MeshBasicMaterial({transparent: true, depthWrite: false}),
      6.8,
    )
    const decal = new T.Mesh(decalGeo, decalMat)
    decal.renderOrder = 7
    const rippleGeo = relief ? this.#reliefPlane.clone() : this.#flatPlane
    const rippleMat = applyTacticalGroundDepthBias(
      new T.MeshBasicMaterial({transparent: true, depthWrite: false}),
      6.8,
    )
    const ripple = new T.Mesh(rippleGeo, rippleMat)
    ripple.renderOrder = 6
    const bladeMat = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    })
    const blade = new T.Mesh(this.#crossGeo, bladeMat)
    blade.renderOrder = 8
    return {decal, ripple, blade, relief}
  }

  #spawnPing(ping, race, nowSec, relief, heightAt) {
    const kind = ping.kind ?? (ping.bad ? 'attack' : 'move')
    const isTarget = ping.targetId !== undefined

    // Cap concurrent pool to 12 rapid clicks (recycle oldest into pool first)
    if (this.#pings.length >= 12) {
      this.#recyclePingItem(this.#pings.shift())
    }

    const rig = this.#acquirePingRig(Boolean(relief))
    const {decal, ripple, blade} = rig
    const orderTex = this.#getOrderTex(race, kind)
    if (decal.material.map !== orderTex) {
      decal.material.map = orderTex
      decal.material.needsUpdate = true
    }
    const rippleTex = this.#getRippleTex(kind)
    if (ripple.material.map !== rippleTex) {
      ripple.material.map = rippleTex
      ripple.material.needsUpdate = true
    }
    decal.visible = true
    ripple.visible = true
    this.root.add(ripple, decal)

    if (!isTarget) {
      const bladeTex = this.#getBladeTex(kind)
      if (blade.material.map !== bladeTex) {
        blade.material.map = bladeTex
        blade.material.needsUpdate = true
      }
      blade.visible = true
      this.root.add(blade)
    } else {
      blade.visible = false
      blade.removeFromParent()
    }

    const item = {
      x: ping.x,
      y: ping.y,
      kind,
      race,
      born: nowSec,
      life: isTarget ? 0.54 : 0.46,
      targetId: ping.targetId,
      targetRadius: ping.targetRadius ?? 20,
      relief: Boolean(relief),
      rig,
      decal,
      ripple,
      blade: isTarget ? null : blade,
      fittedR: -1,
    }
    if (relief && heightAt && !isTarget) {
      const gy = heightAt(item.x, item.y)
      fitPlaneFootprint(ripple, item.x, gy, item.y, 26, heightAt)
      fitPlaneFootprint(decal, item.x, gy, item.y, 24, heightAt)
    }
    this.#pings.push(item)
  }

  #recyclePingItem(item) {
    if (!item) return
    item.decal.removeFromParent()
    item.ripple.removeFromParent()
    item.rig?.blade?.removeFromParent()
    const pool = item.relief ? this.#pingPoolRelief : this.#pingPoolFlat
    if (item.rig && pool.length < 12) {
      pool.push(item.rig)
      return
    }
    this.#disposePingRig(item.rig ?? item)
  }

  #disposePingRig(rig) {
    if (!rig) return
    rig.decal.removeFromParent()
    rig.ripple.removeFromParent()
    rig.decal.material.dispose()
    rig.ripple.material.dispose()
    if (rig.relief) {
      rig.decal.geometry.dispose()
      rig.ripple.geometry.dispose()
    }
    if (rig.blade) {
      rig.blade.removeFromParent()
      rig.blade.material.dispose()
    }
  }

  update({ping, race, nowSec, time, heightAt, relief, poses, rallyPoints, aoe}) {
    // 1. Detect newly issued left-click / right-click command ping
    if (ping) {
      if (ping.seq !== undefined) {
        if (ping.seq !== this.#lastPingSeq) {
          this.#lastPingSeq = ping.seq
          this.#spawnPing(ping, race, nowSec, relief, heightAt)
        }
      } else if (ping.age < this.#lastLegacyAge) {
        this.#spawnPing(ping, race, nowSec, relief, heightAt)
      }
      this.#lastLegacyAge = ping.age
    } else {
      this.#lastLegacyAge = Infinity
    }

    // Fast lookup of live interpolated entity poses so target-lock clicks follow moving units!
    let poseMap = null
    if (poses && this.#pings.some(p => p.targetId !== undefined)) {
      poseMap = new Map()
      for (const e of poses) poseMap.set(e.id, e)
    }

    // 2. Animate active click confirmation rings (in-place compaction, zero array allocation)
    let write = 0
    for (let i = 0; i < this.#pings.length; i++) {
      const item = this.#pings[i]
      const u = Math.max(0, (nowSec - item.born) / item.life)
      if (u >= 1) {
        this.#recyclePingItem(item)
        continue
      }

      if (item.targetId !== undefined && poseMap) {
        const target = poseMap.get(item.targetId)
        if (target) {
          item.x = target.x
          item.y = target.y
          item.targetRadius = D[target.kind]?.r ?? item.targetRadius
        }
      }

      const gy = (heightAt?.(item.x, item.y) ?? 0) + 1.05
      item.decal.position.set(item.x, gy, item.y)
      item.ripple.position.set(item.x, gy - 0.12, item.y)

      if (item.targetId !== undefined) {
        // SC2 Target Entity Confirmation: Double high-contrast lock blink + inward bracket snap!
        const baseR = Math.max(15, item.targetRadius * (1.24 / RING_R_UV))
        const ease = 1 - Math.pow(1 - Math.min(1, u * 1.45), 3)
        const lockR = baseR * (1.38 - 0.38 * ease)
        item.decal.scale.set(lockR, 1, lockR)
        if (!item.relief) {
          const spin = item.race === 'protoss' ? 0.85 : item.race === 'zerg' ? -0.7 : 0
          item.decal.rotation.y = spin * ease
        } else if (heightAt) {
          fitPlaneFootprint(item.decal, item.x, gy - 1.05, item.y, lockR, heightAt)
          fitPlaneFootprint(item.ripple, item.x, gy - 1.05, item.y, baseR, heightAt)
        }
        item.decal.material.opacity = (1 - u * u) * 0.85

        // Double pulse flash around the target unit/building's exact selection ring
        const pulseWave = 0.5 + 0.5 * Math.cos(u * Math.PI * 4)
        const flashR = baseR * (0.98 + 0.07 * pulseWave)
        item.ripple.scale.set(flashR, 1, flashR)
        item.ripple.material.opacity = Math.pow(1 - u, 0.80) * (0.29 + 0.55 * pulseWave)
      } else {
        // SC2 Ground Order Click: Contracting racial tactical reticle + subtle ripple + 3D descending chevron
        const ease = 1 - Math.pow(1 - u, 2.6)
        const contractR = 29.5 - 22 * ease
        item.decal.scale.set(contractR, 1, contractR)
        if (!item.relief) {
          const spin = item.race === 'protoss' ? 1.05 : item.race === 'zerg' ? -0.9 : 0.22
          item.decal.rotation.y = spin * ease
        }
        item.decal.material.opacity = u < 0.74 ? 0.88 : ((1 - u) / 0.26) * 0.88

        const expandR = 9 + 23.5 * Math.pow(u, 0.72)
        item.ripple.scale.set(expandR, 1, expandR)
        item.ripple.material.opacity = Math.pow(1 - u, 1.8) * 0.66

        if (item.blade) {
          const bu = Math.min(1, u / 0.66)
          if (bu >= 1) {
            item.blade.visible = false
          } else {
            item.blade.visible = true
            const drop = 1 - Math.pow(1 - bu, 2.4)
            item.blade.position.set(item.x, gy + (1 - drop) * 17, item.y)
            item.blade.scale.set(14 - 3.8 * drop, 14 - 2.8 * drop, 14 - 3.8 * drop)
            item.blade.rotation.y = Math.PI * 0.25
            item.blade.material.opacity = (1 - bu * bu) * 0.74
          }
        }
      }
      this.#pings[write++] = item
    }
    this.#pings.length = write

    // 3. Persistent Selected Building Rally Point Beacons
    const rCount = rallyPoints?.length ?? 0
    while (this.#rallyPool.length < rCount) {
      const mesh = new T.Mesh(
        this.#flatPlane,
        applyTacticalGroundDepthBias(
          new T.MeshBasicMaterial({transparent: true, depthWrite: false}),
          6.8,
        ),
      )
      mesh.renderOrder = 6
      this.root.add(mesh)
      this.#rallyPool.push({mesh, reliefGeo: null, tag: '', fitKey: ''})
    }
    for (let i = 0; i < this.#rallyPool.length; i++) {
      const slot = this.#rallyPool[i]
      if (i >= rCount) {
        slot.mesh.visible = false
        continue
      }
      const pt = rallyPoints[i]
      const wantedTag = `${race}:rally`
      if (slot.tag !== wantedTag) {
        slot.tag = wantedTag
        slot.mesh.material.map = this.#getOrderTex(race, 'rally')
        slot.mesh.material.needsUpdate = true
      }
      const gy = (heightAt?.(pt.x, pt.y) ?? 0) + 1.05
      const r = 17.0 + 1.0 * Math.sin(time * 3.4)
      slot.mesh.visible = true
      slot.mesh.position.set(pt.x, gy, pt.y)
      slot.mesh.scale.set(r, 1, r)
      slot.mesh.material.opacity = 0.76
      if (relief && heightAt) {
        if (!slot.reliefGeo) {
          slot.reliefGeo = this.#reliefPlane.clone()
          slot.mesh.geometry = slot.reliefGeo
          slot.fitKey = ''
        }
        slot.mesh.rotation.y = 0
        const fitKey = `${Math.round(pt.x * 2)}:${Math.round(pt.y * 2)}`
        if (slot.fitKey !== fitKey) {
          slot.fitKey = fitKey
          fitPlaneFootprint(slot.mesh, pt.x, gy - 1.05, pt.y, 17.5, heightAt)
        }
      } else {
        if (slot.reliefGeo) {
          slot.mesh.geometry = this.#flatPlane
          slot.reliefGeo.dispose()
          slot.reliefGeo = null
          slot.fitKey = ''
        }
        slot.mesh.rotation.y = time * 0.65
      }
    }

    // 4. Active Ground AoE Ability Targeting Reticle
    if (aoe && aoe.pos && aoe.radius > 0) {
      if (!this.#aoeMesh) {
        this.#aoeMesh = new T.Mesh(
          this.#aoeReliefPlane,
          applyTacticalGroundDepthBias(
            new T.MeshBasicMaterial({
              transparent: true,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
            }),
            6.8,
          ),
        )
        this.#aoeMesh.renderOrder = 6
        this.root.add(this.#aoeMesh)
      }
      const tex = this.#getAoeTex(race, aoe.offensive)
      if (this.#aoeMesh.material.map !== tex) {
        this.#aoeMesh.material.map = tex
        this.#aoeMesh.material.needsUpdate = true
      }
      const s = aoe.radius / RING_R_UV
      const gy = (heightAt?.(aoe.pos.x, aoe.pos.y) ?? 0) + 1.1
      this.#aoeMesh.visible = true
      this.#aoeMesh.position.set(aoe.pos.x, gy, aoe.pos.y)
      this.#aoeMesh.scale.set(s, 1, s)
      this.#aoeMesh.material.opacity = 0.80
      if (relief && heightAt) {
        if (this.#aoeMesh.geometry !== this.#aoeReliefPlane) {
          this.#aoeMesh.geometry = this.#aoeReliefPlane
          this.#aoeFitKey = ''
        }
        this.#aoeMesh.rotation.y = 0
        const aoeKey = `${Math.round(aoe.pos.x * 2)}:${Math.round(aoe.pos.y * 2)}:${Math.round(s * 2)}`
        if (aoeKey !== this.#aoeFitKey) {
          this.#aoeFitKey = aoeKey
          fitPlaneFootprint(this.#aoeMesh, aoe.pos.x, gy - 1.1, aoe.pos.y, s, heightAt)
        }
      } else {
        if (this.#aoeMesh.geometry !== this.#flatPlane) this.#aoeMesh.geometry = this.#flatPlane
        this.#aoeMesh.rotation.y = time * (race === 'zerg' ? -0.45 : 0.35)
      }
    } else if (this.#aoeMesh) {
      this.#aoeMesh.visible = false
    }
  }

  #prewarmed = false

  // The short click confirmation remains independent of the Shift queue.
  // Prepare all three local card textures, not just the first Move click.
  prepareOrderTextures(race,upload) {
    for (const kind of ['move','attack','patrol']) {
      upload(this.#getOrderTex(race,kind))
      upload(this.#getRippleTex(kind))
      upload(this.#getBladeTex(kind))
    }
    if (!this.#pingPoolRelief.length) this.#pingPoolRelief.push(this.#acquirePingRig(true))
  }

  /** Pre-compile move/attack/rally/AoE tactical decals & blade pipelines behind the loading screen. */
  async prewarm(renderer, camera, scene, fieldTarget = null, safeCompileFn = null, race = 'terran') {
    if (this.#prewarmed || !renderer || !camera || !scene || !safeCompileFn) return
    this.#prewarmed = true
    const rig = this.#acquirePingRig(false)
    rig.decal.material.map = this.#getOrderTex(race, 'move')
    rig.ripple.material.map = this.#getRippleTex('move')
    rig.blade.material.map = this.#getBladeTex('move')
    const holder = new T.Group()
    rig.decal.visible = rig.ripple.visible = rig.blade.visible = true
    rig.decal.frustumCulled = rig.ripple.frustumCulled = rig.blade.frustumCulled = false
    holder.add(rig.decal, rig.ripple, rig.blade)
    await safeCompileFn(renderer, holder, camera, scene, fieldTarget)
    holder.clear()
    rig.decal.visible = rig.ripple.visible = rig.blade.visible = false
    this.#pingPoolFlat.push(rig)
  }

  dispose() {
    for (const item of this.#pings) this.#disposePingRig(item.rig ?? item)
    this.#pings = []
    for (const rig of this.#pingPoolFlat) this.#disposePingRig(rig)
    this.#pingPoolFlat = []
    for (const rig of this.#pingPoolRelief) this.#disposePingRig(rig)
    this.#pingPoolRelief = []
    for (const slot of this.#rallyPool) {
      slot.mesh.removeFromParent()
      slot.mesh.material.dispose()
      slot.reliefGeo?.dispose()
    }
    this.#rallyPool = []
    if (this.#aoeMesh) {
      this.#aoeMesh.removeFromParent()
      this.#aoeMesh.material.dispose()
      this.#aoeMesh = null
    }
    this.#flatPlane.dispose()
    this.#reliefPlane.dispose()
    this.#aoeReliefPlane.dispose()
    this.#crossGeo.dispose()
    for (const m of [this.#orderTex, this.#rippleTex, this.#bladeTex, this.#aoeTex]) {
      for (const tex of m.values()) tex.dispose()
      m.clear()
    }
    this.root.removeFromParent()
  }
}
