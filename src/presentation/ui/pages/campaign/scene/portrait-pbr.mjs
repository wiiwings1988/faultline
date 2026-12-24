// PLACEHOLDER_SC2. The portrait meshes keep their own UV0, facial rig and
// close-up maps. The lobby and portraits share the same linear CubeUV format.
import * as T from 'three'
import {membraneShader} from './hydra-skin.mjs'
import {linearMap,probe,sheet,unpack} from '../../../../models/portrait-optics.mjs'
import ao from '../../../../../../assets/placeholder-sc2/campaign-light/portrait-ao.bin'
import parts from '../../../../../../assets/placeholder-sc2/campaign-light/portrait-parts.json'

let decoded
export function portraitSources(loader){
  decoded??=loader.loadModule('presentation/sc2/packs/portrait-optics.js').then(({default:maps})=>
    Promise.all([unpack(maps.marine,128),unpack(maps.hydra,256),unpack(maps.templar,128),sheet(maps.enamel),sheet(maps.film)])
  ).catch(e=>{decoded=undefined;throw e})
  return decoded
}

export function portraitOptics(sources){
  const sky=sources.slice(0,3).map(probe)
  const grain=linearMap(sources[3]),film=linearMap(sources[4])
  return {sky,grain,film,dispose(){
    film.dispose()
    grain.dispose()
    for(const env of sky)env.dispose()
  }}
}

// Use the hangar's tone curve and split tone in the material pass. Keep alpha
// for the moving sky behind the rig, with no second full-screen compositor.
const grade=`
  vec3 filmInput=max(gl_FragColor.rgb,vec3(0.))*.96;
  gl_FragColor.rgb=(filmInput*(2.51*filmInput+.03))/(filmInput*(2.43*filmInput+.59)+.14);
  #include <colorspace_fragment>
  vec3 film=max((gl_FragColor.rgb-.193)*1.085+.193,vec3(0.));
  float lum=dot(film,vec3(.238,.654,.108));
  film=mix(vec3(lum),film,1.04);
  film*=mix(vec3(.93,.984,1.055),vec3(1.),smoothstep(.09,.56,lum));
  film*=mix(vec3(1.),vec3(1.03,1.006,.977),smoothstep(.49,.9,lum));
  gl_FragColor.rgb=film+vec3(.011,.018,.023);
`

// Packed linear channels: R = occlusion, G = original specular, B = reflection.
// The preview's diffuse-brightness estimate is never applied to the skin.
const armor=`
  float paint=smoothstep(.011,.081,base.b-max(base.r,base.g));
  float dark=1.-smoothstep(.006,.058,value);
  float spec=smoothstep(.018,.47,mask.g);
  vec3 cobalt=base*vec3(.56,1.08,1.86);
  vec3 metal=mix(base*1.34,sqrt(base)*vec3(.65,.70,.76),.44);
  vec3 enamel=mix(metal,cobalt,paint);
  float chip=smoothstep(.67,.86,grain.b)*spec;
  diffuseColor.rgb=mix(enamel,vec3(.51,.54,.56),chip*.62)*(1.-.38*dark);
  diffuseColor.rgb*=(.62+.38*mask.r)*(1.-.39*pits);
  metalnessFactor=mix(mix(.76,.09,paint),.045,dark);
  metalnessFactor=mix(metalnessFactor,.91,chip);
  roughnessFactor=clamp(.56-.255*spec+.116*dark+.30*pits-.10*chip,.205,.78);
`
const face=`
  float spec=smoothstep(.016,.19,mask.g);
  float skin=smoothstep(.015,.08,base.r-base.b);
  diffuseColor.rgb=base*vec3(1.36,1.44,1.50)*(.77+.23*mask.r);
  metalnessFactor=0.;
  roughnessFactor=clamp(.65-.215*spec+.064*pits,.39,.73);
`
const gold=`
  float gild=smoothstep(.013,.13,base.r-base.b);
  float enamel=smoothstep(.022,.18,base.b-base.r);
  float reflective=smoothstep(.016,.21,mask.b);
  float polish=smoothstep(.03,.56,mask.g);
  vec3 alloy=mix(base*vec3(1.20,.82,.48),vec3(.85,.44,.14),.45*reflective);
  diffuseColor.rgb=mix(base*vec3(.95,1.01,1.14),alloy,gild);
  diffuseColor.rgb*=1.-.13*pits;
  metalnessFactor=mix(.035+.18*reflective,.71+.2*reflective,gild);
  roughnessFactor=clamp(mix(.6,.45,gild)-.13*polish-.1*reflective+.13*pits,.215,.72);
`

const surfaces={
  MarineMain_mat:{code:armor,coat:.19,gloss:.28,normal:1.08,detail:.13,env:.77},
  MarineMain_matff:{code:face,coat:0,normal:.55,detail:.028,env:.54},
  Marine_eye_mat:{coat:.72,gloss:.105,normal:.18,env:1.1},
  BodyTeeth:{membrane:true,coat:.8,gloss:.16,normal:1.28,env:.76},
  Eyes:{coat:.29,gloss:.13,env:.32},
  '12 - Default':{code:gold,coat:.31,gloss:.215,normal:1.04,detail:.059,env:.59},
}

function shade(m,s,grain,tongue){
  m.customProgramCacheKey=()=>'portrait-02-'+m.name
  m.onBeforeCompile=shader=>{
    // The eyes have their own maps and no packed material parameters.
    let frag=shader.fragmentShader.replace('#include <tonemapping_fragment>','')
      .replace('#include <colorspace_fragment>',grade)
    if(!s.code&&!s.membrane){shader.fragmentShader=frag;return}
    shader.vertexShader='attribute float portraitAO; varying float visibility;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvisibility=portraitAO;')
    frag='varying float visibility;\n'+frag
    if(s.membrane){
      shader.uniforms.tongue={value:tongue?1:0}
      shader.fragmentShader=membraneShader('uniform float tongue;\n'+frag)
      return
    }
    shader.uniforms.microPits={value:grain}
    frag='uniform sampler2D microPits;\n'+frag
    frag=frag.replace('#include <roughnessmap_fragment>',`
      vec3 mask=texture2D(roughnessMap,vRoughnessMapUv).rgb;
      vec3 base=diffuseColor.rgb;
      float value=dot(base,vec3(.26,.63,.11));
      vec3 grain=texture2D(microPits,vMapUv*3.2).rgb;
      vec3 fine=texture2D(microPits,vMapUv*9.57).rgb;
      float pits=grain.b-.5+.5*(fine.g-.5);
      float roughnessFactor=roughness;
      float metalnessFactor=metalness;
      ${s.code}
    `).replace('#include <metalnessmap_fragment>','')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec2 micro=(grain.rg-.5)*.73+(fine.rg-.5);
          normal=normalize(normal+tbn*vec3(micro*${s.detail},0.));
        #endif
      `)
    if(s.code===gold){
      const coat=`
        material.clearcoat=.05+.28*gild+.47*enamel;
        material.clearcoatRoughness=.31-.10*gild-.15*enamel;
      `
      frag=frag.replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n'+coat)
    }
    let scattering=''
    if(s.code===face)scattering=`
      float wrap=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      reflectedLight.indirectDiffuse+=base*vec3(.22,.066,.04)*skin*(.45+wrap);
    `
    shader.fragmentShader=frag.replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      ${scattering}
      float ambient=mix(${s.code===face?'.48':'.25'},1.,smoothstep(.025,.94,visibility));
      reflectedLight.indirectDiffuse*=ambient;
      reflectedLight.indirectSpecular*=ambient;
      reflectedLight.directDiffuse*=mix(.72,1.,ambient);
      reflectedLight.directSpecular*=mix(.49,1.,ambient);
    `)
  }
}

export function portraitSurface(node,id,detailMap){
  const original=node.material
  const s=surfaces[original.name]
  if(!s){node.visible=false;return}
  const count=node.geometry.attributes.position.count
  const part=parts[id].find(([name,,n])=>name===original.name&&n===count)
  if(!part||part[1]+count>ao.length)throw Error('战役肖像遮蔽数据不匹配 '+id)
  const eye=!s.code&&!s.membrane
  node.frustumCulled=false
  node.castShadow=node.receiveShadow=!eye
  const m=node.material=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,original)
  m.defines={STANDARD:'',PHYSICAL:''}
  m.envMapIntensity=s.env
  m.clearcoat=s.coat
  m.clearcoatRoughness=s.gloss??0
  m.ior=s.code===face?1.39:1.46
  m.emissiveIntensity=id==='templar'?1.75:.8
  // GLTFLoader reverses Y for derivative tangents. Keep that handedness in
  // both layers so the glint and the diffuse light agree on the same fold.
  if(m.normalMap)m.normalScale.multiplyScalar(s.normal)
  if(s.membrane){
    m.clearcoatNormalMap=detailMap
    m.metalness=0
    m.metalnessMap=null
    m.ior=1.38
    m.specularIntensity=.48
  }else if(s.code===gold){
    m.clearcoatNormalMap=m.normalMap
    m.clearcoatNormalScale.copy(original.normalScale).multiplyScalar(.39)
  }
  if(eye){
    m.metalness=0
    m.roughness=.41
    if(id==='hydra'){
      m.color.setHex(0xffa541)
      m.emissive.setHex(0xff7014)
    }
  }else{
    node.geometry.setAttribute('portraitAO',new T.BufferAttribute(Float32Array.from(ao.subarray(part[1],part[1]+count),v=>v/255),1))
  }
  for(const tex of [m.map,m.normalMap,m.roughnessMap,m.emissiveMap])if(tex)tex.anisotropy=4
  shade(m,s,detailMap,s.membrane&&count===74)
}
