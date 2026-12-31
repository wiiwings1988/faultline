// PLACEHOLDER_WC3. Per-slot (1 / 2) and per-form weapon launch sockets
// measured from converted HD .glb.gz rigs and unitweaponsskin.txt.
import {Vector3} from 'three'
import {attackWeapon} from './animation.mjs'
import {rigPointToRoot as cachedRigPointToRoot,rootPointToWorld} from './pose-cache.mjs'
import {battleRigScale} from './scale.mjs'

const tmpB = new Vector3()

const WEAPON_JOINT_MAP = Object.freeze({
  cannon_02_bind_jnt: 'cannonJoint',
  l_missile_01_bind_jnt: 'leftPodJoint',
  r_missile_01_bind_jnt: 'rightPodJoint',
  ct_cannon_bind_jnt: 'cannonBarrel',
  gt_bone_turret: 'guardTurret',
  missile_bind_jnt: 'missileJoint',
  corpse_head_bind_jnt: 'corpseHead',
  jaw_bind_jnt: 'jaw',
  mount_jaw_bind_jnt: 'mountJaw',
  l_head_jaw_bind_jnt: 'leftJaw',
  r_head_jaw_bind_jnt: 'rightJaw',
  sc_jaw_bind_jnt: 'stormCrowJaw',
  bone_head_left: 'leftHead',
  bone_head_right: 'rightHead',
  weapon_bind_jnt: 'weaponJoint',
  weapon_01_bind_jnt: 'weapon01Joint',
  weapon_02_bind_jnt: 'weapon02Joint',
  weapon_stretch_bind_jnt: 'weaponStretch',
  weapon_01_stretch_bind_jnt: 'weapon01Stretch',
  weapon_02_stretch_bind_jnt: 'weapon02Stretch',
  weapon_tassel_c_01_bind_jnt: 'weaponTassel',
  goblin_weapon_bind_jnt: 'goblinWeapon',
  goblin_r_hand_bind_jnt: 'goblinRightHand',
  bow_bind_jnt: 'bowJoint',
  bowstring_bind_jnt: 'bowstringJoint',
  bow_upr_limb_bind_jnt: 'bowLimbJoint',
  weapon_ref_1: 'secondWeaponRef',
})

const BARE_HAND_ANCIENTS = new Set([
  'wc3_etol', 'wc3_etoa', 'wc3_etoe', 'wc3_eaom', 'wc3_eaow', 'wc3_eden',
])

const SERPENT_WARDS = new Set([
  'wc3_osp1', 'wc3_osp2', 'wc3_osp3', 'wc3_osp4',
])

// unitweaponsskin.txt ImpactZ / ImpactZ:hd for the armed rigs that have
// no chest socket. Convert to the same .375 local units as their skeletons.
const IMPACT_HEIGHT = {
  hatw:120,hctw:120,hgtw:120,otrb:120,owtw:120,uzg1:120,uzg2:120,
  unp1:260,unp2:260,uloc:0,
}

export function weaponImpactLocal(body,out) {
  const code=body.spec?.rawcode ?? body.kind?.slice(4)
  if (body.entity?.ugcModel || !Object.hasOwn(IMPACT_HEIGHT,code)) return
  return rigPointToRoot(body,0,IMPACT_HEIGHT[code]*.375,0,out)
}

export function bindWeaponSockets(sockets, node, normalizedName) {
  if (Object.hasOwn(WEAPON_JOINT_MAP, normalizedName)) {
    sockets[WEAPON_JOINT_MAP[normalizedName]] = node
  }
}

export function resolveWeaponSlot(body, slot) {
  if (slot === 1 || slot === 2) return slot
  const hinted = body.release?.slot ?? body.winding?.slot ?? body.entity?.attackSlot
  if (hinted === 1 || hinted === 2) return hinted
  const uprooted = Boolean(body.entity?.uprooted)
  if (body.kind === 'wc3_etrp') return uprooted ? 1 : 2
  const air = Boolean(body.release?.air ?? body.entity?.aimAir)
  return attackWeapon(body.spec, air, undefined, uprooted)?.slot ?? 1
}

function rigPointToRoot(body, x, y, z, out) {
  if (body.rig && body.root) {
    return cachedRigPointToRoot(body.root, body.rig, x, y, z, out)
  }
  if (body.rig) {
    out.set(x, y, z)
    body.rig.updateWorldMatrix(true, false)
    return body.rig.localToWorld(out)
  }
  const s = body.spec ? battleRigScale(body.spec, !!(body.entity?.ugcModel || body.entity?.camp), body.entity?.heroView?.avatar) : 1
  return out.set(x * s, y * s + (body.spec?.hoverHeight ?? 0), z * s)
}

// Stationary buildings keep fixed 3/4 isometric root rotation (-PI / 4) while
// Sc2Combat.engage updates entity.angle toward the target in 360 degrees.
// Resolve the lookout / cannon / arrow-slit rim point facing the target
// without rotating any building mesh or disturbing static LightSockets faces.
function buildingAimLocal(body, y, radialOffset, out) {
  if (!(radialOffset > 0)) return out.set(0, y, 0)
  const angle = body.entity?.angle
  if (!Number.isFinite(angle)) return out.set(0, y, radialOffset)
  const aimYaw = Math.PI / 2 - angle
  const relYaw = aimYaw - (body.root?.rotation?.y ?? 0)
  return out.set(Math.sin(relYaw) * radialOffset, y, Math.cos(relYaw) * radialOffset)
}

function pickFirst(body, sockets, out, a, b, c, d) {
  if (a && sockets.local(body, a, out)) return out
  if (b && sockets.local(body, b, out)) return out
  if (c && sockets.local(body, c, out)) return out
  if (d && sockets.local(body, d, out)) return out
  return null
}

function midpointLocal(body, sockets, nodeA, nodeB, out) {
  if (!sockets.local(body, nodeA, out)) return null
  if (!sockets.local(body, nodeB, tmpB)) return out
  return out.add(tmpB).multiplyScalar(0.5)
}

function isConditionalOrbSlot2(body, resolvedSlot) {
  if (resolvedSlot !== 2) return false
  const slots = body.spec?.weaponSlots
  if (!Array.isArray(slots) || slots.length < 2) return false
  let w1Normal = false, w2Special = false
  for (let i = 0; i < slots.length; i++) {
    const w = slots[i]
    if (w.slot === 1 && w.weaponType === 'normal') w1Normal = true
    else if (w.slot === 2 && w.weaponType !== 'normal') w2Special = true
  }
  return w1Normal && w2Special
}

function scoreOrbCandidate(body, sockets, cand, bestScore, out) {
  if (!cand || !sockets.local(body, cand, tmpB)) return bestScore
  const score = tmpB.z * 1.4 + tmpB.y * 0.6 - Math.abs(tmpB.x) * 0.25
  if (score > bestScore) {
    out.copy(tmpB)
    return score
  }
  return bestScore
}

export function weaponLocal(body, sockets, slot, out = new Vector3()) {
  const kind = body.kind ?? (body.spec?.rawcode ? 'wc3_' + body.spec.rawcode : '')
  const resolvedSlot = resolveWeaponSlot(body, slot)

  switch (kind) {
    // --- Guns, Mortar & Siege Engine ---
    case 'wc3_hrif':
      // Weapon_Ref sits on the rear stock grip; converted HD barrel tip is (-7, 27, 32).
      return rigPointToRoot(body, -7, 27, 32, out)

    case 'wc3_hmtm':
      // unitweaponsskin.txt LaunchZ/ProjectileVisOffset: (-15, 60, 25) * 0.375.
      return rigPointToRoot(body, -5.625, 22.5, 9.375, out)

    case 'wc3_hmtt':
    case 'wc3_hrtt': {
      if (resolvedSlot === 2) {
        const side = (body.podSide ?? body.attackCycle ?? 0) & 1
        const pod = side ? sockets.rightPodJoint : sockets.leftPodJoint
        if (sockets.local(body, pod, out)) {
          out.y += 2.5
          out.z += 4
          return out
        }
        return rigPointToRoot(body, side ? -10.3 : 10.3, 49, -27, out)
      }
      if (sockets.local(body, sockets.cannonJoint, out)) {
        out.y += 0.5
        out.z += 24
        return out
      }
      return rigPointToRoot(body, 0, 48, 16, out)
    }

    // --- Gyrocopter: Slot 1 nose machine gun vs Slot 2 belly bomb bay ---
    case 'wc3_hgyr': {
      if (resolvedSlot === 2) return rigPointToRoot(body, 0, -10.2, -1.5, out)
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.weapon)) {
        out.z += 8
        return out
      }
      return rigPointToRoot(body, 0, -7, 15.4, out)
    }

    // --- Bows (riser -> arrow tip, avoiding upper bow-limb Weapon_Ref) ---
    case 'wc3_Emoo':
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.right)) {
        out.x += 0.8
        out.y += 0.5
        out.z += 3.1
        return out
      }
      break

    case 'wc3_earc':
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.weapon,sockets.left)) {
        out.y += 0.5
        out.z += 3
        return out
      }
      break

    case 'wc3_ehpr':
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.left,sockets.weapon)) {
        out.y += 0.4
        out.z += 2.6
        return out
      }
      break

    case 'wc3_Nbrn':
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.left)) {
        out.y += 0.5
        out.z += 3.2
        return out
      }
      break

    case 'wc3_Nngs':
      if (pickFirst(body,sockets,out,sockets.weaponJoint,sockets.left)) {
        out.y += 0.6
        out.z += 3.5
        return out
      }
      break

    case 'wc3_ngna':
      // The Gnoll Poacher's bow hangs below spear_01. There is no
      // Weapon Ref, and Bow Tip is a limb rather than the central grip.
      if (pickFirst(body,sockets,out,sockets.bowJoint,sockets.left)) return out
      break

    case 'wc3_nwe3':
      // The rank-three hawk's first weapon ref belongs to its right hand.
      // Its second ref belongs to the head, as on the rank-two jaw rig.
      if (pickFirst(body,sockets,out,sockets.secondWeaponRef,sockets.jaw,sockets.head)) return out
      break

    // --- Towers, Citadels & Orc Burrow ---
    case 'wc3_hgtw':
      return buildingAimLocal(body, 78, 13, out)

    case 'wc3_hctw': {
      const hasBarrel = Boolean(sockets.local(body, sockets.cannonBarrel, out))
      const cannonY = hasBarrel ? out.y + 0.8 : 73.2
      if (Number.isFinite(body.entity?.angle)) return buildingAimLocal(body, cannonY, 21, out)
      if (hasBarrel) {
        out.y = cannonY
        out.z += 7.3
        return out
      }
      return buildingAimLocal(body, 73.2, 21, out)
    }

    case 'wc3_hatw':
      return out.set(0, 93.5, 0)

    case 'wc3_owtw':
      return buildingAimLocal(body, 78, 13, out)

    case 'wc3_otrb':
      return buildingAimLocal(body, 23.5, 19, out)

    case 'wc3_uzg1':
      return out.set(0, 74.5, 0)

    case 'wc3_uzg2':
      return out.set(0, 72, 0)

    case 'wc3_unp1':
      return buildingAimLocal(body, 190, 10, out)

    case 'wc3_unp2':
      return buildingAimLocal(body, 205, 12, out)

    // --- Rooted vs Uprooted Ancient Protector & Ancients ---
    case 'wc3_etrp': {
      if (resolvedSlot === 2) {
        if (sockets.local(body, sockets.missileJoint, out)) return out
        if (midpointLocal(body, sockets, sockets.left, sockets.right, out)) return out
        return out.set(0, 122, 6)
      }
      if (pickFirst(body, sockets, out, sockets.right, sockets.left)) return out
      break
    }

    case 'wc3_eaoe':
      if (pickFirst(body, sockets, out, sockets.weaponStretch, sockets.right, sockets.left)) return out
      break

    // --- Catapults & Siege Throwers ---
    case 'wc3_umtw':
      if (pickFirst(body,sockets,out,sockets.corpseHead,sockets.weapon)) return out
      return rigPointToRoot(body, 0, 56, 24, out)

    case 'wc3_ocat':
      if (sockets.local(body, sockets.weapon, out)) return out
      return rigPointToRoot(body, 0, 53.6, 22.3, out)

    case 'wc3_ebal':
      if (sockets.local(body, sockets.weapon, out)) return out
      return rigPointToRoot(body, 0.7, 24, 50.2, out)

    // --- Aerial Jaws, Beaks, Spears & Lances ---
    case 'wc3_echm': {
      if (resolvedSlot === 1) {
        if (pickFirst(body, sockets, out, sockets.leftJaw, sockets.leftHead)) return out
        return rigPointToRoot(body, 4, -26, 39, out)
      }
      if (pickFirst(body, sockets, out, sockets.rightJaw, sockets.altHead, sockets.rightHead, sockets.head)) {
        return out
      }
      return rigPointToRoot(body, -10.2, -19.8, 47.8, out)
    }

    case 'wc3_ufro':
      if (pickFirst(body, sockets, out, sockets.jaw, sockets.head)) {
        out.y -= 1
        out.z += 2.5
        return out
      }
      break

    case 'wc3_ugar': {
      if (resolvedSlot === 1) {
        if (pickFirst(body, sockets, out, sockets.right, sockets.left)) return out
        break
      }
      if (pickFirst(body, sockets, out, sockets.jaw, sockets.head)) {
        out.y -= 1
        out.z += 2.5
        return out
      }
      break
    }

    case 'wc3_efdr':
      if (pickFirst(body, sockets, out, sockets.jaw, sockets.head)) {
        out.z += 2
        return out
      }
      break

    case 'wc3_edtm':
      if (pickFirst(body, sockets, out, sockets.stormCrowJaw, sockets.altWeapon, sockets.jaw, sockets.head)) {
        return out
      }
      break

    case 'wc3_ehip':
      if (pickFirst(body, sockets, out, sockets.mountJaw, sockets.jaw, sockets.head)) return out
      break

    case 'wc3_owyv':
      if (pickFirst(body, sockets, out, sockets.weaponJoint, sockets.weapon, sockets.right)) {
        out.z = Math.max(28, out.z + 22)
        return out
      }
      break

    case 'wc3_hdhw':
      if (pickFirst(body, sockets, out, sockets.weapon, sockets.right)) {
        out.y -= 1.2
        out.z += 28
        return out
      }
      break

    case 'wc3_ubsp':
      if (pickFirst(body, sockets, out, sockets.weapon02Stretch, sockets.weaponStretch, sockets.head)) {
        return out
      }
      break

    case 'wc3_uloc':
      return rigPointToRoot(body, 0, -3.2, 3.5, out)

    // --- Ground Throwers, Demon Form, Staves & Multi-Slot ---
    case 'wc3_ohun':
      if (pickFirst(body, sockets, out, sockets.weapon01Joint, sockets.right, sockets.weapon)) {
        out.y = Math.max(36, out.y)
        out.z = Math.max(15, out.z + 18)
        return out
      }
      break

    case 'wc3_otbk':
      if (pickFirst(body, sockets, out, sockets.weapon01Joint, sockets.weapon, sockets.right)) {
        out.y += 2.5
        out.z = Math.max(36, out.z + 24)
        return out
      }
      break

    case 'wc3_esen':
      if (pickFirst(body, sockets, out, sockets.weapon, sockets.right)) {
        out.y = Math.max(33, out.y)
        out.z = Math.max(18, out.z)
        return out
      }
      break

    case 'wc3_Edmm':
      if (pickFirst(body, sockets, out, sockets.altRight, sockets.right)) {
        out.y += 1.5
        out.z += 4.5
        return out
      }
      break

    case 'wc3_hmpr':
      if (pickFirst(body, sockets, out, sockets.right, sockets.left)) {
        out.y += 1
        out.z += 2.5
        return out
      }
      break

    case 'wc3_uskm':
      if (pickFirst(body, sockets, out, sockets.weaponStretch, sockets.right)) {
        out.y += 2
        out.z += 3
        return out
      }
      break

    case 'wc3_odoc':
      if (pickFirst(body, sockets, out, sockets.weaponStretch, sockets.weapon, sockets.right)) return out
      break

    case 'wc3_unec':
      if (pickFirst(body, sockets, out, sockets.weapon01Stretch, sockets.weaponStretch, sockets.right)) {
        out.y += 2
        out.z += 5
        return out
      }
      break

    case 'wc3_edot':
      if (pickFirst(body, sockets, out, sockets.weaponTassel, sockets.weapon, sockets.right)) return out
      break

    case 'wc3_uobs':
      if (midpointLocal(body, sockets, sockets.weapon01Stretch, sockets.weapon02Stretch, out)) {
        out.z += 9
        return out
      }
      break

    case 'wc3_Hamg':
      if (pickFirst(body, sockets, out, sockets.weapon, sockets.right)) {
        out.y += 1.5
        out.z += 5.5
        return out
      }
      break

    case 'wc3_hspt':
      if (pickFirst(body, sockets, out, sockets.weaponStretch, sockets.weapon, sockets.right)) {
        out.y = Math.max(16, out.y)
        return out
      }
      break

    case 'wc3_Nalc':
      if (resolvedSlot === 2 && pickFirst(body, sockets, out, sockets.goblinWeapon, sockets.goblinRightHand)) {
        return out
      }
      break

    case 'wc3_ngst':
    case 'wc3_nggr':
      if (resolvedSlot === 2 && pickFirst(body, sockets, out, sockets.left, sockets.right)) {
        return out
      }
      break
  }

  if (BARE_HAND_ANCIENTS.has(kind)) {
    if (pickFirst(body, sockets, out, sockets.right, sockets.left)) return out
  }

  if (SERPENT_WARDS.has(kind)) {
    if (pickFirst(body, sockets, out, sockets.jaw, sockets.head)) return out
  }

  // Generic bow rigs (including neutral skeleton/forest archers) with bowstring joints.
  if ((sockets.bowstringJoint || sockets.bowLimbJoint) && sockets.local(body, sockets.weaponJoint, out)) {
    out.y += 0.5
    out.z += 3
    return out
  }

  const alt = sockets.alternate(body)
  const right = alt ? sockets.altRight ?? sockets.right : sockets.right
  const left = alt ? sockets.altLeft ?? sockets.left : sockets.left
  const chest = alt ? sockets.altChest ?? sockets.chest : sockets.chest
  const weapon = (alt ? sockets.altWeapon : null) ?? sockets.weapon ?? sockets.rightWeapon ?? sockets.leftWeapon ?? sockets.grip

  // Melee heroes discharging conditional Slot 2 anti-air Orb missiles/rays:
  // pick the most forward elevated hand/weapon socket and keep it clear of ground or backswing.
  if (isConditionalOrbSlot2(body, resolvedSlot)) {
    const chestY = sockets.local(body, chest, tmpB)?.y ?? 28
    let bestScore = -Infinity
    const rw = sockets.rightWeapon !== weapon ? sockets.rightWeapon : null
    const lw = sockets.leftWeapon !== weapon && sockets.leftWeapon !== rw ? sockets.leftWeapon : null
    const rHand = right !== weapon && right !== rw && right !== lw ? right : null
    const lHand = left !== weapon && left !== rw && left !== lw && left !== rHand ? left : null
    bestScore = scoreOrbCandidate(body, sockets, weapon, bestScore, out)
    bestScore = scoreOrbCandidate(body, sockets, rw, bestScore, out)
    bestScore = scoreOrbCandidate(body, sockets, lw, bestScore, out)
    bestScore = scoreOrbCandidate(body, sockets, rHand, bestScore, out)
    bestScore = scoreOrbCandidate(body, sockets, lHand, bestScore, out)
    if (bestScore > -Infinity) {
      out.x = Math.max(-22, Math.min(22, out.x))
      out.y = Math.max(24, chestY * 0.9, out.y)
      out.z = Math.max(12, body.spec?.r ?? 12, out.z)
      return out
    }
  }

  if (!pickFirst(body, sockets, out, weapon, right, left)) {
    const height = body.bounds?.maxY ?? (body.spec?.building ? 64 : 36)
    out.set(0, Math.max(4, height * 0.5), body.spec?.r ?? 12)
  }
  return out
}

export function weaponMuzzleWorld(body, sockets, slot, out = new Vector3()) {
  weaponLocal(body, sockets, slot, out)
  return body.root ? rootPointToWorld(body.root, out) : out
}
