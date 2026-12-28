// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. Local presentation only. The cinematic
// walk clips are authored at a very different stride from the field runs.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {group} from './hall.mjs'
import {makeMarineIdle,makeMarineWalk} from './marine-gait.mjs'

const {smoothstep}=T.MathUtils
// Hall-only metres/second. Keep the field's broad speed order and separate
// similar units by their gait. Clicks and keyboard use the same profile.
// The stride advances by actual distance, including when yielding a lane.
export const gaits={
  opeo:     {speed:1.78,accel:8,brake:11,turnRate:10.5,idle:1.07},
  reaver:   {speed:2.16,accel:10.5,brake:13,turnRate:7.2,idle:.94,ringDepth:1.45},
  Marine:   {speed:2.48,accel:12,brake:20,turnRate:9.8,idle:.92,stroll:1.58},
  hrif:     {speed:2.84,accel:15,brake:17,turnRate:9.5,idle:.88},
  ugho:     {speed:3.22,accel:24,brake:24,turnRate:15,idle:1.18},
  esen:     {speed:3.74,accel:18,brake:22,turnRate:8.6,idle:.91,ringDepth:1.95},
  zergling: {speed:4.52,accel:36,brake:34,turnRate:19,idle:1.26},
  // Previously equipped avatars retain their individual handling.
  edry:     {speed:3.94,accel:24,brake:23,turnRate:13,idle:.96},
  hfoo:     {speed:2.55,accel:16,brake:20,turnRate:11,idle:1.00,stroll:1.94},
  ogru:     {speed:2.28,accel:11,brake:14,turnRate:8.6,idle:.81},
  earc:     {speed:2.90,accel:20,brake:23,turnRate:14,idle:1.09},
  Obla:     {speed:2.68,accel:18,brake:21,turnRate:13,idle:.92,stroll:2.32},
  high_templar:{speed:2.24,accel:8.6,brake:10.8,turnRate:8,idle:.84},
  Zealot:   {speed:3.20,accel:19,brake:24,turnRate:12.5,idle:.86},
}

// Strides are metres per full footfall cycle at the heights below. Match
// the planted ankle's backward travel. Walking stays upright during turns.
export const specs={
  hrif:      {height:1.69,radius:.48,idle:'Cinematic Standard One',walk:'Walk 1',stride:3.87,gaitBlend:.15},
  opeo:      {height:1.80,radius:.51,idle:'Stand 1',walk:'Cinematic Walk One',stride:1.50,gaitBlend:.12},
  esen:      {height:2.32,radius:.60,idle:'Cinematic Standard One',walk:'Cinematic Walk One',stride:1.79,gaitBlend:.21,depth:1.95,tableGap:1.78},
  edry:      {height:2.19,radius:.50,idle:'Cinematic Standard One',walk:'Walk 1',stride:4.30,gaitBlend:.16,depth:1.55},
  hfoo:      {height:1.96,radius:.43,measure:'Stand 1',idle:'Cinematic Stand',walk:'Cinematic Walk One',stride:1.89},
  ogru:      {height:2.19,radius:.59,idle:'Cinematic Standard One',walk:'Cinematic Walk One',stride:2.20},
  earc:      {height:1.96,radius:.39,idle:'Cinematic Standard One',walk:'Cinematic Walk One',stride:1.65},
  ugho:      {height:1.55,radius:.55,idle:'Cinematic Stand',walk:'Cinematic Walk One',stride:2.74,gaitBlend:.17,depth:1.38},
  // The entire SC2 Walk clip has four successive bounds, not one footfall.
  zergling:  {height:1.22,radius:.49,idle:'Stand',walk:'Walk',stride:8.94,gaitBlend:.13,depth:1.46},
  Obla:      {height:2.12,radius:.54,idle:'Stand 1',walk:'Cinematic Walk One',stride:1.59},
  Nbrn:      {height:1.85,radius:.36,idle:'Stand 1',accent:'Stand 2'},
  Npbm:      {height:2.06,radius:.62,idle:'Stand 1'},
  Marine:    {height:1.94,radius:.53,idle:'Stand A 06',moveIdle:'Hall Stand',walk:'Hall Walk',alignYaw:-.78,gaitBlend:.19},
  Marauder:  {height:2.26,radius:.78,idle:'Stand',accent:'Stand 01'},
  Zealot:    {height:2.18,radius:.49,idle:'Stand',walk:'Walk',stride:4.09,accent:'Stand 03'},
  high_templar:{height:2.10,radius:.49,idle:'Stand',walk:'Walk',stride:2.42,gaitBlend:.25,hover:.16},
  // Slightly above seat height. Preserve the original travel per cycle.
  reaver:    {height:.72,radius:.49,idle:'Stand 02',walk:'Walk',stride:3.72,gaitBlend:.18,depth:1.64,tableGap:1.18},
  Hydralisk: {height:2.18,radius:.78,idle:'Stand',accent:'Stand 02'}
}

export function prepare(id,model){
  // A cutscene head, pennant or carried object should not resize the entire
  // visitor. Keep these visibility decisions off the source rigs shared by
  // wall pennants, the table battle and the other exhibits.
  const scene=clone(model.scene), spec={...specs[id]}
  const clips=new Map(model.animations.map(clip=>[clip.name,clip]))
  // Bake once per loaded rig. Stationary guests use the full take, while
  // patrols and the player blend the two-footed stance into the walk.
  if(id==='Marine'){
    const take=clips.get(spec.idle)
    const stand=makeMarineIdle(take)
    const {clip,stride}=makeMarineWalk(scene,take)
    clips.set(stand.name,stand)
    clips.set(clip.name,clip)
    spec.stride=stride
  }
  if(model.tavernHD&&id==='Zealot'){
    spec.stride=1.97
    spec.gaitBlend=.18
  }
  const mixer=new T.AnimationMixer(scene)
  mixer.clipAction(clips.get(spec.measure??spec.idle)).play()
  mixer.update(0)
  scene.updateMatrixWorld(true)
  let low=Infinity,high=-Infinity
  const point=new T.Vector3()
  scene.traverse(o=>{
    if(!o.isMesh)return
    const name=o.userData.name||o.name
    // Equipped gear stays on its original animated joints. Only remove
    // harvested cargo, loose projectiles, the tall banner and death meshes.
    if((id==='Zealot'&&o.material.name==='Standard_blue')||
      (id==='opeo'&&/(lumber|gold)_geo/i.test(name))||
      (id==='earc'&&/arrow_geo/i.test(name))||(id==='ugho'&&/wood_geo/i.test(name))||
      /skeleton_geo|organs_geo|flag_geo/i.test(name)){
      o.visible=false
      return
    }
    o.castShadow=o.receiveShadow=true
    if(o.material.transparent)o.material.depthWrite=false
    // A raised axe or a sword tip below the boots must not change the
    // body scale, stride calibration, player marker or ground contact.
    if(o.scale.y<.0001||/(sword|shield|weapon(_\d+)?|sidearm|axe)_geo/i.test(name))return
    o.skeleton?.update()
    for(let i=0;i<o.geometry.attributes.position.count;i++){
      o.getVertexPosition(i,point).applyMatrix4(o.matrixWorld)
      low=Math.min(low,point.y);high=Math.max(high,point.y)
    }
  })
  // Stand A 06 was authored off-centre in its original group shot.
  // Centre the ankle line, not the rifle, on the old spectator footprint.
  const origin=new T.Vector3()
  if(id==='Marine'){
    const left=scene.getObjectByName('MR3_Ctrl_LeftAnkle_SkinPoint')
    const right=scene.getObjectByName('MR3_Ctrl_RightAnkle_SkinPoint')
    left.getWorldPosition(origin).lerp(right.getWorldPosition(point),.5)
    origin.y=0
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  if(!(high>low))throw new Error('模型没有可用的站立网格 '+id)
  const basicLing=id==='zergling'&&model.tavernHD
  if(basicLing)spec.height=1.15
  const scale=spec.height/(high-low)
  if(basicLing){
    // Wingless T1. The exporter plants all four feet on the ground and
    // leaves the native jump arcs intact. Centre the feet, not the tail.
    spec.markerLift=.12
    spec.stride=5.6*scale
    origin.set(-.01,0,.05)
  }
  // Installed rigs use field units. Measure culling bounds in that local
  // space and keep the additional headroom needed for flags and capes.
  scene.traverse(o=>{
    if(o.isSkinnedMesh)o.boundingSphere=new T.Sphere(new T.Vector3(origin.x,(low+high)/2,origin.z),1.62*(high-low))
  })
  scene.position.sub(origin)
  return {scene,clips,scale,spec,lift:-low*scale}
}

// A seated guest outside the moving camera can reuse its last world pose,
// including the transforms used by the room's shadow pass.
class GuestAnchor extends T.Group{
  fresh=true
  updateMatrixWorld(force){
    if(!this.fresh)return
    super.updateMatrixWorld(force)
    this.fresh=false
  }
}
// A seated guest can glance and nod without lifting either foot off the
// footrest. Compute the rotation in model space, not on a shared rig.
// Restore before each mixer update because unchanged tracks are not rewritten.
function seatedGlance(actor,phase){
  const joint=actor.getObjectByName('bone_head')
  if(!joint)return
  const rest=joint.quaternion.clone()
  const parent=new T.Quaternion(),delta=new T.Quaternion()
  const angles=new T.Euler(0,0,0,'YXZ')
  const chain=[]
  for(let bone=joint.parent;bone&&bone!==actor.parent;bone=bone.parent)chain.unshift(bone)
  return {
    reset(){joint.quaternion.copy(rest)},
    look(t){
      rest.copy(joint.quaternion)
      const cycle=(t+phase*9)%(8+phase*3)
      const glance=smoothstep(cycle,1,1.56)*(1-smoothstep(cycle,2.61,3.18))
      const nod=smoothstep(cycle,4.6,4.85)*(1-smoothstep(cycle,4.85,5.24))
      if(!glance&&!nod)return
      parent.identity()
      for(const bone of chain)parent.multiply(bone.quaternion)
      angles.set(.123*nod,(phase<.5 ? -.30 : .32)*glance,0)
      delta.setFromEuler(angles).multiply(parent).premultiply(parent.invert())
      joint.quaternion.premultiply(delta)
    }
  }
}

// The hfoo sitting clip tucks the shield through the cushion and the sword
// between the knees. Reuse the rigid bind-pose meshes on the chair instead.
// Axes are measured on the supplied footman's blade and shield face.
function stowFootmanGear(anchor,part,scale,shield){
  part.visible=false
  const gear=new T.Mesh(part.geometry,part.material)
  gear.castShadow=gear.receiveShadow=true
  gear.scale.setScalar(scale)
  const up=shield?new T.Vector3(.134,.147,.980):new T.Vector3(-.216,-.150,-.965)
  const back=shield?new T.Vector3(.669,-.743,.020):new T.Vector3(.675,.691,-.259)
  gear.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(back,new T.Vector3(),up).transpose())
  if(shield)gear.rotateOnWorldAxis(new T.Vector3(1,0,0),-.183)
  else gear.rotateOnWorldAxis(new T.Vector3(0,0,1),.19)
  // The chair faces +Z. Hang the shield against its sloping back, and
  // rest the sword point on the floor against the right side of the seat.
  const bounds=new T.Box3(),v=new T.Vector3(),positions=part.geometry.attributes.position
  for(let i=0;i<positions.count;i++)
    bounds.expandByPoint(v.fromBufferAttribute(positions,i).applyQuaternion(gear.quaternion).multiplyScalar(scale))
  bounds.getCenter(gear.position).negate()
  if(shield)gear.position.add(v.set(0,.82,-.60))
  else{
    gear.position.x+=.52
    gear.position.y=.012-bounds.min.y
    gear.position.z-=.13
  }
  anchor.add(gear)
}

// PLACEHOLDER_SC2. Five independent shell plates, head to tail. The feet
// and lower chassis are separate children of Dummy001 and stay grounded.
function reaverMotion(actor){
  const plates=['Box036','Box037','Box038','Box039','Box040'].map(name=>actor.getObjectByName(name))
  if(plates.some(plate=>!plate))return null
  const bind=plates.map(plate=>plate.position.z)
  const positions=plates.map(plate=>plate.position.clone())
  const rotations=plates.map(plate=>plate.quaternion.clone())
  const angles=new T.Euler(0,0,0,'YXZ')
  const lag=[0,0,0]
  let previous,heading=0
  // The mixer can skip unchanged tracks. Remove only our own offsets
  // before it samples the next frame, including after a blocked step.
  function reset(){
    for(let i=0;i<plates.length;i++){
      plates[i].position.copy(positions[i])
      plates[i].quaternion.copy(rotations[i])
    }
  }
  function apply(time,yaw,stride,weight){
    const dt=time-previous
    const delta=yaw-heading
    previous=time
    heading=yaw
    if(!(dt>0)||dt>.15)lag.fill(0)
    else{
      const step=Math.atan2(Math.sin(delta),Math.cos(delta))
      const blend=1-Math.exp(-22*dt)
      // Update back to front so each plate trails the previous pose.
      for(let i=2;i>=0;i--){
        const target=i?lag[i-1]:0
        lag[i]=T.MathUtils.clamp(lag[i]+(target-lag[i])*blend-step*(1-blend),-.14*(i+1),.14*(i+1))
      }
    }
    // Three pulses per Walk clip. Space the crests by a fifth of a pulse,
    // so the last two plates no longer rise together. Keep the head steady.
    const phase=6*Math.PI*stride
    const strength=smoothstep(weight,0,1)
    let x=0
    for(let i=0;i<plates.length;i++){
      const plate=plates[i]
      const base=positions[i].copy(plate.position)
      rotations[i].copy(plate.quaternion)
      const turn=i<2?0:lag[i-2]
      const half=.204*Math.sin(turn)
      const wave=phase-i*2*Math.PI/5
      const crest=.5+.5*Math.cos(wave)
      const amplitude=strength*(i===0 ? .42 : i===4 ? .85 : 1)
      plate.position.x=base.x+x-half
      plate.position.y=base.y+amplitude*(.16*crest*crest-.018)
      // Emphasise the original telescoping stroke within the overlapping
      // shell's travel. The neutral pose comes straight from Stand 02.
      const z=base.z+.22*strength*(base.z-bind[i])
      const front=i>0 ? plates[i-1].position.z : 0
      plate.position.z=i===0||!strength ? z : T.MathUtils.clamp(z,front-.51,front-.30)
      angles.set(.10*amplitude*Math.sin(wave),turn,0)
      plate.quaternion.setFromEuler(angles).multiply(rotations[i])
      x-=2*half
    }
  }
  return {reset,apply}
}

export function visitor(k,parent,data,id,baseName,seq,moving=false,player=false){
  const body=data.get(id),spec=body.spec,seated=baseName==='Cinematic Sitting One'
  const anchor=new GuestAnchor()
  parent.add(anchor)
  const pivot=group(anchor,0,0,0)
  const size=player?1.12:1
  pivot.scale.setScalar(body.scale*size)
  pivot.rotation.y=spec.alignYaw??0
  const actor=clone(body.scene)
  pivot.add(actor)
  const mixer=new T.AnimationMixer(actor)
  const start=name=>{
    const clip=body.clips.get(name)
    if(!clip)throw new Error('缺少现有动作 '+id+' / '+name)
    return mixer.clipAction(clip).play()
  }
  const nod=baseName==='Cinematic Headnod One'
  const rest=start(nod?spec.idle:baseName||(moving&&spec.moveIdle)||spec.idle)
  const accent=nod?baseName:!seated&&!moving&&spec.accent
  const gesture=accent&&body.clips.has(accent)?start(accent):null
  const walk=moving?start(spec.walk):null
  // The marine's travel is measured from its generated clip at rig
  // preparation time. Share the resolved value with the patrol planner.
  const strideLength=walk?spec.stride*size:0
  if(walk&&!(Number.isFinite(strideLength)&&strideLength>0))throw Error('酒馆角色缺少有效步幅 '+id)
  const phase=(seq*.618033989)%1
  const rate=(gaits[id]?.idle??1)*(player?1:.95+.10*((seq*.371)%1))
  const glance=seated?seatedGlance(actor,phase):null
  const shell=id==='reaver'?reaverMotion(actor):null
  if(seated){
    // Match the 0.6995m cushion/back and the 0.49m footboard. The seated
    // pelvis in this registered footman rig is 0.27m behind its origin.
    pivot.position.set(0,.49,.328)
    actor.traverse(o=>{
      if(!o.isMesh)return
      const name=o.userData.name||o.name
      if(/main_geo_1$/.test(name))o.visible=false
      if(id==='hfoo'&&/(sword|shield)_geo/i.test(name))
        stowFootmanGear(anchor,o,body.scale*size,/shield_geo/i.test(name))
    })
  }else{
    pivot.position.y=body.lift*size
    const d=spec.radius*2.61*size
    k.shade(anchor,0,.015,0,d,d*(spec.depth??(id==='Hydralisk'?1.39:.93)),.63)
  }
  let stride=phase,previousDistance=0,stepWeight=0,previousTime=0
  function pose(t,speed=0,distance=0){
    anchor.fresh=true
    // Keep the robe floating above its stationary contact shadow.
    if(spec.hover)pivot.position.y=body.lift*size+spec.hover+.032*Math.sin(t*2.03+phase)
    glance?.reset()
    shell?.reset()
    const duration=rest.getClip().duration
    rest.time=(phase*duration+rate*t)%duration
    if(gesture){
      const cycle=(t+phase*11.6)%(10+phase*5)
      const span=gesture.getClip().duration
      const weight=smoothstep(cycle,0,.28)*(1-smoothstep(cycle,span-.32,span))
      gesture.time=Math.min(cycle,span)
      gesture.setEffectiveWeight(weight)
      rest.setEffectiveWeight(1-weight)
    }
    if(walk){
      const pace=speed/size
      // Plant the last foot before returning to idle, even if a blocked
      // destination or key reversal brings speed straight down to zero.
      const elapsed=Math.max(0,t-previousTime)
      previousTime=t
      // Crawlers change silhouette substantially as they drop onto their
      // forelimbs. Let the shoulders settle without resetting foot phase.
      const target=smoothstep(pace,.04,.98)
      const blend=stepWeight=spec.gaitBlend
        ? T.MathUtils.clamp(target,stepWeight-elapsed/spec.gaitBlend,stepWeight+elapsed/spec.gaitBlend)
        : Math.max(target,stepWeight-elapsed/.095)
      // The panther's planted paws shift forward between the two clips.
      // Keep their centre over the same steering pivot, shadow and ring.
      if(id==='esen')pivot.position.z=(.02-.25*blend)*size
      // Centre the fore-aft movement of the Reaver's root over its ring.
      if(id==='reaver')pivot.position.z=.16*blend*pivot.scale.z
      const travel=Math.max(0,distance-previousDistance)
      previousDistance=distance
      // A dormant avatar can be re-equipped after another rig has walked
      // across the room. Do not apply that entire trip to its next stride.
      if(!player||speed>0)stride=(stride+travel/strideLength)%1
      rest.setEffectiveWeight(1-blend)
      walk.setEffectiveWeight(blend)
      walk.time=stride*walk.getClip().duration
    }
    mixer.update(0)
    glance?.look(t)
    shell?.apply(t,anchor.rotation.y,stride,stepWeight)
  }
  // As the ghoul drops onto its knuckles, keep the player marker near
  // its shoulders. The field variant has higher spines than the T1 rig.
  const height=spec.height*size+(spec.hover??0)
  return {anchor,pose,mixer,height,strideLength,get markerHeight(){
    if(id==='ugho')return height-.47*stepWeight
    if(id==='zergling')return height+(spec.markerLift??.42)
    if(id==='reaver')return height+.34
    if(id==='edry')return height+.16*stepWeight
    return height
  }}
}
