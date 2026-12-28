// PLACEHOLDER_SC2 · sm_marine03. Bake once on the supplied StoryMode rig.
// All dimensions below are in the unscaled model. The guest pivot cancels
// its group-shot yaw and translation after these clips have been created.
import * as T from 'three'

const {sin,cos,acos,PI}=Math
const {clamp,smoothstep}=T.MathUtils
const V=T.Vector3,Q=T.Quaternion
const up=new V(0,1,0),right=new V(1,0,0)
const yaw=r=>new Q().setFromAxisAngle(up,r)
const facing=yaw(.78),toHall=facing.clone().invert()
const frames=48
const phases=Array.from({length:frames+1},(_,i)=>i/frames)
const cycle=.70 // in-place travel, two steps
const metres=1.94/.82196547 // Stand A 06, frame 0, sole to helmet

// The five-second scene includes a deep crouch and a sidestep. Keep the
// two-footed end of the take for mobile guests, easing at each turnaround.
// Sample the separate weapon root on exactly the same clock as the fingers.
export function makeMarineIdle(idleClip){
  const duration=2.8
  const times=phases.map(p=>p*duration)
  const tracks=idleClip.tracks.map(source=>{
    const sample=source.createInterpolant()
    const values=[]
    for(const p of phases)values.push(...sample.evaluate(idleClip.duration-.2*(1-cos(2*PI*p))))
    return new source.constructor(source.name,times,values).optimize()
  })
  return new T.AnimationClip('Hall Stand',duration,tracks)
}

// Stand A 06 has no walk. Use the heel / weight transfer / toe-off timing
// of Marine Walk Slow, shortened for the heavier suit. During support the
// contact travels exactly -cycle per phase. The returning foot recovers
// the full travel with zero *additional* velocity at either end.
function boot(leg,p,origin){
  const swing=smoothstep(p,.56,1)
  const lift=sin(PI*clamp((p-.56)/.44,0,1))**2
  const heel=1-smoothstep(p,0,.095)+smoothstep(p,.84,.97)
  const toe=smoothstep(p,.36,.635)*(1-smoothstep(p,.635,.84))
  const pitch=.39*toe-.13*heel
  // The boot is rigid. Rotate about the actual front/rear sole edge,
  // including the fore-aft shift of the ankle as the heel comes up.
  const edge=pitch>0 ? .158 : -.105
  const dy=.070*(cos(pitch)-1)+edge*sin(pitch)
  const dz=.070*sin(pitch)+edge*(1-cos(pitch))
  // The original group pose is almost three model units off-centre.
  // Solve the boots and hips in the same ankle-centred frame. Only the
  // two root tracks (pelvis and rifle) need the group offset restored.
  const position=new V(leg.side*(.099+.008*lift),leg.centre.y-origin.y+.050*lift,.182+cycle*(swing-p))
  position.add(new V(0,dy,dz).applyQuaternion(leg.heading))
  const rotation=leg.heading.clone().multiply(new Q().setFromAxisAngle(right,pitch)).multiply(leg.sole)
  return {position,rotation}
}

// Both bind chains point down local +X and bend about local -Y. Orient
// the entire thigh frame so the knee guard tracks the outward-facing boot.
// Keep the lengths and translations of the armour segments untouched.
function solveLeg(leg,target,pelvis,hips,key){
  const hip=leg.offset.clone().applyQuaternion(hips).add(pelvis)
  const down=target.position.sub(hip)
  const d=down.length(),a=leg.thigh,b=leg.shin
  down.normalize()
  const pole=new V(.18*leg.side,0,1).projectOnPlane(down).normalize()
  const angle=acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1))
  const bend=acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1))
  const x=down.clone().multiplyScalar(cos(angle)).addScaledVector(pole,sin(angle))
  const y=down.clone().cross(pole).normalize()
  const z=x.clone().cross(y)
  const thigh=new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
  const knee=yaw(-bend)
  key(leg.hip,'quaternion',hips.clone().invert().multiply(thigh))
  key(leg.knee,'quaternion',knee)
  key(leg.ankle,'quaternion',thigh.multiply(knee).invert().multiply(target.rotation))
}

export function makeMarineWalk(scene,idleClip){
  // Read the original pose directly from the clip. Never move the scene,
  // bind a second mixer to it or sample an already recentered guest.
  const sources=new Map(idleClip.tracks.map(t=>[t.name,t]))
  const bone=name=>scene.getObjectByName('MR3_Ctrl_'+name+'_SkinPoint')
  const pos=b=>new V().fromArray(sources.get(b.name+'.position').values)
  const rot=b=>new Q().fromArray(sources.get(b.name+'.quaternion').values).normalize()
  const pelvis=bone('Pelvis'),back=bone('LowerBack'),gun=bone('Main')
  const base=toHall.clone().multiply(rot(pelvis))
  const waist=pos(pelvis).applyQuaternion(toHall)
  const spine=pos(back).applyQuaternion(base).add(waist)
  const weapon=pos(gun).applyQuaternion(toHall).sub(spine)
  const legs=['Right','Left'].map((name,i)=>{
    const side=2*i-1
    const hip=bone(name+'Hip'),knee=bone(name+'Knee'),ankle=bone(name+'Ankle')
    const offset=pos(hip),thigh=pos(knee).length(),shin=pos(ankle).length()
    const q=base.clone()
    const centre=offset.clone().applyQuaternion(q).add(waist)
    centre.add(pos(knee).applyQuaternion(q.multiply(rot(hip))))
    centre.add(pos(ankle).applyQuaternion(q.multiply(rot(knee))))
    const sole=q.multiply(rot(ankle))
    const toe=pos(bone('Toe_'+name[0])).applyQuaternion(sole)
    sole.premultiply(yaw(-Math.atan2(toe.x,toe.z)))
    return {hip,knee,ankle,offset,side,thigh,shin,centre,sole,heading:yaw(.135*side)}
  })
  const origin=legs[0].centre.clone().lerp(legs[1].centre,.5)
  const axis=legs[1].offset.clone().sub(legs[0].offset).applyQuaternion(base)
  const square=yaw(Math.atan2(axis.z,axis.x)).multiply(base)
  const curves=new Map()
  function key(b,channel,value){
    const name=b.name+'.'+channel
    if(!curves.has(name))curves.set(name,[])
    curves.get(name).push(...value.toArray())
  }
  for(const p of phases){
    const t=2*PI*p
    // Right heel lands at phase zero. Weight moves over the supporting
    // foot; the pelvis rises at mid-stance and counters the shoulder turn.
    const centre=new V(-.016*sin(t),.362-.016*cos(2*t),-.009)
    const hips=yaw(.135*cos(t)).multiply(square)
    const targets=legs.map(leg=>boot(leg,(p+(leg.side>0 ? .5 : 0))%1,origin))
    // Leave a little knee flex at heel strike. When a long step would
    // lock a knee, lower the hips instead of dragging the planted foot.
    for(const [i,leg] of legs.entries()){
      const offset=leg.offset.clone().applyQuaternion(hips)
      const foot=targets[i].position
      const reach=leg.thigh+leg.shin-.003
      const span2=(centre.x+offset.x-foot.x)**2+(centre.z+offset.z-foot.z)**2
      centre.y=Math.min(centre.y,foot.y-offset.y+Math.sqrt(Math.max(0,reach*reach-span2)))
    }
    key(pelvis,'position',centre.clone().add(origin).applyQuaternion(facing))
    key(pelvis,'quaternion',facing.clone().multiply(hips))
    for(const [i,leg] of legs.entries())solveLeg(leg,targets[i],centre,hips,key)

    // The rifle is a sibling of Pelvis, not a child of either wrist.
    // Move it with the exact same rigid transform as the upper body.
    const upper=yaw(-.065*cos(t)).multiply(new Q().setFromAxisAngle(right,.056+.013*sin(2*t)))
    const hinge=pos(back).applyQuaternion(hips).add(centre)
    key(back,'quaternion',hips.clone().invert().multiply(upper).multiply(base).multiply(rot(back)))
    key(gun,'position',weapon.clone().applyQuaternion(upper).add(hinge).add(origin).applyQuaternion(facing))
    key(gun,'quaternion',facing.clone().multiply(upper).multiply(toHall).multiply(rot(gun)))
  }
  // Unchanged tracks must also contribute the grip and the suit pose at
  // full walk weight. Omitting them would blend those bones to bind pose.
  const tracks=idleClip.tracks.map(source=>{
    const values=curves.get(source.name)
    return values ? new source.constructor(source.name,phases,values)
      : new source.constructor(source.name,[0],source.values.slice(0,source.getValueSize()))
  })
  return {clip:new T.AnimationClip('Hall Walk',1,tracks),stride:cycle*metres}
}
