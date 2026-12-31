// PLACEHOLDER_SC2. tools/art/lobby-artanis/pose.json holds the local joint
// matrices from the approved Birth Z 5.10 s edit, in the GLB's Y-up frame.
import * as T from 'three'
import {armBlade,softLight} from './artanis-blade.mjs'
import {aiurBattlefield} from './aiur.mjs'

const {sin}=Math
const scale=40
// World-space placement, independent of the lens and the battlefield.
export const artanisOrigin=new T.Vector3(0,0,-3)
const forward=new T.Vector3(0,0,1),right=new T.Vector3(1,0,0),up=new T.Vector3(0,1,0)
const eye=new T.Vector3(-.004,.128,.809).multiplyScalar(scale)
const aim=new T.Vector3(.010,.293,.140).multiplyScalar(scale)
const restView=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye,aim,up))

// Preserve the 36 mm film gate, 32.9 mm focal length and low eyeline of
// Artanis-01. On the narrow console fit the blade between the two panels.
export function projectArtanis(camera,ratio,width,height,cinema,order,previous,glide,turn){
  // Keep the straight-on camera fixed and orbit around the shifted actor.
  camera.quaternion.setFromAxisAngle(up,-turn*.54)
  camera.position.copy(eye).sub(artanisOrigin).applyQuaternion(camera.quaternion).add(artanisOrigin)
  camera.quaternion.multiply(restView)
  const full=Math.max(1/1.6,1/ratio)
  const target=cinema?full:Math.max(1/(1.6*height),.96/(ratio*width))
  const gate=T.MathUtils.lerp(previous??target,target,glide)
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(36/(2*32.9)*T.MathUtils.lerp(gate,full,order)))
  return gate
}

function coat(rig){
  const lights=new Set(),coated=new Set()
  rig.traverse(n=>{
    if(!n.isMesh)return
    n.frustumCulled=false
    const m=n.material,eyes=m.name==='Eyes',plates=m.name==='BackPlates'
    n.castShadow=!eyes
    n.receiveShadow=!eyes
    if(coated.has(m))return
    coated.add(m)
    m.shadowSide=T.FrontSide
    m.envMapIntensity=plates?.14:.31
    m.color.setScalar(plates?.36:.94)
    if(m.normalMap)m.normalScale.multiplyScalar(.85)
    for(const tex of [m.map,m.normalMap,m.roughnessMap,m.emissiveMap])if(tex)tex.anisotropy=8
    if(eyes)m.emissive.setRGB(.015,.36,1)
    if(eyes||m.emissiveMap)lights.add(m)
  })
  return (wave,power)=>{
    for(const m of lights){
      m.emissiveIntensity=m.name==='Eyes'?5.4+.71*wave+power:2.6+.53*wave+power*1.5
    }
  }
}

function auraTexture(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const g=c.getContext('2d')
  const r=g.createRadialGradient(64,64,0,64,64,64)
  for(const [p,a] of [[0,1],[.14,.84],[.36,.36],[.65,.084],[1,0]]){
    r.addColorStop(p,'rgba(255,255,255,'+a+')')
  }
  g.fillStyle=r;g.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}

// Convert a model-space axis once. Every draw starts from the authored pose,
// including after a long stay in a different faction or an offscreen warmup.
function joint(node,axis){
  const rest=node.quaternion.clone()
  const local=axis.clone().applyQuaternion(node.getWorldQuaternion(new T.Quaternion()).invert())
  return angle=>{
    node.quaternion.copy(rest)
    node.rotateOnAxis(local,angle)
  }
}

function idle(rig,bone){
  const chest=joint(bone('Bone_Spine_01'),right)
  const neck=joint(bone('Bone_Neck'),right)
  const gaze=joint(bone('Bone_Head'),up)
  const shoulder=joint(bone('Bone_Shoulder_L'),forward)
  const wrist=joint(bone('Bone_ArmHand_L'),right)
  const fan=joint(bone('Bone_Plate_Back'),forward)
  // The right palm bears weight. Keep the arm fixed relative to the pelvis
  // while the spine expands; the collar and overlapping armour can still move.
  const arm=bone('Bone_Arm_R'),trunk=bone('Bone_Root')
  const brace=trunk.matrixWorld.clone().invert().multiply(arm.matrixWorld)
  const compensation=new T.Matrix4()
  const strands=[]
  for(const side of ['L','R']){
    for(const [kind,count] of [['A',8],['B',6]]){
      for(let i=0;i<count;i++){
        const b=bone('Bone_Hair'+kind+'_Front_'+side+'_0'+i)
        const offset=(side==='L'?0:.83)+(kind==='A'?0:.35)
        strands.push({sway:joint(b,forward),i,offset})
      }
    }
  }
  const plume=Array.from({length:5},(_,i)=>joint(bone('Bone_Ponytail_0'+i),up))
  const streamers=['A','B','C'].flatMap(k=>['L','R'].map(s=>joint(bone('Bone_Cloth'+k+'_Back_'+s+'_01'),up)))
  return (t,order)=>{
    const breath=sin(t*1.47)+.16*sin(t*2.94-.6)
    chest(-.024*breath-.015*order)
    neck(.013*sin(t*1.47-.41))
    gaze(.013*sin(.72*t)-.016*order)
    shoulder(.012*sin(t*1.47-.48)+.014*order)
    wrist(.016*sin(t*1.47-.88))
    fan(.012*sin(t*1.16))
    trunk.updateWorldMatrix(true,false)
    arm.parent.updateWorldMatrix(true,false)
    compensation.copy(arm.parent.matrixWorld).invert().multiply(trunk.matrixWorld).multiply(brace)
    compensation.decompose(arm.position,arm.quaternion,arm.scale)
    const gust=.67+.24*sin(t*.76)+.14*sin(t*1.32)
    for(const {sway,i,offset} of strands){
      const phase=1.92*t-i*.48+offset
      sway((.021+.004*i)*gust*(sin(phase)+.34*sin(phase*1.81-.6))+.007*breath)
    }
    plume.forEach((bend,i)=>bend(gust*(.035+.009*i)*sin(t*1.67-.49*i)))
    streamers.forEach((bend,i)=>bend(.055*gust*sin(t*1.65-i*.43)))
    return breath
  }
}

export function createArtanisRoom(scene,library,wall,_kits,mixers){
  const root=new T.Group()
  root.name='Aiur'
  root.visible=false
  scene.add(root)
  const rig=library.protoss.scene
  const light=coat(rig)
  rig.scale.setScalar(scale)
  rig.position.copy(artanisOrigin)
  root.add(rig)
  root.updateMatrixWorld(true)
  function bone(name){
    const node=rig.getObjectByName(name)
    if(!node)throw Error('阿塔尼斯缺少挂点 '+name)
    return node
  }
  const animate=idle(rig,bone)
  const glow=auraTexture()
  const eyes=['L','R'].map(side=>{
    const socket=bone('Helper_Lensflare_Eye_'+side)
    const halo=softLight(socket,glow,0x238fff,.041,.027,.85)
    const flare=softLight(socket,glow,0x49beff,.087,.003,.78)
    for(const s of [halo,flare])s.position.set(0,-.0035,0)
    return {halo,flare}
  })
  const blade=armBlade(bone('BladeEmitter'),glow)
  const background=aiurBattlefield(root,wall,glow,library,mixers,eye,restView)
  return {root,update(t,_attention,order,_turn,camera){
    const wave=animate(t,order)
    light(wave,order)
    for(const {halo,flare} of eyes){
      halo.material.opacity=.85+.11*wave
      flare.material.opacity=.67+.16*wave+.12*sin(t*4)
    }
    camera.updateMatrixWorld()
    blade(t,order,camera)
    background(t,order,camera)
  }}
}
