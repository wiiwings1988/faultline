// PLACEHOLDER_WC3. Stateless clip-time reconstructed melee weapon & claw trails
// for four-faction and tavern melee units. Demon Hunter (wc3_Edem) retains its
// dedicated dual-crescent GlaiveTrail P0 implementation.
import {Matrix4, Quaternion, Vector3} from 'three'
import {attackPoint} from './animation.mjs'
import {getClipTrackMap, getObjectWorldMatrix, isAlternateClip, isNonMeleeClip} from './pose-cache.mjs'

const SAMPLE_STEPS = 8
const MAX_SAMPLES = SAMPLE_STEPS + 1
const LOOKBACK_SEC = 0.064
const MIN_BLADE_LEN_SQ = 1e-2
const MIN_PEAK_NORM_SPEED = 4.35
const MIN_FORWARD_RIG_Z = 3.5

const ORB_TONES = Object.freeze({
  fire: 'ember',
  frost: 'ice',
  lightning: 'storm',
  venom: 'grove',
  corruption: 'decay',
  darkness: 'night',
})

// Ground-truth weapon and claw landmarks audited from .work/wc3/models/*.glb.gz.
// Intentional omissions (beetles ucs1..3, wolves osw1..3 jaw-bite, aerial beaks
// ehip/ugar, treant efon, bare-fist emtg, bare-bark uprooted Ancients) stay out
// of this table so body.weaponTrail evaluates to null and procedural arcs remain.
export const MELEE_TRAIL_SPECS = Object.freeze({
  // --- Human ---
  wc3_hfoo: Object.freeze({
    style: 'slash', tone: 'iron',
    hands: Object.freeze([
      Object.freeze({
        key: 'main',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.14, tipExtend: 1.88,
        localRoot: Object.freeze([0.3, 0.2, 1.2]),
        localTip: Object.freeze([4.4, 3, 19.7]),
        meshes: Object.freeze([/sword_geo|weapon_geo/i]),
      }),
    ]),
  }),
  wc3_hkni: Object.freeze({
    style: 'cleave', tone: 'iron', tailSec: 0.24,
    hands: Object.freeze([
      Object.freeze({
        key: 'sword',
        roots: Object.freeze(['weapon_01_bind_jnt']),
        tips: Object.freeze(['weapon_left_ref', 'weapon_01_stretch_bind_jnt']),
        rootLerp: 0.14, tipExtend: 1.02,
        localRoot: Object.freeze([-0.8, 0.8, 3]),
        localTip: Object.freeze([-5.7, 5.8, 22.2]),
        meshes: Object.freeze([/weapon_01_geo/i]),
      }),
      Object.freeze({
        key: 'lance',
        roots: Object.freeze(['weapon_02_bind_jnt']),
        tips: Object.freeze(['weapon_right_ref']),
        rootLerp: 0.6, tipExtend: 1,
        localRoot: Object.freeze([5.2, 5.2, 20]),
        localTip: Object.freeze([11.6, 11.6, 45]),
        meshes: Object.freeze([/weapon_02_geo/i]),
      }),
    ]),
  }),
  wc3_hmil: Object.freeze({
    style: 'slash', tone: 'iron',
    hands: Object.freeze([
      Object.freeze({
        key: 'main',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.22, tipExtend: 3.5,
        localRoot: Object.freeze([-0.4, 0.2, 3.5]),
        localTip: Object.freeze([-3.6, 1.6, 21.3]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_hpea: Object.freeze({
    style: 'slash', tone: 'iron', combatOnly: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'main',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.18, tipExtend: 1.55,
        localRoot: Object.freeze([1, -0.1, 4]),
        localTip: Object.freeze([4.6, -0.6, 17.8]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Hpal: Object.freeze({
    style: 'hammer', tone: 'sun',
    hands: Object.freeze([
      Object.freeze({
        key: 'main',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref', 'weapon_stretch_bind_jnt']),
        rootLerp: 0.22, tipExtend: 1.06,
        localRoot: Object.freeze([-1.6, 0.8, 5.5]),
        localTip: Object.freeze([-5.2, 2.5, 17.6]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Hmkg: Object.freeze({
    style: 'hammer', tone: 'iron', avatarTone: 'storm',
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['weapon_01_bind_jnt']),
        tips: Object.freeze(['weapon_left_ref', 'weapon_01_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.18,
        localRoot: Object.freeze([0.3, 0.5, 2.2]),
        localTip: Object.freeze([1.8, 3, 12.8]),
        meshes: Object.freeze([/weapon_01b?_geo/i]),
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['weapon_02_bind_jnt']),
        tips: Object.freeze(['weapon_right_ref', 'weapon_02_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.18,
        localRoot: Object.freeze([-0.3, 0.5, 2.4]),
        localTip: Object.freeze([-1.9, 3.2, 13.5]),
        meshes: Object.freeze([/weapon_02b?_geo/i]),
      }),
    ]),
  }),

  // --- Orc ---
  wc3_Obla: Object.freeze({
    style: 'slash', tone: 'blood',
    hands: Object.freeze([
      Object.freeze({
        key: 'katana',
        roots: Object.freeze(['weapon_01_bind_jnt']),
        tips: Object.freeze(['weapon_ref', 'weapon_01_stretch_bind_jnt']),
        rootLerp: 0.12, tipExtend: 1.05,
        localRoot: Object.freeze([-0.8, 0.5, 3.5]),
        localTip: Object.freeze([-8.8, 5.1, 39.6]),
        meshes: Object.freeze([/rigweapon_geo|weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Otch: Object.freeze({
    style: 'cleave', tone: 'earth', tailSec: 0.25,
    hands: Object.freeze([
      Object.freeze({
        key: 'halberd',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref', 'weapon_stretch_bind_jnt']),
        rootLerp: 0.25, tipExtend: 1.04,
        localRoot: Object.freeze([1.2, 1.8, 12]),
        localTip: Object.freeze([5.5, 8.1, 51.8]),
        meshes: Object.freeze([/cinweapon_geo|weapon_geo/i]),
      }),
    ]),
  }),
  wc3_ogru: Object.freeze({
    style: 'cleave', tone: 'iron', leadSec: 0.36,
    hands: Object.freeze([
      Object.freeze({
        key: 'axe',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.18, tipExtend: 1.28,
        localRoot: Object.freeze([0, 0, 2.5]),
        localTip: Object.freeze([-1.5, -2, 16.8]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_orai: Object.freeze({
    style: 'cleave', tone: 'iron',
    hands: Object.freeze([
      Object.freeze({
        key: 'sabre',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.38,
        localRoot: Object.freeze([-1, -0.2, 4.5]),
        localTip: Object.freeze([-11, -1.7, 46.2]),
        meshes: Object.freeze([/sword_geo|weapon_geo/i]),
      }),
    ]),
  }),
  wc3_otau: Object.freeze({
    style: 'hammer', tone: 'earth',
    hands: Object.freeze([
      Object.freeze({
        key: 'totem',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.35,
        localRoot: Object.freeze([0, 0, -6]),
        localTip: Object.freeze([2, -3, -32]),
        meshes: Object.freeze([/weapon_standard_geo|weapon_upgrade_geo|weapon_geo/i]),
      }),
    ]),
  }),
  wc3_opeo: Object.freeze({
    style: 'slash', tone: 'iron', combatOnly: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'pick',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.25,
        localRoot: Object.freeze([0.6, 0.1, 2]),
        localTip: Object.freeze([3.6, 0.5, 11.2]),
        meshes: Object.freeze([/axe_geo|weapon_geo/i]),
      }),
    ]),
  }),

  // --- Undead ---
  wc3_Udea: Object.freeze({
    style: 'slash', tone: 'soul',
    hands: Object.freeze([
      Object.freeze({
        key: 'runeblade',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref', 'weapon_stretch_bind_jnt']),
        rootLerp: 0.14, tipExtend: 1.05,
        localRoot: Object.freeze([-0.3, 0.5, 5.5]),
        localTip: Object.freeze([-2.2, 3.3, 41.6]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_uabo: Object.freeze({
    style: 'cleave', tone: 'plague',
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['weapon_01_bind_jnt']),
        tips: Object.freeze(['weapon_01_stretch_bind_jnt']),
        rootLerp: 0.12, tipExtend: 2.1,
        localRoot: Object.freeze([-0.6, 0.7, 1.8]),
        localTip: Object.freeze([-4.8, 5.3, 12.9]),
        meshes: Object.freeze([/weapon_01_geo/i]),
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['weapon_02_bind_jnt']),
        tips: Object.freeze(['weapon_02_stretch_bind_jnt']),
        rootLerp: 0.12, tipExtend: 2.6,
        localRoot: Object.freeze([0.4, 1.5, 4.5]),
        localTip: Object.freeze([2.4, 9.1, 25.4]),
        meshes: Object.freeze([/weapon_02_geo/i]),
      }),
    ]),
  }),
  wc3_uske: Object.freeze({
    style: 'slash', tone: 'soul',
    hands: Object.freeze([
      Object.freeze({
        key: 'sword',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.12, tipExtend: 1.85,
        localRoot: Object.freeze([0.8, 0.3, 2.5]),
        localTip: Object.freeze([9.8, 3.3, 26.7]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_uaco: Object.freeze({
    style: 'slash', tone: 'decay', combatOnly: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'dagger',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.1, tipExtend: 3.4,
        localRoot: Object.freeze([0, 0, 1.2]),
        localTip: Object.freeze([0.8, 0.8, 9.8]),
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Udre: Object.freeze({
    style: 'claw', tone: 'blood', leadSec: 0.28,
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['bone_hand_left', 'hand_left_ref']),
        tips: Object.freeze(['weapon_left_ref']),
        rootLerp: 0.1, tipExtend: 1.35,
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['bone_hand_right', 'hand_right_ref']),
        tips: Object.freeze(['weapon_right_ref']),
        rootLerp: 0.1, tipExtend: 1.45,
      }),
    ]),
  }),
  wc3_Ucrl: Object.freeze({
    style: 'claw', tone: 'earth',
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['hand_left_ref', 'bone_hand_left', 'l_lwr_arm_bind_jnt']),
        tips: Object.freeze(['weapon_ref']),
        rootLerp: 0.18, tipExtend: 1.05,
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['r_lwr_arm_bind_jnt']),
        tips: Object.freeze(['hand_right_ref', 'bone_hand_right']),
        rootLerp: 0.45, tipExtend: 1.28,
      }),
    ]),
  }),
  wc3_ugho: Object.freeze({
    style: 'claw', tone: 'soul', combatOnly: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['l_lwr_arm_bind_jnt']),
        tips: Object.freeze(['bone_hand_left', 'hand_left_ref']),
        rootLerp: 0.35, tipExtend: 1.38,
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['r_lwr_arm_bind_jnt']),
        tips: Object.freeze(['bone_hand_right', 'hand_right_ref']),
        rootLerp: 0.35, tipExtend: 1.38,
      }),
    ]),
  }),

  // --- Night Elf (wc3_Edem stays on dedicated GlaiveTrail P0) ---
  wc3_Ewar: Object.freeze({
    style: 'slash', tone: 'night',
    hands: Object.freeze([
      Object.freeze({
        key: 'chakram',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref']),
        rootLerp: 0.08, tipExtend: 1.45,
        localRoot: Object.freeze([-1.2, -2.6, 0.2]),
        localTip: Object.freeze([-6.8, -14.8, 1.4]),
        meshes: Object.freeze([/rigweapon_geo/i]),
      }),
    ]),
  }),
  wc3_edoc: Object.freeze({
    style: 'claw', tone: 'grove', forbidAlternate: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'left',
        roots: Object.freeze(['l_lwr_arm_bind_jnt']),
        tips: Object.freeze(['hand_left_ref', 'bone_hand_left']),
        rootLerp: 0.35, tipExtend: 1.45,
      }),
      Object.freeze({
        key: 'right',
        roots: Object.freeze(['r_lwr_arm_bind_jnt']),
        tips: Object.freeze(['hand_right_ref', 'bone_hand_right']),
        rootLerp: 0.35, tipExtend: 1.45,
      }),
    ]),
  }),
  wc3_edcm: Object.freeze({
    style: 'claw', tone: 'grove', requireAlternate: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'leftBear',
        roots: Object.freeze(['hand_left_alternate_ref', 'bone_hand_left_alternate']),
        tips: Object.freeze(['bear_l_arm_04_bind_jnt']),
        rootLerp: -1.15, tipExtend: 2.35,
      }),
      Object.freeze({
        key: 'rightBear',
        roots: Object.freeze(['hand_right_alternate_ref', 'bone_hand_right_alternate']),
        tips: Object.freeze(['bear_r_arm_04_bind_jnt']),
        rootLerp: -1.15, tipExtend: 2.35,
      }),
    ]),
  }),
  wc3_emtg: Object.freeze({
    style: 'hammer', tone: 'grove', requireTree: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'warClub',
        roots: Object.freeze(['hand_right_ref', 'bone_hand_right']),
        tips: Object.freeze(['weapon_bind_jnt', 'weapon_stretch_bind_jnt']),
        rootLerp: 0.22, tipExtend: 1.12,
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_eaoe: Object.freeze({
    style: 'hammer', tone: 'grove', requireUprooted: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'staff',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_stretch_bind_jnt']),
        rootLerp: 0.18, tipExtend: 1.12,
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),

  // --- Tavern Melee Heroes ---
  wc3_Nbst: Object.freeze({
    style: 'cleave', tone: 'earth',
    hands: Object.freeze([
      Object.freeze({
        key: 'rightAxe',
        roots: Object.freeze(['weapon_01_bind_jnt']),
        tips: Object.freeze(['weapon_r_ref', 'weapon_01_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.25,
        meshes: Object.freeze([/weapon_01_geo/i]),
      }),
      Object.freeze({
        key: 'leftAxe',
        roots: Object.freeze(['weapon_02_bind_jnt']),
        tips: Object.freeze(['weapon_l_ref', 'weapon_02_stretch_bind_jnt']),
        rootLerp: 0.15, tipExtend: 1.45,
        meshes: Object.freeze([/weapon_02_geo/i]),
      }),
    ]),
  }),
  wc3_Npbm: Object.freeze({
    style: 'hammer', tone: 'earth',
    hands: Object.freeze([
      Object.freeze({
        key: 'staff',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref']),
        rootLerp: 0.12, tipExtend: 1.12,
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Nplh: Object.freeze({
    style: 'cleave', tone: 'ember', leadSec: 0.18, tailSec: 0.34,
    hands: Object.freeze([
      Object.freeze({
        key: 'glaive',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_ref']),
        rootLerp: 0.2, tipExtend: 1.08,
        meshes: Object.freeze([/weapon_geo/i]),
      }),
    ]),
  }),
  wc3_Nalc: Object.freeze({
    style: 'hammer', tone: 'plague', slot1Only: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'rightClub',
        roots: Object.freeze(['weapon_bind_jnt']),
        tips: Object.freeze(['weapon_r_ref']),
        rootLerp: 0.15, tipExtend: 1.15,
      }),
      Object.freeze({
        key: 'leftKnife',
        roots: Object.freeze(['weapon_02_bind_jnt', 'hand_left_ref']),
        tips: Object.freeze(['weapon_l_ref']),
        rootLerp: 0.15, tipExtend: 1.15,
      }),
    ]),
  }),
  wc3_Ntin: Object.freeze({
    style: 'hammer', tone: 'iron', forbidAlternate: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'mechClaw',
        roots: Object.freeze(['l_hand_bind_jnt']),
        tips: Object.freeze(['l_handle_bind_jnt', 'weapon_left_ref']),
        rootLerp: 0.1, tipExtend: 1.15,
      }),
    ]),
  }),
  wc3_Nrob: Object.freeze({
    style: 'hammer', tone: 'iron', requireAlternate: true,
    hands: Object.freeze([
      Object.freeze({
        key: 'tankHammer',
        roots: Object.freeze(['tank_l_hand_bind_jnt', 'hand_left_alternate_ref']),
        tips: Object.freeze(['weapon_left_alternate_ref']),
        rootLerp: 0.08, tipExtend: 1.3,
      }),
    ]),
  }),
})

function indexRigNodes(rig) {
  const byNorm = new Map()
  const meshes = []
  rig?.traverse?.(node => {
    if (!node.name) return
    if (node.isMesh) {
      meshes.push(node)
      return
    }
    const key = node.name.toLowerCase().replace(/\s+/g, '_')
    if (!byNorm.has(key) || node.isBone) byNorm.set(key, node)
  })
  return {byNorm, meshes}
}

function findNode(byNorm, names) {
  if (!names) return null
  for (const raw of names) {
    const hit = byNorm.get(raw.toLowerCase().replace(/\s+/g, '_'))
    if (hit) return hit
  }
  return null
}

function resolveHands(spec, rig) {
  if (!spec || !rig) return []
  const {byNorm, meshes} = indexRigNodes(rig)
  const out = []
  for (const h of spec.hands) {
    const rootNode = findNode(byNorm, h.roots)
    if (!rootNode) continue
    const tipNode = findNode(byNorm, h.tips)
    if (!tipNode && !h.localTip) continue
    const matchedMeshes = h.meshes?.length
      ? meshes.filter(m => h.meshes.some(re => re.test(m.name)))
      : []
    out.push({spec: h, rootNode, tipNode, meshes: matchedMeshes})
  }
  return out
}

export function hasWeaponTrailRig(kind, rig) {
  if (!kind || kind === 'wc3_Edem') return false
  const spec = MELEE_TRAIL_SPECS[kind]
  return spec ? resolveHands(spec, rig).length > 0 : false
}

export function createWeaponTrail(kind, rig) {
  if (!kind || kind === 'wc3_Edem') return null
  const spec = MELEE_TRAIL_SPECS[kind]
  if (!spec) return null
  const hands = resolveHands(spec, rig)
  if (!hands.length) return null
  return new Wc3WeaponTrail(kind, spec, rig, hands)
}

class ClipNodeSampler {
  #nodes = []
  #meshes = []
  #fallbackRev = 0
  #p = new Vector3()
  #q = new Quaternion()
  #s = new Vector3()
  #step = new Matrix4()
  #rawRoot = new Vector3()
  #rawTip = new Vector3()

  constructor(rig, hands, clip) {
    this.duration = Math.max(1e-4, clip.duration || 0)
    const trackMap = getClipTrackMap(clip)
    const lookup = node => trackMap?.get(node.uuid) ?? (node.name ? trackMap?.get(node.name) : undefined)

    const nodeIndexMap = new Map()
    const ensureNode = node => {
      if (!node || node === rig) return -1
      const existing = nodeIndexMap.get(node)
      if (existing !== undefined) return existing
      const parentIdx = node.parent && node.parent !== rig ? ensureNode(node.parent) : -1
      const tracks = lookup(node)
      const pos = tracks?.position ? tracks.position.createInterpolant() : null
      const quat = tracks?.quaternion ? tracks.quaternion.createInterpolant() : null
      const scale = tracks?.scale ? tracks.scale.createInterpolant() : null
      const idx = this.#nodes.length
      this.#nodes.push({
        node,
        parentIdx,
        pos,
        quat,
        scale,
        staticOnly: !pos && !quat && !scale,
        localDirty: false,
        px: NaN, py: NaN, pz: NaN,
        qx: NaN, qy: NaN, qz: NaN, qw: NaN,
        sx: NaN, sy: NaN, sz: NaN,
        localMat: new Matrix4(),
        cumMat: new Matrix4(),
        evalRev: -1,
        evalT: -1,
        evalValid: false,
      })
      nodeIndexMap.set(node, idx)
      return idx
    }

    const meshIndexMap = new Map()
    const ensureMesh = mesh => {
      let idx = meshIndexMap.get(mesh)
      if (idx !== undefined) return idx
      const tracks = lookup(mesh)
      const scale = tracks?.scale ? tracks.scale.createInterpolant() : null
      idx = this.#meshes.length
      this.#meshes.push({
        mesh,
        scale,
        fallbackVisible: false,
        evalRev: -1,
        evalT: -1,
        evalVisible: false,
      })
      meshIndexMap.set(mesh, idx)
      return idx
    }

    this.entries = hands.map(hand => ({
      hand,
      rootIdx: hand.rootNode ? ensureNode(hand.rootNode) : -1,
      tipIdx: hand.tipNode ? ensureNode(hand.tipNode) : -1,
      meshIndices: hand.meshes.map(ensureMesh),
    }))
  }

  syncFallback() {
    let changed = this.#fallbackRev === 0
    for (let i = 0; i < this.#nodes.length; i++) {
      const e = this.#nodes[i]
      const n = e.node
      if (!e.pos) {
        const p = n.position
        if (p.x !== e.px || p.y !== e.py || p.z !== e.pz) {
          e.px = p.x; e.py = p.y; e.pz = p.z
          e.localDirty = true
          changed = true
        }
      }
      if (!e.quat) {
        const q = n.quaternion
        if (q._x !== e.qx || q._y !== e.qy || q._z !== e.qz || q._w !== e.qw) {
          e.qx = q._x; e.qy = q._y; e.qz = q._z; e.qw = q._w
          e.localDirty = true
          changed = true
        }
      }
      if (!e.scale) {
        const s = n.scale
        if (s.x !== e.sx || s.y !== e.sy || s.z !== e.sz) {
          e.sx = s.x; e.sy = s.y; e.sz = s.z
          e.localDirty = true
          changed = true
        }
      }
      if (e.staticOnly && e.localDirty) {
        e.localMat.compose(n.position, n.quaternion, n.scale)
        e.localDirty = false
      }
    }
    for (let i = 0; i < this.#meshes.length; i++) {
      const m = this.#meshes[i]
      if (!m.scale) {
        const vis = m.mesh.scale.x > 0.001
        if (vis !== m.fallbackVisible) {
          m.fallbackVisible = vis
          changed = true
        }
      }
    }
    if (changed) this.#fallbackRev++
    return this.#fallbackRev
  }

  #evalNode(idx, t) {
    if (idx < 0) return false
    const e = this.#nodes[idx]
    const rev = this.#fallbackRev
    if (e.evalRev === rev && e.evalT === t) return e.evalValid
    e.evalRev = rev
    e.evalT = t
    if (e.parentIdx >= 0 && !this.#evalNode(e.parentIdx, t)) {
      e.evalValid = false
      return false
    }
    let stepMat
    if (e.staticOnly) {
      if (e.sx <= 0.001) {
        e.evalValid = false
        return false
      }
      stepMat = e.localMat
    } else {
      const s = this.#s
      if (e.scale) {
        const v = e.scale.evaluate(t)
        s.set(v[0], v[1], v[2])
      } else {
        s.set(e.sx, e.sy, e.sz)
      }
      if (s.x <= 0.001) {
        e.evalValid = false
        return false
      }
      const p = this.#p, q = this.#q
      if (e.pos) {
        const v = e.pos.evaluate(t)
        p.set(v[0], v[1], v[2])
      } else {
        p.set(e.px, e.py, e.pz)
      }
      if (e.quat) {
        const v = e.quat.evaluate(t)
        q.set(v[0], v[1], v[2], v[3]).normalize()
      } else {
        q.set(e.qx, e.qy, e.qz, e.qw)
      }
      stepMat = this.#step.compose(p, q, s)
    }
    if (e.parentIdx >= 0) {
      e.cumMat.multiplyMatrices(this.#nodes[e.parentIdx].cumMat, stepMat)
    } else {
      e.cumMat.copy(stepMat)
    }
    e.evalValid = true
    return true
  }

  #meshesVisible(meshIndices, t) {
    if (!meshIndices.length) return true
    const rev = this.#fallbackRev
    for (let i = 0; i < meshIndices.length; i++) {
      const item = this.#meshes[meshIndices[i]]
      if (item.scale) {
        if (item.evalRev !== rev || item.evalT !== t) {
          item.evalRev = rev
          item.evalT = t
          item.evalVisible = item.scale.evaluate(t)[0] > 0.001
        }
        if (item.evalVisible) return true
      } else if (item.fallbackVisible) {
        return true
      }
    }
    return false
  }

  // Evaluates blade root and blade tip in rig-local coordinates at clip time tau.
  evaluateRigPoints(handIndex, tau, outRoot, outTip) {
    const entry = this.entries[handIndex]
    if (!entry) return false
    if (this.#fallbackRev === 0) this.syncFallback()
    const t = Math.max(0, Math.min(this.duration, tau))
    if (!this.#meshesVisible(entry.meshIndices, t)) return false
    if (!this.#evalNode(entry.rootIdx, t)) return false
    const rootMat = this.#nodes[entry.rootIdx].cumMat
    const {spec} = entry.hand
    const re = rootMat.elements
    const rawRoot = this.#rawRoot.set(re[12], re[13], re[14])
    const rawTip = this.#rawTip
    let usedPair = false
    if (entry.tipIdx >= 0 && this.#evalNode(entry.tipIdx, t)) {
      const te = this.#nodes[entry.tipIdx].cumMat.elements
      rawTip.set(te[12], te[13], te[14])
      if (rawRoot.distanceToSquared(rawTip) >= MIN_BLADE_LEN_SQ) {
        outRoot.lerpVectors(rawRoot, rawTip, spec.rootLerp ?? 0.15)
        outTip.lerpVectors(rawRoot, rawTip, spec.tipExtend ?? 1)
        usedPair = true
      }
    }
    if (!usedPair) {
      if (!spec.localTip) return false
      const lr = spec.localRoot ?? [0, 0, 0]
      const lt = spec.localTip
      outRoot.set(lr[0], lr[1], lr[2]).applyMatrix4(rootMat)
      outTip.set(lt[0], lt[1], lt[2]).applyMatrix4(rootMat)
    }
    return outRoot.distanceToSquared(outTip) >= MIN_BLADE_LEN_SQ
  }
}

export class Wc3WeaponTrail {
  disposed = false
  #samplers = new WeakMap()
  #hadSweep = false
  #lastFormKey = ''
  #lastFormBits = -1
  #lastFormSlot = -1
  #lastBodyKind = ''
  #formSwitchAt = -Infinity
  #lastTone = 'iron'
  #handSamples
  #candIndices = []
  #chosenIndices = []
  #chosenCount = 0
  #cacheValid = false
  #cachedClip = null
  #cachedClipTime = NaN
  #cachedRate = NaN
  #cachedLookback = NaN
  #cachedMinTau = NaN
  #cachedFallbackRev = -1
  #outBuffers
  #outCursor = 0

  constructor(kind, spec, rig, hands) {
    this.kind = kind
    this.spec = spec
    this.style = spec.style
    this.rig = rig
    this.hands = hands
    this.#handSamples = hands.map(() => ({
      count: 0,
      prevTau: -1,
      hasPrevTip: false,
      prevRigTip: new Vector3(),
      peakNormSpeed: 0,
      headRigTipZ: -Infinity,
      score: 0,
      rigRoots: Array.from({length: MAX_SAMPLES}, () => new Vector3()),
      rigTips: Array.from({length: MAX_SAMPLES}, () => new Vector3()),
      backSecs: new Float64Array(MAX_SAMPLES),
    }))
    this.#outBuffers = [0, 1].map(() => ({
      pools: hands.map(() => Array.from({length: MAX_SAMPLES}, () => ({
        root: new Vector3(),
        tip: new Vector3(),
        t: 0,
      }))),
      views: hands.map(() => []),
      blades: [],
      meta: {
        blades: null,
        time: 0,
        tone: this.spec.tone,
        kind: this.kind,
        style: this.style,
        slot: 1,
        formKey: '',
        cleared: false,
      },
    }))
  }

  resolveTone(body) {
    const orb = body?.entity?.orb ?? body?.entity?.heroView?.orb
    if (orb && Object.hasOwn(ORB_TONES, orb)) return ORB_TONES[orb]
    if (this.spec.avatarTone && body?.entity?.heroView?.avatar) return this.spec.avatarTone
    return this.spec.tone
  }

  formKey(body, slot) {
    const e = body?.entity
    const view = e?.heroView
    const alt = isAlternateClip(body?.active) ? 1 : 0
    const activeSlot = slot ?? body?.release?.slot ?? body?.winding?.slot ?? e?.attackSlot ?? 1
    return `${body?.kind ?? this.kind}:${alt}:${view?.avatar ? 1 : 0}:${view?.wieldingTree ? 1 : 0}:${view?.chemicalRage ? 1 : 0}:${e?.uprooted ? 1 : 0}:${activeSlot}`
  }

  supportsCurrentForm(body, slot) {
    if (this.disposed || !body || body.dead || body.disposed) return false
    const e = body.entity
    if (e?.heroView?.polymorph) return false
    if (body.action === 'morph' || body.action === 'spin') return false
    const activeSlot = (slot === 1 || slot === 2)
      ? slot
      : (body.release?.slot ?? body.winding?.slot ?? e?.attackSlot ?? 1)
    if (this.spec.requireTree && !e?.heroView?.wieldingTree) return false
    if (this.spec.requireUprooted && !e?.uprooted) return false
    if (this.spec.combatOnly) {
      if (activeSlot === 2 || e?.gathering || e?.order === 'build' || e?.order === 'repair') return false
      if (body.action && /\b(?:lumber|gold|work)\b/i.test(body.action)) return false
    }
    if (activeSlot === 2) {
      if (this.spec.slot1Only) return false
      const slots = body.spec?.weaponSlots
      if (slots) {
        for (let i = 0; i < slots.length; i++) {
          const w = slots[i]
          if (w.slot === 2) {
            if (w.weaponType !== 'normal') return false
            break
          }
        }
      }
    }
    if (body.active?.name) {
      const isAlt = isAlternateClip(body.active)
      if (this.spec.requireAlternate && !isAlt) return false
      if (this.spec.forbidAlternate && isAlt) return false
    }
    return true
  }

  #samplerFor(clip) {
    let sampler = this.#samplers.get(clip)
    if (!sampler) {
      sampler = new ClipNodeSampler(this.rig, this.hands, clip)
      this.#samplers.set(clip, sampler)
    }
    return sampler
  }

  #evaluateRigWindow(sampler, clipDuration, clipTime, rate, maxLookback, minTau) {
    const handCount = this.hands.length
    const states = this.#handSamples
    for (let hIdx = 0; hIdx < handCount; hIdx++) {
      const st = states[hIdx]
      st.count = 0
      st.prevTau = -1
      st.hasPrevTip = false
      st.peakNormSpeed = 0
      st.headRigTipZ = -Infinity
      st.score = 0
    }

    for (let i = 0; i <= SAMPLE_STEPS; i++) {
      const backSec = maxLookback * (1 - i / SAMPLE_STEPS)
      const tau = clipTime - backSec * rate
      if (tau < minTau || tau > clipDuration) continue
      for (let hIdx = 0; hIdx < handCount; hIdx++) {
        const st = states[hIdx]
        if (tau - st.prevTau < 1e-4) continue
        const idx = st.count
        const rOut = st.rigRoots[idx]
        const tOut = st.rigTips[idx]
        if (!sampler.evaluateRigPoints(hIdx, tau, rOut, tOut)) continue

        const dtClip = st.prevTau >= 0 ? (tau - st.prevTau) : 0
        if (st.hasPrevTip && dtClip > 1e-4) {
          const dtBattle = dtClip / rate
          const bladeLen = Math.max(1e-3, tOut.distanceTo(rOut))
          const normSpd = tOut.distanceTo(st.prevRigTip) / (dtBattle * bladeLen)
          if (normSpd > st.peakNormSpeed) st.peakNormSpeed = normSpd
        }
        st.prevTau = tau
        st.prevRigTip.copy(tOut)
        st.hasPrevTip = true
        st.headRigTipZ = tOut.z
        st.backSecs[idx] = backSec
        st.count = idx + 1
      }
    }

    const cands = this.#candIndices
    cands.length = 0
    for (let hIdx = 0; hIdx < handCount; hIdx++) {
      const st = states[hIdx]
      if (st.count >= 2 && st.peakNormSpeed >= MIN_PEAK_NORM_SPEED && st.headRigTipZ >= MIN_FORWARD_RIG_Z) {
        st.score = st.peakNormSpeed * (1 + Math.max(0, st.headRigTipZ) * 0.04)
        cands.push(hIdx)
      }
    }

    if (!cands.length) {
      this.#chosenCount = 0
      return
    }
    if (cands.length > 1) {
      cands.sort((a, b) => states[b].score - states[a].score)
    }
    const first = cands[0]
    this.#chosenIndices[0] = first
    this.#chosenCount = 1
    if (cands.length > 1) {
      const second = cands[1]
      if (states[second].score >= states[first].score * 0.62 && states[second].headRigTipZ >= 12) {
        this.#chosenIndices[1] = second
        this.#chosenCount = 2
      }
    }
  }

  #flush(body, time, onBladeSweep) {
    if (body) body.meleeSweep = null
    if (!this.#hadSweep) return
    this.#hadSweep = false
    const actorId = body?.entity?.id
    if (actorId != null && typeof onBladeSweep === 'function') {
      onBladeSweep(actorId, [], time, this.#lastTone, {
        kind: this.kind,
        style: this.style,
        cleared: true,
      })
    }
  }

  clear(body, time = body?.lastTime ?? 0, onBladeSweep = body?.factory?.onBladeSweep) {
    this.#flush(body, time, onBladeSweep)
  }

  updateBody(body, time, inView = true, onBladeSweep = body?.factory?.onBladeSweep) {
    if (this.disposed || !body?.rig || !body?.root) return []
    const e = body.entity
    const view = e?.heroView
    const clip = body.active
    const activeSlot = body.release?.slot ?? body.winding?.slot ?? e?.attackSlot ?? 1
    const alt = isAlternateClip(clip) ? 1 : 0
    const bodyKind = body.kind ?? this.kind
    const formBits = alt |
      ((view?.avatar ? 1 : 0) << 1) |
      ((view?.wieldingTree ? 1 : 0) << 2) |
      ((view?.chemicalRage ? 1 : 0) << 3) |
      ((e?.uprooted ? 1 : 0) << 4)
    if (time < this.#formSwitchAt) this.#formSwitchAt = -Infinity
    if (formBits !== this.#lastFormBits || activeSlot !== this.#lastFormSlot || bodyKind !== this.#lastBodyKind) {
      const nextKey = `${bodyKind}:${alt}:${(formBits >> 1) & 1}:${(formBits >> 2) & 1}:${(formBits >> 3) & 1}:${(formBits >> 4) & 1}:${activeSlot}`
      if (this.#lastFormKey) {
        this.#flush(body, time, onBladeSweep)
        this.#formSwitchAt = time
      }
      this.#lastFormBits = formBits
      this.#lastFormSlot = activeSlot
      this.#lastBodyKind = bodyKind
      this.#lastFormKey = nextKey
      this.#cacheValid = false
    }

    if (!inView || body.action !== 'attack' || !clip || !body.anim ||
        isNonMeleeClip(clip) || !this.supportsCurrentForm(body, activeSlot)) {
      this.#flush(body, time, onBladeSweep)
      return []
    }

    const clipTime = body.anim.time ?? 0
    const air = Boolean(body.release?.air ?? e?.aimAir)
    const uprooted = Boolean(e?.uprooted)
    const dmgPt = attackPoint(body.spec, air, activeSlot, uprooted) || Math.min(0.38, clip.duration * 0.36)
    const lead = this.spec.leadSec ?? 0.26
    const tail = this.spec.tailSec ?? 0.22
    const winStart = Math.max(0.02, dmgPt - lead)
    const winEnd = Math.min(clip.duration - 0.06, Math.max(winStart + 0.08, clip.duration * 0.78), dmgPt + tail)
    if (clipTime < winStart || clipTime > winEnd) {
      this.#flush(body, time, onBladeSweep)
      return []
    }

    const rate = Math.max(0.25, body.winding?.rate ?? body.release?.rate ?? e?.attackRate ?? 1)
    const maxLookback = Math.max(0, Math.min(LOOKBACK_SEC, time - this.#formSwitchAt))
    if (maxLookback < 0.008) {
      this.#flush(body, time, onBladeSweep)
      return []
    }

    const sampler = this.#samplerFor(clip)
    const fallbackRev = sampler.syncFallback()
    const minTau = Math.max(0, winStart - 0.05)
    if (
      !this.#cacheValid ||
      this.#cachedClip !== clip ||
      !Object.is(this.#cachedClipTime, clipTime) ||
      this.#cachedRate !== rate ||
      this.#cachedLookback !== maxLookback ||
      this.#cachedMinTau !== minTau ||
      this.#cachedFallbackRev !== fallbackRev
    ) {
      this.#evaluateRigWindow(sampler, clip.duration, clipTime, rate, maxLookback, minTau)
      this.#cachedClip = clip
      this.#cachedClipTime = clipTime
      this.#cachedRate = rate
      this.#cachedLookback = maxLookback
      this.#cachedMinTau = minTau
      this.#cachedFallbackRev = fallbackRev
      this.#cacheValid = true
    }

    if (!this.#chosenCount) {
      this.#flush(body, time, onBladeSweep)
      return []
    }

    const rigWorld = getObjectWorldMatrix(body.rig)
    const buf = this.#outBuffers[this.#outCursor]
    this.#outCursor ^= 1
    const blades = buf.blades
    blades.length = this.#chosenCount
    for (let c = 0; c < this.#chosenCount; c++) {
      const hIdx = this.#chosenIndices[c]
      const st = this.#handSamples[hIdx]
      const pool = buf.pools[hIdx]
      const viewArr = buf.views[hIdx]
      const n = st.count
      viewArr.length = n
      for (let k = 0; k < n; k++) {
        const frame = pool[k]
        frame.root.copy(st.rigRoots[k]).applyMatrix4(rigWorld)
        frame.tip.copy(st.rigTips[k]).applyMatrix4(rigWorld)
        frame.t = time - st.backSecs[k]
        viewArr[k] = frame
      }
      blades[c] = viewArr
    }

    const tone = this.resolveTone(body)
    this.#lastTone = tone
    this.#hadSweep = true
    const meta = buf.meta
    meta.blades = blades
    meta.time = time
    meta.tone = tone
    meta.slot = activeSlot
    meta.formKey = this.#lastFormKey
    meta.cleared = false
    body.meleeSweep = meta
    const actorId = e?.id
    if (actorId != null && typeof onBladeSweep === 'function') {
      onBladeSweep(actorId, blades, time, tone, meta)
    }
    return blades
  }

  dispose(body, time = body?.lastTime ?? 0, onBladeSweep = body?.factory?.onBladeSweep) {
    if (this.disposed) return
    this.#flush(body, time, onBladeSweep)
    this.#cacheValid = false
    this.disposed = true
  }
}
