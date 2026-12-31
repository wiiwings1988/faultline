import {isSc2Kind} from '../../units/sc2-terran.ts'
import {buildingPose} from '../models/wc3/animation.mjs'

// Interpolate only the detached presentation copy. The simulation owns
// completion, production, form transitions, interruptions and new orders.
export function progressPose(prev,e,t) {
  if (t>=1 || !prev || prev.kind!==e.kind || e.ugcModel || prev.ugcModel) return e
  if (e.firebat?.mode==='vent' && prev.firebat?.mode==='vent' && e.firebat.timer<prev.firebat.timer) {
    const timer=prev.firebat.timer+(e.firebat.timer-prev.firebat.timer)*t
    return {...e,firebat:{...e.firebat,timer}}
  }
  if (e.kind.startsWith('wc3_')) return buildingPose(prev,e,t)
  if (!isSc2Kind(e.kind) || e.started===false || prev.started===false ||
      e.halted || prev.halted || e.morphTarget!==prev.morphTarget) return e

  // Includes the Protoss unit warp-in. Never interpolate backwards through
  // a cancellation, or over the tick that materializes a completed model.
  if (e.build<1 && prev.build!=null && e.build>prev.build) {
    return {...e,build:prev.build+(e.build-prev.build)*t}
  }
  if (e.morphTarget && e.morphProgress<1 && prev.morphProgress!=null && e.morphProgress>prev.morphProgress) {
    const morphProgress=prev.morphProgress+(e.morphProgress-prev.morphProgress)*t
    return e.progress===e.morphProgress ? {...e,morphProgress,progress:morphProgress} : {...e,morphProgress}
  }
  if (e.research && e.research===prev.research && e.progress<1 && prev.progress!=null && e.progress>prev.progress) {
    return {...e,progress:prev.progress+(e.progress-prev.progress)*t}
  }
  return e
}
