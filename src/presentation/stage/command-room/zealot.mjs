// PLACEHOLDER_SC2. Spear of Adun showcase armour; the staff, shield and body
// are skinned to the same StoryMode rig and all use the same planted stance.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'

function gildedArmor(mesh){
  const m=mesh.material.clone()
  m.envMapIntensity=.81
  if(m.transparent){
    m.emissiveIntensity=2.35
    m.opacity=.84
    m.depthWrite=false
    m.blending=T.AdditiveBlending
    return m
  }
  // Never illuminate the armour from the blurred preview of the UV1 mask.
  // Keep the weapon sheets independent of the narrow inlaid light channels.
  m.emissiveIntensity=0
  m.roughness=.72
  if(m.normalMap)m.normalScale.multiplyScalar(1.08)
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        float gild=smoothstep(.005,.09,diffuseColor.r-diffuseColor.b);
        diffuseColor.rgb*=mix(vec3(.80,.85,.93),vec3(1.34,.86,.43),gild);
        metalnessFactor=max(metalnessFactor,gild*.68);
        roughnessFactor*=1.-.19*gild;
      `)
  }
  m.customProgramCacheKey=()=>'sanctum-zealot'
  return m
}

export function zealot(asset,mixers){
  const root=cloneRig(asset.scene)
  const mixer=new T.AnimationMixer(root)
  mixers.push(mixer)
  const idle=mixer.clipAction(T.AnimationClip.findByName(asset.animations,'Stand Work Superior')).play()
  const awaitingMask=new Set()
  function pose(t){
    for(const m of awaitingMask){
      if(m.emissiveMap.image?.width>=512){
        m.emissiveIntensity=2.35
        awaitingMask.delete(m)
      }
    }
    idle.time=t%idle.getClip().duration
    mixer.update(0)
  }
  return {root,pose,coat(mesh){
    const m=gildedArmor(mesh)
    if(!m.transparent&&m.emissiveMap)awaitingMask.add(m)
    return m
  }}
}
