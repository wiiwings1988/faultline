// PLACEHOLDER_SC2. Adapt only the local StoryMode T1B body. Its fourth UV
// channel is not carried in the general two-channel GLB. Appendages use UV0.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import packed from '../../../../assets/placeholder-sc2/lobby/hydralisk-uv3.bin'

const {smoothstep}=T.MathUtils
const coords=new DataView(packed.buffer,packed.byteOffset,packed.byteLength)
const uv3=new Float32Array(packed.byteLength/2)
for(let i=0;i<uv3.length;i++)uv3[i]=coords.getInt16(i*2,true)/2048

function skin(mesh,finish){
  const base=mesh.material
  if(base.name==='SMX1_HydraliskEye'){
    const eyes=base.clone()
    eyes.emissive.setHex(0xffb835)
    eyes.emissiveIntensity=2.1
    return eyes
  }
  const body=base.name==='SMX1_HydraliskBody'
  if(body){
    if(mesh.geometry.attributes.position.count*2!==uv3.length)throw Error('刺蛇身体与第四组贴图坐标不匹配')
    // The GLTF is private to this lobby visit and released with the room.
    mesh.geometry.setAttribute('uv',new T.BufferAttribute(uv3,2))
  }
  const m=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,base)
  m.defines={STANDARD:'',PHYSICAL:''}
  m.aoMap=body?finish.bodyAO:finish.partsAO
  m.aoMapIntensity=.83
  m.emissiveIntensity=.53
  m.envMapIntensity=.76
  m.metalness=0
  m.clearcoat=.8
  m.clearcoatRoughness=.16
  m.clearcoatNormalMap=m.normalMap
  m.clearcoatNormalScale.setScalar(.42)
  m.normalScale.setScalar(.88)
  m.ior=1.4
  m.customProgramCacheKey=()=>'hive-membrane'
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        vec3 pigment=diffuseColor.rgb;
        float bone=smoothstep(.045,.31,pigment.g)*smoothstep(.01,.09,pigment.r-pigment.b);
        float soft=smoothstep(.15,.86,1.-pigment.g/max(.012,pigment.r))*(1.-bone);
        float damp=clamp(.28+soft*.64-.20*bone,.08,.94);
        float cavity=texture2D(aoMap,vAoMapUv).r;
        float spec=clamp((.84-roughnessFactor)*1.85,0.,1.);
        vec3 tissue=vec3(.94,.57,.42)*pigment;
        vec3 shell=pigment*vec3(.59,.52,.64);
        diffuseColor.rgb=mix(mix(shell,tissue,soft),pigment*vec3(.89,.77,.61),bone);
        diffuseColor.rgb*=.42+.58*cavity;
        roughnessFactor=clamp(.54-.225*damp-.14*spec+.08*(1.-cavity),.18,.57);
        metalnessFactor=0.;
      `)
      .replace('#include <lights_physical_fragment>',`
        #include <lights_physical_fragment>
        material.clearcoat=mix(.12,.81,damp);
        material.clearcoatRoughness=clamp(.35-.17*damp-.055*spec,.135,.36);
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        // Transmitted warm light is strongest along the thin, backlit membrane.
        float scatter=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        reflectedLight.indirectDiffuse+=vec3(.28,.025,.009)*soft*cavity*scatter;
      `)
  }
  return m
}

export function hydralisk(asset,mixers,finish){
  const root=cloneRig(asset.scene),mixer=new T.AnimationMixer(root)
  mixers.push(mixer)
  const run=['Stand','Stand 01','Stand 02','Stand Work'].map(name=>
    mixer.clipAction(T.AnimationClip.findByName(asset.animations,name)).play())
  const head=root.getObjectByName('Head'),jaw=root.getObjectByName('Jaw')
  const handles=[head,jaw].filter(Boolean).map(bone=>({bone,previous:bone.quaternion.clone()}))
  function pose(t,attention,attack){
    const u=(t+1.3)%13.4
    const b=.68*smoothstep(u,2.2,3.3)*(1-smoothstep(u,6.4,7.6))
    const c=.48*smoothstep(u,8.3,9.1)*(1-smoothstep(u,11.9,13.4))
    const f=attack*.59,weights=[(1-b-c)*(1-f),b*(1-f),c*(1-f),f]
    for(const {bone,previous} of handles)bone.quaternion.copy(previous)
    run.forEach((action,i)=>{
      action.time=t%action.getClip().duration
      action.setEffectiveWeight(weights[i])
    })
    mixer.update(0)
    for(const {bone,previous} of handles)previous.copy(bone.quaternion)
    if(head)head.rotateY(.054*attention+.025*Math.sin(t*1.63))
    if(jaw)jaw.rotateX(.046*Math.sin(t*2.3)+.155*attack)
  }
  return {root,pose,coat:mesh=>skin(mesh,finish)}
}
