import type {Entity,Kind} from '../../domain/shared.ts'
import {isRedHot} from '../firebat-heat.ts'
import type {VoiceCue} from './bank.ts'

type SkillTransition = (before:Entity, after:Entity)=>Extract<VoiceCue,`skill${string}`>|undefined

// Aiming, aborting the cursor and attempting to cast during cooldown do not
// change the visible state. Only an actual transition can trigger a line.
const firebat:SkillTransition = (before,after)=>{
  const from=before.firebat, to=after.firebat
  if (!from || !to) return
  if (to.mode==='vent' && from.mode!=='vent') return 'skillExhausted'
  if (to.mode==='push') {
    if (from.mode!=='push') return 'skillStart'
    if (!isRedHot(from.heat) && isRedHot(to.heat)) return 'skillPeak'
  }
  if (from.mode==='push' && to.mode!=='push') return 'skillCancel'
  if (from.mode==='vent' && to.mode!=='vent') return 'skillReady'
}

// Only the transition into actual treatment can trigger a radio line.
const medic:SkillTransition = (before,after)=>{
  if ((before.energy ?? 0) >= 1 && (after.energy ?? 1) < 1 &&
      (before.healingTarget !== undefined || after.healingTarget !== undefined)) return 'skillExhausted'
  if (before.healingTarget === undefined && after.healingTarget !== undefined) return 'skillStart'
}
export const skillTransitions:Partial<Record<Kind,SkillTransition>> = {firebat,medic,sc2_camp_medic:medic}
