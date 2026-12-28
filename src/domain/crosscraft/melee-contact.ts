import {ANVIL} from '../../units/anvil.ts'
import {SC2_GAMEDATA,type Sc2WeaponData} from '../../units/sc2-gamedata.generated.ts'
import {isWc3Kind,WC3_UNIT_SPECS,type Wc3Weapon} from '../../units/wc3-catalog.ts'
import type {Sc2WeaponSpec} from '../../units/weapon-spec.ts'
import type {Actor} from '../actor.ts'
import {distance} from '../path.ts'
import {D,wallRadius} from '../shared.ts'
import {obstaclePaddingFor} from '../sc2-data/physics.ts'

// Use only the movement controller's one-unit arrival tolerance. No extra
// allowance for attack range or weapon backswing across a gap.
const WALL_CONTACT_SLOP = 1

export function wcSingleMelee(weapon:Wc3Weapon):boolean {
  return weapon.weaponType==='normal' && weapon.attackType!=='spells' && weapon.targetCount<=1 &&
    !weapon.splash?.length && !weapon.spillDist && !weapon.spillRadius
}

export function scSingleMelee(weapon:Sc2WeaponData):boolean {
  if (weapon.id===ANVIL.effect || weapon.id==='PsiBlades') return true
  const effect=SC2_GAMEDATA.effects[weapon.effect]
  return weapon.range<=1 && effect?.kind==='CEffectDamage' && effect.damageKind==='Melee' &&
    (effect.amount??0)>0 && !effect.splash?.length && !effect.excludeOuter && !effect.killFlag
}

export function specSingleMelee(weapon:Sc2WeaponSpec):boolean {
  if ('weaponType' in weapon) return wcSingleMelee(weapon as Wc3Weapon)
  if (weapon.id==='fusion_cutter') return true
  const xml=SC2_GAMEDATA.weapons[weapon.id]
  return !!xml && scSingleMelee(xml)
}

/** The extra reach follows the physical wall, not its combat radius. Only
 * direct ground melee attacks on the four factions' solid buildings qualify. */
export function meleeWallReach(a:Actor,target:Actor,singleMelee:boolean):number|undefined {
  if (!singleMelee || !a.mobile || a.flying || a.garrisonId!==undefined || a.sc2Data?.cliffJumpTicks ||
      !isWc3Kind(target.kind) || !WC3_UNIT_SPECS[target.kind].race || !D[target.kind].building ||
      target.uprooted || target.flying || !target.started || target.garrisonId!==undefined) return
  const wall=wallRadius(target.kind)
  if (wall>D[target.kind].r) return wall+obstaclePaddingFor(a)
}

export function touchingWall(a:Actor,target:Actor,reach:number|undefined):boolean {
  return reach!==undefined && Math.abs(distance(a,target)-reach)<=WALL_CONTACT_SLOP
}
