import * as T from 'three'
import {poseTracks,trackSpec} from './tracks.mjs'
import {ScvFall} from './fall.mjs'
import {poseSampleDue} from '../field-pose.mjs'

export const SCV_SCALE=12.6
const {clamp,smoothstep}=T.MathUtils
const up=new T.Vector3(0,1,0)
const cargoMatrix=new T.Matrix4()
const cargoOrientation=new T.Quaternion()

function selectableTracks(rig,clips){
  // Each action modifies the same upper-body channels. Rigid tread links
  // have an independent distance clock, even while the arm is interrupted.
  const byName=new Map()
  rig.traverse(b=>byName.set(b.name,b))
  const controlled=new Set()
  const actions=new Map()
  for(const clip of clips){
    const keys=clip.tracks.map(track=>{
      const dot=track.name.lastIndexOf('.')
      const b=byName.get(track.name.slice(0,dot))
      if(!b)throw Error('SCV 缺少动作节点 '+track.name)
      if(b.name==='Mineral'||b.name==='Gas'||/^(Shoe|Wheel)_/.test(b.name))return null
      controlled.add(b)
      return {value:b[track.name.slice(dot+1)],curve:track.createInterpolant()}
    }).filter(Boolean)
    actions.set(clip.name,{duration:clip.duration,keys})
  }
  const snapshot=[...controlled].map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}))
  return {actions,snapshot,byName}
}

export class ScvView {
  root=new T.Group()
  local=new T.Group()
  contactDecal=false
  left=0
  right=0
  lastShot=-Infinity
  since=0
  constructor(asset,team,studio=false){
    this.root.name='scv.01'
    this.local.scale.setScalar(studio?1:SCV_SCALE)
    this.root.add(this.local)
    const rig=this.rig=asset.rig.clone()
    const bones=[]
    rig.traverse(b=>{if(b!==rig)bones.push(b)})
    const skin=this.skin=new T.Skeleton(bones,bones.map(()=>new T.Matrix4()))
    const batch=(geometry,mat,name)=>{
      const mesh=new T.SkinnedMesh(geometry,mat)
      mesh.name=name
      mesh.bindMode=T.DetachedBindMode
      mesh.bind(skin,new T.Matrix4())
      mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1.32,.22),2.65)
      this.local.add(mesh)
      return mesh
    }
    this.mesh=batch(asset.geometry,asset.shells[team===1?1:0],'SCV_Hull')
    this.mesh.castShadow=this.mesh.receiveShadow=true
    this.window=batch(asset.windows,asset.glass,'SCV_Canopy')
    this.window.frustumCulled=false
    const {actions,snapshot,byName}=selectableTracks(rig,asset.clips)
    this.actions=actions
    this.snapshot=snapshot
    this.bones=byName
    this.turret=byName.get('Turret')
    this.mine=byName.get('Mineral')
    this.gas=byName.get('Gas')
    this.tip=byName.get('DrillTip')
    this.welder=byName.get('WeldTip')
    this.sample('Stand',0,'')
  }

  capture(){
    for(const {b,p,q,s} of this.snapshot){
      p.copy(b.position);q.copy(b.quaternion);s.copy(b.scale)
    }
  }
  // Source clip time and extra service motions are local to this actor.
  pose(name,seconds,payload,blend=1,lag=0){
    const {duration,keys}=this.actions.get(name)
    const t=clamp(seconds,0,duration)
    for(const {value,curve} of keys)value.fromArray(curve.evaluate(t))
    if(lag)this.turret.quaternion.premultiply(this.turn.setFromAxisAngle(up,lag))
    if(blend<1)for(const {b,p,q,s} of this.snapshot){
      b.position.lerp(p,1-blend)
      b.quaternion.slerp(q,1-blend)
      b.scale.lerp(s,1-blend)
    }
    this.cargo(payload)
    this.rig.updateMatrixWorld(true)
  }
  cargo(payload){
    this.mine.scale.setScalar(payload==='mineral'?1:.0001)
    this.gas.scale.setScalar(payload==='gas'?1:.0001)
  }
  sample(name,seconds,payload,distance){
    const travel=name.startsWith('Walk')?(distance??seconds*9.36):0
    poseTracks(this.rig,travel,travel)
    this.pose(name,seconds,payload)
  }

  turn=new T.Quaternion()
  lag=0
  #lastPoseSample=-Infinity
  roll(e,dt){
    const yaw=this.root.rotation.y
    if(this.x!==undefined){
      const dx=e.x-this.x,dz=e.y-this.z
      const delta=yaw-this.yaw
      const spin=Math.atan2(Math.sin(delta),Math.cos(delta))
      const distance=Math.hypot(dx,dz)
      // A teleported or just-unloaded worker must not replay the gap.
      const forward=dx*Math.sin(yaw)+dz*Math.cos(yaw)
      const run=distance>Math.max(18,dt*220)?0:distance*Math.sign(forward)/SCV_SCALE
      if(run||spin){
        this.left+=run-trackSpec.offset*spin
        this.right+=run+trackSpec.offset*spin
        poseTracks(this.rig,this.left,this.right)
      }
      this.lag=clamp(this.lag-spin,-.48,.48)*Math.exp(-dt*10)
    }
    this.x=e.x;this.z=e.y;this.yaw=yaw
  }
  update(e,time,_wind,_hasShield,inView=true){
    const dt=Math.max(0,time-(this.previous??time))
    this.previous=time
    this.roll(e,dt)
    const payload=e.cargo>0?'mineral':e.gasCargo>0?'gas':''
    // A queued build/repair order can wait for a free position. The
    // snapshot marks work only while the tools are actually engaged.
    const working=!!(e.work||e.gathering)
    const attacking=time-this.lastShot<.98||e.firing
    const name=e.moving?(payload?'Walk Gather':'Walk'):attacking?'Attack':working?'Work':
      payload?'Stand Gather':'Stand'
    const stateChanged=name!==this.state
    if(stateChanged){
      if(this.state)this.capture()
      this.transition=this.state?time:undefined
      this.since=time
      this.state=name
    }
    let clip=name,seconds=time-this.since
    if(name==='Stand'||name==='Stand Gather'){
      const cycle=(seconds+e.id*.417)%17
      if(cycle<3&&seconds>3)clip=payload?'Fidget Gather':'Fidget'
      else if(!payload&&cycle>10&&cycle<12)clip='Stand 01'
      seconds=clip.startsWith('Fidget')?cycle:seconds+e.id*.317
    }
    if(name==='Attack'&&time-this.lastShot<.98)seconds=time-this.lastShot
    const blend=this.transition===undefined?1:smoothstep(time-this.transition,0,name==='Attack'?.07:.15)
    const offscreen=e.moving||working||attacking ? .016 : .032
    if(stateChanged||poseSampleDue(time,this.#lastPoseSample,inView,offscreen)){
      this.#lastPoseSample=time
      this.pose(clip,seconds%this.actions.get(clip).duration,payload,blend,e.moving||name.startsWith('Stand')?this.lag:0)
    }
    const action=e.work?.action??e.order
    this.welding=working&&(action==='build'||action==='repair')&&!e.moving
  }
  fire(time){this.lastShot=time}
  outlet(joint,out=new T.Vector3()){
    return this.local.localToWorld(out.setFromMatrixPosition(joint.matrixWorld))
  }
  muzzleWorld(){return this.outlet(this.tip)}
  workLightPoint(name){
    const joint=name==='WeldTip'?this.welder:name==='DrillTip'?this.tip:null
    return joint?this.outlet(joint):null
  }
  workToolWorld(out){return this.outlet(this.welding?this.welder:this.tip,out)}
  workerWorkPhase(time){
    if(this.state!=='Work')return null
    const duration=this.actions.get('Work').duration
    return ((time-this.since)%duration)/duration
  }
  workerCargoPoint(out,rotation){
    const joint=this.gas.scale.x>.5?this.gas:this.mine
    if(rotation)rotation.setFromRotationMatrix(cargoMatrix.extractRotation(joint.matrixWorld))
      .premultiply(this.local.getWorldQuaternion(cargoOrientation))
    return this.outlet(joint,out)
  }
  fall(event,start,style){return new ScvFall(this,event,style)}
  dispose(){
    this.skin.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}
