// 03 | Original alternating hydraulic punches on the wearable rig.
// The simulation alone chooses the hand and determines contact. A new
// movement order can cancel the wind-up without playing a phantom hit.
import {MathUtils, Quaternion, Vector3} from 'three'
import {SuitRig} from './weight-02d.mjs'

const {clamp,damp,lerp,smoothstep}=MathUtils
const shift=new Vector3(),inverse=new Quaternion()
function offset(joint,x,y,z){
  shift.set(x,y,z).applyQuaternion(inverse.copy(joint.parent.q).invert())
  joint.node.position.addScaledVector(shift,1/joint.parent.scale)
}

// One render tick behind the current snapshot, just like interpolated travel.
// In particular, never run the hand through contact ahead of the damage tick.
export function interpolatePunch(previous,current,t){
  if(!previous||!current||previous.side!==current.side||t>=1)return current
  if(previous.phase===current.phase){
    if(current.progress<previous.progress)return current
    return {...current,progress:lerp(previous.progress,current.progress,t)}
  }
  if(previous.phase==='windup'&&current.phase==='recovery')
    return {...previous,progress:lerp(previous.progress,1,t)}
  return current
}

export class AnvilPose extends SuitRig {
  #time
  #moving=0
  #guard=0
  #load=0
  #drive=0
  #hand=1

  constructor(rig,scale=32){super(rig,scale)}

  apply(e,time,key,action,instant=false){
    if(!action)return
    const dt=instant||e.halted?0:clamp(time-(this.#time??time),0,.12)
    if(!instant)this.#time=time
    const strike=e.anvilSwing
    const walking=key==='walk'&&!strike
    this.#moving=damp(this.#moving,Number(walking),19,dt)
    this.#guard=damp(this.#guard,Number(!!(e.combatReady||strike||e.firing)),16,dt)

    if(strike){
      this.#hand=strike.side==='left'?-1:1
      const p=clamp(strike.progress,0,1)
      if(strike.phase==='windup'){
        // Compress, draw the active elbow past the ribs, then fire the hip.
        this.#load=smoothstep(p,0,.52)*(1-smoothstep(p,.55,.91))
        this.#drive=smoothstep(p,.49,1)
      }else{
        // A short hold at full extension, then pull back to guard.
        this.#drive=1-smoothstep(p,.105,.93)
        this.#load=.18*smoothstep(p,.12,.58)*(1-smoothstep(p,.58,1))
      }
    }else{
      this.#load=damp(this.#load,0,24,dt)
      this.#drive=damp(this.#drive,0,24,dt)
    }
    const load=this.#load,drive=this.#drive,hand=this.#hand
    const walk=this.#moving,guard=this.#guard
    this.capture()
    // Plant on the existing feet, using the wearer's hip and knee lengths.
    // During travel the original leg tracks own stride and contact.
    const sink=.026*(1-walk)+.062*load+.039*drive
    offset(this.root,-hand*.031*load,-sink,.094*drive-.035*load)
    this.plant()
    const swing=clamp((this.sides[0].ankle.p.z-this.sides[1].ankle.p.z)*1.9,-1,1)*walk
    const yaw=hand*(.73*drive-.42*load)-.095*swing
    this.back.brace(.037+.16*drive,yaw*.44,0,.85)
    offset(this.spine,0,0,.073*drive)
    this.spine.brace(.07+.096*walk+.19*drive+.069*load,yaw,hand*(.078*drive-.055*load),.94)
    for(const s of this.sides){
      const active=s.sign===-hand
      const hit=active?drive:0,draw=active?load:0
      const cover=active?0:load+.52*drive
      s.shoulder.parent.read()
      s.shoulder.brace(.08,yaw,0,1)
      const stride=s.sign*swing
      // The two outboard pins stay coincident throughout the shoulder turn.
      const reach=.045-.34*stride+.14*guard+.66*draw-.43*cover
      s.arm.brace(lerp(reach,-1.31,hit),-s.sign*.40*hit,s.sign*(.13+.24*draw),1)
      s.arm.pinTo(this.spine,s.trunnion)
      const carry=.73+.47*guard+.19*walk+.18*stride+.22*draw+.37*cover
      s.gun.brace(-lerp(carry,1.39,hit),-s.sign*(.09+.49*hit+.10*cover),s.sign*(.11-.21*hit),1)
      s.gun.pinTo(s.arm,s.elbow)
    }
  }
}
