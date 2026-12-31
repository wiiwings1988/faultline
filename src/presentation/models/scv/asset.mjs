import * as T from 'three'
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
import {attachBattleWeatherCoat} from '../weather-coat.mjs'
import {setTslMeta, suitReliefFactor} from '../tsl-node-material.mjs'
import {closeUnsharedBitmap} from '../../sc2/shared-textures.ts'

// Rigid shell batches share a single draw and texture set. The one transparent
// draw uses the same joint indices, even when the cab separates on death.
const palette = {team: 1, glow: 2, beacon: 3, ore: 4, gas: 5}
function collect(gltf) {
  const rig = new T.Bone(), bones = [], parts = [], panes = []
  rig.name = 'Crawler'
  function visit(obj, parent) {
    if (obj.isMesh) {
      const list = obj.material.name === 'amber' ? panes : parts
      list.push({mesh: obj, index: bones.indexOf(parent)})
      return
    }
    if (!obj.userData.scvJoint) {
      for (const child of obj.children) visit(child, parent)
      return
    }
    const bone = new T.Bone()
    bone.copy(obj, false)
    bones.push(bone)
    parent.add(bone)
    for (const child of obj.children) visit(child, bone)
  }
  for (const obj of gltf.scene.children) visit(obj, rig)
  rig.updateMatrixWorld(true)
  return {rig, bones, parts, panes}
}

function pack(parts, bones, glass = false) {
  const count = parts.reduce((n, {mesh}) => n + mesh.geometry.attributes.position.count, 0)
  const g = new T.BufferGeometry()
  function addAttr(name, n, Type = Float32Array) {
    const buf = new Type(count * n)
    g.setAttribute(name, new T.BufferAttribute(buf, n))
    return buf
  }
  const positions = addAttr('position', 3), normals = addAttr('normal', 3)
  const uvArr = addAttr('uv', 2), skin = addAttr('skinIndex', 4, Uint16Array), weight = addAttr('skinWeight', 4)
  const color = glass ? null : addAttr('color', 3), coat = glass ? null : addAttr('scvCoat', 4)
  const bind = addAttr('suitBind', 3)
  const indices = [], p = new T.Vector3()
  let base = 0
  for (const {mesh, index} of parts) {
    const {geometry, material: m} = mesh, {attributes: a} = geometry, n = a.position.count
    positions.set(a.position.array, base * 3)
    normals.set(a.normal.array, base * 3)
    if (a.uv) uvArr.set(a.uv.array, base * 2)
    if (geometry.index) for (const id of geometry.index.array) indices.push(base + id)
    else for (let i = 0; i < n; i++) indices.push(base + i)
    const tint = m.name === 'team' ? [1, 1, 1] : m.color.toArray()
    const surface = [m.roughness, m.metalness, m.normalMap ? m.normalScale.x : 0, palette[m.name] ?? 0]
    for (let j = 0; j < n; j++) {
      const i = base + j
      skin[i * 4] = index
      weight[i * 4] = 1
      p.fromBufferAttribute(a.position, j).applyMatrix4(bones[index].matrixWorld).toArray(bind, i * 3)
      if (!glass) {
        for (let k = 0; k < 3; k++) color[3 * i + k] = tint[k] * (a.color?.array[3 * j + k] ?? 1)
        coat.set(surface, 4 * i)
      }
    }
    base += n
  }
  g.setIndex(indices)
  return g
}

function paint(maps, tint) {
  const material = new MeshStandardNodeMaterial({
    ...maps,
    vertexColors: false,
    metalness: 1,
    roughness: 1,
    envMapIntensity: 0.78,
  })
  const uTint = uniform(new T.Color(tint))
  const vPanel = varying(attribute('scvCoat', 'vec4'), 'vScvPanel')

  const mapSample = maps.map ? texture(maps.map, uv()).rgb : vec3(1.0)
  const roughSample = maps.roughnessMap ? texture(maps.roughnessMap, uv()).g : float(1.0)
  const metalSample = maps.metalnessMap ? texture(maps.metalnessMap, uv()).b : float(1.0)

  const w = vPanel.w
  const isTeam = w.greaterThan(0.5).and(w.lessThanEqual(1.5))

  material.colorNode = Fn(() => {
    const base = vertexColor().rgb.mul(mapSample)
    return vec4(select(isTeam, base.mul(uTint), base), 1.0)
  })()

  material.emissiveNode = Fn(() => {
    return select(
      w.greaterThan(4.5),
      vec3(0.08, 1.1, 0.2),
      select(
        w.greaterThan(3.5),
        vec3(0.015, 0.64, 1.35),
        select(
          w.greaterThan(2.5),
          vec3(1.85, 0.32, 0.015),
          select(
            w.greaterThan(1.5),
            vec3(1.6, 1.18, 0.61),
            select(w.greaterThan(0.5), uTint.mul(0.18), vec3(0.0)),
          ),
        ),
      ),
    )
  })()

  material.roughnessNode = clamp(roughSample.mul(vPanel.x), 0.16, 0.94)
  material.metalnessNode = metalSample.mul(vPanel.y).mul(0.72)

  if (maps.normalMap) {
    material.normalNode = Fn(() => {
      const crisp = suitReliefFactor(0.16, 0.52, 0.32)
      return normalMap(texture(maps.normalMap, uv()), vec2(vPanel.z.mul(crisp)))
    })()
  }

  setTslMeta(material, {teamMaskNode: step(0.5, w).mul(step(w, 1.5))})
  return attachBattleWeatherCoat(material, {structure: false, snowWeight: 0.26, wetWeight: 1.0})
}

export class ScvAsset {
  constructor(gltf) {
    const {rig, bones, parts, panes} = collect(gltf)
    this.rig = rig
    this.clips = gltf.animations
    this.geometry = pack(parts, bones)
    this.windows = pack(panes, bones, true)
    const {map, normalMap: nMap, roughnessMap, metalnessMap} = parts.find(p => p.mesh.material.map).mesh.material
    this.maps = {map, normalMap: nMap, roughnessMap, metalnessMap}
    this.glass = panes[0].mesh.material
    this.glass.vertexColors = false
    this.glass.depthWrite = false
    this.glass.forceSinglePass = true
    this.shells = [paint(this.maps, 0x1265ff), paint(this.maps, 0xff3419)]
    for (const {mesh} of parts.concat(panes)) mesh.geometry.dispose()
    for (const m of new Set(parts.map(p => p.mesh.material))) m.dispose()
  }
  dispose() {
    this.geometry.dispose()
    this.windows.dispose()
    for (const m of [...this.shells, this.glass]) m.dispose()
    for (const t of new Set(Object.values(this.maps))) {
      t?.dispose()
      closeUnsharedBitmap(t?.source?.data ?? t?.image)
    }
  }
}
