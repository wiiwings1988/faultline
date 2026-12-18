import * as T from 'three'

function makePlanetTexture() {
  const w = 512, h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  const img = g.createImageData(w, h)
  const hash = (a, b, s) => {
    let n = Math.imul(a, 0x45d9f3b) ^ Math.imul(b, 0x27d4eb2d) ^ s
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296
  }
  const noise = (x, y, scale, seed) => {
    const sx = x / scale, sy = y / scale
    const ix = Math.floor(sx), iy = Math.floor(sy)
    const fx = sx - ix, fy = sy - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const p = (dx, dy) => hash((ix + dx) & 63, (iy + dy) & 63, seed)
    return (p(0, 0) * (1 - ux) + p(1, 0) * ux) * (1 - uy) + (p(0, 1) * (1 - ux) + p(1, 1) * ux) * uy
  }
  for (let y = 0; y < h; y++) {
    const lat = Math.abs(y / h - .5) * 2
    for (let x = 0; x < w; x++) {
      const n1 = noise(x, y, 48, 17), n2 = noise(x, y, 18, 83), n3 = noise(x, y, 7, 211)
      const terrain = n1 * .56 + n2 * .29 + n3 * .15
      const fault = Math.abs((n1 - .48) * 1.7 + (n2 - .5) * .65)
      const crack = Math.max(0, 1 - fault / .048) * (1 - lat * .75)
      const clouds = Math.max(0, noise(x + 90, y * 1.4, 26, 409) * .7 + n3 * .3 - .52) * 1.8
      const i = (y * w + x) * 4
      let r = 24 + terrain * 46
      let gr = 34 + terrain * 52
      let b = 44 + terrain * 58
      if (terrain < .43) {
        r = 14 + terrain * 24
        gr = 28 + terrain * 40
        b = 42 + terrain * 55
      }
      r += clouds * 85 + crack * 245
      gr += clouds * 96 + crack * 112
      b += clouds * 108 + crack * 28
      img.data[i] = Math.min(255, r)
      img.data[i + 1] = Math.min(255, gr)
      img.data[i + 2] = Math.min(255, b)
      img.data[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = T.RepeatWrapping
  return tex
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(.32, 'rgba(255,255,255,.42)')
  grad.addColorStop(.7, 'rgba(255,255,255,.08)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}

const palettes = {
  terran: {
    bg: 0x060b11, fog: 0x070e16,
    key: 0xffd7a3, keyInt: 2.85,
    rim: 0x4cc4ff, rimInt: 2.6,
    fill: 0x365973, fillInt: .95,
    holo: 0x4dc9f6, accent: 0xf09a3e, nebula: 0x1d4f6e
  },
  zerg: {
    bg: 0x090610, fog: 0x0d0816,
    key: 0xd99cff, keyInt: 2.35,
    rim: 0x5ce08b, rimInt: 2.4,
    fill: 0x4a2566, fillInt: 1.05,
    holo: 0xa45cff, accent: 0x57d882, nebula: 0x4d1f6e
  },
  protoss: {
    bg: 0x050c14, fog: 0x07121d,
    key: 0xffe6a1, keyInt: 2.75,
    rim: 0x3be0ff, rimInt: 2.9,
    fill: 0x275d7a, fillInt: 1.05,
    holo: 0x42e3ff, accent: 0xf4cd6c, nebula: 0x185c78
  }
}

/** Real-time 3D StarCraft II style main-menu and lobby diorama. */
export class MenuDiorama {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(34, 16 / 9, 2, 1200)
  turntable = new T.Group()
  disposables = []
  textures = []
  views = []
  camPos = new T.Vector3(-6, 20, 84)
  camTarget = new T.Vector3(-10, 15, 0)
  currentKey = new T.Color(palettes.terran.key)
  currentRim = new T.Color(palettes.terran.rim)
  currentFill = new T.Color(palettes.terran.fill)
  currentHolo = new T.Color(palettes.terran.holo)
  currentAccent = new T.Color(palettes.terran.accent)
  currentNebula = new T.Color(palettes.terran.nebula)
  currentBg = new T.Color(palettes.terran.bg)
  lastTime = 0
  lastScenario = ''
  lastScreen = ''

  constructor(actors) {
    this.scene.background = this.currentBg.clone()
    this.scene.fog = new T.FogExp2(palettes.terran.fog, .0031)

    const track = (...items) => {
      for (const item of items) {
        if (item?.isTexture) this.textures.push(item)
        else if (item) this.disposables.push(item)
      }
    }

    // Dramatic 3-point lighting with real soft shadows on the command deck
    this.hemi = new T.HemisphereLight(0x88b8d8, 0x181c22, .85)
    this.keyLight = new T.DirectionalLight(palettes.terran.key, palettes.terran.keyInt)
    this.keyLight.position.set(58, 84, 64)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(1024, 1024)
    this.keyLight.shadow.camera.near = 15
    this.keyLight.shadow.camera.far = 240
    const d = 68
    Object.assign(this.keyLight.shadow.camera, {left: -d, right: d, top: d, bottom: -d})
    this.keyLight.shadow.bias = -.0008

    this.rimLight = new T.DirectionalLight(palettes.terran.rim, palettes.terran.rimInt)
    this.rimLight.position.set(-72, 46, -64)

    this.fillLight = new T.DirectionalLight(palettes.terran.fill, palettes.terran.fillInt)
    this.fillLight.position.set(-48, 22, 54)

    this.podiumGlow = new T.PointLight(palettes.terran.holo, 36, 95, 1.4)
    this.podiumGlow.position.set(0, 5, 8)
    this.furnaceGlow = new T.PointLight(palettes.terran.accent, 28, 85, 1.5)
    this.furnaceGlow.position.set(22, 16, 18)

    this.scene.add(this.hemi, this.keyLight, this.rimLight, this.fillLight, this.podiumGlow, this.furnaceGlow)

    // Sculpted industrial steel command deck & holo-projector pedestal
    const deckMat = new T.MeshStandardMaterial({color: 0x222b31, roughness: .58, metalness: .68})
    const rimMat = new T.MeshStandardMaterial({color: 0x354149, roughness: .42, metalness: .82})
    const floorMat = new T.MeshStandardMaterial({color: 0x10161b, roughness: .84, metalness: .35})
    this.holoMat = new T.MeshBasicMaterial({color: palettes.terran.holo, transparent: true, opacity: .66, side: T.DoubleSide})
    this.accentMat = new T.MeshBasicMaterial({color: palettes.terran.accent, transparent: true, opacity: .78, side: T.DoubleSide})
    track(deckMat, rimMat, floorMat, this.holoMat, this.accentMat)

    const deckGeo = new T.CylinderGeometry(36, 40, 2.6, 12)
    const outerGeo = new T.CylinderGeometry(45, 50, 2.2, 24)
    const floorGeo = new T.CylinderGeometry(210, 210, 2, 32)
    const ringOuterGeo = new T.RingGeometry(33.4, 34.8, 64).rotateX(-Math.PI / 2)
    const ringInnerGeo = new T.RingGeometry(21.5, 22.3, 48).rotateX(-Math.PI / 2)
    const arcGeo = new T.RingGeometry(37.6, 38.8, 48, 1, 0, Math.PI * 1.35).rotateX(-Math.PI / 2)
    track(deckGeo, outerGeo, floorGeo, ringOuterGeo, ringInnerGeo, arcGeo)

    const deck = new T.Mesh(deckGeo, deckMat)
    deck.position.y = -1.3
    deck.receiveShadow = true
    const outer = new T.Mesh(outerGeo, rimMat)
    outer.position.y = -2.1
    outer.receiveShadow = true
    const floor = new T.Mesh(floorGeo, floorMat)
    floor.position.y = -3.3
    floor.receiveShadow = true

    this.holoOuter = new T.Mesh(ringOuterGeo, this.holoMat)
    this.holoOuter.position.y = .08
    this.holoInner = new T.Mesh(ringInnerGeo, this.accentMat)
    this.holoInner.position.y = .1
    this.holoArc = new T.Mesh(arcGeo, this.holoMat)
    this.holoArc.position.y = -.85
    this.scene.add(floor, outer, deck, this.holoOuter, this.holoInner, this.holoArc)

    // Background industrial pylons & crystal outcrop
    const pylonGeo = new T.BoxGeometry(4.5, 42, 4.5)
    const strutGeo = new T.BoxGeometry(1.6, 26, 10)
    track(pylonGeo, strutGeo)
    for (const [x, z, ry, s] of [[68, -48, -.35, 1], [82, -66, -.35, .74], [-78, -62, .42, .82]]) {
      const pylon = new T.Mesh(pylonGeo, rimMat)
      pylon.scale.setScalar(s)
      pylon.position.set(x, 16 * s, z)
      pylon.rotation.y = ry
      pylon.castShadow = pylon.receiveShadow = true
      const strut = new T.Mesh(strutGeo, deckMat)
      strut.scale.setScalar(s)
      strut.position.set(x - 3 * s, 9 * s, z + 2)
      strut.rotation.y = ry
      this.scene.add(pylon, strut)
    }

    const ore = actors.industrial.create('ore', 2)
    ore.root.position.set(-54, -2.1, -34)
    ore.root.scale.setScalar(.72)
    this.scene.add(ore.root)
    this.views.push(ore)

    // Live 3D Terran military showcase units
    this.firebat = actors.firebat.create('firebat', 0)
    this.marine = actors.marine.create('marine', 0)
    this.striker = actors.industrial.create('striker', 0)
    this.ranger = actors.industrial.create('ranger', 0)
    this.views.push(this.firebat, this.marine, this.striker, this.ranger)
    this.turntable.add(this.firebat.root, this.marine.root, this.striker.root, this.ranger.root)
    this.scene.add(this.turntable)

    // Koprulu-style fractured orbital planet, dust ring, nebula & cruising fleet
    const planetTex = makePlanetTexture()
    const glowTex = makeGlowTexture()
    track(planetTex, glowTex)

    const planetGeo = new T.SphereGeometry(76, 48, 32)
    const planetMat = new T.MeshStandardMaterial({
      map: planetTex, roughness: .76, metalness: .12,
      emissive: new T.Color(0x552208), emissiveMap: planetTex, emissiveIntensity: .42
    })
    this.planet = new T.Mesh(planetGeo, planetMat)
    this.planet.position.set(-64, 64, -275)
    this.planet.rotation.z = .24

    const ringGeo = new T.RingGeometry(98, 144, 72)
    const ringMat = new T.MeshBasicMaterial({
      color: 0x7ea6be, transparent: true, opacity: .22, side: T.DoubleSide, depthWrite: false
    })
    this.planetRing = new T.Mesh(ringGeo, ringMat)
    this.planetRing.position.copy(this.planet.position)
    this.planetRing.rotation.set(1.22, .28, -.22)

    const haloGeo = new T.PlaneGeometry(340, 340)
    this.nebulaMat = new T.MeshBasicMaterial({
      map: glowTex, color: palettes.terran.nebula, transparent: true, opacity: .48,
      blending: T.AdditiveBlending, depthWrite: false
    })
    this.nebula = new T.Mesh(haloGeo, this.nebulaMat)
    this.nebula.position.set(-54, 62, -310)
    track(planetGeo, planetMat, ringGeo, ringMat, haloGeo, this.nebulaMat)
    this.scene.add(this.nebula, this.planet, this.planetRing)

    // Distant orbital battlecruiser silhouettes
    const hullGeo = new T.ConeGeometry(3.2, 22, 5).rotateZ(-Math.PI / 2)
    const bridgeGeo = new T.BoxGeometry(5.5, 2.6, 8.5)
    const hullMat = new T.MeshStandardMaterial({color: 0x162028, roughness: .5, metalness: .8})
    const engineGeo = new T.PlaneGeometry(7, 7)
    const engineMat = new T.MeshBasicMaterial({
      map: glowTex, color: 0x6ad7ff, transparent: true, opacity: .85,
      blending: T.AdditiveBlending, depthWrite: false
    })
    track(hullGeo, bridgeGeo, hullMat, engineGeo, engineMat)
    this.cruisers = [0, 1].map(i => {
      const ship = new T.Group()
      const hull = new T.Mesh(hullGeo, hullMat)
      const bridge = new T.Mesh(bridgeGeo, hullMat)
      bridge.position.set(-5, 2.1, 0)
      const flare = new T.Mesh(engineGeo, engineMat)
      flare.position.set(-11.5, .4, 0)
      flare.rotation.y = Math.PI / 2
      ship.add(hull, bridge, flare)
      ship.scale.setScalar(i === 0 ? 1.15 : .72)
      ship.position.set(-140 + i * 95, 76 - i * 19, -195 - i * 45)
      this.scene.add(ship)
      return {ship, base: ship.position.x, speed: i === 0 ? 2.4 : 1.55, y: ship.position.y}
    })

    // Starfield & floating foreground atmospheric embers
    const starCount = 520
    const starPos = new Float32Array(starCount * 3)
    let seed = 9173
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < starCount; i++) {
      starPos[3 * i] = (rand() - .5) * 760
      starPos[3 * i + 1] = rand() * 290 - 10
      starPos[3 * i + 2] = -220 - rand() * 260
    }
    const starGeo = new T.BufferGeometry()
    starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3))
    const starMat = new T.PointsMaterial({color: 0xd9ecff, size: 1.45, transparent: true, opacity: .72, sizeAttenuation: true})
    this.stars = new T.Points(starGeo, starMat)

    const moteCount = 110
    this.moteData = new Float32Array(moteCount * 3)
    for (let i = 0; i < moteCount; i++) {
      this.moteData[3 * i] = (rand() - .5) * 140
      this.moteData[3 * i + 1] = rand() * 56
      this.moteData[3 * i + 2] = (rand() - .5) * 110
    }
    this.moteGeo = new T.BufferGeometry()
    this.moteGeo.setAttribute('position', new T.BufferAttribute(this.moteData, 3))
    this.moteMat = new T.PointsMaterial({
      map: glowTex, color: palettes.terran.accent, size: 1.9, transparent: true, opacity: .65,
      blending: T.AdditiveBlending, depthWrite: false
    })
    this.motes = new T.Points(this.moteGeo, this.moteMat)
    track(starGeo, starMat, this.moteGeo, this.moteMat)
    this.scene.add(this.stars, this.motes)

    this.applySquad('home', 'training')
  }

  applySquad(screen, scenario) {
    const key = screen + ':' + scenario
    if (key === this.lastScenario) return
    this.lastScenario = key
    if (screen === 'versus' && scenario === 'classic') {
      this.firebat.root.visible = false
      this.ranger.root.visible = true
      this.marine.root.position.set(-4, 0, 10)
      this.marine.root.rotation.y = .12
      this.striker.root.position.set(18, 0, -4)
      this.striker.root.rotation.y = -.3
      this.ranger.root.position.set(-22, 0, -7)
      this.ranger.root.rotation.y = .34
    } else if (screen === 'versus') {
      this.firebat.root.visible = true
      this.ranger.root.visible = false
      this.firebat.root.position.set(0, 0, 11)
      this.firebat.root.rotation.y = -.14
      this.marine.root.position.set(-20, 0, -4)
      this.marine.root.rotation.y = .26
      this.striker.root.position.set(21, 0, -7)
      this.striker.root.rotation.y = -.32
    } else {
      this.firebat.root.visible = true
      this.ranger.root.visible = false
      this.firebat.root.position.set(7, 0, 11)
      this.firebat.root.rotation.y = -.28
      this.marine.root.position.set(-14, 0, -2)
      this.marine.root.rotation.y = .22
      this.striker.root.position.set(25, 0, -15)
      this.striker.root.rotation.y = -.42
    }
  }

  draw(renderer, rect, state, nowMs) {
    const t = nowMs / 1000
    const dt = Math.min(.08, Math.max(.001, this.lastTime ? t - this.lastTime : .016))
    this.lastTime = t

    const aspect = Math.max(.5, rect.width / Math.max(1, rect.height))
    if (Math.abs(this.camera.aspect - aspect) > 1e-4) {
      this.camera.aspect = aspect
      this.camera.updateProjectionMatrix()
    }

    const screen = state?.screen ?? 'home'
    const scenario = state?.scenario ?? 'training'
    const mood = screen === 'campaign' ? (state?.campaignRace ?? 'terran') : 'terran'
    const pal = palettes[mood] ?? palettes.terran
    this.applySquad(screen, scenario)

    // Smoothly damp colors and lighting toward the active SC2 screen/faction mood
    const lerp = 1 - Math.exp(-dt * 4.5)
    this.currentBg.lerp(new T.Color(pal.bg), lerp)
    this.scene.background.copy(this.currentBg)
    this.scene.fog.color.lerp(new T.Color(pal.fog), lerp)
    this.currentKey.lerp(new T.Color(pal.key), lerp)
    this.currentRim.lerp(new T.Color(pal.rim), lerp)
    this.currentFill.lerp(new T.Color(pal.fill), lerp)
    this.currentHolo.lerp(new T.Color(pal.holo), lerp)
    this.currentAccent.lerp(new T.Color(pal.accent), lerp)
    this.currentNebula.lerp(new T.Color(pal.nebula), lerp)

    this.keyLight.color.copy(this.currentKey)
    this.keyLight.intensity += (pal.keyInt - this.keyLight.intensity) * lerp
    this.rimLight.color.copy(this.currentRim)
    this.rimLight.intensity += (pal.rimInt - this.rimLight.intensity) * lerp
    this.fillLight.color.copy(this.currentFill)
    this.fillLight.intensity += (pal.fillInt - this.fillLight.intensity) * lerp
    this.podiumGlow.color.copy(this.currentHolo)
    this.furnaceGlow.color.copy(this.currentAccent)
    this.holoMat.color.copy(this.currentHolo)
    this.accentMat.color.copy(this.currentAccent)
    this.nebulaMat.color.copy(this.currentNebula)
    this.moteMat.color.copy(this.currentAccent)

    // Camera choreography per SC2 screen + gentle breathing & mouse parallax
    const px = (state?.pointerX ?? 0) * 2.4
    const py = (state?.pointerY ?? 0) * 1.4
    const breatheX = Math.sin(t * .38) * 1.15
    const breatheY = Math.cos(t * .31) * .55
    let goalPos, goalLook
    if (screen === 'versus') {
      goalPos = new T.Vector3(px * .7 + breatheX * .5, 22.5 + py * .5 + breatheY * .4, 92)
      goalLook = new T.Vector3(0, 14.2, 0)
    } else if (screen === 'campaign') {
      const shift = mood === 'terran' ? -5 : mood === 'protoss' ? 5 : 0
      goalPos = new T.Vector3(shift + px * .8 + breatheX, 21.5 + py * .6, 88)
      goalLook = new T.Vector3(shift * .4, 15.2, -2)
    } else if (state?.wideCamera) {
      goalPos = new T.Vector3(-3 + px + breatheX, 26 + py + breatheY, 108)
      goalLook = new T.Vector3(-12, 18.5, -12)
    } else {
      // Push hero squad into the open right 60% of the Home screen
      goalPos = new T.Vector3(-6 + px + breatheX, 19.5 + py + breatheY, 82)
      goalLook = new T.Vector3(-11.5, 14.8, 0)
    }
    const camLerp = this.lastScreen !== screen ? 1 - Math.exp(-dt * 5.2) : 1 - Math.exp(-dt * 3.8)
    this.lastScreen = screen
    this.camPos.lerp(goalPos, camLerp)
    this.camTarget.lerp(goalLook, camLerp)
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camTarget)

    // Turntable yaw (user drag on Versus podium + subtle idle sway)
    const targetYaw = screen === 'versus'
      ? (state?.turntableYaw ?? 0) + Math.sin(t * .45) * .045
      : Math.sin(t * .32) * .055
    this.turntable.rotation.y += (targetYaw - this.turntable.rotation.y) * (1 - Math.exp(-dt * 8))

    // Update live skeletal animations & holographic elements
    if (this.firebat.root.visible) {
      this.firebat.update({
        id: 1, kind: 'firebat', team: 0, hp: 240, x: 0, y: 0, angle: 0,
        moving: false, firing: false, firebat: {mode: 'idle', heat: 0, yaw: 0, timer: 0}
      }, t)
    }
    this.marine.update({
      id: 2, kind: 'marine', team: 0, hp: 55, x: 0, y: 0, angle: 0, moving: false, firing: false
    }, t)
    this.striker.update({
      id: 3, kind: 'striker', team: 0, hp: 195, x: 0, y: 0, angle: 0, moving: false, firing: false, build: 1
    }, t)
    if (this.ranger.root.visible) {
      this.ranger.update({
        id: 4, kind: 'ranger', team: 0, hp: 108, x: 0, y: 0, angle: 0, moving: false, firing: false, build: 1
      }, t)
    }

    this.planet.rotation.y = t * .022
    this.holoOuter.rotation.y = t * .18
    this.holoInner.rotation.y = -t * .28
    this.holoArc.rotation.y = t * .34
    this.holoMat.opacity = .52 + .16 * Math.sin(t * 2.1)

    for (const c of this.cruisers) {
      c.ship.position.x = ((c.base + t * c.speed + 220) % 440) - 220
      c.ship.position.y = c.y + Math.sin(t * .6 + c.base) * .9
    }

    const arr = this.moteData
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * (2.2 + (i % 7) * .35)
      arr[i] += Math.sin(t * .8 + i) * dt * 1.4
      if (arr[i + 1] > 56) arr[i + 1] = 0
    }
    this.moteGeo.attributes.position.needsUpdate = true

    renderer.render(this.scene, this.camera)
  }

  dispose() {
    for (const view of this.views) view.dispose()
    this.views.length = 0
    this.keyLight.shadow?.dispose()
    for (const tex of this.textures) tex.dispose()
    for (const item of this.disposables) item.dispose()
    this.textures.length = 0
    this.disposables.length = 0
    this.scene.clear()
  }
}
