// PLACEHOLDER_SC2. Raynor, the C-14 and the open case share a seated origin.
// The extra stores and the deck stay behind when the player turns the seat.
import * as T from 'three'
import {cigarette,puff} from './raynor-smoke.mjs'

const {sin,cos}=Math
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

function surfaces(root,envMap){
  root.traverse(mesh=>{
    if(!mesh.isMesh)return
    const m=mesh.material
    const armor=m.name.startsWith('marine_RMR_')||m.name.startsWith('rifle_')
    const face=m.name.startsWith('marine_')&&!armor
    const near=m.name.startsWith('crates_')
    if(armor){
      m.metalness=.55
      m.roughness=.455
      m.envMap=envMap
      m.envMapIntensity=.92
      m.emissiveIntensity=5.2
    }else{
      m.color.setScalar(face?1.10:near?.34:.095)
      m.metalness=0
      m.roughness=m.name==='marine_eyes'?.23:near?.66:.70
      if(m.transparent){
        m.side=T.DoubleSide
        m.alphaTest=.28
        m.depthWrite=true
      }
    }
    for(const tex of [m.map,m.normalMap,m.emissiveMap])if(tex)tex.anisotropy=8
    mesh.frustumCulled=!mesh.isSkinnedMesh
    mesh.castShadow=!m.transparent&&(armor||face||near)
    mesh.receiveShadow=!m.transparent
  })
}

function fittings(root,wall,kits){
  const apronPBR=kits.base('apron')
  for(const map of Object.values(apronPBR))map.repeat.set(4,4)
  const floor=new T.Mesh(new T.PlaneGeometry(240,240),new T.MeshStandardMaterial({
    ...apronPBR,color:0x75899e,metalness:.68,roughness:.74,normalScale:new T.Vector2(.3,.3),
  }))
  floor.rotation.x=-Math.PI/2
  floor.position.y=.02
  floor.receiveShadow=true
  wall.wrapS=wall.wrapT=T.MirroredRepeatWrapping
  const back=new T.Mesh(new T.PlaneGeometry(168,115),new T.MeshBasicMaterial({map:wall,color:0x535e78}))
  back.position.set(1,21,-48)
  root.add(floor,back)
  const blue=new T.PointLight(0x92c8ff,155,25,1.85)
  blue.position.set(16,15,-2)
  const amber=new T.PointLight(0xff9342,46,16,1.85)
  amber.position.set(11,4,-4)
  root.add(blue,amber)
}

// Resolve directions in the original seated frame once. The rig uses distinct
// local axes for its head, jaw and eyelids. Never accumulate frame deltas.
function joint(bone){
  const start=bone.quaternion.clone()
  const inv=bone.getWorldQuaternion(new T.Quaternion()).invert()
  const right=vec(1,0,0).applyQuaternion(inv)
  const vertical=vec(0,1,0).applyQuaternion(inv)
  const forward=vec(0,0,1).applyQuaternion(inv)
  return (pitch,yaw=0,roll=0)=>{
    bone.quaternion.copy(start)
    bone.rotateOnAxis(right,pitch)
    if(yaw)bone.rotateOnAxis(vertical,yaw)
    if(roll)bone.rotateOnAxis(forward,roll)
  }
}

function idle(room,seat){
  const bone=name=>seat.getObjectByName('RMR_Ctrl_'+name+'_SkinPoint')
  // Lift forward out of the gorget so the filter stays outside the armour.
  const neck=bone('Neck')
  const offset=vec(.025,.155,.235).applyQuaternion(neck.parent.getWorldQuaternion(new T.Quaternion()).invert())
  neck.position.addScaledVector(offset,1/neck.parent.getWorldScale(vec()).x)
  const head=joint(bone('Head')),chest=joint(bone('Chest')),jaw=joint(bone('Jaw'))
  const eyes=[joint(bone('Bone_Eye_R')),joint(bone('Bone_Eye_L'))]
  const lids=[joint(bone('EyeLid_R')),joint(bone('EyeLid_L'))]
  const weapon=seat.getObjectByName('C14')
  const trail=cigarette(room,bone('Mouth_R'))
  const blink=x=>Math.max(0,1-Math.abs(x)/.095)
  let last=-1,settle=0
  return (t,camera,order)=>{
    if(last<0||t<last||t-last>.35)settle=t
    last=t
    const cycle=puff(t)
    const {hold,draw}=cycle
    const air=sin(1.5*t)*.27+.85*hold
    const phase=t%11.8
    // Head starts inside the collar at +16 degrees. Share the remaining
    // turn with the eyes, with stops so a drag cannot twist the neck around.
    const bearing=Math.atan2(camera.position.x-.48,camera.position.z)-seat.rotation.y-.286
    const attend=T.MathUtils.smoothstep(t-settle,.1,1.32)
    const gaze=T.MathUtils.clamp(bearing*.76,-.23,.235)*(.24+.76*attend)+.012*sin(.82*t)
    const focus=T.MathUtils.clamp(bearing-gaze,-.14,.14)
    const close=blink(phase-2.58)+blink(phase-7.46)+blink(phase-10.15)
    chest(-.014*air-.008*order)
    weapon.position.y=.039*air
    head(-.042*attend+.008*sin(t*1.54)-.029*hold-.025*order,gaze,.011*sin(t*.93))
    for(const eye of eyes)eye(-.055+.021*hold,focus)
    jaw(-.009*draw)
    for(const lid of lids)lid(.29*close+.033*draw)
    trail(t,camera,cycle)
  }
}

export function createArmory(scene,library,wall,kits){
  const root=new T.Group()
  root.name='Raynor armory'
  root.visible=false
  scene.add(root)
  const seat=library.terran.scene
  surfaces(seat,library.finish.envMap)
  fittings(root,wall,kits)
  const stores=seat.getObjectByName('Stores')
  root.add(stores,seat)
  const animate=idle(root,seat)
  // Keep the viewer's orbit clear of the tall cases behind the shoulders.
  root.scale.setScalar(1.24)
  root.position.set(.48,0,-4.96)
  return {root,update(t,attention,order,turn,camera){
    // The illustrated three-quarter view is the neutral drag position.
    seat.rotation.y=-.565+(turn<0?.23:.65)*turn-.025*order
    seat.position.set(-4*sin(seat.rotation.y),0,4-4*cos(seat.rotation.y))
    animate(t,camera,order)
  }}
}
