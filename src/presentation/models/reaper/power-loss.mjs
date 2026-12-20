import {Box3,MathUtils,Matrix4,Vector3} from 'three'
import {PackFire} from './pack-fire.mjs'

const {lerp,smoothstep}=MathUtils
const jointBoxes=new WeakMap()

// Air parts are rigid, with one bone per vertex. Cache each part's contact
// bounds in its own frame, not in the expanded bounding box of the suit.
function bounds(shell){
  const geo=shell.geometry
  if(jointBoxes.has(geo))return jointBoxes.get(geo)
  const {position,skinIndex}=geo.attributes
  const boxes=shell.skeleton.bones.map(()=>new Box3())
  const p=new Vector3()
  for(let i=0;i<position.count;i++){
    const j=skinIndex.getX(i)
    p.fromBufferAttribute(position,i).applyMatrix4(shell.bindMatrix).applyMatrix4(shell.skeleton.boneInverses[j])
    boxes[j].expandByPoint(p)
  }
  jointBoxes.set(geo,boxes)
  return boxes
}

// An airborne loss stays on the last actual wing rig all the way to rest.
// The pack stops spinning. Loose cartridges no longer follow the body.
class Tumble {
  inverse=new Matrix4()
  local=new Matrix4()
  point=new Vector3()
  box=new Box3()
  constructor(view){
    const {root,pods,deploy,rig}=view.flight
    this.parent=view.local
    this.root=root
    root.position.y+=view.root.position.y/view.local.scale.x
    view.root.position.y=0
    root.updateWorldMatrix(true,true)
    const loose=deploy>.32?pods:[]
    const attached=bone=>{
      for(let o=bone;o;o=o.parent)if(loose.includes(o))return false
      return true
    }
    const boxes=bounds(rig.shell)
    this.parts=rig.shell.skeleton.bones.map((bone,i)=>({bone,box:boxes[i]}))
      .filter(p=>!p.box.isEmpty()&&attached(p.bone))
    this.inverse.copy(view.local.matrixWorld).invert()
    this.loose=loose.map((o,i)=>{
      o.matrixAutoUpdate=false
      const start=new Matrix4().multiplyMatrices(this.inverse,o.matrixWorld)
      return {o,start,sign:i===0?-1:1}
    })
    this.pivot=root.worldToLocal(root.getObjectByName('R000_Pilot').getWorldPosition(new Vector3()))
    this.center=this.pivot.clone().applyMatrix4(root.matrix)
    this.rotation=root.quaternion.clone()
    this.side=root.rotation.z<0?-1:1
    this.impact=MathUtils.clamp(Math.sqrt(Math.max(0,this.center.y-.5)/11),.27,.68)
  }
  update(age){
    const {root,impact,point}=this
    const u=Math.min(1,age/impact),settle=Math.max(0,age-impact)
    const roll=this.side*(.52*Math.sin(u*Math.PI)+.15*Math.exp(-settle*11)*Math.sin(23*settle))
    root.rotation.set(Math.PI*.5,0,roll,'ZXY')
    root.quaternion.slerp(this.rotation,1-smoothstep(u,0,.98))
    root.position.copy(this.center).sub(point.copy(this.pivot).applyQuaternion(root.quaternion))
    root.position.z+=.55*u+.13*(1-Math.exp(-settle*12))
    root.updateWorldMatrix(true,true)
    this.inverse.copy(this.parent.matrixWorld).invert()
    let low=Infinity
    for(const part of this.parts){
      this.local.multiplyMatrices(this.inverse,part.bone.matrixWorld)
      low=Math.min(low,this.box.copy(part.box).applyMatrix4(this.local).min.y)
    }
    root.position.y-=low*u*u
    root.position.y+=.08*Math.sin(Math.PI*Math.min(1,settle/.16))
    if(this.loose.length){
      root.updateWorldMatrix(false,true)
      for(const {o,start,sign} of this.loose){
        point.setFromMatrixPosition(start)
        point.x+=sign*.84*u
        point.y=Math.max(.13,point.y-15*age*age)
        point.z+=.26*u
        this.local.makeRotationX(sign*u*3.7).multiply(start).setPosition(point)
        o.matrix.copy(o.parent.matrixWorld).invert().multiply(this.parent.matrixWorld).multiply(this.local)
        o.matrixWorldNeedsUpdate=true
      }
    }
  }
}

export class ReaperPowerLoss {
  fullSequence=true
  noRupture=true
  landingSound='firebatFall'
  duration=3.9
  endPoseTime=1.95
  constructor(view,event){
    this.view=view
    this.skin=view.local
    if(view.flight){
      this.tumble=new Tumble(view)
      this.impact=this.tumble.impact
    }else{
      this.impact=1.65/1.4
      view.savePose()
      this.jumpHeight=view.local.position.y+view.root.position.y
      view.root.position.y=0
    }
    this.fire=new PackFire(view,event.subject.id)
  }
  update(age){
    if(this.tumble){
      this.tumble.update(age)
    }else{
      const t=Math.min(1,age/.23)
      this.skin.position.y=lerp(this.jumpHeight,0,t*t)
      // The long on-body collapse has no disappearing dummy or explosion.
      // Its pose is independent of the sniper's audio and death rules.
      this.view.sample('Death Silentkill',Math.min(3.3,age*1.4),true,smoothstep(age,0,.19))
    }
    this.fire.update(age)
  }
  dispose(){this.fire.dispose()}
}
