import * as T from 'three'
import {seeded} from '../terrain/surface.ts'
import {buildShoreClothMaterial} from '../coastal/shore.mjs'
import {applyBannerAssignments, resolveBannerAssignments} from '../racial-banners.mjs'

/** Survey flags stand in pairs at selected cuts. Bind all braces to local soil. */
export function addBanners(parent, sites, coastal, uniforms, heightAt, layout = null) {
  const points = [], colours = [], anchors = [], levers = [], scales = [], triangles = []
  const steel = [], metalColours = [], metalIndices = []
  const flagRecords = []
  const up = new T.Vector3(0, 1, 0)
  function rod(start, end, bottom, top, hex) {
    const a = new T.Vector3(...start), b = new T.Vector3(...end), d = b.clone().sub(a)
    const q = new T.Quaternion().setFromUnitVectors(up, d.clone().normalize())
    const part = new T.CylinderGeometry(top, bottom, d.length(), bottom > 0.7 ? 8 : 5)
    const middle = a.add(b).multiplyScalar(0.5)
    part.applyQuaternion(q).translate(middle.x, middle.y, middle.z)
    const color = new T.Color(hex), base = steel.length / 3
    for (const v of part.attributes.position.array) steel.push(v)
    for (let i = 0; i < part.attributes.position.count; i++) metalColours.push(color.r, color.g, color.b)
    for (const i of part.index.array) metalIndices.push(i + base)
    part.dispose()
  }
  function flag(x, z, n) {
    const rnd = seeded(21 + n * 13), s = 0.98 + rnd() * 0.24, y = heightAt(x, z)
    const top = y + 66 * s, eye = y + 66 * s * 0.963
    const tube = (a, b, r, t, c) => rod([x, a, z], [x, b, z], r, t, c)
    tube(y - 3, top + 2, 1.52 * s, 0.87 * s, 0x514e45)
    tube(y - 3, y + 8, 4.2, 2.5, 0x252b30)
    for (const f of [0.18, 0.54, 0.66, 0.962, 1.017]) {
      const h = y + 66 * s * f
      tube(h - 1, h + 1, 1.9, 1.7, f > 0.9 ? 0xbc8c5c : 0x865535)
    }
    for (const side of [-1, 1]) {
      const X = x + 9 * side, Z = z + side * 2, foot = heightAt(X, Z)
      rod([X, foot - 2, Z], [X, foot + 2, Z], 3, 2.6, 0x865535)
      rod([X, foot + 1, Z], [x, y + 23 * s, z], 0.8, 0.66, 0x292b2e)
      rod([X, foot + 1, Z], [x, y + 40 * s, z], 0.28, 0.22, 0x5f5a4b)
    }
    const dye = new T.Color([0xd84c23, 0xc75424, 0xba4527, 0xcb6932][n % 4])
    const binding = new T.Color(0xe7b577)
    const tears = [[0.71, 0.59, 0.05, 0.085], [0.56, 0.83, 0.032, 0.067], [0.66, 0.22, 0.023, 0.041], [0.39, 0.61, 0.025, 0.043]]
    const columns = 41, rows = 19
    const start = scales.length, shades = [], hoist = []
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      for (let i = 0; i <= columns; i++) {
        const u = i / columns, k = scales.length, shade = (j > 0 && j < rows ? 0.92 : 0.44) + 0.12 * rnd()
        const tone = i < 2 ? binding : dye
        shades.push(shade)
        hoist.push(i < 2 ? 1 : 0)
        points.push(x + 67 * u * s, eye - 24 * v * s, z - u * 12 * s)
        colours.push(tone.r * shade, tone.g * shade, tone.b * shade)
        anchors.push(x, eye, z)
        levers.push(u, v)
        scales.push(s)
        if (!i || !j) continue
        const tail = 0.805 + 0.148 * Math.sin(43 * v + n) + 0.042 * Math.sin(v * 24) + 0.083 * rnd()
        if (u > tail || ((j === 6 || j === 13 || j === 14) && u > 0.51 + 0.13 * rnd())) continue
        if (tears.some(([a, b, w, h]) => Math.hypot((u - a) / w, (v - b) / h) < 0.85 + 0.3 * rnd())) continue
        if (j === rows && i > 11 && rnd() < 0.36) continue
        const prev = k - columns - 1
        triangles.push(prev - 1, prev, k, prev - 1, k, k - 1)
      }
    }
    flagRecords.push({
      start,
      count: shades.length,
      variant: n,
      hoist: Uint8Array.from(hoist),
      shades: Float32Array.from(shades),
    })
  }
  sites.forEach(({x, y}, i) => flag(x, y, i))
  const shore = coastal?.plants
  const canvas = buildShoreClothMaterial(uniforms, {stormMode: true})
  const metal = shore?.metalMaterial
    ? shore.metalMaterial.clone()
    : new T.MeshStandardMaterial({vertexColors: true, roughness: 0.65, metalness: 0.58})
  function attach(positions, colors, index, material, name) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setIndex(index)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const mesh = new T.Mesh(geo, material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const flags = attach(points, colours, triangles, canvas, 'storm.survey.pennants')
  flags.geometry.setAttribute('shoreAnchor', new T.Float32BufferAttribute(anchors, 3))
  flags.geometry.setAttribute('shoreLever', new T.Float32BufferAttribute(levers, 2))
  flags.geometry.setAttribute('shoreScale', new T.Float32BufferAttribute(scales, 1))
  flags.geometry.setAttribute('shoreKind', new T.BufferAttribute(new Float32Array(scales.length).fill(1), 1))
  flags.geometry.setAttribute('bannerRace', new T.BufferAttribute(new Float32Array(scales.length), 1))
  flags.geometry.boundingSphere.radius += 220
  attach(steel, metalColours, metalIndices, metal, 'storm.survey.masts')

  let bannerSig = ''
  function syncBanners(frame) {
    if (!sites.length) return
    const {sig, list} = resolveBannerAssignments(sites, {layout, frame})
    if (sig === bannerSig) return
    bannerSig = sig
    applyBannerAssignments(flags.geometry, flagRecords, list)
  }
  syncBanners(null)

  return {syncBanners, dispose() {canvas.dispose(); metal.dispose()}}
}
