// PLACEHOLDER_SC2 • live retarget of the project's Thor.Walk. The decoder
// reads only transform tracks from the loaded GLTF. No Thor mesh, shared
// scene or mixer is ever posed, and no extracted animation is written out.
import {AnimationClip,AnimationMixer,Euler,MathUtils,Matrix4,Object3D,Vector3} from 'three'

const {clamp,damp,lerp,smoothstep}=MathUtils
const tau=Math.PI*2
const sides=['right','left']
const markers={
  right:['Bone_Leg_Upper_R','Bone_Leg_Lower_R','Unit_Terran_Thor_Foot13','Evt_FootPrintRight'],
  left:['Bone_Leg_Upper_L','Bone_Leg_Lower_L','Unit_Terran_Thor_Foot09','Evt_FootPrintLeft'],
}

// Build a private transform-only hierarchy. The feet are not children of the
// thighs: the source animates its hydraulic linkages and footprint frames
// on different branches. Include all ancestors of both chains.
function walkRig(scene,clip){
  const root=new Object3D(),nodes=new Map()
  function attach(src){
    if(src===scene || !src)return root
    if(nodes.has(src))return nodes.get(src)
    const node=new Object3D()
    node.name=src.name
    node.position.copy(src.position)
    node.quaternion.copy(src.quaternion)
    node.scale.copy(src.scale)
    attach(src.parent).add(node)
    nodes.set(src,node)
    return node
  }
  function get(name){
    const src=scene.getObjectByName(name)
    if(!src)throw Error('02D: missing Thor Walk node '+name)
    return attach(src)
  }
  const pelvis=get('Bone_Pelvis'),torso=get('Bone_Torso')
  const right=markers.right.map(get),left=markers.left.map(get)
  const names=new Set(Array.from(nodes.values(),n=>n.name))
  const tracks=clip.tracks.filter(track=>names.has(track.name.split('.')[0]))
  const animated=new Set(tracks.map(track=>track.name.split('.')[0]))
  for(const bone of [pelvis,torso,...right.slice(0,3),...left.slice(0,3)]){
    if(!animated.has(bone.name))throw Error('02D: missing Thor Walk motion for '+bone.name)
  }
  const mixer=new AnimationMixer(root)
  const action=mixer.clipAction(new AnimationClip('Walk',clip.duration,tracks)).play()
  return {root,pelvis,torso,right,left,mixer,action}
}

// At 60 samples/s we retain the original foot-plant asymmetry and the
// delay between the pelvis and the top deck, including on short turns.
export function sampleThorWalk(gltf){
  const clip=gltf?.animations?.find(c=>c.name==='Walk')
  if(!gltf?.scene || !clip || !(clip.duration>0))throw Error('02D requires the existing Thor Walk clip')
  const rig=walkRig(gltf.scene,clip)
  const count=Math.ceil(60*clip.duration)
  const frames=Array.from({length:count},()=>({right:{},left:{}}))
  const hip=new Vector3(),knee=new Vector3(),ankle=new Vector3(),axis=new Vector3()
  const angles=new Euler(),basis=new Matrix4()
  const position=(p,node)=>p.setFromMatrixPosition(node.matrixWorld)
  // The source footprint helpers have different, non-uniform scales.
  const rotation=node=>angles.setFromRotationMatrix(basis.extractRotation(node.matrixWorld),'YXZ')
  const origin=new Vector3()
  const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate()
  const contacts={right:0,left:0},best={right:Infinity,left:Infinity}
  for(let i=0;i<count;i++){
    rig.action.time=i*clip.duration/count
    rig.mixer.update(0)
    rig.root.updateMatrixWorld(true)
    const frame=frames[i]
    position(origin,rig.pelvis)
    frame.y=origin.y
    frame.z=origin.z
    lo.min(origin)
    hi.max(origin)
    rotation(rig.pelvis)
    frame.roll=angles.z
    frame.twist=angles.y
    frame.pitch=angles.x
    frame.chestYaw=rotation(rig.torso).y
    frame.chestHeight=rig.torso.matrixWorld.elements[13]-origin.y
    for(const side of sides){
      const [upper,lower,pad,print]=rig[side],foot=frame[side]
      position(hip,upper)
      position(knee,lower)
      position(ankle,pad)
      // Project the Thor knee onto the plane normal to its hip/ankle
      // axis. Its longitudinal deflection is resolved by the shorter IK.
      axis.subVectors(ankle,hip).normalize()
      knee.sub(hip).addScaledVector(axis,-knee.dot(axis))
      foot.kneeOut=knee.x
      foot.kneeUp=knee.y
      foot.kneeForward=knee.z
      foot.z=ankle.z
      foot.x=ankle.x
      foot.lift=print.matrixWorld.elements[13]
      foot.pitch=rotation(print).x
      foot.yaw=angles.y
    }
    // Index each side by the double support with its shoe leading. These
    // minima are close to (but not exactly) half a cycle apart.
    const {right,left}=frame
    const side=right.z>left.z?'right':'left'
    const score=right.lift**2+left.lift**2
    if(score<best[side]){best[side]=score;contacts[side]=i}
  }
  rig.mixer.stopAllAction()
  rig.mixer.uncacheRoot(rig.root)
  if(contacts.right===contacts.left || hi.y-lo.y<.001)throw Error('02D: invalid Thor Walk contact pairs')
  // Frame samples are read-only and shared by all suits in one factory.
  return {frames,contacts,duration:clip.duration,low:lo.y,high:hi.y,midZ:(lo.z+hi.z)/2}
}

export const stride=3.10,plantFraction=.15
const plant=.12
// Only the footwear pauses. Spread its return to the source trace over
// the roll rather than catching up in the few frames after heel strike.
function soleOffset(step){
  const t=step-plant-Math.round(step-plant),abs=Math.abs(t)
  const hold=plantFraction/2,edge=.32
  if(abs>=edge)return 0
  if(abs<=hold)return -t
  const u=(abs-hold)/(edge-hold)
  const d=edge*u*u*(3-2*u)+(edge-hold)*u*u*(u-1)
  return Math.sign(t)*(d-abs)
}

// Preserve the donated left/right timing without a change in clock speed
// at either footfall. The cosine has zero slope at both measured contacts.
function cursorAt(phase,contacts,n){
  const u=(phase-plant/2+1)%1
  const span=(contacts.left-contacts.right+n)%n
  return (contacts.right+n*u+(span-n*.5)*(.5-.5*Math.cos(tau*u)))%n
}
// One distance clock per wearer. phase drives the body, pose and offset
// are the local contact frame and the counter-travel of the boots only.
export class ThorWalk {
  phase=0
  pose=0
  weight=0
  offset=0
  pressure=0
  sway=0
  twist=0
  chestYaw=0
  chestLoad=0
  pitch=0
  advanceZ=0
  driving=false
  #still=0
  #x
  #z
  #samples
  #a
  #b
  #t=0

  constructor(scale,samples){
    if(!samples?.frames?.length)throw Error('02D motion needs sampled Thor Walk')
    this.scale=scale
    this.#samples=samples
    this.#readPose()
  }

  advance(entity,dt,moving){
    const valid=Number.isFinite(entity.x)&&Number.isFinite(entity.y)
    const first=this.#x===undefined
    const distance=valid&&!first?Math.hypot(entity.x-this.#x,entity.y-this.#z)/this.scale:0
    if(valid){
      if(first&&entity.id%2===0)this.phase=.5
      this.#x=entity.x
      this.#z=entity.y
    }
    if(entity.halted||dt<=0)return
    // Transport and vision jumps do not advance the action. Position already
    // contains slowing, stimulation and collision response; don't reapply them.
    const travelled=distance<1.2?distance:0
    if(moving)this.phase=(this.phase+travelled/stride)%1
    const stalled=!moving||travelled<.0001
    this.#still=stalled?this.#still+dt:0
    // A single blocked simulation tick must not restart the whole stop
    // pose. Explicit firing and ready poses retain priority over movement.
    const coast=this.driving&&!entity.firing&&!entity.combatReady&&this.#still<.07
    this.driving=(moving&&this.#still<.095)||coast
    this.weight=damp(this.weight,Number(this.driving),this.driving?21:18,dt)
    if(this.weight<.001)this.weight=0
    if(this.weight>.999)this.weight=1
    const shift=soleOffset(2*this.phase)/2
    this.pose=(this.phase+shift+1)%1
    this.offset=shift*stride
    this.#readPose()
  }

  #readPose(){
    const {frames,contacts,low,high,midZ}=this.#samples
    const n=frames.length
    const cursor=cursorAt(this.phase,contacts,n)
    const i=Math.floor(cursor)
    const a=frames[i],b=frames[(i+1)%n],t=cursor-i
    const w=this.weight
    this.pressure=w*clamp((high-lerp(a.y,b.y,t))/(high-low),0,1)
    this.sway=w*Math.tanh(-lerp(a.roll,b.roll,t)/.082)
    this.twist=w*Math.tanh(lerp(a.twist,b.twist,t)/.087)
    this.pitch=w*lerp(a.pitch,b.pitch,t)
    this.chestYaw=w*lerp(a.chestYaw,b.chestYaw,t)
    this.chestLoad=w*(lerp(a.chestHeight,b.chestHeight,t)-.14)
    this.advanceZ=w*(lerp(a.z,b.z,t)-midZ)*.048
    const contact=cursorAt(this.pose,contacts,n)
    const j=Math.floor(contact)
    this.#a=frames[j]
    this.#b=frames[(j+1)%n]
    this.#t=contact-j
  }

  foot(s){
    const a=this.#a[s.name],b=this.#b[s.name],t=this.#t
    const u=(this.pose+(s.sign>0 ? .5 : 0)-plant/2+1)%1
    // Original stance travels much less than the 02D gameplay stride.
    // Give the loaded centre a straight segment, then release gradually
    // towards the measured track on heel roll and during the swing.
    const rawZ=(lerp(a.z,b.z,t)-.065)*.304
    const lock=smoothstep(u,0,.082)*(1-smoothstep(u,.212,.49))
    const planted=clamp((.158-u)*stride,-.267,.272)
    const lift=clamp((lerp(a.lift,b.lift,t)-.025)*.154,0,.125)
    const rawPitch=lerp(a.pitch,b.pitch,t)
    // Remove the slight pose noise in the source's flat contact keys.
    const pitch=clamp(rawPitch*.79*smoothstep(Math.abs(rawPitch),.02,.065),-.25,.44)
    const roll=pitch>0 ? .142 : -.154
    const height=.1165*Math.cos(pitch)+Math.sin(pitch)*roll
    s.footX=.167*s.sign+.22*(lerp(a.x,b.x,t)-s.sign*.86)
    s.footY=height+lift
    // Leave enough knee bend at double support for the pelvis to pass
    // over the two fixed boots without pulling either ankle off the floor.
    const z=lerp(rawZ,planted,lock)
    const edge=Math.min(u,Math.abs(u-.5),1-u)
    s.footZ=lerp(clamp(z,-.185,.19),z,smoothstep(edge,0,.105))+this.offset
    s.kneeX=.046*s.sign+.15*lerp(a.kneeOut,b.kneeOut,t)
    s.kneeY=.18*lerp(a.kneeUp,b.kneeUp,t)
    s.kneeZ=.088+.205*lerp(a.kneeForward,b.kneeForward,t)
    s.footYaw=.052*s.sign+.4*lerp(a.yaw,b.yaw,t)
    s.pitch=pitch
    s.toePitch=pitch>0?pitch*smoothstep(lift,0,.045):pitch
  }
}
