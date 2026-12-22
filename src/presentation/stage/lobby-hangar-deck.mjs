// Real-time 3D industrial hangar turntable, perforated steel-grate deck, tubular canyon guardrails,
// armored supply crates, and drifting foundry smoke plumes for the Versus Lobby stage.
import * as T from 'three'

function createHeightToNormalTexture(heightData, size, strength = 2.4) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const out = img.data
  const mask = size - 1

  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) & mask) * size
    const yc = y * size
    const yp = ((y + 1) & mask) * size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask
      const xp = (x + 1) & mask
      const tl = heightData[ym + xm]
      const tc = heightData[ym + x]
      const tr = heightData[ym + xp]
      const ml = heightData[yc + xm]
      const mr = heightData[yc + xp]
      const bl = heightData[yp + xm]
      const bc = heightData[yp + x]
      const br = heightData[yp + xp]

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength
      const nz = 1.0
      const inv = 1.0 / Math.hypot(dx, dy, nz)

      const idx = (yc + x) * 4
      out[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
      out[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
      out[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255)
      out[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function valueNoise(x, y) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
}

function fbm(x, y) {
  return (
    0.52 * valueNoise(x, y) +
    0.28 * valueNoise(x * 2.03 + 11.3, y * 2.03 + 7.1) +
    0.14 * valueNoise(x * 4.11 + 23.7, y * 4.11 + 19.4) +
    0.06 * valueNoise(x * 8.23 + 5.9, y * 8.23 + 31.2)
  )
}

/**
 * Generates a non-repeating 512x512 polar/cruciform PBR texture suite for the rotary steel-grate turntable:
 * - Slotted industrial steel bar-grating bays
 * - Cruciform & concentric welded cast-iron I-beam ribs with rivet rows
 * - Worn black & amber-ochre outer caution rim
 * - Sub-floor molten furnace glow bleeding strictly through the perforated grating slots
 */
function createTurntablePBRSuite(anisotropy) {
  const S = 512
  const half = S * 0.5
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  const emitCanvas = document.createElement('canvas')
  colorCanvas.width = colorCanvas.height = S
  roughCanvas.width = roughCanvas.height = S
  emitCanvas.width = emitCanvas.height = S

  const cCtx = colorCanvas.getContext('2d')
  const rCtx = roughCanvas.getContext('2d')
  const eCtx = emitCanvas.getContext('2d')
  const cImg = cCtx.createImageData(S, S)
  const rImg = rCtx.createImageData(S, S)
  const eImg = eCtx.createImageData(S, S)
  const height = new Float32Array(S * S)

  for (let y = 0; y < S; y++) {
    const ny = (y - half) / half
    for (let x = 0; x < S; x++) {
      const nx = (x - half) / half
      const r = Math.hypot(nx, ny)
      const ang = Math.atan2(ny, nx)
      const grime = fbm(nx * 5.2 + 4.1, ny * 5.2 + 8.7)
      const micro = valueNoise(x * 0.42, y * 0.42)

      // Structural cast-iron frame mask: outer collar, mid ring, center hub, and 8 radial I-beams
      const outerRim = r >= 0.915
      const outerBevel = r >= 0.875 && r < 0.915
      const midRing = Math.abs(r - 0.56) < 0.034
      const innerHub = r < 0.165
      const crossBeam = Math.abs(nx) < 0.052 || Math.abs(ny) < 0.052
      const diagDist = Math.min(Math.abs(nx - ny), Math.abs(nx + ny)) * 0.7071
      const diagBeam = diagDist < 0.036 && r > 0.16 && r < 0.88

      // Boot-wear polish around the left/right hero stances
      const leftWear = Math.exp(-((nx + 0.46) ** 2 + (ny - 0.11) ** 2) * 14.0)
      const rightWear = Math.exp(-((nx - 0.48) ** 2 + (ny + 0.09) ** 2) * 14.0)
      const wear = Math.min(1, (leftWear + rightWear) * 0.65)

      let cr = 46
      let cg = 49
      let cb = 54
      let rough = 0.54
      let h = 0.62
      let er = 0
      let eg = 0
      let eb = 0

      if (outerRim) {
        // Weathered diagonal black & amber-brass caution segments around turntable edge
        const stripe = Math.sin(ang * 28.0 + r * 26.0)
        const isHazard = stripe > 0.05
        const scuff = fbm(nx * 14.0 + 2.0, ny * 14.0 + 9.0)
        if (isHazard && scuff < 0.68) {
          cr = 152 - grime * 48
          cg = 104 - grime * 36
          cb = 38 - grime * 14
          rough = 0.58 + grime * 0.22
        } else {
          cr = 34 + micro * 10
          cg = 36 + micro * 10
          cb = 40 + micro * 11
          rough = 0.64
        }
        h = 0.86 - (r > 0.975 ? 0.18 : 0)
      } else if (outerBevel || midRing || innerHub || crossBeam || diagBeam) {
        // Heavy brushed cast-iron structural ribs (`Human-Materials.md` warm iron + dark steel)
        const base = 58 + grime * 22 + wear * 18 + (micro - 0.5) * 10
        cr = base * 1.01
        cg = base * 1.0
        cb = base * 0.98
        rough = 0.42 + grime * 0.24 - wear * 0.12
        h = innerHub ? 0.84 : 0.78

        // Subtle diamond tread studs on main cross-beams
        if ((crossBeam || innerHub) && !midRing) {
          const tx = ((x % 12) / 12) - 0.5
          const ty = ((y % 12) / 12) - 0.5
          const d1 = Math.max(0, 1 - (Math.abs(tx * 2.4) + Math.abs(ty * 0.9)) * 2.2)
          const stud = ((x >> 3) + (y >> 3)) & 1 ? d1 : Math.max(0, 1 - (Math.abs(tx * 0.9) + Math.abs(ty * 2.4)) * 2.2)
          h += stud * 0.11
          cr += stud * 14
          cg += stud * 14
          cb += stud * 13
          rough -= stud * 0.06
        }
      } else {
        // Perforated steel bar-grating bay
        // Steel bearing bars every 7 px, twisted cross-rods every 26 px
        const barPhase = (x + ((y >> 5) & 1)) % 7
        const crossPhase = y % 26
        const isBearingBar = barPhase < 2.35
        const isCrossRod = crossPhase < 2.1

        if (isBearingBar || isCrossRod) {
          const barTop = isBearingBar ? 1.0 - Math.abs(barPhase - 1.0) * 0.35 : 0.82
          const steel = (52 + grime * 20 + wear * 22) * barTop + (micro - 0.5) * 8
          cr = steel * 1.01
          cg = steel * 1.0
          cb = steel * 1.02
          rough = 0.35 + grime * 0.22 - wear * 0.09
          h = isBearingBar ? 0.66 : 0.56
        } else {
          // Deep perforated slot opening into the sub-floor furnace pit
          cr = 8 + grime * 5
          cg = 9 + grime * 5
          cb = 11 + grime * 6
          rough = 0.94
          h = 0.04

          // Warm molten sub-pit glow bleeding up through inner & rear grating slots
          const ventGlow =
            Math.max(0, 1 - r * 1.18) * (0.45 + 0.55 * fbm(nx * 3.8 + 1.7, ny * 3.8 - 2.3)) +
            Math.max(0, -ny * 0.48) * Math.max(0, 1 - r * 1.05)
          const glow = Math.min(1, ventGlow * 1.15)
          er = Math.round(232 * glow * glow)
          eg = Math.round(92 * glow * glow)
          eb = Math.round(22 * glow * glow)
        }
      }

      const idx = (y * S + x) * 4
      cImg.data[idx] = Math.max(0, Math.min(255, Math.round(cr)))
      cImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)))
      cImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)))
      cImg.data[idx + 3] = 255

      const rv = Math.max(20, Math.min(250, Math.round(rough * 255)))
      rImg.data[idx] = rv
      rImg.data[idx + 1] = rv
      rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255

      eImg.data[idx] = er
      eImg.data[idx + 1] = eg
      eImg.data[idx + 2] = eb
      eImg.data[idx + 3] = 255

      height[y * S + x] = h
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  eCtx.putImageData(eImg, 0, 0)

  const map = new T.CanvasTexture(colorCanvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = anisotropy

  const roughnessMap = new T.CanvasTexture(roughCanvas)
  roughnessMap.anisotropy = anisotropy

  const emissiveMap = new T.CanvasTexture(emitCanvas)
  emissiveMap.colorSpace = T.SRGBColorSpace
  emissiveMap.anisotropy = anisotropy

  const normalMap = createHeightToNormalTexture(height, S, 2.8)
  normalMap.wrapS = normalMap.wrapT = T.ClampToEdgeWrapping
  normalMap.anisotropy = anisotropy

  return {map, roughnessMap, emissiveMap, normalMap}
}

/**
 * Generates a tileable 512x512 heavy steel hangar apron diamond-plate & panel-seam PBR suite.
 */
function createApronPBRSuite(anisotropy) {
  const S = 512
  const colorCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  colorCanvas.width = colorCanvas.height = S
  roughCanvas.width = roughCanvas.height = S

  const cCtx = colorCanvas.getContext('2d')
  const rCtx = roughCanvas.getContext('2d')
  const cImg = cCtx.createImageData(S, S)
  const rImg = rCtx.createImageData(S, S)
  const height = new Float32Array(S * S)

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // Periodic 4-octave grime so tiling seams never appear
      const u = (x / S) * Math.PI * 2
      const v = (y / S) * Math.PI * 2
      const grime =
        0.5 +
        0.22 * Math.sin(u * 2 + 0.7) * Math.cos(v * 2 - 0.4) +
        0.15 * Math.sin(u * 5 - v * 3 + 1.9) +
        0.11 * (valueNoise((x % 128) * 0.12, (y % 128) * 0.12) - 0.5)
      const micro = valueNoise(x * 0.5, y * 0.5)

      // Heavy welded steel plate joints every 128 px + drainage grate strip
      const px = x % 128
      const py = y % 128
      const seam = px < 3 || px > 125 || py < 3 || py > 125
      const bevel = !seam && (px < 8 || px > 120 || py < 8 || py > 120)
      const drainZone = y >= 232 && y <= 280
      const drainSlot = drainZone && y >= 240 && y <= 272 && x % 10 >= 4

      let base = 42 + grime * 18 + (micro - 0.5) * 7
      let rough = 0.48 + grime * 0.24
      let h = 0.65

      if (seam) {
        base = 16 + grime * 6
        rough = 0.88
        h = 0.18
      } else if (drainSlot) {
        base = 10
        rough = 0.94
        h = 0.06
      } else if (bevel || drainZone) {
        base += 8
        rough -= 0.07
        h = 0.74
      } else {
        // Diamond tread pattern inside steel apron bays
        const tx = ((x % 16) / 16) - 0.5
        const ty = ((y % 16) / 16) - 0.5
        const alt = ((x >> 4) + (y >> 4)) & 1
        const stud = alt
          ? Math.max(0, 1 - (Math.abs(tx * 2.5) + Math.abs(ty * 0.95)) * 2.3)
          : Math.max(0, 1 - (Math.abs(tx * 0.95) + Math.abs(ty * 2.5)) * 2.3)
        h += stud * 0.12
        base += stud * 11
        rough -= stud * 0.08
      }

      const idx = (y * S + x) * 4
      cImg.data[idx] = Math.max(0, Math.min(255, Math.round(base * 1.01)))
      cImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(base * 1.0)))
      cImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(base * 1.03)))
      cImg.data[idx + 3] = 255

      const rv = Math.max(24, Math.min(250, Math.round(rough * 255)))
      rImg.data[idx] = rv
      rImg.data[idx + 1] = rv
      rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255

      height[y * S + x] = h
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const map = new T.CanvasTexture(colorCanvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = anisotropy

  const roughnessMap = new T.CanvasTexture(roughCanvas)
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping
  roughnessMap.anisotropy = anisotropy

  const normalMap = createHeightToNormalTexture(height, S, 2.5)
  normalMap.anisotropy = anisotropy

  return {map, roughnessMap, normalMap}
}

function createSmokePuffTexture() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(S, S)
  const half = S * 0.5

  for (let y = 0; y < S; y++) {
    const ny = (y - half) / half
    for (let x = 0; x < S; x++) {
      const nx = (x - half) / half
      const r = Math.hypot(nx, ny)
      const n = fbm(nx * 2.6 + 3.4, ny * 2.6 + 6.1)
      const falloff = Math.max(0, 1 - r * (1.02 + (n - 0.5) * 0.42))
      const alpha = Math.pow(falloff, 1.85) * (0.55 + 0.45 * n)
      const idx = (y * S + x) * 4
      img.data[idx] = 255
      img.data[idx + 1] = 255
      img.data[idx + 2] = 255
      img.data[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)))
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function buildPipeGuardrail(xStart, xEnd, zPos, baseY, material, disposables) {
  const group = new T.Group()
  const span = Math.abs(xEnd - xStart)
  const dir = Math.sign(xEnd - xStart) || 1
  const postCount = Math.max(2, Math.round(span / 9.2) + 1)
  const topY = 4.65
  const midY = 2.45

  const postGeo = new T.CylinderGeometry(0.24, 0.27, topY, 10)
  const flangeGeo = new T.CylinderGeometry(0.58, 0.64, 0.24, 10)
  const railGeo = new T.CylinderGeometry(0.21, 0.21, span + 0.35, 10).rotateZ(Math.PI / 2)
  disposables.geometries.push(postGeo, flangeGeo, railGeo)

  for (let i = 0; i < postCount; i++) {
    const px = xStart + dir * (span * (i / (postCount - 1)))
    const post = new T.Mesh(postGeo, material)
    post.position.set(px, baseY + topY * 0.5, zPos)
    post.castShadow = true
    post.receiveShadow = true

    const flange = new T.Mesh(flangeGeo, material)
    flange.position.set(px, baseY + 0.12, zPos)
    flange.castShadow = true
    flange.receiveShadow = true
    group.add(post, flange)
  }

  const cx = (xStart + xEnd) * 0.5
  const topRail = new T.Mesh(railGeo, material)
  topRail.position.set(cx, baseY + topY, zPos)
  topRail.castShadow = true
  topRail.receiveShadow = true

  const midRail = new T.Mesh(railGeo, material)
  midRail.position.set(cx, baseY + midY, zPos)
  midRail.castShadow = true
  midRail.receiveShadow = true

  group.add(topRail, midRail)
  return group
}

function buildArmoredCrate(w, h, d, bodyMat, trimMat, disposables) {
  const group = new T.Group()
  const coreGeo = new T.BoxGeometry(w, h, d)
  const lidGeo = new T.BoxGeometry(w * 1.035, h * 0.15, d * 1.035)
  const ribGeo = new T.BoxGeometry(w * 1.04, h * 0.72, d * 0.14)
  disposables.geometries.push(coreGeo, lidGeo, ribGeo)

  const core = new T.Mesh(coreGeo, bodyMat)
  core.position.y = h * 0.5
  core.castShadow = true
  core.receiveShadow = true

  const lid = new T.Mesh(lidGeo, trimMat)
  lid.position.y = h * 0.92
  lid.castShadow = true
  lid.receiveShadow = true

  const ribA = new T.Mesh(ribGeo, trimMat)
  ribA.position.set(0, h * 0.45, -d * 0.28)
  ribA.castShadow = true
  ribA.receiveShadow = true

  const ribB = new T.Mesh(ribGeo, trimMat)
  ribB.position.set(0, h * 0.45, d * 0.28)
  ribB.castShadow = true
  ribB.receiveShadow = true

  group.add(core, lid, ribA, ribB)
  return group
}

// The legacy hangar and the offline baker share the original texture source.
// The command room supplies predecoded maps without loading them in legacy mode.
export function createDeckTextures(anisotropy = 4) {
  return {
    turntablePBR: createTurntablePBRSuite(anisotropy),
    apronPBR: createApronPBRSuite(anisotropy),
    smokeTex: createSmokePuffTexture(),
  }
}

export class LobbyHangarDeck {
  stationaryRoot = new T.Group()
  rotaryRoot = new T.Group()
  smokePlumes = []
  disposables = {geometries: [], materials: [], textures: []}
  built = false

  ensureBuilt(anisotropy = 4, textureKits) {
    if (this.built) return
    this.built = true

    const {turntablePBR, apronPBR, smokeTex} =
      textureKits ? textureKits.deck(anisotropy) : createDeckTextures(anisotropy)
    this.disposables.textures.push(
      turntablePBR.map,
      turntablePBR.roughnessMap,
      turntablePBR.emissiveMap,
      turntablePBR.normalMap,
      apronPBR.map,
      apronPBR.roughnessMap,
      apronPBR.normalMap,
      smokeTex,
    )

    // 1. Rotary Perforated Steel-Grate Inspection Platform (`Y = 0.0`, inside `this.turntable`)
    const turntableMat = new T.MeshStandardMaterial({
      map: turntablePBR.map,
      normalMap: turntablePBR.normalMap,
      normalScale: new T.Vector2(1.32, 1.32),
      roughnessMap: turntablePBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.82,
      emissive: new T.Color(0xffffff),
      emissiveMap: turntablePBR.emissiveMap,
      emissiveIntensity: 0.92,
      envMapIntensity: 0.95,
    })

    const castIronMat = new T.MeshStandardMaterial({
      color: 0x3b3f45,
      roughness: 0.48,
      metalness: 0.84,
      envMapIntensity: 0.92,
    })

    const darkIronMat = new T.MeshStandardMaterial({
      color: 0x26292d,
      roughness: 0.56,
      metalness: 0.78,
      envMapIntensity: 0.85,
    })

    const hazardTrimMat = new T.MeshStandardMaterial({
      color: 0x8f6624,
      roughness: 0.54,
      metalness: 0.46,
      envMapIntensity: 0.72,
    })

    const subPitGlowMat = new T.MeshStandardMaterial({
      color: 0x120b08,
      roughness: 0.9,
      metalness: 0.2,
      emissive: new T.Color(0xd95818),
      emissiveIntensity: 0.85,
    })

    const apronMat = new T.MeshStandardMaterial({
      map: apronPBR.map,
      normalMap: apronPBR.normalMap,
      normalScale: new T.Vector2(1.18, 1.18),
      roughnessMap: apronPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.8,
      envMapIntensity: 0.88,
    })

    this.turntableMat = turntableMat
    this.subPitGlowMat = subPitGlowMat
    this.disposables.materials.push(
      turntableMat,
      castIronMat,
      darkIronMat,
      hazardTrimMat,
      subPitGlowMat,
      apronMat,
    )

    // Planar top cap with exact [-R..+R] UV mapping so our 1:1 polar grating texture maps cleanly
    const R = 24.45
    const topDiskGeo = new T.CircleGeometry(R, 64).rotateX(-Math.PI / 2)
    const rimSideGeo = new T.CylinderGeometry(R, R * 0.985, 0.44, 64, 1, true)
    const rimLipGeo = new T.TorusGeometry(R - 0.34, 0.22, 10, 64).rotateX(Math.PI / 2)
    const lugGeo = new T.BoxGeometry(1.75, 0.34, 1.15)
    this.disposables.geometries.push(topDiskGeo, rimSideGeo, rimLipGeo, lugGeo)

    const topDisk = new T.Mesh(topDiskGeo, turntableMat)
    topDisk.receiveShadow = true

    const rimSide = new T.Mesh(rimSideGeo, darkIronMat)
    rimSide.position.y = -0.22
    rimSide.receiveShadow = true

    const rimLip = new T.Mesh(rimLipGeo, castIronMat)
    rimLip.position.y = 0.03
    rimLip.castShadow = true
    rimLip.receiveShadow = true

    this.rotaryRoot.add(topDisk, rimSide, rimLip)

    // 8 radial heavy cast-iron locking clamps around outer perimeter (rotates visibly with drag!)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI * 0.125
      const lug = new T.Mesh(lugGeo, i % 2 === 0 ? castIronMat : hazardTrimMat)
      lug.position.set(Math.cos(a) * (R - 0.72), 0.15, Math.sin(a) * (R - 0.72))
      lug.rotation.y = -a
      lug.castShadow = true
      lug.receiveShadow = true
      this.rotaryRoot.add(lug)
    }

    // 2. Stationary Hangar Apron, Recessed Rotary Pit Collar, Cliff Curb, Guardrails & Crates
    // Sunken sub-pit ring visible through the 0.42-unit rotary mechanical gap (`R = 24.45 .. 24.9`)
    const pitFloorGeo = new T.RingGeometry(23.2, 26.8, 64).rotateX(-Math.PI / 2)
    const collarGeo = new T.RingGeometry(24.9, 26.7, 64).rotateX(-Math.PI / 2)
    const collarRimGeo = new T.TorusGeometry(24.95, 0.24, 10, 64).rotateX(Math.PI / 2)
    const boltGeo = new T.CylinderGeometry(0.18, 0.18, 0.16, 6)
    this.disposables.geometries.push(pitFloorGeo, collarGeo, collarRimGeo, boltGeo)

    const pitFloor = new T.Mesh(pitFloorGeo, subPitGlowMat)
    pitFloor.position.y = -0.34
    this.stationaryRoot.add(pitFloor)

    const collar = new T.Mesh(collarGeo, darkIronMat)
    collar.position.y = -0.06
    collar.receiveShadow = true
    this.stationaryRoot.add(collar)

    const collarRim = new T.Mesh(collarRimGeo, castIronMat)
    collarRim.position.y = 0.04
    collarRim.castShadow = true
    collarRim.receiveShadow = true
    this.stationaryRoot.add(collarRim)

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      const bolt = new T.Mesh(boltGeo, castIronMat)
      bolt.position.set(Math.cos(a) * 25.85, 0.02, Math.sin(a) * 25.85)
      bolt.castShadow = true
      bolt.receiveShadow = true
      this.stationaryRoot.add(bolt)
    }

    // Wide outer hangar apron (`Z = -28.6 .. +56`) with genuine circular rotary pit cutout (`R = 25.35`)
    const apronW = 196
    const zRear = -28.6
    const zFront = 56.0
    // Shape sits in XY before rotateX(-PI/2), where Y_2d maps to -Z_3d
    const apronShape = new T.Shape()
    apronShape.moveTo(-apronW * 0.5, -zFront)
    apronShape.lineTo(apronW * 0.5, -zFront)
    apronShape.lineTo(apronW * 0.5, -zRear)
    apronShape.lineTo(-apronW * 0.5, -zRear)
    apronShape.closePath()
    const pitHole = new T.Path()
    pitHole.absarc(0, 0, 25.35, 0, Math.PI * 2, true)
    apronShape.holes.push(pitHole)

    const apronGeo = new T.ShapeGeometry(apronShape, 64)
    const apronUv = apronGeo.attributes.uv
    for (let i = 0; i < apronUv.count; i++) {
      apronUv.setXY(i, apronUv.getX(i) / 30.0, apronUv.getY(i) / 30.0)
    }
    apronGeo.rotateX(-Math.PI / 2)
    this.disposables.geometries.push(apronGeo)
    const apron = new T.Mesh(apronGeo, apronMat)
    apron.position.y = -0.1
    apron.receiveShadow = true
    this.stationaryRoot.add(apron)

    // Raised rear canyon drop-off steel curb (`Z = -28.3`) + vertical cliff fascia so no gap ever shows beneath
    const curbGeo = new T.BoxGeometry(apronW, 0.72, 1.15)
    const fasciaGeo = new T.BoxGeometry(apronW, 6.0, 0.8)
    const sillGeo = new T.BoxGeometry(35.0, 0.36, 1.45)
    this.disposables.geometries.push(curbGeo, fasciaGeo, sillGeo)

    const curb = new T.Mesh(curbGeo, darkIronMat)
    curb.position.set(0, 0.22, -28.3)
    curb.castShadow = true
    curb.receiveShadow = true

    const fascia = new T.Mesh(fasciaGeo, darkIronMat)
    fascia.position.set(0, -3.1, -28.65)

    // Low central embarkation wheel-stop sill (`X = -17.5 .. +17.5`) keeping central canyon glow unobstructed
    const centerSill = new T.Mesh(sillGeo, hazardTrimMat)
    centerSill.position.set(0, 0.48, -28.25)
    centerSill.castShadow = true
    centerSill.receiveShadow = true

    this.stationaryRoot.add(curb, fascia, centerSill)

    // Twin-rail 3D tubular steel guardrails flanking the central canyon drop-off
    const leftRail = buildPipeGuardrail(-74, -19.2, -28.15, 0.58, castIronMat, this.disposables)
    const rightRail = buildPipeGuardrail(19.2, 74, -28.15, 0.58, castIronMat, this.disposables)
    this.stationaryRoot.add(leftRail, rightRail)

    // Flanking 3D armored military supply crates along the outer deck edges
    const crateL1 = buildArmoredCrate(7.6, 5.2, 6.2, darkIronMat, castIronMat, this.disposables)
    crateL1.position.set(-34.8, -0.14, -21.2)
    crateL1.rotation.y = 0.19

    const crateL2 = buildArmoredCrate(8.4, 5.6, 6.6, castIronMat, darkIronMat, this.disposables)
    crateL2.position.set(-43.2, -0.14, -16.4)
    crateL2.rotation.y = -0.08

    const crateL3 = buildArmoredCrate(6.8, 4.6, 5.6, darkIronMat, hazardTrimMat, this.disposables)
    crateL3.position.set(-40.4, 5.45, -18.2)
    crateL3.rotation.y = 0.12

    const crateR1 = buildArmoredCrate(7.4, 5.0, 6.0, castIronMat, darkIronMat, this.disposables)
    crateR1.position.set(34.2, -0.14, -21.8)
    crateR1.rotation.y = -0.22

    const crateR2 = buildArmoredCrate(8.6, 5.8, 6.8, darkIronMat, castIronMat, this.disposables)
    crateR2.position.set(42.8, -0.14, -16.6)
    crateR2.rotation.y = 0.09

    const crateR3 = buildArmoredCrate(7.0, 4.8, 5.8, castIronMat, hazardTrimMat, this.disposables)
    crateR3.position.set(40.2, 5.65, -18.4)
    crateR3.rotation.y = -0.14

    this.stationaryRoot.add(crateL1, crateL2, crateL3, crateR1, crateR2, crateR3)

    // Heavy braided deck power conduits snaking from outer generators toward the turntable collar
    const cableCurveL = new T.CatmullRomCurve3([
      new T.Vector3(-48, 0.12, -8.5),
      new T.Vector3(-37, 0.1, -2.0),
      new T.Vector3(-29.5, 0.1, 4.8),
      new T.Vector3(-26.4, 0.02, 7.6),
    ])
    const cableCurveR = new T.CatmullRomCurve3([
      new T.Vector3(49, 0.12, -7.2),
      new T.Vector3(36.5, 0.1, 0.5),
      new T.Vector3(29.2, 0.1, 6.4),
      new T.Vector3(26.3, 0.02, 8.8),
    ])
    const cableGeoL = new T.TubeGeometry(cableCurveL, 24, 0.28, 8, false)
    const cableGeoR = new T.TubeGeometry(cableCurveR, 24, 0.26, 8, false)
    this.disposables.geometries.push(cableGeoL, cableGeoR)
    const cableL = new T.Mesh(cableGeoL, darkIronMat)
    const cableR = new T.Mesh(cableGeoR, darkIronMat)
    cableL.castShadow = cableR.castShadow = true
    cableL.receiveShadow = cableR.receiveShadow = true
    this.stationaryRoot.add(cableL, cableR)

    // 3. Volumetric Canyon Foundry Smoke Curtain + Low-Lying Deck Steam Wisps
    const smokeGeo = new T.PlaneGeometry(1, 1)
    this.disposables.geometries.push(smokeGeo)

    // 12 rear canyon cliff plumes bridging the 3D deck drop-off into the distant foundry smoke
    for (let i = 0; i < 12; i++) {
      const frac = i / 11
      const baseX = -52 + frac * 104
      const warmMix = Math.exp(-((baseX / 28) ** 2))
      const col = new T.Color().setRGB(
        0.25 + warmMix * 0.22,
        0.23 + warmMix * 0.09,
        0.22 + (1 - warmMix) * 0.05,
      )
      const mat = new T.MeshBasicMaterial({
        map: smokeTex,
        color: col,
        transparent: true,
        opacity: 0.18 + warmMix * 0.09,
        depthWrite: false,
      })
      this.disposables.materials.push(mat)

      const mesh = new T.Mesh(smokeGeo, mat)
      const sx = 24 + (i % 3) * 6
      const sy = 13 + (i % 4) * 3.2
      const baseY = 1.6 + (i % 3) * 1.4
      const baseZ = -30.5 - (i % 3) * 2.2
      mesh.position.set(baseX, baseY, baseZ)
      mesh.scale.set(sx, sy, 1)
      this.stationaryRoot.add(mesh)
      this.smokePlumes.push({
        mesh,
        mat,
        baseX,
        baseY,
        baseZ,
        baseOpacity: mat.opacity,
        ampX: 3.4 + (i % 3) * 1.1,
        ampY: 1.5 + (i % 2) * 0.8,
        speed: 0.22 + (i % 4) * 0.05,
        phase: i * 1.37,
      })
    }

    // 6 subtle low-lying industrial steam wisps drifting softly across the steel grating around boots
    for (let i = 0; i < 6; i++) {
      const baseX = -22 + i * 8.8
      const mat = new T.MeshBasicMaterial({
        map: smokeTex,
        color: new T.Color(0x4d4a46),
        transparent: true,
        opacity: 0.075,
        depthWrite: false,
      })
      this.disposables.materials.push(mat)

      const mesh = new T.Mesh(smokeGeo, mat)
      const baseY = 1.8 + (i % 2) * 0.9
      const baseZ = -12 + (i % 3) * 7.5
      mesh.position.set(baseX, baseY, baseZ)
      mesh.scale.set(19 + (i % 2) * 5, 5.8, 1)
      this.stationaryRoot.add(mesh)
      this.smokePlumes.push({
        mesh,
        mat,
        baseX,
        baseY,
        baseZ,
        baseOpacity: 0.075,
        ampX: 4.5,
        ampY: 0.55,
        speed: 0.28 + (i % 3) * 0.06,
        phase: 2.1 + i * 1.71,
      })
    }
  }

  setFactionAccent(race) {
    if (!this.built) return
    if (race === 'zerg') {
      this.subPitGlowMat.emissive.setHex(0xc84d1e)
      this.turntableMat.emissiveIntensity = 0.82
    } else if (race === 'protoss') {
      this.subPitGlowMat.emissive.setHex(0xd68c2c)
      this.turntableMat.emissiveIntensity = 0.88
    } else {
      this.subPitGlowMat.emissive.setHex(0xd95818)
      this.turntableMat.emissiveIntensity = 0.95
    }
  }

  update(timeSec, cameraPos) {
    if (!this.built) return
    for (const p of this.smokePlumes) {
      const s = timeSec * p.speed + p.phase
      p.mesh.position.x = p.baseX + Math.sin(s) * p.ampX
      p.mesh.position.y = p.baseY + Math.cos(s * 0.78) * p.ampY
      p.mesh.rotation.z = Math.sin(s * 0.45) * 0.14
      p.mat.opacity = p.baseOpacity * (0.84 + 0.16 * Math.sin(s * 1.3))
      if (cameraPos) {
        p.mesh.lookAt(cameraPos.x, p.mesh.position.y + 1.2, cameraPos.z)
      }
    }
  }

  dispose() {
    this.stationaryRoot.clear()
    this.rotaryRoot.clear()
    this.smokePlumes.length = 0
    for (const g of this.disposables.geometries) g.dispose()
    for (const m of this.disposables.materials) m.dispose()
    for (const t of this.disposables.textures) t.dispose()
    this.disposables.geometries.length = 0
    this.disposables.materials.length = 0
    this.disposables.textures.length = 0
  }
}
