import * as T from 'three'

// Shared read-only battlefield environment uniforms for units and structures.
// Keeps authored units, procedural industrial foundry models, and SC2 assets
// visually coupled to the active rain/snow weather and biome ground colour
// without leaking domain state or breaking team-colour readability.

const BIOME_GROUND_TINT = Object.freeze({
  volcanic: 0x302320,
  desert:   0x7a5634,
  twilight: 0x2c3252,
  glacier:  0x7c90a6,
  jungle:   0x38462c,
  badlands: 0x5c4b39,
  orbital:  0x394250,
  facility: 0x2c3645,
  tree:     0x38462c,
  road:     0x4c545e,
  default:  0x484944,
})

export const BATTLE_WEATHER_UNIFORMS = Object.freeze({
  uBattleWet: {value: 0},
  uBattleSnow: {value: 0},
  uBattleGroundTint: {value: new T.Color(0x484944)},
  uBattleGroundStrength: {value: 0},
})

export function updateBattleWeather(settings, snowCover = 0) {
  const whitebox = !settings || settings.scene === 'whitebox'
  if (whitebox) {
    BATTLE_WEATHER_UNIFORMS.uBattleWet.value = 0
    BATTLE_WEATHER_UNIFORMS.uBattleSnow.value = 0
    BATTLE_WEATHER_UNIFORMS.uBattleGroundStrength.value = 0
    return
  }
  const wet = settings.weather === 'rain' ? Math.max(0, Math.min(1, settings.intensity ?? 0.75)) : 0
  const snow = Math.max(0, Math.min(1, snowCover))
  const tintHex = BIOME_GROUND_TINT[settings.style] ?? BIOME_GROUND_TINT.default
  BATTLE_WEATHER_UNIFORMS.uBattleWet.value = wet
  BATTLE_WEATHER_UNIFORMS.uBattleSnow.value = snow
  BATTLE_WEATHER_UNIFORMS.uBattleGroundTint.value.setHex(tintHex)
  BATTLE_WEATHER_UNIFORMS.uBattleGroundStrength.value = 1
}

const WEATHER_HASH_GLSL = `
uniform float uBattleWet;
uniform float uBattleSnow;
uniform vec3 uBattleGroundTint;
uniform float uBattleGroundStrength;
varying vec3 vBwWorldPos;
varying float vBwLocalY;
float bwHash21(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float bwNoise21(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(
    mix(bwHash21(i),bwHash21(i+vec2(1.,0.)),f.x),
    mix(bwHash21(i+vec2(0.,1.)),bwHash21(i+vec2(1.,1.)),f.x),
    f.y
  );
}
`

/**
 * Chains battlefield rain-wetness, top-surface snow dusting, and optional
 * near-ground biome dust onto any MeshStandardMaterial / MeshPhysicalMaterial.
 */
export function attachBattleWeatherCoat(
  material,
  {structure = false, snowWeight = structure ? 0.72 : 0.24, wetWeight = 1.0, groundDust = structure ? 0.42 : 0.0} = {},
) {
  if (!material || !material.isMeshStandardMaterial || material.userData?.__battleWeatherAttached) return material
  material.userData = {...material.userData, __battleWeatherAttached: true}
  const prevCompile = material.onBeforeCompile
  const hasCustomKey = typeof material.customProgramCacheKey === 'function'
    && material.customProgramCacheKey !== T.Material.prototype.customProgramCacheKey
  const prevKey = hasCustomKey
    ? material.customProgramCacheKey.bind(material)
    : () => (prevCompile ? prevCompile.toString() : '')
  const tag = `bw1-${structure ? 's' : 'u'}-${Math.round(snowWeight * 100)}-${Math.round(wetWeight * 100)}-${Math.round(groundDust * 100)}`

  material.customProgramCacheKey = () => `${prevKey()}|${tag}`
  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer)
    Object.assign(shader.uniforms, BATTLE_WEATHER_UNIFORMS)

    shader.vertexShader =
      'varying vec3 vBwWorldPos;\nvarying float vBwLocalY;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 bwWp = modelMatrix * vec4(transformed, 1.0);
        float bwLocalY = transformed.y * length(modelMatrix[1].xyz);
        #ifdef USE_INSTANCING
          bwWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          bwLocalY = transformed.y * length((modelMatrix * instanceMatrix)[1].xyz);
        #endif
        vBwWorldPos = bwWp.xyz;
        vBwLocalY = bwLocalY;
        #include <project_vertex>`,
      )

    const dustSnippet = groundDust > 0.001
      ? `if (uBattleGroundStrength > 0.01) {
          float bwBaseBand = 1.0 - smoothstep(0.4, 8.5, max(0.0, vBwLocalY));
          float bwDustPatch = 0.55 + 0.45 * bwNoise21(vBwWorldPos.xz * 0.14);
          float bwDust = bwBaseBand * bwDustPatch * ${(groundDust).toFixed(3)} * uBattleGroundStrength * (1.0 - bwHot);
          diffuseColor.rgb = mix(diffuseColor.rgb, uBattleGroundTint, bwDust);
          roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.84), bwDust * 0.75);
        }`
      : ''

    const coatSnippet = `
      {
        vec3 bwWorldN = normalize(inverseTransformDirection(normal, viewMatrix));
        float bwEmisLum = dot(totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722));
        float bwHot = smoothstep(0.22, 0.68, bwEmisLum);
        ${dustSnippet}
        if (uBattleWet > 0.001) {
          float bwPatch = 0.58 + 0.42 * bwNoise21(vBwWorldPos.xz * 0.085 + vec2(3.7, -5.1));
          float bwUp = smoothstep(-0.18, 0.72, bwWorldN.y);
          float bwWet = uBattleWet * ${(wetWeight).toFixed(3)} * bwPatch * (0.28 + 0.72 * bwUp) * (1.0 - bwHot);
          diffuseColor.rgb *= 1.0 - 0.15 * bwWet;
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.21), bwWet * 0.72);
        }
        if (uBattleSnow > 0.001) {
          float bwDrift = 0.55 * bwNoise21(vBwWorldPos.xz * 0.058 + vec2(11.3, 2.7))
                        + 0.45 * bwNoise21(vBwWorldPos.xz * 0.19 - vec2(4.2, 8.9));
          float bwTop = smoothstep(${structure ? '0.46' : '0.62'}, 0.90, bwWorldN.y + (bwDrift - 0.5) * 0.28);
          float bwFrost = clamp(uBattleSnow * ${(snowWeight).toFixed(3)} * bwTop * (0.55 + 0.65 * bwDrift), 0.0, ${structure ? '0.84' : '0.42'}) * (1.0 - bwHot);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.78, 0.87), bwFrost);
          roughnessFactor = mix(roughnessFactor, 0.87, bwFrost);
          metalnessFactor *= 1.0 - bwFrost * 0.88;
        }
      }
    `

    shader.fragmentShader =
      WEATHER_HASH_GLSL +
      shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `${coatSnippet}\n#include <lights_physical_fragment>`,
      )
  }
  return material
}
