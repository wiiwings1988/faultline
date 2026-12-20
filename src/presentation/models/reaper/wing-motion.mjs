import {Euler,Quaternion,Vector3} from 'three'

const tau=2*Math.PI
const feathers=joint=>joint.children.filter(o=>o.name.includes('___Main_feather_'))

// Both rails use mirrored, outboard-positive frames. Rotate around the A
// hinge, not the suit origin. The lower fan ring and the separate cartridge
// must stay in the authored frame throughout docking and withdrawal.
export class WingMotion {
  angles=new Euler(0,0,0,'YXZ')
  delta=new Quaternion()
  anchor=new Vector3()
  sampled=[]
  constructor(root){
    this.sides=['R','L'].map((side,i)=>{
      const upper=root.getObjectByName(i?'R076_TopBearing_L':'R014_TopBearing_R')
      const lower=root.getObjectByName(i?'R077_LowerBearing_L':'R015_LowerBearing_R')
      const pin=root.getObjectByName(i?'R083_U_A_001':'R021_U_A')
      const fan=upper.children.find(o=>o.name.includes('_U___gimbal'))
      const rotor=fan.children.find(o=>o.name.includes('_Rotor_U_Bearing'))
      const primary=feathers(upper),secondary=feathers(lower)
      for(const joint of [upper,fan,rotor,...primary,...secondary]){
        this.sampled.push({joint,p:joint.position.clone(),q:joint.quaternion.clone()})
      }
      return {sign:side==='L'?1:-1,upper,pin,fan,rotor,primary,secondary}
    })
  }
  // The mixer can skip identical keys. Always restore its previous raw pose
  // before sampling again, including when paused or dragging the GM slider.
  restore(){
    for(const {joint,p,q} of this.sampled){
      joint.position.copy(p)
      joint.quaternion.copy(q)
    }
  }
  apply(time,open,speed,turn,brake,dive){
    for(const {joint,p,q} of this.sampled){
      p.copy(joint.position)
      q.copy(joint.quaternion)
    }
    const phase=tau*time/2.4
    const amplitude=open*(1-.42*dive)
    for(const {sign,upper,pin,fan,rotor,primary,secondary} of this.sides){
      // Small hovering corrections, deeper cruising stroke and a brief
      // braking flare. The inside wing dips as the outside wing rises.
      const wave=2*phase+sign*.13
      const bank=turn*sign
      const lift=(.052+.085*speed)*Math.sin(wave)+.048*Math.sin(phase)-.13*bank+.18*brake
      const sweep=.32*speed+.044*Math.cos(wave)-.12*brake+.09*bank
      this.anchor.copy(pin.position).applyQuaternion(upper.quaternion).add(upper.position)
      this.delta.setFromEuler(this.angles.set(0,-sweep*amplitude,lift*amplitude))
      upper.quaternion.premultiply(this.delta)
      upper.position.copy(pin.position).applyQuaternion(upper.quaternion).negate().add(this.anchor)
      fan.rotateX(amplitude*(.16*speed-.065*Math.sin(wave-.36)-.12*brake))
      // A held intercept pose must not freeze the lift rotors.
      rotor.rotation.z=sign*phase*4
      for(let j=0;j<primary.length;j++){
        const fanOut=(1.5-j)*(.052*brake-.026*speed)
        primary[j].rotateZ(amplitude*(fanOut+.073*Math.sin(wave-.42-.21*j)))
      }
      for(let j=0;j<secondary.length;j++){
        secondary[j].rotateZ(amplitude*(.11*Math.sin(wave-1.02-.22*j)-.10*speed+.09*bank))
        secondary[j].rotateY(amplitude*(-.18*speed+.07*Math.sin(phase-.35*j)))
      }
    }
  }
}
