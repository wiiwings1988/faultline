// PLACEHOLDER_WC3. Keep a separate wolf mixer in the command room.
// No units are spawned on the simulation side.
import * as T from 'three'
import {attribute,vec3} from 'three/tsl'
import {ensureNodeMaterial,getBaseEmissive} from '../../models/tsl-node-material.mjs'

// Put the glint on the front of each actual eye. The lids, muzzle and
// stray fur can still occlude it when the wolf looks aside.
function amberEyes(mesh){
  const {skeleton,geometry}=mesh
  const {position,skinWeight,skinIndex}=geometry.attributes
  const eyes=new Set(skeleton.bones.flatMap((b,i)=>/^mount_[LR]_eye_bind_jnt$/.test(b.name)?[i]:[]))
  const iris=new Float32Array(position.count),p=new T.Vector3()
  for(let i=0;i<position.count;i++){
    for(let j=0;j<4;j++){
      const index=skinIndex.getComponent(i,j)
      if(!eyes.has(index)||skinWeight.getComponent(i,j)<.88)continue
      p.fromBufferAttribute(position,i).applyMatrix4(skeleton.boneInverses[index]).normalize()
      iris[i]=T.MathUtils.smoothstep(p.z,.67,.97)
    }
  }
  geometry.setAttribute('wolfIris',new T.BufferAttribute(iris,1))
  const source=mesh.material
  const m=mesh.material=ensureNodeMaterial(source)
  m.emissiveNode=getBaseEmissive(m).add(vec3(.83,.31,.046).mul(attribute('wolfIris','float')))
  if(m!==source)source.dispose()
}

export function watchWolf(scene,gltf,resources){
  const root=gltf.scene
  const mixer=new T.AnimationMixer(root)
  const idle=gltf.animations.find(a=>a.name==='Stand 1')
  mixer.clipAction(idle).play()
  resources.mixers.push(mixer)
  root.traverse(n=>{
    if(!n.isMesh)return
    n.visible=n.name.includes('main_geo')
    n.frustumCulled=false
    n.castShadow=n.receiveShadow=n.visible
    n.material.color.setHex(0xc1c8dd)
    n.material.roughness=.94
    if(n.material.map)n.material.map.anisotropy=4
    if(n.name.includes('main_geo_0'))amberEyes(n)
  })
  // Run the spine diagonally from behind the chief toward his axe arm.
  // Turn back at the neck so the open jaws face the viewer. The feet
  // stay under the original idle, even at full extension.
  root.scale.setScalar(.72)
  root.position.set(-2.16,-.12,-32.7)
  root.rotation.y=-.57
  scene.add(root)
  const bone=id=>root.getObjectByName('mount_'+id+'_bind_jnt')
  const neck=bone('neck'),head=bone('hd_anim'),jaw=bone('jaw')
  const brows=[bone('L_inr_eyebrow'),bone('R_inr_eyebrow')]
  const ears=[bone('L_ear'),bone('R_ear')]
  const lips=['M_upr_lip','L_upr_lip_02','R_upr_lip_02'].map(bone)
  // The lip and tongue drivers are siblings of the jaw. Rotate their
  // animated translations about its hinge to follow the lower teeth.
  const lower=['M_lwr_lip','L_lwr_lip_02','R_lwr_lip_02','L_lwr_lip_01',
    'R_lwr_lip_01','tongue_01','tongue_02'].map(bone)
  const targets=[neck,head,jaw,...ears,...brows,...lips,...lower]
  const saved=targets.map(n=>({p:n.position.clone(),q:n.quaternion.clone()}))
  const hinge=new T.Quaternion(),axis=new T.Vector3(1,0,0)
  const {sin,cos,pow}=Math
  const {smoothstep}=T.MathUtils
  return t=>{
    // Some channels are constant and are not reset by AnimationMixer.
    targets.forEach((node,i)=>{
      node.position.copy(saved[i].p)
      node.quaternion.copy(saved[i].q)
    })
    mixer.setTime(.58*t+.039*sin(1.7*t))
    targets.forEach((node,i)=>{
      saved[i].p.copy(node.position)
      saved[i].q.copy(node.quaternion)
    })
    // Draw breath, thrust forward, then lift the muzzle as the jaw
    // opens. Let the chin close first and the neck settle afterwards.
    const phase=(t+1.68+.23*sin(.72*t))%6.8
    const draw=smoothstep(phase,.08,.74)*(1-smoothstep(phase,.75,1.17))
    const reach=smoothstep(phase,.73,1.24)*(1-smoothstep(phase,3.36,5.44))
    const roar=smoothstep(phase,.91,1.49)*(1-smoothstep(phase,3.04,4.73))
    const tremor=roar*(.63*sin(21*t)+.37*sin(32.4*t))
    neck.position.z+=.64+1.82*reach-.48*draw
    neck.position.y+=.38*reach-.86*draw
    neck.rotateY(.17-.04*reach)
    neck.rotateX(-.038-.069*roar+.09*draw)
    head.rotateY(.351+.058*sin(1.42*t)+.033*reach)
    head.rotateX(-.213-.126*roar+.012*tremor)
    head.rotateZ(-.038+.04*sin(1.9*t))
    ears[0].rotateZ(-.14-.23*reach)
    ears[1].rotateZ(.12+.22*reach+.13*pow(.5+.5*sin(3.17*t),16))
    for(const brow of brows)brow.position.y-=.25+.14*reach
    for(const lip of lips)lip.position.y+=.58+.38*roar
    // The wide-open key in osw2 Stand 2 has a .82 radian jaw angle.
    // Hold a smaller gape between calls, including through the inhale.
    const opening=.512+.266*roar-.062*draw+.019*tremor+.013*sin(3.71*t)
    hinge.setFromAxisAngle(axis,opening-jaw.rotation.x)
    jaw.quaternion.premultiply(hinge)
    for(const node of lower){
      node.position.sub(jaw.position).applyQuaternion(hinge).add(jaw.position)
      node.quaternion.premultiply(hinge)
    }
  }
}
