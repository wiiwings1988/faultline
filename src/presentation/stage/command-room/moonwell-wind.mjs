// The wind travels along room +X. Keep the same phase for airborne
// leaves and the anchored chains, even when the view orbits the ledge.
import * as T from 'three'
import {flyaways} from './wc3-hair.mjs'

const {sin,cos}=Math
const vec=()=>new T.Vector3()
const quat=()=>new T.Quaternion()
const base=.55,slow=.31,drift=.14
export const moonGust=t=>base+slow*sin(1.07*t)+drift*sin(.53*t)
// Integral of .72 + .85 * moonGust(t), for unanchored material.
export const windTravel=t=>.72*t+.85*(base*t-slow*cos(1.07*t)/1.07-drift*cos(.53*t)/.53)

const chain=(bone,name,count)=>Array.from({length:count},(_,i)=>bone(name+(i+1)))

// The bound ponytail already turns upwards and back on itself. Aim each
// segment from its own rest direction, preserving its length and the tie.
function locks(joints,tip,profile,lag,seed){
  const pitch=joints.map((_,i)=>{
    const end=joints[i+1]?.position??tip
    return Math.atan2(end.y,-end.z)
  })
  const parent=quat(),world=quat(),euler=new T.Euler(0,0,0,'YXZ')
  return t=>{
    joints[0].parent.getWorldQuaternion(parent)
    for(let i=0;i<joints.length;i++){
      const u=(i+1)/joints.length
      const age=t-lag*u
      const pressure=moonGust(age)
      const ripple=sin(4.48*age+seed-4.2*u)+.37*sin(7.62*age+.6*seed-7*u)
      const [sweep,rise]=profile[i]
      const lift=rise+u*(.39*(pressure-.5)+.24*ripple)
      const yaw=sweep+u*(.085*sin(age*2.25+seed-3*u)+.08*(pressure-.5))
      world.setFromEuler(euler.set(lift-pitch[i],-yaw,0))
      joints[i].quaternion.copy(parent).invert().multiply(world)
      parent.copy(world)
    }
  }
}

// The three rows of skirt bones share sewn edges. Give each row a common
// orientation, then let the independent back sash stream past its hem.
// The front panel projects forward first so it can clear the raised leg.
function drape(columns,profile,delay,seed){
  const down=new T.Vector3(0,-1,0),direction=vec()
  const parent=quat(),world=quat(),local=quat()
  return t=>{
    columns[0][0].parent.getWorldQuaternion(parent)
    for(let i=0;i<profile.length;i++){
      const [right,fall,depth]=profile[i],u=(i+1)/profile.length
      const age=t-delay*u
      const pressure=moonGust(age)
      const wave=sin(3.18*age+seed-3.5*u)+.28*sin(5.72*age-6*u+seed)
      direction.set(right*(.77+.47*pressure),
        fall+u*(.48*(pressure-.5)+.19*wave),
        depth+u*.105*sin(3.32*age+seed-2.6*u)).normalize()
      world.setFromUnitVectors(down,direction)
      local.copy(parent).invert().multiply(world)
      for(const column of columns)column[i].quaternion.copy(local)
      parent.copy(world)
    }
  }
}

export function hunterWind(scene,bone){
  const tail=chain(bone,'ponytail_0',7)
  const tip=new T.Vector3(-.18,-4.48,-.83)
  const ponytail=locks(tail,tip,[
    [.77,.72],[1.24,.52],[1.38,.15],[1.41,.055],[1.47,.09],[1.54,.04],[1.46,.02],
  ],.57,.38)
  const back=locks(chain(bone,'B_hair_0',4),new T.Vector3(.41,-8.08,3.23),[
    [.46,.24],[.95,.065],[1.18,.02],[1.36,-.12],
  ],.68,2.35)
  const temples=['L_','R_'].flatMap((side,i)=>['A','B','C'].map((letter,k)=>({
    joints:chain(bone,side+'hair_'+letter+'_0',3),lee:i===0,phase:i*2.2+k,short:letter==='B',
  })))
  const skirt=drape(['L_','B_','R_'].map(s=>chain(bone,s+'skirt_A_0',4)),[
    [.18,-.79,-.64],[.55,-.56,-.53],[.86,-.36,-.38],[.92,-.13,-.33],
  ],.83,2.4)
  const sash=drape([chain(bone,'B_loincloth_A_0',4)],[
    [.38,-.56,-.65],[.85,-.33,-.55],[.94,-.12,-.4],[1,.04,-.21],
  ],.71,1.16)
  const apron=drape([chain(bone,'M_loincloth_0',3)],[
    [.15,-.65,.81],[.53,-.56,.65],[.88,-.34,.46],
  ],.82,3.55)
  const fine=flyaways(scene,tail,tip)
  return (t,gust)=>{
    ponytail(t)
    back(t)
    for(const {joints,lee,phase,short} of temples){
      for(let i=0;i<joints.length;i++){
        const wave=sin(4.36*t+phase-i*.92)
        // Tuck the windward temple behind the cheek instead of drawing
        // it across the eyes. The opposite side fans out into the wake.
        const swing=lee ? .66+.27*gust : .17+.11*gust
        joints[i].rotation.set(lee ? .045 : .21,.056*wave,
          (swing+(i+1)*.041*wave)*(i===0?1:.37)*(short ? .62 : 1))
      }
    }
    skirt(t)
    sash(t)
    apron(t)
    fine(t)
  }
}
