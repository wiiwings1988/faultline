import * as T from 'three'
import {Remains} from '../../effects/remains.mjs'
import {GhostFall} from './fall.mjs'
export {GhostAsset} from './asset.mjs'

const Y=new T.Vector3(0,1,0),X=new T.Vector3(1,0,0)
const q=new T.Quaternion(),v=new T.Vector3(),bump=new T.Vector3()
const clamp=T.MathUtils.clamp, smooth=T.MathUtils.smoothstep
const micro=T.MathUtils.degToRad(6)
const padOffset=new T.Vector3(0,.013,0)
const lower=/^C[0-3]_/
const unitScale=20

export class GhostView {
  contactDecal=false
  root=new T.Group()
  local=new T.Group()
  shot=-Infinity
  step=0
  yaw=0
  pivot=0
  constructor(asset,team,scale=unitScale,id=1){
    this.asset=asset
    this.id=id
    this.scale=scale
    this.paints=asset.paints[team===1?1:0]
    this.root.add(this.local)
    this.local.scale.setScalar(scale)
    const joints=this.joints=asset.bind.bones.map(b=>b.clone())
    this.skin=new T.Skeleton(joints,asset.bind.boneInverses.slice())
    const mesh=this.mesh=new T.SkinnedMesh(asset.geometry,this.paints[0])
    mesh.name='Ghost01A'
    mesh.bindMode=T.DetachedBindMode
    mesh.bind(this.skin,new T.Matrix4())
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.72,.05),2.18)
    mesh.castShadow=mesh.receiveShadow=true
    this.local.add(mesh)
    const joint=name=>joints[asset.slots.get(name)]
    this.head=joint('B1_Head')
    this.chest=joint('B2_Chest')
    this.gun=joint('G1_Optical_carrier')
    this.muzzle=this.gun.getObjectByName('GhostMuzzle')
    this.pelvis=joint('C0_Pelvis')
    this.feet=['L','R'].map(side=>({heel:joint('C3_Heel_'+side),toe:joint('C3_Toe_'+side),
      leg:joint('G2_Rail_'+side),pad:joint('G2_Pad_'+side)}))
    this.saved=joints.map(()=>({p:new T.Vector3(),q:new T.Quaternion(),s:new T.Vector3()}))
    this.pose('Stand',0)
    this.sync()
  }
  pose(clip,phase,weight=1){
    // An interpolated clip does not carry per-terrain changes to the struts.
    if(weight===1)for(const {leg} of this.feet)leg.scale.y=1
    const palm=this.asset.clips[clip](this.joints,phase,weight)
    const m=this.mesh.morphTargetInfluences
    m[0]=T.MathUtils.lerp(m[0],palm,weight)
  }
  sync(){
    for(const b of this.joints)b.updateMatrixWorld(true)
  }
  save(){
    this.savedPalm=this.mesh.morphTargetInfluences[0]
    this.joints.forEach((b,i)=>{
      const a=this.saved[i];a.p.copy(b.position);a.q.copy(b.quaternion);a.s.copy(b.scale)
    })
  }
  blend(u){
    if(u>=1)return
    this.joints.forEach((b,i)=>{
      const a=this.saved[i]
      b.position.lerp(a.p,1-u);b.quaternion.slerp(a.q,1-u);b.scale.lerp(a.s,1-u)
    })
    const m=this.mesh.morphTargetInfluences
    m[0]=T.MathUtils.lerp(this.savedPalm,m[0],u)
  }
  rotateUpper(angle){
    if(!angle)return
    q.setFromAxisAngle(Y,angle)
    for(const b of this.joints){
      if(lower.test(b.name))continue
      b.position.sub(this.pelvis.position).applyQuaternion(q).add(this.pelvis.position)
      b.quaternion.premultiply(q)
    }
  }
  prone(time,angle,base,lift,kick){
    const offset=clamp(angle-base,-micro,micro)
    this.pose('Traverse',.5+.5*offset/micro)
    if(lift>0)this.pose('Shift',.5,lift)
    this.rotateUpper(base)
    // The support feet and legs stay put while the upper carrier recoils.
    const recoil=smooth(kick,0,.87)
    bump.set(0,.002*Math.sin(time*3.36),-.019*recoil).applyQuaternion(this.gun.quaternion)
    for(const b of this.joints){
      if(b.name.startsWith('G2_')||lower.test(b.name))continue
      if(b===this.gun||b.name.startsWith('B3_Glove'))b.position.add(bump)
      else if(!b.name.startsWith('B3_Forearm'))b.position.addScaledVector(bump,.63)
    }
    this.head.quaternion.multiply(q.setFromAxisAngle(X,.044*recoil))
  }
  follow(g,t,dt,first){
    const a=g.direction-g.aim
    const desired=Math.atan2(Math.sin(a),Math.cos(a))
    this.yaw=first?desired:this.yaw+clamp(desired-this.yaw,-dt*3.5,dt*3.5)
    if(first){this.pivot=Math.abs(this.yaw)>micro?this.yaw:0;this.shift=undefined}
    if(!this.shift&&Math.abs(this.yaw-this.pivot)>micro+.007){
      this.shift={start:t,from:this.pivot,to:desired}
    }
    let lift=0
    if(this.shift){
      const u=clamp((t-this.shift.start)/.30,0,1)
      lift=Math.sin(u*Math.PI)**2
      this.pivot=T.MathUtils.lerp(this.shift.from,this.shift.to,smooth(u,.08,.92))
      if(u===1)this.shift=undefined
    }
    if(g.recoil>0&&Math.abs(desired-this.pivot)>micro){
      this.pivot=desired;this.yaw=desired;this.shift=undefined;lift=0
    }
    this.prone(t,this.yaw,this.pivot,lift,g.recoil)
  }
  fire(t,e){
    this.shot=t
    // A shot can occur on the very step a new unit appears or changes facing.
    // Resolve the emission socket now; presentation time still owns the recoil.
    if(e.ghost?.phase==='prone'){
      const a=e.ghost.direction-e.ghost.aim
      const offset=Math.atan2(Math.sin(a),Math.cos(a))
      this.prone(t,offset,Math.abs(offset-this.pivot)>micro?offset:this.pivot,0,0)
    }else{
      this.pose('Raise',1)
      if(e.aimAir)this.aimUp()
    }
    this.sync()
  }
  aimUp(){
    q.setFromAxisAngle(X,-.24)
    for(const b of this.joints){
      if(lower.test(b.name)||b===this.chest||b.name==='A1_Mantle')continue
      b.position.sub(this.chest.position).applyQuaternion(q).add(this.chest.position)
      b.quaternion.premultiply(q)
    }
  }
  healingPoint(out){
    return this.local.localToWorld(out.copy(this.chest.position))
  }
  muzzleWorld(){
    return this.local.localToWorld(new T.Vector3().setFromMatrixPosition(this.muzzle.matrixWorld))
  }
  // Cached sampler, not cached contact points. A stationary unit can fold and turn on slopes.
  fitGround(x,h,z,yaw,sample){this.ground=sample}
  placePads(){
    if(!this.ground)return
    this.local.updateWorldMatrix(true,false)
    for(const {leg,pad} of this.feet){
      v.copy(pad.position).applyMatrix4(this.local.matrixWorld)
      const dz=clamp((this.ground(v.x,v.z)-v.y)/this.scale,-.055,.055)
      if(Math.abs(dz)<.0001)continue
      const before=bump.copy(pad.position).add(padOffset).sub(leg.position).normalize()
      pad.position.y+=dz
      v.copy(pad.position).add(padOffset).sub(leg.position)
      // Blender -Z becomes glTF -Y. Extend along the strut, not across it.
      leg.scale.y=v.length()/.185
      leg.quaternion.premultiply(q.setFromUnitVectors(before,v.normalize()))
    }
  }
  update(e,t){
    if(this.dying)return
    const g=e.ghost,dt=clamp(t-(this.last??t),0,.15)
    const phase=g?.phase??(e.moving?'walk':e.combatReady||e.firing||e.spell||t-this.shot<.42?'aim':'stand')
    const changed=this.phase!==phase
    if(changed){
      if(this.phase){
        this.save()
        this.blendAt=t
      }
      if(phase==='pack')this.packHeading=this.yaw
      if(!g)this.yaw=this.pivot=0
      this.phase=phase
    }
    this.id=e.id
    this.last=t
    this.mesh.material=this.paints[e.cloaked?1:0]
    this.mesh.castShadow=!e.cloaked
    if(g){
      if(phase==='deploy')this.pose('Deploy',g.progress)
      else if(phase==='pack'){
        this.pose('Pack',g.progress)
        this.rotateUpper((this.packHeading??0)*(1-smooth(g.progress,.04,.61)))
      }else this.follow(g,t,dt,changed)
    }else if(e.moving){
      const distance=this.x==null?0:Math.hypot(e.x-this.x,e.y-this.z)
      this.step=(this.step+Math.min(distance,2.2*this.scale)/(2.2*this.scale))%1
      this.pose('Walk',this.step)
    }else if(phase==='aim'){
      const age=t-this.shot
      if(age<.42)this.pose('Attack',clamp((age+.08)/.42,0,1))
      else this.pose('Raise',1)
      if(e.aimAir)this.aimUp()
    }else this.pose('Stand',(t*.5+e.id*.317)%1)
    this.x=e.x;this.z=e.y
    if(this.blendAt!=null)this.blend(smooth(t-this.blendAt,0,(e.firing||g?.recoil>0) ? .04 : .105))
    if(phase==='prone'&&!this.shift)this.placePads()
    this.sync()
  }
  soles(){
    if(this.phase==='prone'||this.phase==='pack'||this.phase==='deploy')return []
    return this.feet.map(({heel,toe})=>{
      const a=new T.Vector3(0,-.086,-.068).applyMatrix4(heel.matrixWorld).multiplyScalar(this.scale)
      const b=new T.Vector3(0,0,.097).applyMatrix4(toe.matrixWorld).multiplyScalar(this.scale)
      return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,width:.13*this.scale,length:Math.hypot(a.x-b.x,a.z-b.z),
        cut:1.0,heel:a.y,toe:b.y,yaw:Math.atan2(b.x-a.x,b.z-a.z),gait:true}
    })
  }
  fall(event,start,style){
    if(!this.phase&&event.subject.ghost)this.update({...event.subject,x:event.x,y:event.y},start)
    this.dying=true
    this.mesh.material=this.paints[0];this.mesh.castShadow=true
    return new GhostFall(this,event,style)
  }
  preview(key,t,death='normal',effects=true){
    if(this.previewLoss&&key!=='death')this.clearLoss()
    if(key==='cycle'){
      if(t<1){key='walk'}
      else if(t<1.7){this.pose('Raise',clamp((t-1)/.55,0,1));this.sync();return}
      else if(t<3.2){key='deploy';t-=1.7}
      else if(t<6.2){key='prone';t-=3.2}
      else if(t<7.2){key='pack';t-=6.2}
      else{key='stand';t-=7.2}
    }
    if(key==='death'){
      if(this.previewLoss?.type!==death||effects!==this.previewFx){
        this.clearLoss()
        this.pose('Stand',0);this.sync()
        this.previewLoss=this.fall({deathType:death,subject:{id:this.id}},0,death==='blast'?'explode':death==='fire'?'char':'collapse')
        this.previewFx=effects
        if(effects)this.finish=new Remains(this.local,death==='fire',this.previewLoss.surface)
      }
      this.previewLoss.update(t)
      this.finish?.update(t,1-smooth(t,2.6,3.47))
      return
    }
    if(key==='walk')this.pose('Walk',(t/.64)%1)
    else if(key==='deploy')this.pose('Deploy',t/1.5)
    else if(key==='pack')this.pose('Pack',t)
    else if(key==='prone'){
      const u=smooth(t,.87,1.4),back=smooth(t,2.15,2.8)
      const base=-.37*(u-back)
      const lift=Math.sin((u-back)*Math.PI)**2
      this.prone(t,base+.095*Math.sin(t*3.6),base,lift,1-smooth(Math.abs(t-1.5),0,.25))
    }else if(key==='attack'){
      if(t<.34)this.pose('Raise',t/.34)
      else if(t<.76)this.pose('Attack',(t-.34)/.42)
      else this.pose('Raise',1-smooth(t,.84,1.4))
    }else this.pose('Stand',(t*.5)%1)
    this.sync()
  }
  clearLoss(){
    this.finish?.dispose();this.finish=undefined
    this.previewLoss=undefined;this.dying=false
    this.mesh.material=this.paints[0]
  }
  dispose(){
    this.clearLoss()
    this.skin.dispose()
    this.root.removeFromParent()
  }
}
