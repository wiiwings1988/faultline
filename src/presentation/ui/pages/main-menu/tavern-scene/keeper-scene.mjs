// PLACEHOLDER_SC2. Same StoryMode model and UV set as the Zerg command
// room. This instance owns its rig and materials in the tavern WebGL view.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {sheet,linearMap} from '../../../../models/portrait-optics.mjs'
import bodyUV from '../../../../../../assets/placeholder-sc2/lobby/hydralisk-uv3.bin'
import bodyAO from '../../../../../../assets/placeholder-sc2/lobby/hydralisk-body-ao.webp'
import partsAO from '../../../../../../assets/placeholder-sc2/lobby/hydralisk-parts-ao.webp'
import {buildWelcomeBar} from './welcome-bar.mjs'

const {sin,max,min,exp}=Math
const {smoothstep}=T.MathUtils

// The bar rig and the close-up share the same body geometry. Install
// its original fourth UV set once, before either view clones the skeleton.
export function prepareKeeperUV(scene){
  scene.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.name!=='SMX1_HydraliskBody')return
    const bytes=new DataView(bodyUV.buffer,bodyUV.byteOffset,bodyUV.byteLength)
    const coords=new Float32Array(bodyUV.byteLength/2)
    if(mesh.geometry.attributes.position.count*2!==coords.length)throw Error('酒馆刺蛇身体与第四组贴图坐标不匹配')
    for(let i=0;i<coords.length;i++)coords[i]=bytes.getInt16(2*i,true)/2048
    mesh.geometry.setAttribute('uv',new T.BufferAttribute(coords,2))
  })
}

function dress(mesh,bodyMap,partsMap){
  const src=mesh.material
  mesh.frustumCulled=false
  mesh.castShadow=mesh.receiveShadow=true
  if(src.name==='SMX1_HydraliskEye'){
    mesh.material=new T.MeshBasicMaterial({color:0xffc34d,toneMapped:false,side:T.DoubleSide})
    return
  }
  const body=src.name==='SMX1_HydraliskBody'
  const mat=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(mat,src)
  mat.defines={STANDARD:'',PHYSICAL:''}
  mat.metalness=0
  mat.roughness=.63
  mat.clearcoat=.46
  mat.clearcoatRoughness=.28
  mat.clearcoatNormalMap=mat.normalMap
  mat.clearcoatNormalScale.setScalar(.42)
  mat.normalScale.setScalar(.86)
  mat.aoMap=body?bodyMap:partsMap
  mat.aoMapIntensity=.8
  mat.emissiveIntensity=.46
  mat.envMapIntensity=.64
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 skin=diffuseColor.rgb;
      float bone=smoothstep(.045,.31,skin.g)*smoothstep(.01,.09,skin.r-skin.b);
      float flesh=smoothstep(.15,.86,1.-skin.g/max(.012,skin.r))*(1.-bone);
      diffuseColor.rgb=skin*mix(mix(vec3(.46,.43,.62),vec3(.66,.41,.36),flesh),vec3(.89,.76,.59),bone);
    `)
  }
  mesh.material=mat
}

function physicalBounds(root){
  root.updateMatrixWorld(true)
  const box=new T.Box3(),v=new T.Vector3()
  root.traverseVisible(o=>{
    if(!o.isMesh)return
    o.skeleton?.update()
    for(let i=0;i<o.geometry.attributes.position.count;i++){
      o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld)
      box.expandByPoint(v)
    }
  })
  return box
}

function lightStudio(scene){
  const key=new T.DirectionalLight(0xffdda7,1.95)
  key.position.set(-4,7,6)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{near:.1,far:24,left:-6,right:6,bottom:-4,top:6})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.0003
  key.shadow.normalBias=.012
  const edge=new T.DirectionalLight(0x52aaff,3.3)
  edge.position.set(4,4,-5)
  scene.add(key,edge,new T.HemisphereLight(0xffe3d0,0xb58691,.53))
  const flame=new T.PointLight(0xff8a28,6,6,2)
  flame.position.set(-4.4,.78,.65)
  const blue=new T.PointLight(0x28c2ff,5.5,4,2)
  blue.position.set(4.1,.8,.67)
  scene.add(flame,blue)
  return t=>{flame.intensity=5.8+.33*sin(12*t)+.27*sin(7*t)}
}

export async function prepareKeeper(library,kit,environment,check){
  const [file,body,parts]=await Promise.all([library.keeper(),sheet(bodyAO),sheet(partsAO)])
  check()
  const scene=new T.Scene(),stage=new T.Group()
  scene.add(stage)
  scene.environment=environment
  scene.environmentIntensity=.37
  const bar=buildWelcomeBar({...kit,stage})
  const lights=lightStudio(scene)
  const skin=linearMap(body),arms=linearMap(parts)
  const rig=clone(file.scene),mixer=new T.AnimationMixer(rig)
  rig.traverse(o=>{if(o.isMesh)dress(o,skin,arms)})
  const clips=['Stand','Stand 01','Stand 02','Stand Work'].map(name=>
    mixer.clipAction(T.AnimationClip.findByName(file.animations,name)).play())
  const neck=rig.getObjectByName('Neck02'),head=rig.getObjectByName('Head'),jaw=rig.getObjectByName('Jaw')
  // A small reflected bar light in each eye, attached in head-bone space.
  // Keep the brow's real depth occlusion as the keeper looks to either side.
  const glints=[]
  if(head){
    const lens=new T.SphereGeometry(1,16,10)
    const glow=new T.MeshBasicMaterial({color:0xffda65,toneMapped:false})
    for(const side of [-1,1]){
      const eye=new T.Mesh(lens,glow)
      head.add(eye)
      eye.position.set(-.137,.128*side,.018)
      eye.rotation.z=.44*side
      eye.scale.set(.016,.028,.016)
      glints.push(kit.glow(head,-.126,.138*side,.005,.115,0xff7624,.65))
    }
  }
  const left=rig.getObjectByName('ShoulderLft'),right=rig.getObjectByName('ShoulderRt')
  const handles=[neck,head,jaw,left,right].filter(Boolean).map(bone=>({bone,q:bone.quaternion.clone()}))
  const q=new T.Quaternion(),delta=new T.Quaternion(),angles=new T.Euler()
  // Rotate around the actor's transverse axis. The StoryMode mesh has
  // different local axes for the jaw and the two neck joints.
  function bend(bone,pitch,yaw=0){
    if(!bone)return
    bone.parent.getWorldQuaternion(q)
    delta.setFromEuler(angles.set(pitch,yaw,0)).multiply(q).premultiply(q.invert())
    bone.quaternion.premultiply(delta)
  }
  clips.forEach((a,i)=>a.setEffectiveWeight(i===0?1:0))
  mixer.update(0)
  const box=physicalBounds(rig),center=box.getCenter(new T.Vector3())
  const scale=6.25/(box.max.y-box.min.y)
  const host=new T.Group(),mount=new T.Group()
  stage.add(host);host.add(mount);mount.add(rig)
  mount.scale.setScalar(scale)
  mount.position.set(-center.x*scale,-box.min.y*scale-2.30,-center.z*scale*.58)
  host.position.z=-3.06
  const camera=new T.OrthographicCamera(-5.3,5.3,3,-3,.1,65)
  const eye=new T.Vector3(0,1.18,0)
  camera.position.set(0,eye.y+4,21)
  camera.lookAt(eye)
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  const rect=new T.Vector4()
  let cue,elapsed=0,speakingAt=0,aim=.25,turn=.25,answer=0
  function say(next){
    if(next&&cue?.beat!==next.beat){
      speakingAt=elapsed
      answer=min(5.4,max(1.6,next.line.length*.109))
    }
    cue=next
    if(cue){
      aim=cue.choicePosition===undefined?([.25,-.23,.19][cue.beat]??.1):(cue.choicePosition-.5)*.5
    }
  }
  function animate(t,dt){
    bar(t);lights(t)
    const since=max(0,t-speakingAt)
    const talk=smoothstep(since,0,.17)*(1-smoothstep(since,answer-.3,answer))
    const b=.49*smoothstep(t%14,2.3,3.7)*(1-smoothstep(t%14,6.1,7.7))
    const c=.40*smoothstep(t%14,8,9.5)*(1-smoothstep(t%14,11.8,13.95))
    const f=.14*talk
    const weights=[(1-b-c)*(1-f),b*(1-f),c*(1-f),f]
    for(const h of handles)h.bone.quaternion.copy(h.q)
    clips.forEach((a,i)=>{a.time=(t*.78)%a.getClip().duration;a.setEffectiveWeight(weights[i])})
    mixer.update(0)
    for(const h of handles)h.q.copy(h.bone.quaternion)
    turn=reduced.matches?aim:turn+(aim-turn)*(1-exp(-dt*6))
    for(const glow of glints)glow.material.opacity=.58+.11*talk+.04*sin(t*6.7)
    const nod=sin(min(1,since/.85)*Math.PI)
    host.rotation.y=.62*turn+.036*sin(t*.84)
    bend(left,.4+.04*sin(t*1.6))
    bend(right,.38-.034*sin(t*1.6))
    bend(neck,-.41+.033*nod)
    bend(head,-.7+.091*nod+.023*sin(3*t),.057*sin(t*1.74)+.74*turn)
    bend(jaw,.018*sin(2.3*t)+talk*(.105+.074*sin(t*19)+.037*sin(t*31)))
  }
  return {
    scene,camera,say,
    draw(renderer,dt){
      if(!cue||!cue.viewport.isConnected)return
      const canvas=renderer.domElement
      const bounds=cue.viewport.getBoundingClientRect()
      if(bounds.width<1||bounds.height<1)return
      const pixel=canvas.width/canvas.clientWidth
      const h=Math.round(bounds.height*pixel),w=Math.round(bounds.width*pixel)
      const x=Math.round(bounds.left*pixel),y=canvas.height-Math.round(bounds.bottom*pixel)
      const hh=3.27,hw=hh*w/h
      camera.top=hh;camera.bottom=-hh;camera.left=-hw;camera.right=hw
      camera.updateProjectionMatrix()
      elapsed+=dt
      animate(reduced.matches?0:elapsed,dt)
      const auto=renderer.autoClear,shadow=renderer.shadowMap.needsUpdate
      renderer.getViewport(rect)
      try{
        renderer.autoClear=false
        renderer.setViewport(x,y,w,h)
        renderer.setScissor(x,y,w,h)
        renderer.setScissorTest(true)
        renderer.clearDepth()
        renderer.shadowMap.needsUpdate=true
        renderer.render(scene,camera)
      }finally{
        renderer.autoClear=auto
        renderer.shadowMap.needsUpdate=shadow
        renderer.setScissorTest(false)
        renderer.setViewport(rect)
      }
    },
    dispose(){mixer.stopAllAction();mixer.uncacheRoot(rig)}
  }
}
