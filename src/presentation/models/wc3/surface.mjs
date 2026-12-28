import {isSc2ProtossKind,isSc2ZergKind,SC2_TERRAN_STATS} from '../../../units/sc2-terran.ts'
import {wcDeathMaterial} from './death-art.mjs'

// Combat tags are not surface descriptors. In particular, Biological is
// also present on wisps, skeletons and walking trees.
export function impactSurface(wc,kind,shielded=false) {
  if(wc){
    if(wc.ancient)return 'wood'
    if(wc.building){
      if(wc.race==='wc_nightelf'||wc.race==='wc_orc')return 'wood'
      return 'stone'
    }
    return wcDeathMaterial(wc)
  }
  if(isSc2ProtossKind(kind)&&shielded)return 'shield'
  const spec=SC2_TERRAN_STATS[kind]
  if(spec?.attributes.includes('Mechanical'))return 'metal'
  if(isSc2ZergKind(kind))return 'ichor'
  return spec?.building || spec?.attributes.includes('Armored') || !spec ? 'metal':'blood'
}

export function contactStyle(surface,f){
  if(surface==='shield')return 'shield'
  if(f.cause==='fire'||f.deathType==='fire')return 'singe'
  if(f.deathType==='electrocute')return 'electric'
  return surface==='metal'?'sparks':surface
}

export function contactSound(surface){
  if(surface==='metal'||surface==='shield')return 'metal'
  if(surface==='wood')return 'wood'
  if(surface==='bone'||surface==='stone')return 'stone'
  if(surface==='blood'||surface==='ichor')return 'flesh'
}
