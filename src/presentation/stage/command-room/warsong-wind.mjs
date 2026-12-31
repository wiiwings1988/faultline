// Positive pressure blows from screen right to left. The banners, fire,
// grit and the chief sample this same field at the room clock.
import * as T from 'three'
import {flyaways} from './wc3-hair.mjs'

const {sin,cos}=Math
const {smoothstep}=T.MathUtils
const vec=(...a)=>new T.Vector3(...a)
const quat=()=>new T.Quaternion()
export const canyonGust=t=>.87+.23*sin(1.31*t)+.137*sin(2.47*t)
export const canyonTravel=t=>.87*t-.23*cos(1.31*t)/1.31-.137*cos(2.47*t)/2.47

// Aim successive links in room space, then undo the parent rotation.
// Preserve the authored roll and segment lengths. Turning the head or
// pitching the hips cannot reverse the wind at the tips.
function chain(joints,tip,profile,delay,phase){
  const keys=joints.map((joint,i)=>{
    const rest=joint.getWorldQuaternion(quat())
    const axis=(joints[i+1]?.position??tip).clone().normalize().applyQuaternion(rest)
    return {joint,rest,axis}
  })
  const parent=quat(),world=quat(),toward=vec()
  return t=>{
    joints[0].parent.getWorldQuaternion(parent)
    for(let i=0;i<keys.length;i++){
      const {joint,rest,axis}=keys[i]
      const [sweep,rise,depth,flex]=profile[i]
      const age=t-delay*(i+.32)
      const pressure=canyonGust(age)
      const wave=sin(4.24*age+phase-i*1.16)+.32*sin(7.36*age+phase-i*1.73)
      toward.set(-sweep*(.42+.71*pressure),rise+flex*(pressure-.87+.48*wave),
        depth+flex*.28*cos(3.2*age+phase-i)).normalize()
      world.setFromUnitVectors(axis,toward).multiply(rest)
      joint.quaternion.copy(parent).invert().multiply(world)
      parent.copy(world)
    }
  }
}

// The three side locks start on the chest rig, below the actual part
// in the hair. Move the first joint along an arc about its temple, then
// propagate the gust down the remaining links. The windward braid goes
// forward of the collar before its tip can pass under the chin.
function sideBraids(parent,bone,group){
  const head=bone('hd_anim')
  function braid(name,count,tip,temple,launch,links,phase,size){
    const joints=group(name,count),base=joints[0]
    const span=head.worldToLocal(base.getWorldPosition(vec())).distanceTo(temple)
    const swing=chain(joints,tip,links,.18,phase)
    const ends=size ? flyaways(parent,joints,tip,-1,1.45,size) : null
    const point=vec()
    const [x,y,z]=launch
    return (t,travel)=>{
      const pressure=canyonGust(t-.08)
      const lift=.36*(pressure-.87)+.087*sin(3.43*t+phase)
      point.set(x-.12*(pressure-.87),y+lift,z+.08*cos(3.19*t+phase))
        .setLength(span).add(temple)
      base.position.copy(base.parent.worldToLocal(head.localToWorld(point)))
      swing(t)
      ends?.(travel+phase)
    }
  }
  const right=braid('R_M_hair',3,vec(-.32,-1.48,0),
    vec(-1.85,1.67,2.06),[-.81,-.21,.56],[
      [.84,.18,.44,.19],[1,.24,.12,.32],[1,.03,-.12,.54],
    ],.83,.33)
  const left=braid('L_M_hair',2,vec(-1.48,-2.75,1.18),
    vec(1.91,1.52,2.06),[.27,-.92,.39],[
      [.24,-.51,.84,.19],[1,.07,.28,.37],
    ],2.52,.36)
  const rear=braid('L_B_hair',2,vec(.17,-1.4,.98),
    vec(2.35,1.34,.18),[.43,-.53,-.76],[
      [.45,.11,-.71,.21],[1,.14,-.31,.49],
    ],1.35,0)
  return (t,travel)=>{
    right(t,travel)
    left(t,travel)
    rear(t,travel)
  }
}

// The skirt and armour share joint drivers. Curve just the soft portion
// below the hip guards into the wind, retaining its length through the
// bend. Each panel picks up the gust progressively towards the hem.
function fringe(mesh){
  const {geometry,skeleton}=mesh
  const {position,skinIndex,skinWeight}=geometry.attributes
  const slots=skeleton.bones.map(b=>/^[LR]_skirt_01_bind_jnt$/.test(b.name))
  const ends=[]
  for(let i=0;i<position.count;i++){
    const y=position.getY(i)
    if(y>=22.4)continue
    let weight=0
    for(let k=0;k<4;k++)if(slots[skinIndex.getComponent(i,k)])weight+=skinWeight.getComponent(i,k)
    if(weight<=0)continue
    const x=position.getX(i),z=position.getZ(i)
    const length=22.4-y
    ends.push({i,x,y,z,weight,length,u:Math.min(length/8.6,1)})
  }
  position.setUsage(T.DynamicDrawUsage)
  return t=>{
    for(const {i,x,y,z,u,weight,length} of ends){
      const age=t-.52*u
      const gust=canyonGust(age)
      const wave=sin(4.63*age+.39*z-.19*x-2.1*u)
      const bend=smoothstep(u,0,.67)*(.89+.47*gust+.16*wave)
      const free=length*weight
      // The upwind side first wraps around the outside of the leg.
      // Keep the trailing section clear of the lifted knee.
      const yaw=x<0 ? -.27 : z< -2.4 ? -1.16 : .89+.42*cos(z*.47+.43)
      const sweep=free*sin(bend)
      const across=x-sweep*cos(yaw)
      const forward=z+sweep*sin(yaw)+u*weight*.58*cos(3.71*age+.44*z)
      // Leave the seam around the supporting thigh outside the leather.
      const side=x>0 ? smoothstep(forward,-6,-3)*(1-smoothstep(forward,2,5)) : 0
      const clearance=Math.max(0,Math.min(x,9.6)-across)*side
      position.setXYZ(i,across+clearance,y+free*(1-cos(bend)),forward)
    }
    position.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

export function dressChief({root,meshes},bone){
  const group=(prefix,count)=>Array.from({length:count},(_,i)=>bone(prefix+'_0'+(i+1)))
  const tail=group('hair_tail',3),tip=vec(0,-2.54,-1.65)
  const ponytail=chain(tail,tip,[
    [.72,.29,-.7,.24],[1,.12,-.28,.51],[1,-.14,-.08,.79],
  ],.18,.39)
  const fine=flyaways(root.parent,tail,tip,-1,2.74)
  // The windward forelock lifts away from the brow before turning
  // across it. Let the opposite lock clear the temple slightly later.
  const right=group('R_F_hair',3),left=group('L_F_hair',3)
  const rightTip=vec(-.46,-.86,-.12),leftTip=vec(-.45,-1.42,.06)
  const leeward=chain(right,rightTip,[
    [.84,-.28,.58,.16],[.96,.12,.17,.34],[1,.018,-.12,.61],
  ],.135,.61)
  const windward=chain(left,leftTip,[
    [-.23,-.31,.85,.14],[.92,.37,.22,.29],[1,.07,-.17,.52],
  ],.104,1.57)
  const wisps=flyaways(root.parent,right,rightTip,-1,1.94,.44)
  const fringeTips=flyaways(root.parent,left,leftTip,-1,1.31,.33)
  const braids=sideBraids(root.parent,bone,group)
  // Project the front panel out from the belt before it blows across
  // the raised right thigh. The free end can sweep much further left.
  const apron=chain(group('M_loincloth',2),vec(0,-7.91,-1.34),[
    [.17,-.43,.96,.09],[1.22,-.085,.48,.32],
  ],.23,2.13)
  const back=chain(group('B_loincloth',2),vec(0,-7.62,-1.36),[
    [.92,-.41,-.53,.17],[1.27,.085,-.34,.36],
  ],.32,1.8)
  const strips=fringe(meshes.find(m=>m.name.includes('hair_geo')))
  return t=>{
    const travel=canyonTravel(t)
    ponytail(t)
    fine(travel)
    windward(t)
    leeward(t)
    fringeTips(travel+.33)
    wisps(travel-.17)
    braids(t,travel)
    apron(t)
    back(t)
    strips(t)
  }
}
