// PLACEHOLDER_SC2. Only the two portraits baked by closeups.py carry this
// channel layout. Do not infer it from the race of an arbitrary HUD model.
import * as T from 'three'
import {BattlefieldIBL} from '../stage/ibl.mjs'

const teams = [
  new T.Color().setRGB(.015, .082, .52),
  new T.Color().setRGB(.76, .036, .016),
  new T.Color(0x4fd4ff),
]

// ORM alpha is a portrait-local mask. Keep the diffuse, eyes and soft
// tissue outside this area independent of the observing player's colour.
const dye = /* glsl */`
  vec4 surface = texture2D(roughnessMap, vRoughnessMapUv);
  float paint = clamp((1. - surface.a)*2., 0., 1.);
  float tone = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
  vec3 teamPaint = mix(vec3(.052,.056,.062), radioDye, dyeSaturation);
  teamPaint *= .045 + 1.10*pow(clamp(tone*(.68+.92*paint),.0,1.),.82);
  diffuseColor.rgb = mix(diffuseColor.rgb, teamPaint, paint);
  metalnessFactor = mix(metalnessFactor, teamMetal, paint);
  roughnessFactor = mix(roughnessFactor, clamp(.9*roughnessFactor,.28,.44), paint);
`

// The overhead field bake lifts the darkest tones to keep small bodies
// legible. Recover the portrait's midtones under the dedicated fill lights.
const dermis = /* glsl */`
  vec2 st = vMapUv;
  float tooth = step(.289,st.x)*step(st.x,.372)*step(.025,st.y)*step(st.y,.090);
  diffuseColor.rgb *= mix(vec3(.49,.40,.35),vec3(.87,.86,.82),tooth);
  roughnessFactor = mix(roughnessFactor,.47,tooth);
`

const armour = /* glsl */`
  float plating = smoothstep(.12,.74,metalnessFactor);
  diffuseColor.rgb *= mix(vec3(.36,.38,.48),vec3(.99,.89,.68),plating);
  metalnessFactor = mix(.02,metalnessFactor,plating);
`

// At 192x240 a single fragment can contain an entire polished bevel.
// Account for its normal variance before evaluating either specular lobe.
const filterHighlights = /* glsl */`
  vec3 ndx = dFdx(normal), ndy = dFdy(normal);
  float variance = min(.068, .13*(dot(ndx,ndx)+dot(ndy,ndy)));
  roughnessFactor = min(1.,sqrt(roughnessFactor*roughnessFactor+variance));
`

// The wetness signal is distinct from the gloss colour in RGB. Keep a
// broad reflection on the shell and a sharper, second lobe over soft tissue.
const wetFilm = /* glsl */`
  float wet = texture2D(specularColorMap, vSpecularColorMapUv).a;
  float tissue = smoothstep(.52,.92,wet);
  float fluid = .5+.5*sin(2.5*radioTime+vMapUv.y*23.+vMapUv.x*13.);
  material.clearcoat = mix(.05,.94,smoothstep(.12,.84,wet))*(1.-.93*tooth);
  material.clearcoatF0 = mix(vec3(.038),vec3(.044,.040,.054),wet);
  float roughFilm = mix(.21,.115,smoothstep(.46,.94,wet));
  material.clearcoatRoughness = clamp(mix(.44,roughFilm,smoothstep(.14,.72,wet))
    +.65*geometryRoughness-.036*(fluid-.5)+1.85*variance,.10,.56);
`

const transmission = /* glsl */`
  #if NUM_DIR_LIGHTS > 0
    float ndl = dot(geometryNormal,directionalLights[0].direction);
    float wrap = max((ndl+.52)/1.52-max(ndl,0.),0.)*smoothstep(-.52,-.02,ndl);
    float grazing = pow(1.-clamp(dot(geometryViewDir,geometryNormal),0.,1.),2.8);
    vec3 back = normalize(directionalLights[0].direction + geometryNormal*.42);
    float through = pow(max(0.,dot(geometryViewDir,-back)),3.6);
    vec3 warm = vec3(.46,.145,.125)*tissue*(.955+.09*fluid);
    reflectedLight.directDiffuse += warm*directionalLights[0].color*wrap*.082;
    reflectedLight.indirectDiffuse += warm*(.13*through+.12*grazing);
  #endif
`

function surfaceMaterial(m, organic, uniforms) {
  // GLTFLoader sets up MeshPhysicalMaterial from KHR_materials_specular.
  m.ior = organic ? 1.46 : 1.5
  m.aoMapIntensity = .85
  m.specularIntensity = Math.min(m.specularIntensity, organic ? 1.15 : 1.08)
  m.envMapIntensity = organic ? .86 : 1.08
  const normal = organic ? 1.28 : 1.08
  m.normalScale.set(normal, Math.sign(m.normalScale.y)*normal)
  for (const tex of [m.map,m.roughnessMap,m.normalMap,m.emissiveMap,m.specularColorMap]) {
    if (tex) tex.anisotropy = 4
  }
  if (organic) {
    m.clearcoat = .92
    m.clearcoatRoughness = .10
    m.clearcoatNormalMap = m.normalMap
    m.clearcoatNormalScale.copy(m.normalScale).multiplyScalar(.76)
  } else {
    m.emissiveIntensity = 1.35
  }
  m.customProgramCacheKey = () => organic ? 'radio-chitin-v1' : 'radio-alloy-v1'
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms)
    const declarations = `
      uniform vec3 radioDye;
      uniform float radioTime;
      const float dyeSaturation = ${organic ? '.84' : '.78'};
      const float teamMetal = ${organic ? '.01' : '.26'};
    `
    let frag = declarations + shader.fragmentShader
    const after = (chunk, code) => {
      const tag = '#include <' + chunk + '>'
      frag = frag.replace(tag,tag+'\n'+code)
    }
    after('metalnessmap_fragment',(organic ? dermis : armour)+dye)
    after('normal_fragment_maps',filterHighlights)
    if (organic) {
      after('lights_physical_fragment',wetFilm)
      after('lights_fragment_end',transmission)
    } else {
      after('emissivemap_fragment',`
        float inlay = max(totalEmissiveRadiance.g,totalEmissiveRadiance.b);
        totalEmissiveRadiance = mix(totalEmissiveRadiance,
          mix(radioDye,vec3(1.),.12)*inlay*1.8, paint);
      `)
    }
    // Limit only highlights prone to clipping under the existing membrane
    // and projection. Preserve the RGB ratios and the full shadow range.
    after('opaque_fragment',`
      float crest = max(max(gl_FragColor.r,gl_FragColor.g),gl_FragColor.b);
      float excess = max(0.,crest-.66);
      gl_FragColor.rgb *= (crest-excess+excess/(1.+1.35*excess))/max(.00001,crest);
    `)
    shader.fragmentShader = frag
  }
}

export function portraitSurface(scene, root, key, mainLight, sharedIBL) {
  if (key !== 'hydraliskportrait' && key !== 'zealotportrait') return
  const organic = key === 'hydraliskportrait'
  const uniforms = {radioDye: {value: new T.Color()}, radioTime: {value: 0}}
  const materials = new Set()
  root.traverse(node => {
    if (!node.isMesh) return
    const m = node.material
    if (organic && m.name === 'Eyes') {
      m.color.setHex(0xffb055)
      m.emissive.setHex(0xff740c)
      m.emissiveIntensity = 1.8
      m.roughness = .21
    }
    if (!m.userData.radioSurface) return
    if (!materials.has(m)) {
      surfaceMaterial(m,organic,uniforms)
      materials.add(m)
    }
    node.castShadow = node.receiveShadow = true
  })
  if (!materials.size) return
  const span = organic ? 1.55 : 1.12
  mainLight.castShadow = true
  const shadow = mainLight.shadow
  Object.assign(shadow.camera, {left:-span,right:span,bottom:-span,top:span,near:1,far:10})
  shadow.camera.updateProjectionMatrix()
  shadow.mapSize.set(512,512)
  shadow.bias = -.00015
  shadow.normalBias = span*.002
  // Same HDR prefiltering and reflection model as the battlefield, with a
  // fixed studio environment. The HUD never observes biome or weather.
  const ibl = sharedIBL ?? new BattlefieldIBL()
  scene.environmentIntensity = organic ? .86 : 1.08
  return {
    draw(renderer,camera,time,team) {
      scene.environment = ibl.texture ?? ibl.update(renderer,{style:'facility',weather:'clear'})
      uniforms.radioDye.value.copy(teams[team] ?? teams[2])
      uniforms.radioTime.value = time
      const previous = renderer.shadowMap.enabled, type = renderer.shadowMap.type
      try {
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = T.PCFSoftShadowMap
        renderer.render(scene,camera)
      } finally {
        renderer.shadowMap.enabled = previous
        renderer.shadowMap.type = type
      }
    },
    dispose() {
      shadow.dispose()
      scene.environment = null
      if (!sharedIBL) ibl.dispose()
    },
  }
}
