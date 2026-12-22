// PLACEHOLDER_SC2. Only the command-room rig has this topology and UV layout.
import * as T from 'three'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'
import occlusion from '../../../../assets/placeholder-sc2/lobby/firebat-ao.bin'
import parts from '../../../../assets/placeholder-sc2/lobby/firebat-parts.json'

// The two original armour sheets carry the paint, exposed edges and lamp masks.
// Evaluate the calibrated material on their UVs so detail follows the skeleton.
const surface = `
  vec3 base = diffuseColor.rgb;
  float value = dot(base,vec3(.26,.63,.11));
  float oldSpec = clamp((.82-roughnessFactor)*1.93,0.,1.);
  vec3 grain = texture2D(microPits,vMapUv*3.2).rgb;
  vec3 fine = texture2D(microPits,vMapUv*9.57).rgb;
  float pits = grain.b-.50+.5*(fine.g-.5);
  float rub = smoothstep(.678,.84,grain.b)*smoothstep(.15,.55,oldSpec);
  float paint = smoothstep(.01,.084,base.r-base.b);
  float safety = smoothstep(.12,.31,base.g)*smoothstep(.22,.47,base.r)*smoothstep(.09,.18,base.g-base.b);
  float rubber = 1.-smoothstep(.002,.043,value);
  vec3 burnt = mix(base*vec3(1.18,.79,.72),base*vec3(1.58,.58,.43),paint);
  vec3 parker = mix(base*vec3(.81,1.02,1.32),sqrt(base)*vec3(.58,.64,.73),.4);
  vec3 shell = mix(parker,burnt,paint)*(1.08+.38*oldSpec-.52*pits)*(1.-.33*rubber);
  diffuseColor.rgb = mix(shell,vec3(.54,.57,.60),rub*.62);
  metalnessFactor = mix(mix(.76,.11,paint),.06,rubber);
  metalnessFactor = mix(metalnessFactor,.88,rub);
  roughnessFactor = clamp(.49-.15*oldSpec+.13*rubber+.35*pits-.15*rub+.03*paint,.22,.8);
  totalEmissiveRadiance += vec3(1.,.27,.033)*safety*2.25;
`

function enamel(base,{envMap,grain}){
  const m=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,base)
  m.defines={STANDARD:'',PHYSICAL:''}
  m.envMap=envMap
  m.envMapIntensity=.68
  m.clearcoat=.135
  m.clearcoatRoughness=.34
  m.ior=1.48
  m.emissiveIntensity=.52
  m.normalScale.setScalar(1.08)
  m.customProgramCacheKey=()=>'command-room-firebat'
  m.onBeforeCompile=shader=>{
    shader.uniforms.microPits={value:grain}
    shader.vertexShader='attribute float bayVisibility; varying float vVisibility;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvVisibility=bayVisibility;')
    shader.fragmentShader='uniform sampler2D microPits; varying float vVisibility;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+surface)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec2 micro=(grain.rg-.5)*.73+(fine.rg-.5);
          normal=normalize(normal+tbn*vec3(micro*.085,0.));
        #endif
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        float ambient=mix(.22,1.,smoothstep(.04,.94,vVisibility));
        reflectedLight.indirectDiffuse*=ambient;
        reflectedLight.indirectSpecular*=ambient;
        reflectedLight.directDiffuse*=mix(.68,1.,ambient);
        reflectedLight.directSpecular*=mix(.52,1.,ambient);
      `)
  }
  return m
}

export function firebat(asset,mixers,finish){
  const root=cloneRig(asset.scene)
  const mixer=new T.AnimationMixer(root)
  mixers.push(mixer)
  const action=name=>mixer.clipAction(T.AnimationClip.findByName(asset.animations,name)).play()
  const idle=action('Stand'),alt=action('Stand_01')
  const materials=new Map()
  function coat(mesh){
    const base=mesh.material
    const count=mesh.geometry.attributes.position.count
    const part=parts.find(([name,,n])=>name===base.name&&n===count)
    if(!part||part[1]+count>occlusion.length)throw Error('火蝠模型与整备舱遮蔽数据不匹配')
    const ao=occlusion.subarray(part[1],part[1]+count)
    mesh.geometry.setAttribute('bayVisibility',new T.BufferAttribute(ao,1,true))
    if(!materials.has(base))materials.set(base,enamel(base,finish))
    return materials.get(base)
  }
  function pose(t){
    const f=.5-.5*Math.cos(t*Math.PI/8)
    idle.time=t%idle.getClip().duration
    alt.time=t%alt.getClip().duration
    idle.setEffectiveWeight(1-f)
    alt.setEffectiveWeight(f)
    mixer.update(0)
  }
  return {root,pose,coat}
}
