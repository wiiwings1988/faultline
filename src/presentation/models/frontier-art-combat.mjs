// Frontier Defense procedural Foundry structures & field objects (F2–F4):
// modular walls, sliding industrial gates, wind turbines, battery banks,
// metal mine, alloy smelter, clinic, bio-pharma, exploration POIs & hives.
import * as T from 'three'

const TAU = Math.PI * 2
const sides = [-1, 1]

function footing(m, w, d, cut = 4) {
  m.plate(0x303432, 0, -.15, 0, w, 1.2, d, cut, .24)
  m.plate('rubber', 0, 1.0, 0, w - 1.5, 1.3, d - 1.5, cut, .35)
  m.plate('iron', 0, 2.2, 0, w - 3, 1.8, d - 3, Math.max(1, cut - .8), .55)
}

export function wallArt(parts, root, team, kit) {
  const intact = kit.group(root, 'wall.intact')
  parts.assembly(intact, 'armor-wall-segment', team, m => {
    footing(m, 48, 48, 3)
    m.plate('iron', 0, 4, 0, 46, 15, 42, 3, 1.4)
    m.plate('ivory', 0, 18, 0, 44, 14, 34, 3, 2.2)
    m.plate('steel', 0, 31, 0, 46, 5, 38, 2.5, 1.2)
    m.plate('team', 0, 23, 17.5, 34, 4.5, 2.2, .8)
    m.plate('team', 0, 23, -17.5, 34, 4.5, 2.2, .8)
    for (const s of sides) {
      m.plate('iron', s * 20, 4, 0, 8, 32, 44, 2, 1.2)
      m.plate('edge', s * 20, 35.5, 0, 6.5, 2, 36, 1.5)
    }
    m.plate('void', 0, 26, 17.4, 18, 2.8, 1.4)
    m.plate('void', 0, 26, -17.4, 18, 2.8, 1.4)
  })
  const ruin = kit.group(root, 'wall.ruin')
  parts.assembly(ruin, 'armor-wall-breach', team, m => {
    m.plate('void', 0, .2, 0, 44, 1.2, 42, 4)
    m.plate('iron', -15, 1.2, -10, 14, 6.5, 12, 2, 1.4)
    m.plate('ivory', 15, 1.2, 9, 13, 5.2, 14, 2, 1.2)
    m.plate('steel', 4, 1.0, -14, 11, 3.8, 9, 1.5)
  })
  ruin.visible = false
  return e => {
    const broken = e.state === 'ruined'
    intact.visible = !broken
    ruin.visible = broken
    if (!broken && e.maxHp) {
      const dmg = 1 - (e.hp ?? e.maxHp) / e.maxHp
      intact.position.y = -dmg * 3.5
    } else {
      intact.position.y = 0
    }
  }
}

export function gateArt(parts, root, team, kit) {
  const intact = kit.group(root, 'gate.intact')
  parts.assembly(intact, 'industrial-gate-frame', team, m => {
    footing(m, 96, 48, 3)
    for (const s of sides) {
      m.plate('iron', s * 39, 4, 0, 18, 38, 44, 3, 1.6)
      m.plate('ivory', s * 39, 32, 0, 15, 11, 38, 2.5, 1.6)
      m.plate('team', s * 39, 42.5, 0, 14, 4, 34, 2)
      m.plate('lamp', s * 39, 26, 22.5, 4, 5, 1.6)
      m.plate('lamp', s * 39, 26, -22.5, 4, 5, 1.6)
    }
    // Overhead blast gantry beam
    m.plate('iron', 0, 38, 0, 92, 6.5, 22, 2.5, 1.2)
    m.plate('steel', 0, 44, 0, 74, 3, 16, 2)
    for (let u = -24; u <= 24; u += 12) {
      m.plate('yellow', u, 38.5, 11.4, 6, 3.2, 1.2)
      m.plate('yellow', u, 38.5, -11.4, 6, 3.2, 1.2)
    }
  })
  const leftDoor = kit.group(intact, 'gate.left')
  const rightDoor = kit.group(intact, 'gate.right')
  for (const [grp, s] of [[leftDoor, -1], [rightDoor, 1]]) {
    parts.assembly(grp, 'gate-leaf', team, m => {
      m.plate('steel', s * 15, 4.5, 0, 30, 31, 12, 1.5, 1.2)
      m.plate('iron', s * 15, 8, 6.2, 26, 22, 2, 1)
      m.plate('iron', s * 15, 8, -6.2, 26, 22, 2, 1)
      m.plate('yellow', s * 3.5, 6, 6.8, 3, 25, 1)
      m.plate('yellow', s * 3.5, 6, -6.8, 3, 25, 1)
    })
  }
  const beacon = parts.box(intact, 'gate-beacon', 0, 48, 0, 8, 2.6, 5, 'greenLit')
  const ruin = kit.group(root, 'gate.ruin')
  parts.assembly(ruin, 'gate-ruin', team, m => {
    m.plate('void', 0, .2, 0, 92, 1.2, 42, 4)
    for (const s of sides) m.plate('iron', s * 39, 1.4, 0, 18, 12, 38, 3, 1.2)
  })
  ruin.visible = false
  return e => {
    const broken = e.state === 'ruined'
    intact.visible = !broken
    ruin.visible = broken
    if (broken) return
    const open = Math.max(0, Math.min(1, e.openRatio ?? 0))
    leftDoor.position.x = -open * 22
    rightDoor.position.x = open * 22
    beacon.material = parts.materials[e.gatePolicy === 'locked' ? 'amberLit' : open > 0.4 ? 'greenLit' : 'blueLit']
  }
}

export function windArt(parts, root, team, kit) {
  parts.assembly(root, 'wind-turbine-tower', team, m => {
    footing(m, 64, 64, 6)
    m.drum('iron', 0, 4, 0, 14, 16, 18, 12)
    m.drum('ivory', 0, 20, 0, 6.5, 58, 10, 12)
    m.drum('team', 0, 66, 0, 7.6, 8, 7.6, 12)
    m.plate('ivory', 0, 75, -2, 12, 11, 24, 3, 2)
    m.plate('steel', 0, 77, -10, 10, 7, 10, 2)
  })
  const rotor = kit.group(root, 'wind.rotor', 0, 80, 12)
  parts.drum(rotor, 'hub', 0, 0, 0, 3.8, 5, 3.8, 'iron').rotation.x = Math.PI / 2
  for (let i = 0; i < 3; i++) {
    const arm = kit.group(rotor, 'blade-' + i)
    arm.rotation.z = (i * TAU) / 3
    parts.box(arm, 'spar', 0, 19, 1, 3.4, 36, 1.2, 'pale')
    parts.box(arm, 'tip', 0, 35, 1, 2.2, 5, 1.2, 'red')
  }
  const warn = parts.box(root, 'wind-beacon', 0, 87, -2, 4, 2.4, 4, 'greenLit')
  let angle = 0, lastT = 0
  return (e, t) => {
    const dt = lastT ? Math.min(0.1, Math.max(0, t - lastT)) : 0
    lastT = t
    const speed = e.state === 'running' ? Math.max(0.4, (e.powerYield ?? 2) * 0.85) : 0.1
    angle += dt * speed
    rotor.rotation.z = -angle
    const throttled = (e.reason ?? '').includes('限功率')
    warn.material = parts.materials[throttled ? 'amberLit' : e.state === 'running' ? 'greenLit' : 'offLit']
  }
}

export function batteryArt(parts, root, team) {
  parts.assembly(root, 'battery-capacitor-bank', team, m => {
    footing(m, 68, 58, 5)
    m.plate('iron', 0, 4, 0, 60, 10, 50, 4, 1.6)
    for (const s of sides) {
      for (const z of [-12, 12]) {
        m.drum('steel', s * 17, 14, z, 9.5, 22, 10, 10)
        m.drum('team', s * 17, 34, z, 9.8, 4, 9.8, 10)
        m.drum('ivory', s * 17, 38, z, 7.5, 3, 7.5, 10)
      }
      m.rail('brass', [s * 17, 36, -12], [s * 17, 36, 12], 1.6)
    }
    m.plate('dark', 0, 14, 0, 12, 24, 34, 2)
  })
  const bar = parts.box(root, 'charge-bar', 0, 26, 0, 8, 22, 26, 'blueLit')
  return e => {
    const pct = Math.max(0.06, Math.min(1, e.progress ?? 0))
    bar.scale.y = 22 * pct
    bar.position.y = 15 + 11 * pct
    bar.material = parts.materials[pct > 0.35 ? 'greenLit' : 'amberLit']
  }
}

export function clinicArt(parts, root, team) {
  parts.assembly(root, 'colony-clinic', team, m => {
    footing(m, 76, 62, 6)
    m.plate('ivory', 0, 4, 0, 66, 22, 52, 8, 3)
    m.plate('pale', 0, 25, 0, 58, 6, 44, 7, 2)
    m.plate('steel', 0, 30.5, 0, 40, 3.2, 32, 5, 1.2)
    m.plate('glass', 0, 12, 26.5, 30, 8, 2, 1)
    // Medical cross roof marker
    m.plate('team', 0, 34, 0, 20, 1.6, 6.5, 1)
    m.plate('team', 0, 34, 0, 6.5, 1.6, 20, 1)
    m.plate('white', 0, 35.4, 0, 17, .8, 4.2, .5)
    m.plate('white', 0, 35.4, 0, 4.2, .8, 17, .5)
  })
  const beacon = parts.box(root, 'clinic-beacon', 22, 33, 14, 4, 3, 4, 'blueLit')
  return (e, t) => {
    beacon.material = parts.materials[e.serviceActive ? 'blueLit' : 'amberLit']
    beacon.visible = !e.serviceActive || Math.sin(t * 4) > -0.3
  }
}

export function metalmineArt(parts, root, team, kit) {
  parts.assembly(root, 'metal-mine-rig', team, m => {
    footing(m, 80, 64, 5)
    m.plate('iron', -10, 4, -4, 46, 18, 42, 4, 2)
    m.plate('steel', -10, 22, -4, 38, 12, 32, 3, 2)
    m.plate('team', -10, 34, -4, 30, 5, 24, 2)
    for (const s of sides) m.rail('brass', [-10 + s * 16, 10, -20], [-10 + s * 16, 44, -6], 2.2)
    m.plate('iron', 22, 4, 4, 24, 14, 36, 3, 1.4)
    m.plate('brass', 22, 18, 4, 20, 4, 30, 2)
  })
  const drill = kit.group(root, 'metal-drill', -10, 36, 12)
  parts.drum(drill, 'auger', 0, -10, 0, 2.5, 24, 7.5, 'gold')
  return (e, t) => {
    if (e.state === 'running') {
      drill.rotation.y = t * 5.2
      drill.position.y = 35 + Math.sin(t * 7) * 2.4
    }
  }
}

export function smelterArt(parts, root, team) {
  parts.assembly(root, 'alloy-smelter', team, m => {
    footing(m, 96, 76, 6)
    m.plate('iron', 0, 4, -4, 84, 22, 58, 6, 2.4)
    m.plate('steel', 0, 25, -4, 74, 12, 48, 5, 2)
    for (const x of [-22, 22]) {
      m.drum('iron', x, 36, -12, 12, 22, 14, 10)
      m.drum('team', x, 54, -12, 12.6, 5, 12.6, 10)
      m.drum('hot', x, 59, -12, 8.5, 1.6, 8.5, 10)
    }
    m.plate('ivory', 0, 12, 27, 46, 16, 12, 3, 1.6)
    m.plate('hot', 0, 14, 33.4, 32, 8, 1.4, 1)
  })
  const glow = parts.box(root, 'molten-core', 0, 15, 34.4, 28, 6, 1.2, 'warmLit')
  return (e, t) => {
    glow.visible = e.state === 'running'
    glow.scale.y = 0.8 + 0.25 * Math.sin(t * 6)
  }
}

export function biomedArt(parts, root, team) {
  parts.assembly(root, 'bio-pharma-lab', team, m => {
    footing(m, 76, 64, 5)
    m.plate('ivory', -14, 4, 0, 38, 22, 48, 5, 2.5)
    m.plate('team', -14, 26, 0, 32, 4.5, 40, 4)
    m.plate('iron', 18, 4, 0, 26, 8, 44, 3)
    for (const z of [-11, 11]) {
      m.drum('steel', 18, 12, z, 9.2, 24, 9.2, 12)
      m.drum('ivory', 18, 35, z, 9.6, 4, 9.6, 12)
    }
  })
  const vats = [-11, 11].map(z => parts.drum(root, 'bio-vat', 18, 23, z, 7.6, 17, 7.6, 'greenLit'))
  return (e, t) => {
    const active = e.state === 'running'
    for (let i = 0; i < vats.length; i++) {
      vats[i].material = parts.materials[active ? 'greenLit' : 'waterDark']
      vats[i].scale.y = active ? 17 * (0.9 + 0.1 * Math.sin(t * 3 + i)) : 12
    }
  }
}

export function metalDepositArt(parts, root) {
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996
    const dist = 14 + Math.sqrt(i) * 16
    const sz = 14 + 5 * Math.cos(i * 1.4)
    parts.stone(root, 'metal-vein', Math.cos(a) * dist, sz * .36, Math.sin(a) * dist, sz * 1.4, sz * .72, sz,
      i % 3 === 0 ? 'gold' : i % 3 === 1 ? 'iron' : 'steel', a)
  }
  return () => {}
}

export function windRidgeArt(parts, root) {
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3
    const x = Math.cos(a) * 58, z = Math.sin(a) * 58
    parts.drum(root, 'anemometer-pole', x, 14, z, 1.4, 28, 2.2, 'steel')
    parts.box(root, 'wind-vane', x, 28, z, 10, 2.2, 2.2, 'blueLit')
  }
  return () => {}
}

export function poiEngineeringArt(parts, root, team, kit) {
  parts.assembly(root, 'abandoned-outpost', team, m => {
    footing(m, 92, 76, 6)
    m.plate('iron', 0, 4, -8, 72, 20, 48, 5, 2)
    m.plate('steel', -18, 24, -10, 32, 14, 34, 4, 2)
    m.plate('ivory', 18, 24, -10, 28, 10, 30, 4, 1.6)
    m.mast(-26, 38, -16, 22)
  })
  const core = kit.group(root, 'power-core-module', 18, 34, 8)
  parts.box(core, 'core-shell', 0, 0, 0, 16, 12, 16, 'gold')
  const glow = parts.box(core, 'core-glow', 0, 8, 0, 10, 4, 10, 'amberLit')
  return (e, t) => {
    const resolved = e.state === 'resolved'
    core.visible = !resolved || e.choice === 'repair'
    glow.material = parts.materials[e.choice === 'repair' ? 'greenLit' : e.state === 'ready' ? 'amberLit' : 'warmLit']
    core.position.y = 34 + (e.state === 'ready' ? Math.sin(t * 4) * 3.5 : 0)
  }
}

export function poiReconArt(parts, root, team, kit) {
  parts.assembly(root, 'recon-radar-tower', team, m => {
    footing(m, 76, 76, 7)
    m.drum('iron', 0, 4, 0, 24, 16, 28, 10)
    m.drum('steel', 0, 20, 0, 12, 34, 18, 10)
    m.drum('ivory', 0, 52, 0, 16, 6, 16, 10)
  })
  const dish = kit.group(root, 'radar-dish', 0, 62, 0)
  parts.box(dish, 'dish-frame', 0, 6, 4, 28, 14, 3, 'pale')
  parts.drum(dish, 'dish-feed', 0, 6, 11, 2, 10, 2, 'blueLit').rotation.x = Math.PI / 2
  return (e, t) => {
    dish.rotation.y = e.state === 'resolved' ? t * 1.4 : Math.sin(t * 0.5) * 0.5
  }
}

export function poiSupplyArt(parts, root, team) {
  parts.assembly(root, 'crashed-supply-pod', team, m => {
    m.plate('void', 0, .3, 0, 66, 1.2, 54, 8)
    m.plate('iron', -4, 4, 0, 44, 18, 28, 6, 2.5)
    m.plate('yellow', 12, 6, 4, 20, 14, 20, 4, 1.5)
    m.plate('team', -12, 20, -4, 24, 5, 20, 3)
  })
  const beacon = parts.box(root, 'pod-beacon', 0, 28, 0, 5, 5, 5, 'amberLit')
  return (e, t) => {
    beacon.visible = e.state !== 'resolved' && Math.floor(t * 4) % 2 === 0
  }
}

export function hiveArt(parts, root) {
  const mat = new T.MeshStandardMaterial({color: 0x5c2329, roughness: .78, metalness: .12, flatShading: true})
  const sacMat = new T.MeshStandardMaterial({color: 0xd94b2b, emissive: 0x8f220e, emissiveIntensity: .65, roughness: .45})
  const mound = new T.Mesh(new T.DodecahedronGeometry(36, 1), mat)
  mound.scale.set(1.3, 0.58, 1.2)
  mound.position.y = 12
  mound.castShadow = mound.receiveShadow = true
  root.add(mound)
  const sacs = []
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + 0.5
    const s = new T.Mesh(new T.IcosahedronGeometry(10, 1), sacMat)
    s.position.set(Math.cos(a) * 26, 14, Math.sin(a) * 22)
    root.add(s)
    sacs.push(s)
  }
  return {
    update(e, t) {
      const pulse = e.active ? 1 + 0.16 * Math.sin(t * 6) : 1 + 0.05 * Math.sin(t * 2)
      for (const s of sacs) s.scale.setScalar(pulse)
    },
    dispose() {
      mound.geometry.dispose()
      mat.dispose()
      for (const s of sacs) s.geometry.dispose()
      sacMat.dispose()
    },
  }
}

/** Procedural fallback for alien swarm units if Crown GLB is unavailable. */
export function alienFallbackArt(parts, root, role) {
  const scale = role === 'breacher' ? 1.85 : role === 'spitter' ? 1.2 : 0.95
  const body = new T.Group()
  body.scale.setScalar(scale)
  root.add(body)
  parts.sphere(body, 'thorax', 0, 10, 0, 16, 11, 22, role === 'breacher' ? 'dark' : 'red')
  parts.sphere(body, 'crest', 0, 15, -4, 11, 8, 13, role === 'spitter' ? 'greenLit' : 'amberLit')
  parts.box(body, 'clawL', -9, 7, 11, 3.5, 4, 13, 'iron')
  parts.box(body, 'clawR', 9, 7, 11, 3.5, 4, 13, 'iron')
  return (e, t) => {
    body.position.y = e.moving ? Math.abs(Math.sin(t * 14 + (e.id ?? 0))) * 3.2 : 0
  }
}
