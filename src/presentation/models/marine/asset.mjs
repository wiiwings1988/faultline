import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  dot,
  float,
  min,
  mix,
  normalMap,
  normalView,
  normalViewGeometry,
  normalize,
  output,
  positionViewDirection,
  pow,
  select,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {closeUnsharedBitmap} from '../../sc2/shared-textures.ts'
import {setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'

// Each indexed batch is local to one joint. Share a single rigidly skinned
// opaque draw across the suit. Only the older 08 uses an extra glass draw.
function specialise(root) {
  const parts = [], joints = []
  let total = 0, glass, maps
  function assemble(node) {
    const joint = new T.Bone().copy(node, false)
    const index = joints.push(joint) - 1
    for (const child of node.children) {
      if (!child.isMesh) {joint.add(assemble(child)); continue}
      const {geometry, material} = child
      if (material.name === 'visor') {glass = geometry; continue}
      if (material.map && !maps) {
        maps = {
          map: material.map,
          normalMap: material.normalMap,
          roughnessMap: material.roughnessMap,
          metalnessMap: material.metalnessMap,
        }
      }
      parts.push({geometry, index, channel: material.name, base: total})
      total += geometry.attributes.position.count
    }
    return joint
  }
  const rig = assemble(root)
  const geometry = new T.BufferGeometry()
  function field(name, size, Type = Float32Array) {
    const a = new Type(total * size)
    geometry.setAttribute(name, new T.BufferAttribute(a, size))
    return a
  }
  const position = field('position', 3), normal = field('normal', 3), color = field('color', 3)
  const uvArr = field('uv', 2), alloy = field('alloy', 4), indices = []
  const joint = field('skinIndex', 4, Uint16Array), weight = field('skinWeight', 4)
  for (const {geometry: g, base, index, channel} of parts) {
    const a = g.attributes
    position.set(a.position.array, 3 * base)
    normal.set(a.normal.array, 3 * base)
    color.set(a.color.array, 3 * base)
    uvArr.set(a.uv.array, 2 * base)
    for (const i of g.index.array) indices.push(i + base)
    const type = channel === 'team' ? 1 : channel === 'worklight' ? 2 : channel === 'pilot' ? 3 : channel === 'gold' ? 4 : 0
    for (let i = 0; i < a.position.count; i++) {
      const k = 4 * (base + i)
      alloy[k] = a._alloy.getX(i)
      alloy[k + 1] = a._alloy.getY(i)
      alloy[k + 2] = a._alloy.getZ(i)
      alloy[k + 3] = type
      joint[k] = index
      weight[k] = 1
    }
    g.dispose()
  }
  geometry.setIndex(indices)
  return {geometry, rig, maps, glass}
}

function surfaces(maps, team, glass) {
  const suit = new MeshStandardNodeMaterial({
    ...maps,
    vertexColors: false,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 0.78,
    side: T.DoubleSide,
  })
  const uPlayerColor = uniform(new T.Color(team))
  const uFinishProfile = uniform(
    glass ? new T.Vector4(0.23, 0.90, 0.81, 0) : new T.Vector4(0.16, 0.94, 0.72, 0.06),
  )
  const vCoat = varying(attribute('alloy', 'vec4'), 'vMarineCoat')
  const useFieldEnamel = Boolean(!glass && maps.metalnessMap)

  const sampleMap = maps.map ? texture(maps.map, uv()) : vec4(1.0)
  const sampleRough = maps.roughnessMap ? texture(maps.roughnessMap, uv()).g : float(1.0)
  const sampleMetalTex = maps.metalnessMap ? texture(maps.metalnessMap, uv()) : vec4(0.0, 0.0, 1.0, 1.0)

  suit.colorNode = Fn(() => {
    const vCol = vertexColor().rgb
    const w = vCoat.w
    const isTeam = w.greaterThan(0.5).and(w.lessThan(1.5))
    const isMapped = w.lessThan(1.5)
    const isWorklight = w.greaterThanEqual(1.5).and(w.lessThan(2.5))

    let mappedRgb = vCol.mul(sampleMap.rgb)
    mappedRgb = select(isTeam, mappedRgb.mul(uPlayerColor), mappedRgb)
    if (useFieldEnamel) {
      const chip = sampleMetalTex.r
      mappedRgb = select(
        isTeam,
        mix(mappedRgb, vec3(0.4452, 0.3968, 0.3231).mul(vCol), chip),
        mappedRgb,
      )
    }
    const rgb = select(isMapped, mappedRgb, select(isWorklight, vCol.mul(vec3(1.0, 0.57, 0.21)), vCol))
    return vec4(rgb, 1.0)
  })()

  suit.emissiveNode = Fn(() => {
    const vCol = vertexColor().rgb
    const w = vCoat.w
    const isTeam = w.greaterThan(0.5).and(w.lessThan(1.5))
    const isWorklight = w.greaterThanEqual(1.5).and(w.lessThan(2.5))
    const isGold = w.greaterThan(3.5)

    let emis = select(
      isWorklight,
      vec3(1.52, 0.53, 0.064),
      select(isGold, vec3(0.011, 0.003, 0.0003), vec3(0.0)),
    )
    if (useFieldEnamel) {
      const chip = sampleMetalTex.r
      const teamPreChip = vCol.mul(sampleMap.rgb).mul(uPlayerColor)
      const teamFill = teamPreChip.mul(uFinishProfile.w).mul(float(1.0).sub(chip))
      emis = select(isTeam, teamFill, emis)
    }
    return emis
  })()

  suit.roughnessNode = Fn(() => {
    const w = vCoat.w
    const isTeam = w.greaterThan(0.5).and(w.lessThan(1.5))
    let r = clamp(sampleRough.mul(vCoat.x), uFinishProfile.x, uFinishProfile.y)
    if (useFieldEnamel) {
      r = select(isTeam, mix(r, float(0.32), sampleMetalTex.r), r)
    }
    return select(w.greaterThan(1.5), vCoat.x, r)
  })()

  suit.metalnessNode = Fn(() => {
    const w = vCoat.w
    const isTeam = w.greaterThan(0.5).and(w.lessThan(1.5))
    let m = sampleMetalTex.b.mul(vCoat.y).mul(uFinishProfile.z)
    if (useFieldEnamel) {
      m = select(isTeam, mix(m, uFinishProfile.z.mul(0.93), sampleMetalTex.r), m)
    }
    return select(w.greaterThan(1.5), select(w.greaterThan(3.5), vCoat.y, float(0.0)), m)
  })()

  if (maps.normalMap) {
    suit.normalNode = Fn(() => {
      const relief = suitReliefFactor(0.16, 0.52, 0.32)
      const bumped = normalMap(texture(maps.normalMap, uv()), vec2(vCoat.z.mul(relief)))
      return select(vCoat.w.lessThan(3.5), bumped, normalViewGeometry)
    })()
  }

  setTslMeta(suit, {teamMaskNode: step(0.5, vCoat.w).mul(step(vCoat.w, 1.5))})
  attachBattleWeatherCoat(suit, {structure: false, snowWeight: 0.22, wetWeight: 1.0})
  if (!glass) return {suit}

  // Only the pressure dome is translucent. Grazing reflections carry more
  // player tint while the central field of view keeps the pilot's complexion.
  const visor = new MeshStandardNodeMaterial({
    color: team,
    transparent: true,
    opacity: 0.21,
    metalness: 0.13,
    roughness: 0.17,
    depthWrite: false,
  })
  const uVisorTint = uniform(new T.Color(team))
  visor.outputNode = Fn(() => {
    const base = output
    const edge = pow(float(1.0).sub(clamp(dot(normalView, positionViewDirection), 0.0, 1.0)), 1.7)
    const bar = smoothstep(0.976, 0.998, dot(normalView, normalize(vec3(-0.48, 0.65, 0.62))))
    const strip = smoothstep(0.987, 0.999, dot(normalView, normalize(vec3(0.54, 0.47, 0.70))))
    const glint = bar.mul(0.74).add(strip.mul(0.48))
    const col = base.rgb.add(uVisorTint.mul(float(0.13).add(edge.mul(0.42)))).add(vec3(0.68, 0.84, 1.0).mul(glint))
    const alpha = min(float(1.0), base.a.add(edge.mul(0.71)).add(glint.mul(0.38)))
    return vec4(col, alpha)
  })()
  return {suit, visor}
}

export class MarineAsset {
  palettes = new Map()
  constructor({scene, animations}) {
    Object.assign(this, specialise(scene.children[0]))
    this.clips = animations
  }
  palette(team) {
    if (!this.palettes.has(team)) this.palettes.set(team, surfaces(this.maps, team ? 0xff3419 : 0x1265ff, this.glass))
    return this.palettes.get(team)
  }
  dispose() {
    for (const {suit, visor} of this.palettes.values()) {suit.dispose(); visor?.dispose()}
    this.palettes.clear()
    this.geometry.dispose()
    this.glass?.dispose()
    for (const t of new Set(Object.values(this.maps))) {t.dispose(); closeUnsharedBitmap(t.source?.data ?? t.image)}
  }
}
