// PLACEHOLDER_WC3. Local Reforged Walk clips are in-place. Units per clip
// second, measured before battleRigScale: sample 180 phases, select skinned
// sole/hoof points near the lowest support, and take the median rearward
// speed during contact. Do not use a rider's feet or a floating ankle pivot.
// A few short-stride heroes differ substantially from unitbalance.walk.
const plantedSpeed = {
  Hamg:127.7, Hblm:109.7, Hmkg:83.1, Hpal:104.9,
  Obla:126.3, Ofar:134.1, Otch:109.5, Oshd:119.4,
  Udea:128.1, Ucrl:105.7, Udre:97.5, Ulic:0, // Lich hovers on the native clock.
  Ekee:141.3, Edem:117.4, Edmm:109.8, Emoo:133.2, Ewar:119.9,
}

export function altarGait(spec) {
  if (spec.hero && Object.hasOwn(plantedSpeed,spec.rawcode)) return new HeroGait(spec.rawcode)
}

// A per-body distance clock. The normal mixer continues to run on battle
// time for crossfades, attack points, moving casts and material animations.
class HeroGait {
  phase=0
  constructor(code) {this.code=code}

  update(e,dt,scale){
    const x=this.x, y=this.y
    this.x=e.x
    this.y=e.y
    this.advance=0
    if(this.id!==e.id || x==null || y==null || dt<0){
      this.id=e.id
      this.phase=0
      return
    }
    if(!e.moving || e.halted || !dt || dt>.5 || e.heroView?.polymorph)return
    const speed=this.code==='Hmkg' && e.heroView?.avatar ? 84.1 : plantedSpeed[this.code]
    if(!speed || !(scale>0))return
    const distance=Math.hypot(e.x-x,e.y-y)
    // Discard teleports, view re-entry and a position correction on resume.
    if(distance<=Math.max(24,dt*480))this.advance=distance/(speed*scale)
  }

  sample(anim,clip){
    if(!plantedSpeed[this.code] || !(clip.duration>0) || !/^walk\b/i.test(clip.name))return false
    this.phase=(this.phase+this.advance/clip.duration)%1
    // Seek instead of speeding up the mixer; a stop freezes the old foot
    // during its fade, and a stationary turn consumes no additional stride.
    anim.timeScale=0
    anim.time=this.phase*clip.duration
    return true
  }
}
