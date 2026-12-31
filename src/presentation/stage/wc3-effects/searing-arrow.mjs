// PLACEHOLDER_WC3. The HD SearingArrowMissile is an emitter, with no
// geoset. Replay its own sheets on the shared combat atlas. Widths, tint
// and the lifetime of the wake are field adaptations of the CORN layers.
import {Vector3} from 'three'

const tip=new Vector3(),direction=new Vector3(),back=new Vector3()
const key='searingarrowmissile'
export const searingAfterglow=.50 // Last squirt at 193 ms, lifetime 295 ms.

export function searingFlight(b,s,to,age,art) {
  const travel=s.travel,impact=age-travel
  if(impact>=0 && s.missed)return
  const u=travel>0?Math.min(1,age/travel):1
  tip.lerpVectors(s.start,to,u)
  direction.subVectors(to,s.start).normalize()
  // Changing from an infinite flight to a finite clock starts Death on
  // confirmed contact. Keep the final trail samples in the same track.
  if(art?.enabled && art.particles?.render(key,tip,direction,age,
    impact<0?Infinity:Math.max(.0001,travel),1,s.seed))return

  // Cold/asset-free path. Only the short wake behind the moving tip is
  // luminous. Never bridge the shooter and target on impact.
  if(impact<0){
    back.copy(tip).addScaledVector(direction,-Math.min(34,tip.distanceTo(s.start)))
    b.line(back,tip,2.6,0xff6a12,.72,.5,.22)
    b.line(back,tip,.85,0xffed94,.94)
    b.glow(tip,13,0xff7d21,.86)
  }else{
    const fade=Math.max(0,1-impact/.28)
    if(fade>0){
      b.glow(tip,19,0xff8e21,fade)
      b.sprite('flame',tip,16,21,(1-fade)*3,0xffb039,fade)
    }
  }
}

// A single shared origin is updated by motion.read(). Sample prior world
// positions so turning the target does not swing the whole tail sideways.
export function searingLayer(layer,actor,origin) {
  const {age,life,motion,scale,seed}=actor
  const {style,batch,color,diameter,gain}=layer
  const elapsed=Math.max(0,age-life)
  if(batch.full)return
  motion.read(age)
  const width=diameter*scale
  if(style==='arrowHit'){
    if(age<life || elapsed>=.24)return
    const u=elapsed/.24,d=width*(.35+.65*Math.sqrt(u))
    batch.sprite(layer,0,origin,d,d,0,color,gain*(1-u)**2)
    return
  }
  if(style==='arrowFire'){
    // Fixed emission instants, independent of display refresh and pause.
    const interval=.0125,decay=.145
    const last=Math.floor(Math.min(age,life)/interval)
    for(let i=last;i>=0 && !batch.full;i--){
      const birth=i*interval,u=(age-birth)/decay
      if(u>=1)break
      motion.read(birth)
      const d=width*(1.2-.75*u)
      const frame=Math.floor(u*(layer.rows*layer.cols-1))
      batch.sprite(layer,frame,origin,d,d,i*2.4+seed,color,gain*(1-u)**1.5)
    }
    return
  }
  const fade=Math.max(0,1-elapsed/.115)
  if(!fade)return
  const core=style==='arrowCore'
  const d=width*(core?1:.95+.05*Math.sin(age*34+seed))
  batch.sprite(layer,0,origin,d,d,0,color,gain*fade)
  if(age>=life)return
  tip.copy(origin)
  motion.read(Math.max(0,age-(core?.043:.072)))
  if(tip.distanceToSquared(origin)>1)
    batch.tail(layer,0,tip,origin,width*(core?.27:.46),color,gain*.88)
}
