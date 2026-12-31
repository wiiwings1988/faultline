// PLACEHOLDER_WC3. The versus portraits, local build and 3D stage share this
// selection. The two-unit hangar and battle rosters have their own casts.
import type {Wc3Race} from '../../../units/wc3-catalog.ts'

export const commanders = {
  wc_human:    {code:'Hjai', dye:'493aa9', fieldFallback:'Hamg', portrait:'btnjaina'},
  wc_orc:      {code:'Ogrh', dye:'b32d20', fieldFallback:'Obla', portrait:'btnhellscream'},
  wc_undead:   {code:'Udea', dye:'278786'},
  wc_nightelf: {code:'Edem', dye:'6942a5'},
} as const satisfies Record<Wc3Race, {code:string, dye:string, fieldFallback?:string, portrait?:string}>
