// Frontier Defense asset factory. Maximizes reuse of project-owned authored
// GLB unit rigs (Marine 12 B2, Firebat 07, Medic 01C, SCV 01B, Crown swarm)
// and Industrial Foundry structures, paired with original procedural modules.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import crownBytes from '../../../assets/showcase/crown/low.glb'
import { IndustrialFactory } from './industrial/index.mjs'
import { Foundry, Finishes } from './industrial/foundry.mjs'
import { habitatArt, circulationArt, waterArt } from './frontier-art-civil.mjs'
import { mineArt, factoryArt, warehouseArt } from './frontier-art-industry.mjs'
import { haulerArt, civilianArt, landerArt } from './frontier-art-mobile.mjs'
import {
  wallArt,
  gateArt,
  windArt,
  batteryArt,
  clinicArt,
  metalmineArt,
  smelterArt,
  biomedArt,
  metalDepositArt,
  windRidgeArt,
  poiEngineeringArt,
  poiReconArt,
  poiSupplyArt,
  hiveArt,
  alienFallbackArt,
} from './frontier-art-combat.mjs'

const TAU = Math.PI * 2
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

export const FRONTIER_PLACEHOLDER_FOOTPRINTS = Object.freeze({
  hq: [124, 100],
  mine: [80, 64],
  factory: [100, 80],
  metalmine: [80, 64],
  smelter: [96, 76],
  biomed: [76, 64],
  armory: [96, 78],
  barracks: [92, 74],
  habitat: [70, 56],
  circulation: [72, 60],
  water: [72, 60],
  clinic: [76, 62],
  powerplant: [76, 64],
  wind: [64, 64],
  battery: [68, 58],
  wall: [48, 48],
  gate: [96, 48],
  turret: [64, 64],
  warehouse: [84, 64],
  hauler: [22, 32],
  civilian: [8, 8],
  lander: [66, 60],
  pad: [130, 130],
  rock: [180, 180],
  metalSource: [180, 180],
  waterSource: [176, 176],
  windRidge: [180, 180],
  cargo: [12, 12],
  scv: [28, 30],
  hero: [28, 28],
  marine: [24, 24],
  firebat: [26, 26],
  medic: [24, 24],
  runner: [26, 26],
  breacher: [46, 46],
  spitter: [32, 32],
  poiEngineering: [92, 76],
  poiRecon: [76, 76],
  poiSupply: [66, 54],
  hive: [90, 90],
})

const ALIASES = Object.freeze({
  processor: 'factory',
  residence: 'habitat',
  environment: 'circulation',
  refinery: 'factory',
  depot: 'warehouse',
  truck: 'hauler',
  hauler: 'hauler',
  resident: 'civilian',
  worker: 'civilian',
  arriving: 'civilian',
  ship: 'lander',
  landingPad: 'pad',
  port: 'pad',
  ore: 'rock',
  rockSource: 'rock',
  waterDeposit: 'waterSource',
  engineering: 'poiEngineering',
  recon: 'poiRecon',
  supply: 'poiSupply',
})

const PALETTE = Object.freeze({
  ivory: 0xd3c1a5,
  pale: 0xffebce,
  steel: 0x8b959c,
  iron: 0x4b5358,
  edge: 0x9faeb4,
  dark: 0x232f3b,
  void: 0x111c22,
  rubber: 0x1b252d,
  glass: 0x24495f,
  blue: 0x265fb8,
  red: 0xb93222,
  gold: 0xdcaa4a,
  stone: 0x766653,
  stoneLight: 0x9e8b68,
  stoneDark: 0x514b43,
  ingot: 0xb0b5ad,
  water: 0x5fc5cf,
  waterDark: 0x30757f,
  cloth: 0x68796c,
  skin: 0xcfae91,
  green: 0x65cbb0,
  amber: 0xe9b350,
  white: 0xe8f4ed,
  warmGlass: 0xb87937,
  warm: 0xffb95e,
})

const BLOCK_SHAPES = new Set([
  'hq', 'mine', 'factory', 'metalmine', 'smelter', 'biomed', 'armory', 'barracks',
  'habitat', 'circulation', 'water', 'clinic', 'powerplant', 'wind', 'battery',
  'wall', 'gate', 'turret', 'warehouse',
])

function group(parent, name, x = 0, y = 0, z = 0) {
  const node = new T.Group()
  node.name = name
  node.position.set(x, y, z)
  parent.add(node)
  return node
}

function statusLight(parts, root, x, y, z) {
  const base = group(root, 'service-state', x, y, z)
  parts.box(base, 'mount', 0, 1.8, 0, 5.5, 3.6, 5.5, 'iron')
  parts.box(base, 'bezel', 0, 3.5, 0, 3.8, .6, 3.8, 'steel')
  const lamp = parts.box(base, 'status-lens', 0, 4.1, 0, 3, 1.5, 3, 'amberLit')
  return (state, time) => {
    lamp.material = parts.materials[state === 'running' ? 'greenLit' :
      state === 'construction' || state === 'waiting' ? 'amberLit' : 'offLit']
    lamp.visible = state !== 'ruined' && (state !== 'construction' || Math.floor(time * 3) % 2 === 0)
  }
}

function scaffold(parts, root, w, d) {
  const frame = group(root, 'construction-gantry')
  for (const x of [-w / 2 + 3, w / 2 - 3]) for (const z of [-d / 2 + 3, d / 2 - 3]) {
    parts.box(frame, 'scaffold-upright', x, 12, z, 1.6, 24, 1.6, 'gold')
  }
  for (const z of [-d / 2 + 3, d / 2 - 3]) parts.box(frame, 'scaffold-rail', 0, 22, z, w - 6, 1.4, 1.4, 'gold')
  for (const x of [-w / 2 + 3, w / 2 - 3]) parts.box(frame, 'scaffold-rail', x, 22, 0, 1.4, 1.4, d - 6, 'gold')
  frame.visible = false
  return frame
}

function cargoShape(parts, parent, kind) {
  const item = group(parent, 'cargo.' + kind)
  if (kind === 'rock' || kind === 'metal') {
    const matA = kind === 'metal' ? 'gold' : 'stoneLight'
    const matB = kind === 'metal' ? 'iron' : 'stone'
    for (const [x, y, z, w, h, d, a] of [[-2.5, 1.7, 1.5, 5.7, 3.4, 4.7, .3], [2.2, 1.1, -1.5, 5, 2.4, 4.6, 1.2], [-.4, 3, -.6, 4.4, 3.2, 4.2, .7]]) {
      parts.stone(item, 'ore-chunk', x, y, z, w, h, d, a === .7 ? matA : matB, a)
    }
  } else if (kind === 'water' || kind === 'meds') {
    const color = kind === 'meds' ? 0x66d9a8 : 0x438b9b
    parts.assembly(item, 'sealed-tank', 'blue', m => {
      m.plate('dark', 0, 0, 0, 8.5, 1, 7.8, 1, .2)
      m.drum(color, 0, 1, 0, 2.8, 5.2, 2.8, 10)
      m.drum('steel', 0, 1.6, 0, 2.92, .8, 2.92, 10)
      m.drum('steel', 0, 5.4, 0, 2.92, .8, 2.75, 10)
    })
  } else {
    const plateCol = kind === 'alloy' ? 0x8ea9c4 : kind === 'gear' || kind === 'heavy' ? 0xd0a24a : 0x969f9f
    parts.assembly(item, 'bundled-plates', 'blue', m => {
      for (const x of [-3.3, 0, 3.3]) m.plate('dark', x, 0, 0, 1.35, .6, 8.5, .2)
      m.plate('iron', 0, .6, 0, 10, .55, 8, 1, .15)
      for (let i = 0; i < 3; i++) m.plate(plateCol, 0, 1.15 + i * 1.35, 0, 8.8, 1.1, 7, 1, .3)
    })
  }
  return item
}

function cargoDisplay(parts, root, x, y, z, slots = 3) {
  const bay = group(root, 'inventory', x, y, z)
  const kinds = ['rock', 'metal', 'material', 'alloy', 'water', 'meds']
  const bases = {}
  for (const kind of kinds) {
    bases[kind] = []
    for (let i = 0; i < slots; i++) {
      const item = cargoShape(parts, bay, kind)
      item.position.set((i - (slots - 1) / 2) * 10, 0, 0)
      item.visible = false
      bases[kind].push(item)
    }
  }
  return (kind, quantity) => {
    const resolved = bases[kind] ? kind : 'material'
    for (const [name, objects] of Object.entries(bases)) {
      const count = Math.min(slots, Math.max(0, Math.ceil(Number(quantity) || 0)))
      for (let i = 0; i < objects.length; i++) objects[i].visible = name === resolved && i < count
    }
  }
}

function landingPad(parts, root) {
  const beacons = []
  parts.assembly(root, 'orbital-reception-deck', 'blue', m => {
    m.plate('rubber', 0, 0, 0, 130, 1.6, 130, 24)
    m.plate('iron', 0, 1.4, 0, 126, 3.2, 126, 23, 1.1)
    m.plate('steel', 0, 4.1, 0, 119, .7, 119, 22)
    m.plate('dark', 0, 4.8, 0, 91, .48, 91, 12)
    for (const s of [-1, 1]) {
      m.plate('yellow', s * 23, 5.15, 0, 2.2, .45, 64, .3)
      m.plate('ivory', 0, 5.15, s * 36, 46, .5, 1.5, .3)
      m.plate('team', s * 51, 5, -7, 6, .8, 28, 1, .2)
      for (const z of [-37, 37]) {
        m.plate('iron', s * 47, 4.8, z, 9, 4, 9, 2, 1)
        m.plate('edge', s * 47, 8.2, z, 6, .9, 6, 1, .2)
      }
    }
  })
  for (const x of [-47, 47]) for (const z of [-37, 37]) {
    beacons.push(parts.box(root, 'landing-beacon', x, 9, z, 3.3, 1.35, 3.3, 'amberLit'))
  }
  return (e, t) => { for (let i = 0; i < beacons.length; i++) beacons[i].visible = (Math.floor(t * 3) + i) % 3 !== 0 }
}

function outcrop(parts, root) {
  for (let i = 0; i < 21; i++) {
    const a = i * 2.399963229728653
    const dist = 13 + Math.sqrt(i) * 16
    const size = 15 + 5 * Math.cos(i * 1.17)
    parts.stone(root, 'rock-vein', Math.cos(a) * dist, size * .34, Math.sin(a) * dist, size * 1.5, size * (.52 + .1 * Math.sin(i)), size,
      i % 3 === 0 ? 'stoneDark' : i % 3 === 1 ? 'stoneLight' : 'stone', a)
  }
  return () => {}
}

function waterSource(parts, root) {
  const pool = parts.drum(root, 'aquifer-surface', 0, .32, 0, 42, .35, 50, 'waterDark')
  pool.scale.z *= .67
  const center = parts.drum(root, 'shallow-water', 0, .58, 0, 31, .2, 36, 'water')
  center.scale.z *= .72
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12
    parts.stone(root, 'water-bank', Math.cos(a) * (43 + Math.sin(i * 3) * 5), 2, Math.sin(a) * 34, 14, 6, 11, 'stoneDark', a)
  }
  return () => {}
}

function crownSpawn(parts, root, role) {
  if (!parts.crown) return alienFallbackArt(parts, root, role)
  const scale = role === 'breacher' ? 10.6 : role === 'spitter' ? 6.4 : 5.3
  const clone = parts.crown.scene.clone(true)
  const tint = role === 'breacher' ? 0x6b2833 : role === 'spitter' ? 0x3b6e35 : 0x8f3328
  const emissive = role === 'breacher' ? 0x7c220c : role === 'spitter' ? 0x2c7f22 : 0x300b08
  clone.traverse(node => {
    if (!node.isMesh) return
    node.castShadow = node.receiveShadow = true
    if (node.material) {
      const matKey = `${role}|${node.material.uuid}`
      let mat = parts.crownRoleMats.get(matKey)
      if (!mat) {
        mat = node.material.clone()
        mat.color?.multiply(new T.Color(tint))
        if (mat.emissive) {
          mat.emissive.setHex(emissive)
          mat.emissiveIntensity = role === 'runner' ? 0.18 : 0.48
        }
        parts.crownRoleMats.set(matKey, mat)
      }
      node.material = mat
    }
  })
  const holder = new T.Group()
  holder.scale.setScalar(scale)
  holder.position.y = -parts.crown.minY * scale
  holder.add(clone)
  root.add(holder)

  if (role === 'breacher') {
    parts.sphere(root, 'breacher-crest', 0, 30, -4, 12, 7, 16, 'warmLit')
  } else if (role === 'spitter') {
    parts.sphere(root, 'spitter-sac', 0, 21, -5, 9, 6, 11, 'greenLit')
  }

  const mixer = new T.AnimationMixer(clone)
  const clips = {}
  for (const clip of parts.crown.animations) {
    const action = mixer.clipAction(clip)
    action.play()
    action.setEffectiveWeight(0)
    clips[clip.name] = action
  }
  let lastT = 0
  return {
    update(e, t) {
      const dt = lastT ? Math.min(0.1, Math.max(0, t - lastT)) : 0
      lastT = t
      const want = e.attacking ? (clips.Strike ? 'Strike' : 'Walk') : e.moving ? 'Walk' : 'Idle'
      for (const [name, act] of Object.entries(clips)) {
        act.setEffectiveWeight(name === want ? 1 : 0)
      }
      mixer.update(dt * (e.attacking ? 1.5 : e.moving ? (role === 'breacher' ? 0.9 : 1.55) : 1))
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(clone)
    },
  }
}

class Parts {
  constructor() {
    this.finishes = new Finishes()
    this.bakedGeometries = new Set()
    this.crownRoleMats = new Map()
    this.geometries = {
      box: new RoundedBoxGeometry(1, 1, 1, 1, .075),
      drum: new T.CylinderGeometry(1, 1, 1, 16),
      cone: new T.CylinderGeometry(.64, 1, 1, 14),
      sphere: new T.IcosahedronGeometry(.5, 1),
      rock: new T.IcosahedronGeometry(.5, 0),
    }
    this.materials = {}
    for (const [key, color] of Object.entries(PALETTE)) {
      const coated = ['ivory', 'pale', 'blue', 'red', 'gold'].includes(key)
      const metal = ['steel', 'iron', 'edge', 'ingot', 'dark'].includes(key)
      const glass = key === 'glass' || key === 'warmGlass'
      this.materials[key] = new T.MeshStandardMaterial({
        color, roughness: glass ? .3 : coated ? .55 : metal ? .46 : .77,
        metalness: metal ? .68 : coated ? .26 : glass ? .25 : .03,
        map: coated || metal ? this.finishes.shell.map : null,
        emissive: key === 'warmGlass' ? 0xffa247 : key === 'glass' ? 0x143d59 : 0x000000,
        emissiveIntensity: key === 'warmGlass' ? .55 : key === 'glass' ? .18 : 0,
        flatShading: ['stone', 'stoneDark', 'stoneLight'].includes(key),
      })
    }
    this.materials.amberLit = new T.MeshBasicMaterial({color: PALETTE.amber})
    this.materials.greenLit = new T.MeshBasicMaterial({color: PALETTE.green})
    this.materials.whiteLit = new T.MeshBasicMaterial({color: PALETTE.white})
    this.materials.warmLit = new T.MeshBasicMaterial({color: PALETTE.warm})
    this.materials.blueLit = new T.MeshBasicMaterial({color: 0x63cafa})
    this.materials.offLit = this.materials.dark
    this.native = new IndustrialFactory()
  }

  assembly(parent, name, team, draw, x = 0, y = 0, z = 0) {
    const shop = new Foundry(team === 'red' || team === 1 ? 1 : 0)
    draw(shop)
    const node = shop.build(name, this.finishes)
    node.position.set(x, y, z)
    parent.add(node)
    node.traverse(child => { if (child.geometry) this.bakedGeometries.add(child.geometry) })
    return node
  }

  releaseAssemblies(root) {
    root.traverse(child => {
      if (child.geometry && this.bakedGeometries.delete(child.geometry)) child.geometry.dispose()
    })
  }

  async loadAuthored() {
    const loadOne = async (label, fn) => {
      try { await fn() } catch (err) { console.warn(`Frontier asset fallback (${label}):`, err) }
    }
    await Promise.all([
      loadOne('scv', async () => {
        const {ScvFactory} = await import('./scv/index.mjs')
        const f = new ScvFactory(); await f.load(); this.scv = f
      }),
      loadOne('marine', async () => {
        const {MarineFactory} = await import('./marine/index.mjs')
        const f = new MarineFactory(); await f.load(); this.marine = f
      }),
      loadOne('firebat', async () => {
        const {FirebatFactory} = await import('./firebat/index.mjs')
        const f = new FirebatFactory(); await f.load(); this.firebat = f
      }),
      loadOne('medic', async () => {
        const {MedicFactory} = await import('./medic/index.mjs')
        const f = new MedicFactory(); await f.load(); this.medic = f
      }),
      loadOne('crown', async () => {
        const gltf = await new GLTFLoader().parseAsync(crownBytes.buffer, '')
        const box = new T.Box3().setFromObject(gltf.scene)
        this.crown = {scene: gltf.scene, animations: gltf.animations ?? [], minY: box.min.y}
      }),
    ])
  }

  mesh(parent, name, geometry, material, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(this.geometries[geometry], this.materials[material])
    mesh.name = name
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sz)
    mesh.castShadow = mesh.receiveShadow = true
    if (material.endsWith('Lit')) mesh.castShadow = false
    parent.add(mesh)
    return mesh
  }
  box(parent, name, x, y, z, w, h, d, mat) { return this.mesh(parent, name, 'box', mat, x, y, z, w, h, d) }
  drum(parent, name, x, y, z, top, h, bottom, mat) { return this.mesh(parent, name, top < bottom ? 'cone' : 'drum', mat, x, y, z, bottom, h, bottom) }
  sphere(parent, name, x, y, z, w, h, d, mat) { return this.mesh(parent, name, 'sphere', mat, x, y, z, w, h, d) }
  stone(parent, name, x, y, z, w, h, d, mat, rotation = 0) {
    const mesh = this.mesh(parent, name, 'rock', mat, x, y, z, w, h, d)
    mesh.rotation.y = rotation
    return mesh
  }

  dispose() {
    this.scv?.dispose()
    this.marine?.dispose()
    this.firebat?.dispose()
    this.medic?.dispose()
    this.native.dispose()
    for (const geometry of this.bakedGeometries) geometry.dispose()
    this.bakedGeometries.clear()
    for (const geometry of Object.values(this.geometries)) geometry.dispose()
    for (const material of this.crownRoleMats.values()) material.dispose()
    this.crownRoleMats.clear()
    for (const material of new Set(Object.values(this.materials))) material.dispose()
    this.finishes.dispose()
  }
}

function habitatWithUpgrade(parts, root, team, kit) {
  const base = habitatArt(parts, root, team, kit)
  const updateBase = typeof base === 'function' ? base : base?.update
  const tier2 = kit.group(root, 'habitat.tier2')
  parts.assembly(tier2, 'community-deck', team, m => {
    m.plate('ivory', 0, 26, 0, 56, 12, 40, 5, 2)
    m.plate('team', 0, 38, 0, 48, 3.5, 34, 4)
    m.plate('lamp', 0, 31, 20.4, 34, 4, 1.2)
  })
  tier2.visible = false
  return {
    update(e, t) {
      tier2.visible = (e.level ?? 1) >= 2
      updateBase?.(e, t)
    },
    dispose() { if (typeof base === 'object') base?.dispose?.() },
  }
}

function soldierUnit(parts, root, role, team) {
  const side = team === 'red' ? 1 : 0
  if ((role === 'marine' || role === 'hero') && parts.marine) {
    const view = parts.marine.create('marine', side)
    if (role === 'hero') {
      view.root.scale.setScalar(1.22)
      const halo = new T.Mesh(
        new T.RingGeometry(15, 19, 28).rotateX(-Math.PI / 2),
        parts.materials.amberLit,
      )
      halo.position.y = 1.4
      root.add(halo)
      const crest = parts.box(root, 'hero-beacon', 0, 34, 0, 4.5, 4.5, 4.5, 'amberLit')
      root.add(view.root)
      let prevShot = -10
      return {
        update(e, t) {
          root.visible = !e.downed
          if (e.shotAt > prevShot) { view.fire(t); prevShot = e.shotAt }
          view.update({id: e.id ?? 0, x: e.x ?? 0, y: e.y ?? 0, moving: !!e.moving, combatReady: !!e.firing}, t)
          crest.rotation.y = t * 2.4
          halo.scale.setScalar(e.commandBuff ? 1.45 + 0.1 * Math.sin(t * 10) : 1)
        },
        dispose: () => { halo.geometry.dispose(); view.dispose() },
      }
    }
    root.add(view.root)
    let prevShot = -10
    return {
      update(e, t) {
        if (e.shotAt > prevShot) { view.fire(t); prevShot = e.shotAt }
        view.update({id: e.id ?? 0, x: e.x ?? 0, y: e.y ?? 0, moving: !!e.moving, combatReady: !!e.firing}, t)
      },
      dispose: () => view.dispose(),
    }
  }
  if (role === 'firebat' && parts.firebat) {
    const view = parts.firebat.create('firebat', side)
    root.add(view.root)
    return {
      update(e, t) {
        view.update({
          id: e.id ?? 0, x: e.x ?? 0, y: e.y ?? 0, moving: !!e.moving,
          firebat: {mode: e.firing ? 'basic' : 'idle', heat: 0, overheated: false},
        }, t)
      },
      dispose: () => view.dispose(),
    }
  }
  if (role === 'medic' && parts.medic) {
    const view = parts.medic.create(side)
    root.add(view.root)
    return {
      update(e, t) {
        view.update({id: e.id ?? 0, x: e.x ?? 0, y: e.y ?? 0, moving: !!e.moving, healingTarget: e.healingTarget ?? null}, t)
      },
      dispose: () => view.dispose(),
    }
  }
  // Fallback procedural soldier if authored GLB unavailable.
  parts.box(root, 'armor', 0, 12, 0, 10, 16, 8, role === 'hero' ? 'gold' : 'blue')
  parts.sphere(root, 'helm', 0, 22, 0, 7, 7, 7, 'pale')
  return () => {}
}

const makers = {
  hq(parts, root, team) {
    const body = parts.native.create('hq', team === 'red' ? 1 : 0)
    body.root.scale.set(.74, .67, .68)
    root.add(body.root)
    return {update: (e, t) => body.update(e, t), dispose: () => body.dispose()}
  },
  armory(parts, root, team) {
    const body = parts.native.create('bay', team === 'red' ? 1 : 0)
    body.root.scale.set(.73, .72, .71)
    root.add(body.root)
    parts.box(root, 'armory-banner', 0, 56, 0, 14, 4, 14, 'gold')
    return {update: (e, t) => body.update(e, t), dispose: () => body.dispose()}
  },
  barracks(parts, root, team) {
    const body = parts.native.create('bay', team === 'red' ? 1 : 0)
    body.root.scale.set(.70, .62, .68)
    root.add(body.root)
    parts.box(root, 'barracks-beacon', 0, 50, 14, 22, 3.5, 4, 'blueLit')
    return {update: (e, t) => body.update(e, t), dispose: () => body.dispose()}
  },
  powerplant(parts, root, team) {
    const body = parts.native.create('relay', team === 'red' ? 1 : 0)
    body.root.scale.set(.95, .86, .95)
    root.add(body.root)
    return {update: (e, t) => body.update(e, t), dispose: () => body.dispose()}
  },
  turret(parts, root, team) {
    const body = parts.native.create('turret', team === 'red' ? 1 : 0)
    body.root.scale.set(.86, .86, .86)
    root.add(body.root)
    return {
      update: (e, t) => {
        body.root.visible = e.state !== 'ruined'
        body.root.rotation.y = Math.PI / 2 - (e.angle ?? -Math.PI / 2)
        body.update({angle: Math.PI / 2, firing: !!e.firing}, t)
      },
      dispose: () => body.dispose(),
    }
  },
  mine: mineArt,
  factory: factoryArt,
  metalmine: metalmineArt,
  smelter: smelterArt,
  biomed: biomedArt,
  habitat: habitatWithUpgrade,
  circulation: circulationArt,
  water: waterArt,
  clinic: clinicArt,
  wind: windArt,
  battery: batteryArt,
  wall: wallArt,
  gate: gateArt,
  warehouse: warehouseArt,
  hauler: haulerArt,
  civilian: civilianArt,
  lander: landerArt,
  pad: landingPad,
  rock: outcrop,
  metalSource: metalDepositArt,
  waterSource,
  windRidge: windRidgeArt,
  poiEngineering: poiEngineeringArt,
  poiRecon: poiReconArt,
  poiSupply: poiSupplyArt,
  hive: hiveArt,
  hero: (parts, root, team) => soldierUnit(parts, root, 'hero', team),
  marine: (parts, root, team) => soldierUnit(parts, root, 'marine', team),
  firebat: (parts, root, team) => soldierUnit(parts, root, 'firebat', team),
  medic: (parts, root, team) => soldierUnit(parts, root, 'medic', team),
  runner: (parts, root) => crownSpawn(parts, root, 'runner'),
  breacher: (parts, root) => crownSpawn(parts, root, 'breacher'),
  spitter: (parts, root) => crownSpawn(parts, root, 'spitter'),
  cargo(parts, root) {
    const set = cargoDisplay(parts, root, 0, 0, 0, 1)
    set('material', 1)
    return e => set(e.cargoType ?? 'material', e.amount ?? 1)
  },
  scv(parts, root, team) {
    if (parts.scv) {
      const body = parts.scv.create(team === 'red' ? 1 : 0)
      root.add(body.root)
      return {
        update(e, t) {
          body.update({
            id: e.id ?? 0, x: e.x ?? 0, y: e.y ?? 0, cargo: 0, gasCargo: 0,
            gathering: e.state === 'running', order: 'build', moving: !!e.moving, firing: false,
          }, t)
        },
        dispose: () => body.dispose(),
      }
    }
    const body = parts.native.create('worker', team === 'red' ? 1 : 0)
    root.add(body.root)
    return {update: (e, t) => body.update({id: 0, ...e, cargo: false}, t), dispose: () => body.dispose()}
  },
}

const ART_KIT = Object.freeze({group, cargoDisplay, cargoShape, clamp})

export class FrontierPlaceholderFactory {
  #parts = new Parts()
  #instances = new Set()

  async load() { await this.#parts.loadAuthored() }

  create(kind, team = 0) {
    const canonical = ALIASES[kind] ?? kind
    if (!Object.hasOwn(makers, canonical)) throw new RangeError('Unknown frontier asset: ' + kind)
    const root = new T.Group()
    root.name = 'frontier.asset.' + canonical
    const visual = group(root, 'functional-visual')
    const body = makers[canonical](this.#parts, visual, team === 1 ? 'red' : 'blue', ART_KIT)
    const update = typeof body === 'function' ? body : body?.update
    const dimensions = FRONTIER_PLACEHOLDER_FOOTPRINTS[canonical]
    const building = BLOCK_SHAPES.has(canonical) && canonical !== 'wall' && canonical !== 'gate'
    const fort = canonical === 'wall' || canonical === 'gate'
    const cage = (building || fort) ? scaffold(this.#parts, root, ...dimensions) : null
    const status = building ? statusLight(this.#parts, root, dimensions[0] * .35, 4, dimensions[1] * .35) : null
    const instance = {
      root,
      update(entity = {}, t = 0) {
        if (building || fort) {
          const construction = entity.state === 'construction'
          visual.scale.y = construction ? Math.max(.12, clamp(entity.progress || 0, 0, 1)) : 1
          cage.visible = construction
          status?.(entity.state ?? 'idle', t)
        }
        update?.(entity, t)
      },
      dispose: () => {
        if (!this.#instances.delete(instance)) return
        if (typeof body === 'object') body.dispose?.()
        this.#parts.releaseAssemblies(root)
        root.removeFromParent()
        root.clear()
      },
    }
    this.#instances.add(instance)
    return instance
  }

  dispose() {
    for (const instance of this.#instances) instance.dispose()
    this.#parts.dispose()
  }
}
