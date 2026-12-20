// PLACEHOLDER_SC2. Retarget the project's SCV reference above the turntable.
// The carrier, shoulder width, tool lengths and terrain contacts belong to 01.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {readFile} from 'node:fs/promises'
import {poseTracks,trackSpec} from '../../../../src/presentation/models/scv/tracks.mjs'
const {clamp,smoothstep}=T.MathUtils
const xyz=(...a)=>new T.Vector3(...a),rot=()=>new T.Quaternion()
const down=xyz(0,-1,0),up=xyz(0,1,0),forward=xyz(0,0,1),xAxis=xyz(1,0,0)
export const liveActions=['Stand','Walk','Work','Walk Gather','Stand Gather','Attack','Stand 01','Fidget','Fidget Gather']
export async function reference(key){
  const b=await readFile('assets/placeholder-sc2/terran/models/'+key+'.glb')
  const gltf=await new GLTFLoader().register(parser=>({name:'MotionOnly',beforeRoot(){
    for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
  }})).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
  const {scene,animations}=gltf,mixer=new T.AnimationMixer(scene)
  const node=name=>scene.getObjectByName(name)
  const point=name=>xyz().setFromMatrixPosition(node(name).matrixWorld)
  let current
  function pose(name,t){
    const clip=T.AnimationClip.findByName(animations,name)
    if(!clip)throw Error('缺少 SCV 原动作 '+name)
    if(current?.getClip()!==clip){
      current?.stop()
      current=mixer.clipAction(clip).reset().setLoop(T.LoopOnce,1)
      current.clampWhenFinished=true
      current.play()
    }
    current.time=t
    mixer.update(0)
    scene.updateMatrixWorld(true)
    return clip.duration
  }
  return {node,point,pose,scene,gltf,animations}
}

function routeHose(by,side,sign,shoulder,upper,elbow){
  const start=xyz(sign*1.065,1.02,-.055)
  const end=xyz(sign*.193,.105,.215).applyQuaternion(elbow.quaternion)
    .add(elbow.position).applyQuaternion(upper).add(shoulder.position)
  const curve=new T.CatmullRomCurve3([start,start.clone().add(xyz(.17*sign,-.075,-.115)),
    xyz(sign*(Math.max(Math.abs(end.x),1.25)+.14),(end.y+start.y)*.5,-.065+end.z*.28),
    end.clone().add(xyz(sign*.095,.14,-.04)),end])
  curve.arcLengthDivisions=22
  let previous=start
  for(let i=0;i<8;i++){
    const j=by('Conduit_'+side+'_'+i)
    const next=curve.getPointAt((i+1)/8)
    j.position.lerpVectors(previous,next,.5)
    j.scale.y=next.distanceTo(previous)*1.08
    j.quaternion.setFromUnitVectors(up,next.clone().sub(previous).normalize())
    previous=next
  }
}

export async function bakeMotion(root,bones){
  const live=await reference('scv'),wreck=await reference('scv_death')
  const by=name=>root.getObjectByName(name)
  const mount=by('Turret')
  const clips=[]
  live.pose('Stand',0)
  const base=live.node('Bone_Spine').getWorldQuaternion(rot()).invert()
  const center=live.point('Bone_Spine')
  const armJoints=bones.filter(b=>/^(Turret$|Shoulder_|Arm_|Elbow_|Jaw|Drill$|Conduit_)/.test(b.name))
  const undercarriage=bones.filter(b=>/^(Shoe|Wheel)_/.test(b.name))
  for(const name of [...liveActions,'Death 03']){
    const loss=name==='Death 03',work=name==='Work',firing=name==='Attack'
    const moving=name.startsWith('Walk'),loaded=name.includes('Gather')
    const source=loss?wreck:live
    const length=source.pose(name,0),duration=loss?3.45:length
    const tracks=[]
    const n=Math.ceil(duration*60),times=[]
    for(const b of armJoints){
      tracks.push({b,key:'quaternion',values:[]})
      if(b===mount||b.name.startsWith('Jaw')||b.name.startsWith('Conduit_'))tracks.push({b,key:'position',values:[]})
      if(b.name.startsWith('Conduit_'))tracks.push({b,key:'scale',values:[]})
    }
    // One closed belt circuit lets a standalone GLB viewer show the track
    // motion. The game replaces these tracks with signed wheel odometry.
    if(moving)for(const b of undercarriage){
      tracks.push({b,key:'quaternion',values:[]})
      if(b.name.startsWith('Shoe_'))tracks.push({b,key:'position',values:[]})
    }
    for(let i=0;i<=n;i++){
      const t=i*duration/n
      times.push(t)
      source.pose(name,t)
      if(moving){
        const d=i/n*trackSpec.pitch*trackSpec.count
        poseTracks(root,d,d)
      }
      const {point,node}=source
      const body=node('Bone_Spine').getWorldQuaternion(rot()).multiply(base)
      const inverse=body.clone().invert(),travel=point('Bone_Spine').sub(center)
      const turn=new T.Euler().setFromQuaternion(body,'YXZ')
      mount.rotation.set(clamp(turn.x*(loss?.71:.66),-.12,loss?.83:.2),
        turn.y*(moving?.45:1),turn.z*.68,'YXZ')
      const fold=loss?smoothstep(t,.48,1.54):0
      mount.position.set(travel.x*.15,1+clamp(travel.y*.40,-.021,.055)+fold*.082,
        travel.z*(firing||work?1.12:.38)+fold*.29)
      for(const [side,s] of [['R',-1],['L',1]]){
        const shoulder=by('Shoulder_'+side),arm=by('Arm_'+side),elbow=by('Elbow_'+side)
        const srcElbow=point('BoneForeArm'+side)
        const shaft=srcElbow.clone().sub(point('BoneArm'+side)).normalize().applyQuaternion(inverse)
        shaft.x=s*clamp(Math.abs(shaft.x)*.77+.052,.29,.64)
        shaft.y=Math.min(-.35,shaft.y)
        shaft.z=clamp(shaft.z,-.32,.85)
        shaft.normalize()
        const upper=rot().setFromUnitVectors(down,shaft)
        shoulder.quaternion.identity().slerp(upper,.24)
        arm.quaternion.copy(shoulder.quaternion).invert().multiply(upper)
        const line=point(side==='R'?'BoneDrill':'Bone_Hand').sub(srcElbow).normalize().applyQuaternion(inverse)
        // The standard drill points ahead. Bias our long conical tool toward
        // the seam while keeping it above the front of the track at cruise.
        const pitch=side==='R'?(firing?.13:work?.26:moving?.32:.68):(loaded?.02:work?.12:.28)
        line.x=clamp(line.x*.58,-.38,.38)
        line.z=Math.max(.28,line.z)
        line.normalize().applyAxisAngle(xAxis,pitch)
        line.normalize()
        const floor=loss?-.29:side==='R'&&moving?-.51:-1
        if(line.y<floor){
          const scale=Math.sqrt((1-floor*floor)/(line.x*line.x+line.z*line.z))
          line.set(line.x*scale,floor,line.z*scale)
        }
        elbow.quaternion.copy(upper).invert().multiply(rot().setFromUnitVectors(forward,line))
        // Roll the loaded jaw outward to keep the cargo readable above
        // the left fender. The clamp, lower electrode and load stay together.
        if(loaded&&side==='L')elbow.rotateZ(.58)
        // Source drill rotates around its local X. The machined bit on 01
        // rotates about +Z. Retain the source spin, including its reversals.
        if(side==='R'){
          const q=node('BoneDrill').quaternion
          by('Drill').quaternion.setFromAxisAngle(forward,2*Math.atan2(q.x,q.w))
        }else{
          const grip=point('Bone_L_TFinger').distanceTo(point('Bone_L_BFinger'))
          const opening=loaded?.175:clamp(.052+.32*grip,.09,.215)
          by('JawTop').position.y=opening
          by('JawBottom').position.y=-opening
        }
        routeHose(by,side,s,shoulder,upper,elbow)
      }
      for(const {b,key,values} of tracks)b[key].toArray(values,values.length)
    }
    const keys=tracks.map(({b,key,values})=>{
      const Track=key==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
      return new Track(b.name+'.'+key,times,values,T.InterpolateLinear)
    })
    clips.push(new T.AnimationClip(name,duration,keys).optimize())
  }
  const mixer=new T.AnimationMixer(root)
  poseTracks(root,0,0)
  mixer.clipAction(clips[0]).play()
  mixer.update(0)
  root.updateMatrixWorld(true)
  return clips
}
