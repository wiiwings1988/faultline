import {MathUtils} from 'three'

// Flat [millisecond,value] pairs. Seeking, pausing, losing sight and changing
// production speed all sample the same progress as the attached Birth model.
export function sampleBirthTrack(keys,ms,step=false) {
  let lo=0, hi=keys.length/2-1
  if(ms<=keys[0])return keys[1]
  if(ms>=keys[hi*2])return keys[hi*2+1]
  while(hi-lo>1) {
    const mid=(lo+hi)>>1
    if(keys[mid*2]<=ms)lo=mid
    else hi=mid
  }
  lo*=2
  hi*=2
  return step ? keys[lo+1] : MathUtils.lerp(keys[lo+1],keys[hi+1],(ms-keys[lo])/(keys[hi]-keys[lo]))
}
