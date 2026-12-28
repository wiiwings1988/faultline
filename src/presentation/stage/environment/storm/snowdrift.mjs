import {
  Fn,
  If,
  abs,
  attribute,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  select,
  sign,
  smoothstep,
  sqrt,
  textureSize,
  vec2,
  vec3,
} from 'three/tsl'
import {stormHashNoiseTsl} from '../wet-surface-tsl.mjs'
import {asTextureNode, asUniformNode} from '../tsl-material.mjs'

export const snowProfile = ''
export const substrateAnchor = '/* STORM_SUBSTRATE */'
export const snowRelief = ''

// Prevailing wind shapes the settled pack. Individual gusts bend grass and
// move the falling flakes, but should not slide an entire snowbank sideways.
// Both the terrain vertex pass and its shading use this same height profile.
export function createDriftHeightTsl(uniforms) {
  const uStormField = asTextureNode(uniforms.stormField)
  const uMapSize = asUniformNode(uniforms.coastalMapSize)
  const uPrevailing = asUniformNode(uniforms.stormPrevailing)

  const packNoise = Fn(([p]) => {
    const f = fract(p)
    return stormHashNoiseTsl(floor(p).add(f.mul(f).mul(vec2(3.0).sub(f.mul(2.0)))).add(0.5))
  })

  const packBed = p => {
    return uStormField.sample(p.add(8.0).div(uMapSize.add(16.0))).level(0).b.mul(320.0).sub(64.0)
  }

  const driftHeight = Fn(([p, bed]) => {
    const wind = uPrevailing.xy
    const strength = uPrevailing.z
    const nearRise = packBed(p.sub(wind.mul(38.0))).sub(bed)
    const farRise = packBed(p.sub(wind.mul(104.0))).sub(bed)
    const drop = bed.sub(packBed(p.add(wind.mul(54.0))))
    const lee = smoothstep(3.0, 39.0, max(nearRise, farRise.mul(0.56)))
    const exposed = smoothstep(3.0, 35.0, max(drop, nearRise.negate()))
    const q = vec2(dot(p, wind), dot(p, vec2(wind.y.negate(), wind.x)))
    const broad = packNoise(p.mul(vec2(0.0038, 0.0051)).add(17.0))
    const bend = packNoise(q.mul(vec2(0.007, 0.012)).add(6.2)).sub(0.5)
    const shaped = q.add(vec2(bend.mul(36.0), bend.mul(52.0).add(broad.mul(94.0))))
    const ridge = packNoise(shaped.mul(vec2(0.008, 0.026)).add(32.0))
    const ribs = packNoise(shaped.mul(vec2(0.015, 0.056)).add(bend.mul(1.1)))
    const cap = smoothstep(0.46, 0.85, ridge.mul(0.71).add(ribs.mul(0.29)))
    const swept = smoothstep(0.52, 0.82, float(1.0).sub(ridge.mul(0.65)).sub(broad.mul(0.35)))
    const base = float(1.4).add(broad.mul(4.1)).add(ridge.mul(1.9)).add(ribs.mul(1.2))
    const drift = float(5.6).add(strength.mul(3.6)).mul(cap).add(float(6.5).add(strength.mul(6.5)).mul(lee))
    const erosion = float(1.1).add(strength.mul(2.8)).mul(swept).add(float(1.8).add(strength.mul(2.5)).mul(exposed))
    return clamp(base.add(drift).sub(erosion), 0.08, 20.0)
  })

  return {packNoise, packBed, driftHeight}
}

// The per-vertex mask is zero on the entire walkable mesh and a guard band
// around it. Rock silhouettes can carry snow without lifting feet or rings.
export function applyStormDriftVertex(material, uniforms, driftHeight = null) {
  const uPackDepth = asUniformNode(uniforms.stormPackDepth)
  const evalDrift = driftHeight ?? createDriftHeightTsl(uniforms).driftHeight
  const aDriftRoom = attribute('driftRoom', 'float')

  material.positionNode = Fn(() => {
    const pos = positionLocal.toVar()
    If(aDriftRoom.greaterThan(0.0).and(uPackDepth.greaterThan(0.001)), () => {
      const bank = uPackDepth.mul(evalDrift(pos.xz, pos.y))
      pos.y.addAssign(aDriftRoom.mul(bank))
    })
    return pos
  })()
}

// The pressure field is sampled at the same XZ as the soles. The fine
// gradient describes a compressed hollow and the powder displaced to
// its rim, without lifting the collision surface or selection circle.
export function evalStormSnowReliefTsl({
  uniforms,
  driftHeight,
  world,
  geomN,
  light,
  rockLit,
  altitude,
  pixel,
  grit,
  fine,
  amount,
  crystalIn,
  colourIn,
  fixedSnow = float(0.0),
}) {
  const uStormTracks = asTextureNode(uniforms.stormTracks)
  const uSnowArea = asUniformNode(uniforms.stormSnowArea)
  const uPackDepth = asUniformNode(uniforms.stormPackDepth)
  const uCoastalSnow = asUniformNode(uniforms.coastalSnow)

  const texel = vec2(1.0).div(vec2(textureSize(uStormTracks)))
  const areaUV = world.xz.sub(uSnowArea.xy).div(uSnowArea.zw)
  const snowUv = areaUV.add(texel.mul(0.5))
  const nearPack = float(1.0).sub(smoothstep(3.0, 13.0, pixel))
  const inArea = areaUV.x.greaterThanEqual(0.0)
    .and(areaUV.y.greaterThanEqual(0.0))
    .and(areaUV.x.lessThan(1.0))
    .and(areaUV.y.lessThan(1.0))
  const grounding = select(
    inArea,
    float(1.0).sub(smoothstep(1.6, 6.0, abs(altitude.sub(world.y)))).mul(nearPack),
    float(0.0),
  )
  const imprint = uStormTracks.sample(snowUv).level(0).rgb.mul(grounding)
  const pressed = max(imprint.r, imprint.g.mul(0.76))
  const rimHeight = imprint.b.mul(float(1.0).sub(pressed))
  const sN = normalize(geomN)
  const geomNL = clamp(dot(sN, light), 0.0, 1.0)
  const holding = smoothstep(0.46, 0.92, sN.y).mul(smoothstep(-32.0, -13.0, altitude))
  const driftBase = driftHeight(world.xz, altitude)
  const fresh = uPackDepth.mul(driftBase)
  const settled = fixedSnow.mul(holding).mul(float(2.75).add(driftBase.mul(0.34))).mul(float(1.0).sub(smoothstep(0.0, 7.0, fresh).mul(0.64)))
  const snowHeight = settled.add(fresh)
  const compression = min(5.6, snowHeight.mul(0.66))
  const ridge = min(1.32, snowHeight.mul(0.22))
  const reliefHeight = snowHeight.sub(compression.mul(pressed)).add(ridge.mul(rimHeight))

  const snowDx = dFdx(world)
  const snowDz = dFdy(world)
  const snowT = cross(snowDz, sN)
  const snowB = cross(sN, snowDx)
  const snowDet = dot(snowDx, snowT)
  const packGradBase = snowT.mul(dFdx(driftBase)).add(snowB.mul(dFdy(driftBase)))
    .mul(sign(snowDet)).div(max(0.0001, abs(snowDet)))
    .mul(uPackDepth.add(fixedSnow.mul(0.34)))
  const du = vec2(texel.x, 0.0)
  const dv = vec2(0.0, texel.y)
  const trackX = uStormTracks.sample(snowUv.add(du)).level(0).rgb.sub(uStormTracks.sample(snowUv.sub(du)).level(0).rgb)
  const trackZ = uStormTracks.sample(snowUv.add(dv)).level(0).rgb.sub(uStormTracks.sample(snowUv.sub(dv)).level(0).rgb)
  const profile = vec3(compression.negate(), compression.mul(-0.58), ridge)
  const cutGrad = vec2(dot(trackX, profile), dot(trackZ, profile))
    .mul(grounding.mul(0.5))
    .div(uSnowArea.zw.mul(texel))
  const packGrad = packGradBase.add(vec3(cutGrad.x, 0.0, cutGrad.y))

  const windRelief = holding.mul(float(1.0).sub(smoothstep(4.0, 22.0, pixel).mul(0.80)))
  const packN = normalize(sN.sub(packGrad.mul(windRelief).mul(1.16)))
  const snowLight = clamp(dot(packN, light), 0.0, 1.0)
  const thin = smoothstep(0.11, 3.25, snowHeight.add(grit.sub(0.5).mul(0.81)).add(fine.sub(0.5).mul(0.43)))
  const ridgeGlow = smoothstep(4.5, 16.0, reliefHeight)
  const reach = max(fixedSnow.mul(holding), sqrt(max(0.0, uCoastalSnow)))
  const layer = clamp(amount.mul(reach).mul(float(0.97).add(ridgeGlow.mul(0.17))).mul(thin), 0.0, 1.0)

  let crystal = crystalIn.mul(float(1.0).add(float(0.27).add(rockLit.mul(0.48)).mul(snowLight.sub(geomNL))))
  crystal = crystal.add(vec3(0.05, 0.053, 0.059).mul(ridgeGlow).mul(holding).mul(float(0.38).add(rockLit.mul(0.62))))
  crystal = mix(crystal.mul(vec3(0.77, 0.855, 0.964)), crystal, smoothstep(0.65, 6.4, reliefHeight))

  const baseSnow = mix(colourIn, colourIn.mul(vec3(0.74, 0.855, 0.962)).add(vec3(0.04, 0.076, 0.118)), uCoastalSnow)
  let snowColour = mix(baseSnow, crystal, layer)
  const shelter = smoothstep(0.04, 0.51, geomNL.sub(snowLight)).mul(smoothstep(1.0, 10.0, snowHeight))
  snowColour = snowColour.mul(mix(vec3(1.0), vec3(0.69, 0.79, 0.91), shelter.mul(layer).mul(holding)))

  const compact = smoothstep(0.01, 0.95, pressed)
  const contactLayer = holding.mul(max(fixedSnow, thin.mul(min(1.0, uPackDepth.mul(4.0)))))
  const floorIce = mix(vec3(0.158, 0.235, 0.327), vec3(0.364, 0.480, 0.575), snowLight.mul(float(0.46).add(rockLit.mul(0.54))))
    .add(vec3(0.097, 0.093, 0.087).mul(grit.sub(0.48)))
  const cutShade = float(0.48).add(smoothstep(0.5, 6.6, snowHeight).mul(0.43))
  snowColour = mix(snowColour, min(floorIce, snowColour.mul(0.84)), compact.mul(contactLayer).mul(cutShade))
  snowColour = snowColour.add(vec3(0.83, 0.94, 1.0).mul(rimHeight.mul(contactLayer).mul(float(0.045).add(snowLight.mul(0.155)))))
  // Permanent ice has both a pale atlas and a settled layer. Roll off the
  // combined highlights before tone mapping, retaining ridges and footprints.
  const excess = max(snowColour.sub(.56), vec3(0))
  snowColour = snowColour.sub(excess.mul(fixedSnow).mul(.38))
  return snowColour
}
