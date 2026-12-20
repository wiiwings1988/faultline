// 01S. Authored motion for the folded suit. The live Walk slot is still a
// ground action. The preview plays the whole take, a move loops only cruise.
import {AnimationClip,AnimationMixer,MathUtils,QuaternionKeyframeTrack,
  Vector3,VectorKeyframeTrack} from 'three'
import {aim,axis,basis,limb,rot,turn} from './optimized.mjs'

const {smoothstep:ramp,DEG2RAD:rad,clamp,lerp}=MathUtils
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
export const cruiseAt=.45
const cycle=1.6
export const brakeAt=cruiseAt+cycle
export const glideEnd=2.4
export const cruiseTime=t=>t<cruiseAt?t:cruiseAt+(t-cruiseAt)%cycle

// Interpolated ground positions supply the actual path. Accumulate signed
// changes across the 20 Hz snapshots, then let the load build and relax.
// Positive yaw turns +Z towards the pilot's left (+X).
export class GlideTurn {
  reset(e){
    this.x=e.x
    this.z=e.y
    this.heading=undefined
    this.impulse=this.value=0
  }
  advance(e,dt){
    if(dt<=0)return
    const dx=e.x-this.x,dz=e.y-this.z
    this.impulse*=Math.exp(-dt/.17)
    if(dx*dx+dz*dz>.04){
      const heading=Math.atan2(dx,dz)
      if(this.heading!=null){
        const delta=heading-this.heading
        const angle=Math.atan2(Math.sin(delta),Math.cos(delta))
        this.impulse=clamp(this.impulse+angle,-1.6,1.6)
      }
      this.heading=heading
      this.x=e.x
      this.z=e.y
    }
    const target=clamp(this.impulse*1.52,-1,1)
    this.value=lerp(this.value,target,1-Math.exp(-dt/.062))
  }
}

export function glideAt(t,steer=0){
  const wave=2*Math.PI*clamp((t-cruiseAt)/cycle,0,1)
  // Lift before accelerating. Cut forward thrust before setting down.
  // The only cyclic motion on a straight path is a small vertical float.
  const lift=ramp(t,.018,.19)-ramp(t,2.185,2.355)
  const drive=ramp(t,.105,.34)-ramp(t,brakeAt,2.21)
  const push=ramp(t,.08,.235)-ramp(t,.235,cruiseAt)
  const brake=ramp(t,brakeAt,2.21)-ramp(t,2.245,glideEnd)
  const power=ramp(t,.08,.185)-ramp(t,brakeAt,2.19)
  const sink=ramp(t,2.265,2.355)-ramp(t,2.355,glideEnd)
  const corner=steer*drive
  return {drive,push,brake,power,sink,corner,lift,
    sway:.065*corner, height:lift*(.32+.013*Math.sin(wave)+.018*push+.014*brake),
    yaw:.108*corner,lean:rad*(6-3*lift+28*drive+7*push-6*brake+3*sink)}
}

function poseLimb(side,{lift,drive,push,brake,sink,corner},bank){
  const {sign:s,thigh,shin,foot,boot,arm,fore,wrist,pistol}=side
  // Lift the left knee and fold that shin back toward the body. Keep the
  // other leg long. The difference in boot heights never changes sides.
  const tucked=s>0
  const a=rad*(lerp(tucked?10:22,tucked?11:4,lift)+(tucked?25:-17)*drive+
    (tucked?21:4)*brake+9*sink)
  const b=rad*(lerp(tucked?-18:-13,-9,lift)-(tucked?44:11)*drive-
    3*push-(tucked?9:0)*brake-9*sink)
  const kneeOut=tucked?.105*drive:0
  axis(thigh,new Vector3(s*(.13-.072*lift+kneeOut),-Math.cos(a),Math.sin(a)).applyQuaternion(bank))
  axis(shin,new Vector3(s*(.055-.048*lift-1.35*kneeOut),-Math.cos(b),Math.sin(b)).applyQuaternion(bank))
  aim(foot,turn(Y,s*(.11-.05*lift)).multiply(turn(Z,-.05*corner))
    .multiply(turn(X,rad*((tucked?11:5)*drive-3*brake))).multiply(boot))

  // Sweep both arms back together, keeping the weapons clear of the hips.
  // The forearms come forward first when returning to the ready posture.
  const sweep=drive+.16*push
  const spread=.34+.1*lift+(tucked?.29:.15)*drive
  axis(arm,new Vector3(s*spread,-.94,-.09-.67*sweep+.29*brake).applyQuaternion(bank))
  axis(fore,new Vector3(s*(.09+.21*drive),-.5-.35*lift+.51*brake,.77-.55*lift-.64*sweep+.72*brake)
    .applyQuaternion(bank))
  const muzzle=new Vector3(s*(.11+.06*drive),-.26-.47*lift-.21*drive+.56*brake,1-.78*drive)
  aim(wrist,basis(muzzle,new Vector3(s*.065,1,0)).premultiply(bank).multiply(pistol))
}

// Calibrate against the mounting pose once, then author all keys in metres
// and model space. There is no running cycle underneath the glide.
export function makeGlide(base,stand){
  const rig=base.clone()
  const mixer=new AnimationMixer(rig)
  mixer.clipAction(stand).play()
  mixer.update(0)
  rig.updateMatrixWorld(true)
  const bone=key=>rig.getObjectByName('Live_Bone_'+key)
  const hip=bone('Hip'),chest=bone('Chest_Top'),head=bone('HEAD')
  const pelvis=rot(hip),thorax=rot(chest),visor=rot(head)
  const sides=[limb(rig,'R'),limb(rig,'L')]
  const moving=new Set([hip,chest,head])
  for(const s of sides)for(const o of [s.thigh,s.shin,s.foot,s.arm,s.fore,s.wrist])moving.add(o)
  const curves=[],tracks=[],times=[]
  rig.traverse(o=>{
    if(!/^Live_(Bone_|Pod_)/.test(o.name))return
    for(const key of ['position','scale','quaternion']){
      const name=o.name+'.'+key
      if(key==='quaternion'&&moving.has(o)){
        curves.push({o,name,rest:o.quaternion.clone(),previous:o.quaternion.clone(),values:[]})
      }else{
        const Track=key==='quaternion'?QuaternionKeyframeTrack:VectorKeyframeTrack
        tracks.push(new Track(name,[0],o[key].toArray()))
      }
    }
  })
  function pose(p){
    for(const c of curves)c.o.quaternion.copy(c.rest)
    rig.updateMatrixWorld(true)
    // The 01L mounts already have .115 and .047 radians of forward pitch.
    const bank=turn(Z,-rad*17*p.corner)
    aim(hip,bank.clone().multiply(turn(X,.63*p.lean)).multiply(pelvis))
    const shoulders=turn(Z,-.073*p.drive*(1-Math.abs(p.corner)))
    aim(chest,bank.clone().multiply(shoulders).multiply(turn(Y,p.yaw))
      .multiply(turn(X,p.lean-.115)).multiply(thorax))
    aim(head,turn(Y,.15*p.corner).multiply(turn(Z,-.08*p.corner))
      .multiply(turn(X,rad*(4-2*p.drive)-.047)).multiply(visor))
    for(const side of sides)poseLimb(side,p,bank)
  }
  // Per-unit steering blends toward a shared braced pose; never add
  // rotation on top of a previously presented frame.
  const turns=[-1,1].map(sign=>{
    pose(glideAt(cruiseAt,sign))
    return new Map(curves.map(({o})=>[o.name,o.quaternion.clone()]))
  })
  for(let frame=0;frame<=glideEnd*60;frame++){
    const t=frame/60
    times.push(t)
    pose(glideAt(t))
    for(const c of curves){
      const q=c.o.quaternion
      if(q.dot(c.previous)<0)q.set(-q.x,-q.y,-q.z,-q.w)
      c.values.push(q.x,q.y,q.z,q.w)
      c.previous.copy(q)
    }
  }
  for(const c of curves)tracks.push(new QuaternionKeyframeTrack(c.name,times,c.values))
  mixer.stopAllAction()
  mixer.uncacheRoot(rig)
  return {clip:new AnimationClip('Glide',glideEnd,tracks),turns}
}
