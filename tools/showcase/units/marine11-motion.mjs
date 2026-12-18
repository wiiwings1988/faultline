// PLACEHOLDER_SC2. Consume live joint poses from the two local reference
// files. This driver has no authored keyframes and never exports a clip.
import {Quaternion,Vector3,MathUtils} from 'three'
import {ReboundMarine,armPose,bendAt,orient} from './marine-rebind.mjs'
import {pauldron11} from '../../../src/presentation/models/marine/pauldron11.mjs'
import {bindMarine11} from './marine11-rig.mjs'

const v=(...a)=>new Vector3(...a)
const q=()=>new Quaternion()
const down=v(0,-1,0)
const rotation=o=>o.getWorldQuaternion(q())
const position=o=>o.getWorldPosition(v())
const {clamp,smoothstep}=MathUtils

// Keep the receiver rigid. The feasible locations of the trigger wrist
// form a lens, the intersection of both arms' reach spheres after shifting
// the support sphere by the rotated distance between the two grip sockets.
export function sharedReach(wanted,right,left,spacing,reach){
  const b=left.clone().sub(spacing)
  const project=(p,center)=>p.clone().sub(center).clampLength(0,reach).add(center)
  const aFit=project(wanted,right)
  if(aFit.distanceTo(b)<=reach)return aFit
  const bFit=project(wanted,b)
  if(bFit.distanceTo(right)<=reach)return bFit
  const axis=b.clone().sub(right),distance=axis.length()
  const mid=right.clone().lerp(b,.5)
  if(distance>2*reach+1e-6)throw Error('11 版双握点超出臂展')
  const radius=Math.sqrt(Math.max(0,reach*reach-distance*distance*.25))
  return wanted.clone().sub(mid).projectOnPlane(axis.normalize()).clampLength(0,radius).add(mid)
}

// A long rigid receiver can turn further than the two reach spheres
// permit. Correct only the excess angle, without scaling either arm.
function fitGripAngle(gun,grip,right,left,reach){
  const span=left.clone().sub(right)
  const spacing=grip.clone().applyQuaternion(gun)
  const d=span.distanceTo(spacing)
  if(d<2*reach-.0001)return spacing
  const limit=Math.acos(clamp((span.lengthSq()+spacing.lengthSq()-(2*reach-.0001)**2)/
    (2*span.length()*spacing.length()),-1,1))
  const excess=span.angleTo(spacing)-limit
  const axis=spacing.clone().cross(span)
  if(axis.lengthSq()<1e-10)axis.set(0,1,0).projectOnPlane(span.clone().normalize())
  gun.premultiply(q().setFromAxisAngle(axis.normalize(),excess))
  return grip.clone().applyQuaternion(gun)
}

// Measure when the source character lets go in hand space. Rotating the
// chest or the entire rifle alone must not trigger a release.
function handSpan(source){
  return source.point('BoneHandL').sub(source.point('BoneHandR'))
    .applyQuaternion(source.q('BoneHandR').invert())
}

function clearMuzzle(gun,wrist,tip){
  const axis=tip.clone().applyQuaternion(gun)
  const low=.145-wrist.y
  if(axis.y>=low)return
  const y=clamp(low,-axis.length()+.001,axis.length()-.001)
  const goal=v(axis.x,0,axis.z).setLength(Math.sqrt(Math.max(0,axis.lengthSq()-y*y)))
  goal.y=y
  gun.premultiply(q().setFromUnitVectors(axis.normalize(),goal.normalize()))
}

export class Marine11Motion extends ReboundMarine {
  constructor(asset,reference,fit=bindMarine11(asset)){
    super(null,reference,fit)
    this.rest=fit.orientation
    // Only the live file contains the weapon socket. Its transformation
    // relative to the right hand also calibrates the death rig.
    this.weaponOffset=this.run.q('BoneHandR').invert().multiply(rotation(this.mount.weapon))
    this.closedSpan=handSpan(this.death)
    const start=this.death.q('BoneHandR').multiply(this.weaponOffset)
    this.freeGrip=this.death.q('BoneHandL').invert().multiply(start)
    this.core.push(this.b.BoneSpine01)
  }
  // Swing a fitted shell with its segment, preserving its authored axial
  // bearing relative to the chest. The wrist can rotate inside the cuff.
  link(name,chest,from,to){
    const frame=chest.clone().multiply(this.rest[name])
    const baseline=down.clone().applyQuaternion(frame)
    const direction=to.clone().sub(from).normalize()
    const swing=q().setFromUnitVectors(baseline,direction)
    orient(this.b[name],swing.multiply(frame))
  }
  fitLimb(arm,goal,hand,chest,limit){
    const {upper,forearm}=this.arm
    const {s,shoulder,side}=arm
    const elbow=bendAt(shoulder,goal,arm.elbow,side,upper,forearm,limit)
    this.link('BoneArm'+s,chest,shoulder,elbow)
    this.link('BoneForeArm'+s,chest,elbow,goal)
    orient(this.b['BoneHand'+s],hand)
    this.b['BoneArm'+s].updateWorldMatrix(true,true)
  }
  hands(source,fall){
    const b=this.b,chest=rotation(b.BoneSpine02)
    const right=armPose(source,b,'R',this.arm),left=armPose(source,b,'L',this.arm)
    const release=fall?smoothstep(handSpan(source).distanceTo(this.closedSpan),.045,.28):0
    const gun=fall?right.hand.clone().multiply(this.weaponOffset):rotation(this.mount.weapon)
    if(fall)clearMuzzle(gun,right.wrist,b.Muzzle.position)
    const reach=this.arm.upper+this.arm.forearm-.0002
    const spacing=release===1?this.grips.L.clone().applyQuaternion(gun):
      fitGripAngle(gun,this.grips.L,right.shoulder,left.shoulder,reach)
    // Use the reference elbow as the pole, including recoil and collapse.
    // Arm lengths stay constant, even when the support grip is out in front.
    const wanted=right.wrist.clone().lerp(left.wrist.clone().sub(spacing),.40*(1-release))
    const wrist=wanted.clone()
    const free=left.wrist.clone()
    const leftHand=gun.clone().slerp(left.hand.multiply(this.freeGrip),release)
    const minY=.175
    let rightFloor=minY,leftFloor=minY
    for(let pass=0;pass<4;pass++){
      const trigger=release===1?wrist.clone():
        sharedReach(wrist,right.shoulder,left.shoulder,spacing,reach).lerp(wrist,release)
      trigger.sub(right.shoulder).clampLength(.098,reach).add(right.shoulder)
      this.fitLimb(right,trigger,gun,chest,rightFloor)
      const palm=position(b.BoneHandR).add(spacing).lerp(free,release)
      palm.sub(left.shoulder).clampLength(.098,reach).add(left.shoulder)
      this.fitLimb(left,palm,leftHand,chest,leftFloor)
      if(!fall)break
      const dr=Math.max(0,-Math.min(this.bottom(b.Rifle),this.bottom(b.BoneHandR),this.bottom(b.BoneForeArmR)))
      const dl=Math.max(0,-Math.min(this.bottom(b.BoneHandL),this.bottom(b.BoneForeArmL)))
      if(Math.max(dl,dr)<.0001)break
      // Raise a held rifle as one object. Only after the source grip opens
      // can the shield-bearing arm settle on its own.
      wrist.y+=Math.max(dr,dl*(1-release))
      free.y+=dl
      rightFloor+=dr*.5
      leftFloor+=dl*.6
    }
  }
  sample(key,seconds,bare=false){
    const fall=key==='Death',planted=key==='Attack'||key==='Stand'
    const source=fall?this.death:this.run
    this.fitting.bare(bare)
    // Ground the torso against its neutral shoulder seats, independent of
    // the frame previously viewed, before solving the two fixed grips.
    for(const s of ['R','L'])this.b['Shoulder_'+s].position.set(0,0,0)
    if(planted&&this.stance?.key!==key)this.prepareShot(seconds,key)
    this.torso(source)
    if(planted)this.brace()
    else this.ground(source,fall)
    this.hands(source,fall)
    for(const s of ['R','L']){
      const pad=this.b['Shoulder_'+s],pose=pauldron11(this.b,s,this.rest,!bare,this.fitting.width)
      pad.position.copy(pose.position)
      pad.quaternion.copy(pose.quaternion)
    }
    this.rig.updateMatrixWorld(true)
  }
}
