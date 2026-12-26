import * as T from 'three'
import {terrainLab} from '../../../../domain/shared.ts'

// The strike terminates on the last plate beside the gutter. All coordinates
// are local to lab.road, including the starting points of secondary leaders.
const {angle, scale} = terrainLab.road
const eye = new T.Vector3(Math.sin(angle), Math.tan(0.70), Math.cos(angle)).normalize()
const channel = [[0, 0, 0], [-1, 4, 1], [2, 9, 2], [1, 13, 1], [6, 19, 0],
  [4, 25, -2], [8, 32, -3], [6, 37, -3], [12, 43, 0], [10, 49, 1],
  [18, 63, -2], [17, 69, -6], [28, 83, -9], [24, 98, -11],
  [29, 119, -7], [20, 145, 4], [36, 176, -9], [35, 221, -18], [50, 259, -25]]

// Linear HDR colours at distances across each channel. The blue air uses
// coarser bends than the hot filament, so its edges don't fold at every kink.
const filament = [[0, 5, 5.3, 5.6], [.11, 2.1, 2.8, 3.8], [.24, .33, .48, .89], [.66, 0, 0, 0]]
const corona = [[0, .22, .35, .53], [.9, .055, .105, .19], [2.2, .012, .029, .066], [4.6, 0, 0, 0]]

function boltGeometry(seed) {
  const vertices = [], colors = [], indices = []
  const signed = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function ribbon(path, profile, power) {
    const stride = 2 * profile.length - 1
    const side = new T.Vector3()
    for (let i = 0; i < path.length; i++) {
      const p = path[i]
      side.subVectors(path[i + 1] ?? p, path[i - 1] ?? p).cross(eye).normalize()
      const taper = power === 1 ? 1 : 1 - (i / (path.length - 1)) ** 1.4
      const gain = power * taper * (1 + signed() * .15)
      const width = Math.sqrt(gain)
      for (let j = 1 - profile.length; j < profile.length; j++) {
        const [radius, r, g, b] = profile[Math.abs(j)]
        const d = radius * Math.sign(j) * width
        const k = vertices.length / 3
        vertices.push(p.x + side.x * d, p.y + side.y * d, p.z + side.z * d)
        colors.push(r * gain, g * gain, b * gain)
        if (i && j > 1 - profile.length) {
          indices.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride)
        }
      }
    }
  }
  function trace(anchors, power) {
    const path = [anchors[0]]
    function bisect(a, b) {
      const span = a.distanceTo(b)
      if (span < 2.2) { path.push(b); return }
      const knot = a.clone().lerp(b, .5 + signed() * .08)
      knot.x += signed() * span * .19
      knot.z += signed() * span * .15
      bisect(a, knot)
      bisect(knot, b)
    }
    for (let i = 1; i < anchors.length; i++) bisect(anchors[i - 1], anchors[i])
    ribbon(path, filament, power)
    ribbon(anchors, corona, power)
  }
  const trunk = channel.map(([x, y, z]) => {
    const drift = Math.min(5, y * .11)
    return new T.Vector3(x + signed() * drift, y, z + signed() * drift)
  })
  trace(trunk, 1)
  function fork(origin, power, offsets) {
    const knots = [origin, ...offsets.map(([x, y, z]) =>
      origin.clone().add(new T.Vector3(x + signed(), y, z + signed())))]
    trace(knots, power)
    return knots
  }
  const near = fork(trunk[6], .51, [[-5,-6,3], [-12,-9,6], [-13,-14,7], [-23,-21,10]])
  fork(near[2], .24, [[-6,-2,-2], [-12,-6,-3]])
  const far = fork(trunk[8], .46, [[5,-7,-2], [12,-9,-6], [15,-17,-6], [29,-26,-12]])
  fork(far[2], .19, [[7,-1,-1], [12,-4,-3]])
  fork(trunk[4], .38, [[5,-4,2], [6,-9,5], [13,-15,6]])
  fork(trunk[2], .29, [[-4,-2,0], [-8,-5,1], [-9,-8,3]])
  fork(trunk[12], .39, [[-12,-9,2], [-17,-17,4], [-31,-20,8], [-44,-38,12]])
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

export function buildDischarge() {
  const root = new T.Group()
  root.name = 'night-shift.discharge'
  root.position.set(28, .18, -86)
  const paths = [7621, 11431, 31419].map(boltGeometry)
  const material = new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: T.AdditiveBlending,
    depthWrite: false, side: T.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
  const bolt = new T.Mesh(paths[0], material)
  bolt.visible = false
  bolt.renderOrder = 26
  // PointLight distances and inverse-square falloff use world units. Keep
  // the light in the scene through the dark interval to retain the pipeline.
  const source = new T.PointLight(0xc6e2ff, 0, 58 * scale, 2)
  source.position.set(1, 9, 1)
  root.add(source, bolt)
  return {
    root,
    update(time, flash) {
      source.intensity = 17 * (9 * scale) ** 2 * flash
      bolt.visible = flash > .006
      if (!bolt.visible) return
      // Weather.flash alone drives energy. Both strokes of its 11.7 s
      // cycle retrace the same branch network, including after a seek.
      bolt.geometry = paths[Math.floor(Math.max(0, time) / 11.7) % paths.length]
      material.opacity = flash ** .78
    },
    dispose() {
      root.removeFromParent()
      root.clear()
      for (const path of paths) path.dispose()
      material.dispose()
      source.dispose()
    },
  }
}
