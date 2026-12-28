// PLACEHOLDER_SC2: Per-team live catalog state executing SC2 CUpgrade EffectArray mutations & CRequirement ASTs.
import {durability} from '../crosscraft/battle.ts'
import type { MatchRules } from '../shared.ts'
import type { Actor } from '../actor.ts'
import {
  SC2_GAMEDATA, sc2XmlUpgradeId,
  type Sc2ActorData, type Sc2EffectData, type Sc2UnitData, type Sc2UpgradeEffectMutation, type Sc2WeaponData,
} from '../../units/sc2-gamedata.generated.ts'

function applyNumericOp(base: number, op: Sc2UpgradeEffectMutation['op'], val: number | string): number {
  const num = typeof val === 'number' ? val : Number(val) || 0
  if (op === 'Add') return base + num
  if (op === 'Subtract') return base - num
  if (op === 'Multiply') return base * num
  if (op === 'Divide') return num !== 0 ? base / num : base
  return num
}

export class Sc2TeamCatalog {
  private readonly completedUpgrades = new Set<string>()
  private readonly unitNumMods = new Map<string, Record<string, number>>()
  private readonly weaponNumMods = new Map<string, Record<string, number>>()
  private readonly effectNumMods = new Map<string, Record<string, number>>()
  private readonly actorStrMods = new Map<string, Record<string, string>>()

  hasXmlUpgrade(xmlUpgradeId: string): boolean {
    return this.completedUpgrades.has(xmlUpgradeId)
  }

  /** Execute CUpgrade.EffectArray mutations and apply live LifeMax deltas to existing units on this team. */
  applyUpgrade(engineOrXmlUpgradeId: string, teamActors: readonly Actor[], rules?:MatchRules): void {
    const xmlId = SC2_GAMEDATA.upgrades[engineOrXmlUpgradeId]
      ? engineOrXmlUpgradeId
      : sc2XmlUpgradeId(engineOrXmlUpgradeId)
    if (!xmlId || this.completedUpgrades.has(xmlId)) return
    const up = SC2_GAMEDATA.upgrades[xmlId]
    if (!up) return
    this.completedUpgrades.add(xmlId)

    for (const mut of up.effects) {
      if (mut.catalog === 'Unit') {
        const baseUnit = SC2_GAMEDATA.units[mut.id]
        if (!baseUnit) continue
        const rec = this.unitNumMods.get(mut.id) ?? {}
        this.unitNumMods.set(mut.id, rec)
        const prev = this.unitNumericField(baseUnit, mut.field)
        const next = applyNumericOp(prev, mut.op, mut.value)
        rec[mut.field] = next

        // Live vital expansion (e.g. ShieldWall: Unit,Marine,LifeMax +10 / AdeptShieldUpgrade)
        if ((mut.field === 'LifeMax' || mut.field === 'ShieldsMax') && next!==prev) {
          for (const actor of teamActors) {
            if (actor.hp<=0 || actor.sc2Data?.unitId!==mut.id) continue
            // Apply the difference of the two rounded maxima. This preserves
            // existing wounds and matches a unit trained after the research.
            const scale=durability(actor.kind,rules)
            const delta=scale===1 ? next-prev : Math.round(next*scale)-Math.round(prev*scale)
            if (mut.field==='LifeMax') {
              actor.maxHp = Math.max(1,actor.maxHp + delta)
              actor.hp = Math.min(actor.maxHp,actor.hp + Math.max(0,delta))
            } else {
              actor.maxShields = Math.max(0,actor.maxShields + delta)
              actor.shields = Math.min(actor.maxShields,actor.shields + Math.max(0,delta))
            }
          }
        }
      } else if (mut.catalog === 'Weapon') {
        const baseWeapon = SC2_GAMEDATA.weapons[mut.id]
        if (!baseWeapon || typeof mut.value !== 'number') continue
        const rec = this.weaponNumMods.get(mut.id) ?? {}
        this.weaponNumMods.set(mut.id, rec)
        const prev = this.weaponNumericField(baseWeapon, mut.field)
        rec[mut.field] = applyNumericOp(prev, mut.op, mut.value)
      } else if (mut.catalog === 'Effect') {
        const baseEffect = SC2_GAMEDATA.effects[mut.id]
        if (!baseEffect || typeof mut.value !== 'number') continue
        const rec = this.effectNumMods.get(mut.id) ?? {}
        this.effectNumMods.set(mut.id, rec)
        const prev = this.effectNumericField(baseEffect, mut.field)
        rec[mut.field] = applyNumericOp(prev, mut.op, mut.value)
      } else if (mut.catalog === 'Actor') {
        const rec = this.actorStrMods.get(mut.id) ?? {}
        this.actorStrMods.set(mut.id, rec)
        rec[mut.field] = String(mut.value)
      }
    }
  }

  unitLifeMax(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'LifeMax') : 45
  }

  unitLifeStart(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'LifeStart') : 45
  }

  unitLifeArmor(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'LifeArmor') : 0
  }

  unitShieldsMax(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'ShieldsMax') : 0
  }

  unitShieldsStart(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'ShieldsStart') : 0
  }

  unitShieldArmor(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'ShieldArmor') : 0
  }

  unitSpeed(unitId: string): number {
    const u = SC2_GAMEDATA.units[unitId]
    return u ? this.unitNumericField(u, 'Speed') : 0
  }

  weaponRange(weaponId: string): number {
    const w = SC2_GAMEDATA.weapons[weaponId]
    return w ? this.weaponNumericField(w, 'Range') : 5
  }

  weaponPeriod(weaponId: string): number {
    const w = SC2_GAMEDATA.weapons[weaponId]
    return w ? this.weaponNumericField(w, 'Period') : 0.8608
  }

  weaponLevel(weaponId: string): number {
    const w = SC2_GAMEDATA.weapons[weaponId]
    return w ? this.weaponNumericField(w, 'Level') : 0
  }

  effectDamageAmount(effectId: string): number {
    const eff = SC2_GAMEDATA.effects[effectId]
    return eff ? this.effectNumericField(eff, 'Amount') : 0
  }

  effectAttributeBonus(effectId: string, attr: string): number {
    const eff = SC2_GAMEDATA.effects[effectId]
    if (!eff) return 0
    return this.effectNumericField(eff, `AttributeBonus[${attr}]`)
  }

  actorWireframe(unitId: string): string | undefined {
    const actor: Sc2ActorData | undefined = SC2_GAMEDATA.actors[unitId]
    if (!actor) return undefined
    const mods = this.actorStrMods.get(actor.id)
    return mods?.['Wireframe.Image[0]'] ?? actor.wireframe
  }

  actorCoverCleared(unitId: string): boolean {
    const actor: Sc2ActorData | undefined = SC2_GAMEDATA.actors[unitId]
    if (!actor || !actor.coverClearedByUpgrade) return false
    return this.completedUpgrades.has(actor.coverClearedByUpgrade)
  }

  /** Evaluate SC2 CRequirement -> CRequirementNode expression tree. */
  evalRequirement(
    requirementId: string | null,
    ownedXmlUnits: ReadonlySet<string>,
  ): {allowed: boolean; missingUpgradeNameZh?: string} {
    if (!requirementId) return {allowed: true}
    if (!SC2_GAMEDATA.requirements[requirementId] && SC2_GAMEDATA.upgrades[requirementId]) {
      const ok = this.completedUpgrades.has(requirementId)
      return {
        allowed: ok,
        missingUpgradeNameZh: ok ? undefined : SC2_GAMEDATA.upgrades[requirementId]?.nameZh,
      }
    }
    const req = SC2_GAMEDATA.requirements[requirementId]
    if (!req || !req.useNode) return {allowed: true}
    let missingUpgradeId: string | undefined
    const evalNode = (nodeId: string): number => {
      const node = SC2_GAMEDATA.requirementNodes[nodeId]
      if (!node) return 1
      const ops = node.operands ?? []
      switch (node.kind) {
        case 'CRequirementCountUpgrade':
        case 'CRequirementAllowUpgrade': {
          const ok = !!node.link && this.completedUpgrades.has(node.link)
          if (!ok && node.link) missingUpgradeId = node.link
          return ok ? 1 : 0
        }
        case 'CRequirementCountUnit':
        case 'CRequirementAllowUnit':
          return node.link && ownedXmlUnits.has(node.link) ? 1 : 0
        case 'CRequirementConst':
          return node.value ?? 0
        case 'CRequirementNot':
          return ops.length > 0 && evalNode(ops[0]) === 0 ? 1 : 0
        case 'CRequirementAnd':
          return ops.every(id => evalNode(id) !== 0) ? 1 : 0
        case 'CRequirementOr':
          return ops.some(id => evalNode(id) !== 0) ? 1 : 0
        case 'CRequirementEq':
          return ops.length >= 2 && evalNode(ops[0]) === evalNode(ops[1]) ? 1 : 0
        case 'CRequirementNE':
          return ops.length >= 2 && evalNode(ops[0]) !== evalNode(ops[1]) ? 1 : 0
        case 'CRequirementGT':
          return ops.length >= 2 && evalNode(ops[0]) > evalNode(ops[1]) ? 1 : 0
        case 'CRequirementGTE':
          return ops.length >= 2 && evalNode(ops[0]) >= evalNode(ops[1]) ? 1 : 0
        case 'CRequirementLT':
          return ops.length >= 2 && evalNode(ops[0]) < evalNode(ops[1]) ? 1 : 0
        case 'CRequirementLTE':
          return ops.length >= 2 && evalNode(ops[0]) <= evalNode(ops[1]) ? 1 : 0
        default:
          return 1
      }
    }
    const allowed = evalNode(req.useNode) !== 0
    const missingUpgradeNameZh = !allowed && missingUpgradeId
      ? SC2_GAMEDATA.upgrades[missingUpgradeId]?.nameZh ?? missingUpgradeId
      : undefined
    return {allowed, missingUpgradeNameZh}
  }

  private unitNumericField(u: Sc2UnitData, field: string): number {
    const mod = this.unitNumMods.get(u.id)?.[field]
    if (mod !== undefined) return mod
    switch (field) {
      case 'LifeMax': return u.lifeMax
      case 'LifeStart': return u.lifeStart
      case 'LifeArmor': return u.lifeArmor
      case 'LifeArmorLevel': return u.lifeArmorLevel
      case 'ShieldsMax': return u.shieldsMax
      case 'ShieldsStart': return u.shieldsStart
      case 'ShieldArmor': return u.shieldArmor
      case 'ShieldArmorLevel': return u.shieldArmorLevel
      case 'Speed': return u.speed
      case 'Sight': return u.sight
      default: return 0
    }
  }

  private weaponNumericField(w: Sc2WeaponData, field: string): number {
    const mod = this.weaponNumMods.get(w.id)?.[field]
    if (mod !== undefined) return mod
    switch (field) {
      case 'Range': return w.range
      case 'Period': return w.period
      case 'Level': return w.level
      default: return 0
    }
  }

  private effectNumericField(e: Sc2EffectData, field: string): number {
    const mod = this.effectNumMods.get(e.id)?.[field]
    if (mod !== undefined) return mod
    if (field === 'Amount') return e.amount ?? 0
    if (field.startsWith('AttributeBonus[') && field.endsWith(']')) {
      const attr = field.slice(15, -1)
      return e.attributeBonus?.[attr] ?? 0
    }
    return 0
  }
}
