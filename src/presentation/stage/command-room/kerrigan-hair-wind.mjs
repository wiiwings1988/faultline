// A stream entering from the camera splits around the head. Swing the locks
// out and up around the view axis as well as pushing them into the room.
import * as T from 'three'
import {refineBraids} from './kerrigan-hair-rig.mjs'

const {sin,cos,exp}=Math
const vec=()=>new T.Vector3()

// Smooth starts and stops, including when a lock samples the previous cycle.
function passingGust(time,period,duration){
  const elapsed=time-period*Math.floor(time/period)
  return elapsed<duration ? .5-.5*cos(2*Math.PI*elapsed/duration) : 0
}

// A persistent headwind carries the heavy braids between gusts. Crosswinds
// reach the windward temple first, and the updraft reaches the low tips first.
// Each caller reuses its sample while stepping along the lock.
export function sampleHairWind(out,t,order,calm,side,u){
  if(calm){
    out.pressure=.28+.13*sin(.86*t)
    out.across=out.lift=0
    return
  }
  const steady=1.17+.086*sin(1.96*t)+.064*cos(3.55*t)+.05*sin(.87*t)
  const surge=passingGust(t+.36+.26*sin(.67*t),6.4,1.92)
  const offset=side*(.14+.27*u)
  const fromLeft=passingGust(t-1.62-offset,5.27,1.73)
  const fromRight=passingGust(t-3.51+offset,7.13,2.08)
  const rising=passingGust(t-2.48+1.09*u-.18*side,4.43,1.34)
  out.pressure=1.15*(steady+.83*surge)*(1+.12*order)
  out.across=.43*fromLeft-.38*fromRight
  out.lift=.09*surge+.14*fromLeft-.1*fromRight+.36*rising
}

// Exposure to air increases along a strand. The first span of each
// additional lock is pinned around the scalp, clear of the face.
const profiles={
  back:[.22,.34,.45,.54,.61,.68,.72],
  outer:[.31,.48,.66,.81,.91],
  temple:[.23,.4,.57],
}
const cascade=[0,.56,.73,.86,.95,1,1.06],crown=[0,0,0,.31]

export function createHairWind(hair,mesh){
  const chains=[]
  function add(parent,joints,tip,side,profile,flex,travel=.89-.23*flex){
    const seed=chains.length*2.39996
    // Time the travelling bend by distance, including the uneven spacing
    // of the original pivots. Short temple locks settle ahead of the back.
    const distances=[0]
    for(let i=1;i<joints.length;i++)distances.push(distances[i-1]+joints[i].position.length())
    const links=joints.map((bone,i)=>{
      const rest=bone.quaternion.clone()
      const axis=(joints[i+1]?.position??tip).clone().multiply(bone.scale).applyQuaternion(rest).normalize()
      const u=distances[i]/distances.at(-1)
      return {bone,rest,axis,u,bend:vec(),velocity:vec(),
        gain:profile[i]*flex,lag:travel*u+.36*sin(seed)+.12*side,
        rate:9+5*flex-1.6*u}
    })
    const freedom=profile===crown ? .21 : profile===profiles.temple ? .44 : flex
    const loft=.46+.14*cos(seed*.71)+(profile===cascade ? .12 : 0)
    chains.push({parent,links,side,seed,freedom,loft,catchWind:.98+.19*cos(seed*.81)})
  }

  for(const {kind,joints,tip,side} of refineBraids(mesh,hair)){
    const travel=kind==='temple' ? .32 : kind==='back' ? .82 : .68
    add(hair,joints,tip,side,profiles[kind],1,travel)
  }

  function addLock(head,joints,tip,side,flex,scalp){
    add(head,joints,tip,side,scalp?crown:cascade,flex)
  }

  const wind={}
  const forward=vec(),right=vec(),target=vec(),error=vec(),step=vec()
  const parentWorld=new T.Matrix4(),inverse=new T.Matrix4()
  let previous
  function update(t,camera,order,calm){
    const dt=t-previous
    const reset=previous===undefined||dt<0||dt>.4
    previous=t
    camera.getWorldDirection(forward)
    right.setFromMatrixColumn(camera.matrixWorld,0).normalize()
    hair.updateWorldMatrix(true,false)
    for(const {parent,links,side,seed,freedom,loft,catchWind} of chains){
      parentWorld.copy(parent.matrixWorld)
      for(const {bone,rest,axis,u,gain,lag,rate,bend,velocity} of links){
        if(gain){
          // Aim each link along the resultant in room space. Gravity is
          // vertical regardless of the raised chin or a previous link's bend.
          const age=t-lag
          sampleHairWind(wind,age,order,calm,side,u)
          const air=wind.pressure*gain*catchWind
          const free=calm?0:freedom*u
          const ripple=free*(.44*sin(4.36*age+seed-4.13*u)
            +.14*sin(7.31*age+.63*seed-6.4*u)+.17*cos(seed+age*1.83))
          const depth=.66+free*.18*cos(3.53*age-4.9*u+1.32*seed)
          // Air from the camera divides at the head. Keep part of the
          // lateral flow in the character's frame while orbiting.
          const shear=(.48+.52*u)*wind.across
          target.copy(forward).multiplyScalar(depth).addScaledVector(right,side*.34+.58*shear)
          target.x+=side*(.56-.21*ripple)+.42*shear
          target.y+=loft+ripple+(.36+.64*u)*wind.lift
          target.multiplyScalar(air)
          target.y-=1
          target.normalize()
          // Damped follow-through on the world tangent, not on absolute
          // positions. The bone lengths stay constant as a gust subsides.
          if(reset){
            bend.copy(target)
            velocity.setScalar(0)
          }else if(dt>0){
            const decay=exp(-rate*dt)
            error.subVectors(bend,target)
            step.copy(velocity).addScaledVector(error,rate).multiplyScalar(dt)
            bend.copy(error).add(step).multiplyScalar(decay).add(target)
            velocity.addScaledVector(step,-rate).multiplyScalar(decay)
          }
          inverse.copy(parentWorld).invert()
          target.copy(bend).transformDirection(inverse)
          bone.quaternion.setFromUnitVectors(axis,target).multiply(rest)
        }
        parentWorld.multiply(inverse.compose(bone.position,bone.quaternion,bone.scale))
      }
    }
  }
  return {addLock,update}
}
