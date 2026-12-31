import {HZ} from '../domain/shared.ts'
import {isScFacilityKind,SC_HERO_FACILITIES} from '../units/sc-hero-catalog.ts'
import {WC3_DEPENDENCIES,WC3_UNIT_SPECS} from '../units/wc3-catalog.ts'

// Public stock data only. Model, effects and voice use the same lead times.
export const tavernHeroes=WC3_DEPENDENCIES.wc3_ntav.sellUnits.filter(kind=>WC3_UNIT_SPECS[kind]?.hero)
const altars=new Set(['wc3_halt','wc3_oalt','wc3_eate','wc3_uaod'])
export function recruitsHeroes(kind:string) {
  return altars.has(kind) || isScFacilityKind(kind) && SC_HERO_FACILITIES[kind].role==='recruit'
}
export const tavernSchedule=tavernHeroes.map((kind,index)=>({
  kind,tick:Math.max(0,WC3_UNIT_SPECS[kind].stockStartSec-60+index*5)*HZ,
}))
export function tavernOffer(id:string,cd:number) {
  if (cd>10 || !(id.startsWith('hero:buy:') || id.startsWith('hero:awaken:'))) return
  const unit=id.slice(id.lastIndexOf(':')+1)
  return tavernHeroes.find(kind=>kind===unit)
}
