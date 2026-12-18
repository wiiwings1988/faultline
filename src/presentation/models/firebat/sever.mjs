// PLACEHOLDER_SC2. Death Eviscerate transferred to the separate 07 armour
// islands. All transforms below live on the casualty's own detached skeleton.
import {MathUtils,Matrix4,Quaternion,Vector3} from 'three'
import profile from '../../../../assets/units/firebat/07/Firebat-07-Sever.json'

const startPose=bone=>({bone,p:bone.position.clone(),q:bone.quaternion.clone()})

export class FirebatSever {
  duration=3.65
  impact=profile.impact
  contact=new Vector3().fromArray(profile.contact)
  side=-1
  endPoseTime=2.83
  next=new Vector3()
  turn=new Quaternion()
  local=new Matrix4()
  constructor(suit){
    this.rig=suit.rig
    const bone=name=>this.rig.getObjectByName(name)
    this.tracks=Object.entries(profile.tracks).map(([name,data])=>({
      ...startPose(bone(name)),data
    }))
    this.links=Object.entries(profile.hose).map(([name,socket])=>{
      const b=bone(name),parent=bone(socket.attach)
      return {...startPose(b),s:b.scale.clone(),anchor:parent===b.parent?null:parent,
        local:new Matrix4().fromArray(socket.m)}
    })
    // A dislodged burner can travel outside the standing suit's bounds.
    suit.mesh.boundingSphere.radius=5.3
  }
  update(age){
    const frame=MathUtils.clamp(age*profile.hz,0,profile.frames-1)
    const sample=Math.min(profile.frames-2,Math.floor(frame)),i=sample*7,t=frame-sample
    const mix=MathUtils.smoothstep(age,0,.17)
    for(const {bone,data,p,q} of this.tracks){
      bone.position.fromArray(data,i).lerp(this.next.fromArray(data,i+7),t).lerp(p,1-mix)
      bone.quaternion.fromArray(data,i+3).normalize().slerp(this.turn.fromArray(data,i+10).normalize(),t).slerp(q,1-mix)
    }
    // The severed half of each sleeve remains on its own elbow. Both
    // elbows and the sleeves are direct children of the 07 Rig.
    for(const {bone,anchor,local,p,q,s} of this.links){
      if(anchor){
        anchor.updateMatrix()
        this.local.multiplyMatrices(anchor.matrix,local)
      }else this.local.copy(local)
      this.local.decompose(bone.position,bone.quaternion,bone.scale)
      bone.position.lerp(p,1-mix)
      bone.quaternion.slerp(q,1-mix)
      bone.scale.lerp(s,1-mix)
    }
    this.rig.updateMatrixWorld(true)
  }
}
