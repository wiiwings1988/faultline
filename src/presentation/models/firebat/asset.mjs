import {Bone, BufferAttribute, BufferGeometry, Color, Matrix4} from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  attribute,
  clamp,
  float,
  normalMap,
  select,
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
import legParts from '../../../../assets/units/firebat/07/leg-parts.json'
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'
import {closeUnsharedBitmap} from '../../sc2/shared-textures.ts'

// Battle palette for the cast plates. Tint the base metal before wear and lighting.
const castIron = new Color(0x948f87)

// The GLB contains batches per rigid part and surface. Store the local vertices
// in one shared stream. The animation nodes become bones, including the flexible
// sleeves, so material boundaries no longer require separate draw calls.
function pack(scene) {
  const parts = []
  const bones = []
  const root = new Bone()
  root.name = 'Suit'
  // Match leg-parts.json. Part zero stays on the authored pelvis.
  const lowerBones = ['Boot', 'Shin', 'Knee', 'Thigh'].flatMap(part => ['R', 'L'].map(side => {
    const bone = new Bone()
    bone.name = part + '_' + side
    root.add(bone)
    return bones.push(bone) - 1
  }))
  function visit(node, parent) {
    node.updateMatrix()
    // Static material batches in this export are in their parent joint's space.
    const joint = !node.isMesh || node.name.startsWith('Flex_') || !node.matrix.equals(identity)
    let bone = parent
    if (joint) {
      bone = new Bone()
      bone.copy(node, false)
      parent.add(bone)
      bones.push(bone)
    }
    if (node.isMesh) parts.push({mesh: node, index: bones.indexOf(bone), lower: node.parent.name === 'F07'})
    for (const child of node.children) visit(child, bone)
  }
  const identity = new Matrix4()
  visit(scene, root)
  const total = parts.reduce((sum, p) => sum + p.mesh.geometry.attributes.position.count, 0)
  const geometry = new BufferGeometry()
  function addAttr(name, size, Type = Float32Array) {
    const array = new Type(total * size)
    geometry.setAttribute(name, new BufferAttribute(array, size))
    return array
  }
  const position = addAttr('position', 3)
  const normal = addAttr('normal', 3)
  const uvArr = addAttr('uv', 2)
  const color = addAttr('color', 3)
  const metal = addAttr('alloy', 4)
  const skin = addAttr('skinIndex', 4, Uint16Array)
  const weight = addAttr('skinWeight', 4)
  const indices = []
  let base = 0
  for (const {mesh, index, lower} of parts) {
    const {geometry: g, material: m} = mesh
    const a = g.attributes
    const ids = lower ? legParts[mesh.userData.name ?? mesh.name] : null
    if (lower && ids?.length !== a.position.count) throw Error('Mismatched Firebat leg parts for ' + mesh.name)
    position.set(a.position.array, base * 3)
    normal.set(a.normal.array, base * 3)
    uvArr.set(a.uv.array, base * 2)
    for (const id of g.index.array) indices.push(base + id)
    const channel = m.name === 'team' ? 1 : m.name.includes('heat') ? 2 : m.name === 'Eyes' ? 3 : 0
    const metalColor = m.name === 'cast' ? castIron : m.color
    const baseColor = channel ? [1, 1, 1] : metalColor.toArray()
    const surface = [m.roughness, m.metalness, m.map ? m.normalScale.x : 0, channel]
    for (let k = 0; k < a.position.count; ++k) {
      const v = base + k
      for (let c = 0; c < 3; c++) color[v * 3 + c] = baseColor[c] * a.color.array[3 * k + c]
      metal.set(surface, 4 * v)
      // Preserve rigid plates even where several shells overlap in height.
      const part = ids ? Number(ids[k]) : 0
      skin[4 * v] = part ? lowerBones[part - 1] : index
      weight[4 * v] = 1
    }
    base += a.position.count
  }
  geometry.setIndex(indices)
  const atlas = parts.find(({mesh}) => mesh.material.map).mesh.material
  const maps = {map: atlas.map, normalMap: atlas.normalMap, roughnessMap: atlas.roughnessMap, metalnessMap: atlas.metalnessMap}
  return {root, geometry, maps}
}

function surfaceMaterial(maps, team) {
  const material = new MeshStandardNodeMaterial({
    ...maps,
    vertexColors: false,
    metalness: 1,
    roughness: 1,
    envMapIntensity: 0.78,
  })
  const uTeam = uniform(team)
  const vSurf = varying(attribute('alloy', 'vec4'), 'vFirebatSurf')

  const mapSample = maps.map ? texture(maps.map, uv()).rgb : vec3(1.0)
  const roughSample = maps.roughnessMap ? texture(maps.roughnessMap, uv()).g : float(1.0)
  const metalSample = maps.metalnessMap ? texture(maps.metalnessMap, uv()).b : float(1.0)
  const w = vSurf.w

  material.colorNode = Fn(() => {
    const base = vertexColor().rgb.mul(mapSample)
    const tinted = select(
      w.greaterThan(2.5),
      base.mul(vec3(1.0, 0.07, 0.008)),
      select(w.greaterThan(0.5), base.mul(uTeam), base),
    )
    return vec4(tinted, 1.0)
  })()

  material.emissiveNode = Fn(() => {
    return select(
      w.greaterThan(2.5),
      vec3(1.4, 0.19, 0.012),
      select(
        w.greaterThan(1.5),
        uTeam.mul(2.1).add(vec3(0.085)),
        select(w.greaterThan(0.5), uTeam.mul(0.18), vec3(0.0)),
      ),
    )
  })()

  material.roughnessNode = clamp(roughSample.mul(vSurf.x), 0.16, 0.94)
  material.metalnessNode = metalSample.mul(vSurf.y).mul(0.72)

  if (maps.normalMap) {
    material.normalNode = Fn(() => {
      const relief = suitReliefFactor(0.16, 0.52, 0.32)
      return normalMap(texture(maps.normalMap, uv()), vec2(vSurf.z.mul(relief)))
    })()
  }

  setTslMeta(material, {teamMaskNode: step(0.5, w).mul(step(w, 2.5))})
  return attachBattleWeatherCoat(material, {structure: false, snowWeight: 0.22, wetWeight: 1.0})
}

export class SuitAsset {
  constructor({scene, animations}) {
    const {root, geometry, maps} = pack(scene)
    this.rig = root
    this.geometry = geometry
    this.maps = maps
    this.clips = animations
    this.materials = new Map()
  }
  material(tint) {
    if (!this.materials.has(tint)) this.materials.set(tint, surfaceMaterial(this.maps, new Color(tint)))
    return this.materials.get(tint)
  }
  dispose() {
    this.geometry.dispose()
    for (const mat of this.materials.values()) mat.dispose()
    for (const map of new Set(Object.values(this.maps))) {
      map.dispose()
      closeUnsharedBitmap(map.source?.data ?? map.image)
    }
  }
}
