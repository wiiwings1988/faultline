// 04A • Four corner stops travel along the launcher rails. The unbroken
// silver plate is suspended clear of the stops, including at minimum lift.
// Coordinates are local to the box mouth (+Y is the launch direction).
import {
  BufferGeometry, Color, Float32BufferAttribute, MathUtils, Mesh, Vector2,
} from 'three'
import {MeshBasicNodeMaterial, MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  atan,
  attribute,
  cameraViewMatrix,
  clamp,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  length,
  max,
  min,
  mix,
  normalViewGeometry,
  output,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  reflect,
  select,
  sin,
  smoothstep,
  transformNormalByInverseViewMatrix,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {STAGE_HEMI_UNIFORMS} from '../tsl-node-material.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

const {smoothstep: jsSmoothstep} = MathUtils
const stowed = 0.064, travel = 0.065, pulse = 0.31
let hardware, users = 0

// One indexed mesh per side, shared between all wearers. The moving surface
// is tagged so the same hover and aperture apply in color and shadow passes.
function cassette() {
  const vertices = [], paint = [], layer = [], indices = []
  function panel(points, color, mirror) {
    const first = vertices.length / 3, base = new Color(color)
    for (const point of points) {
      vertices.push(...point)
      paint.push(base.r, base.g, base.b)
      layer.push(mirror)
    }
    for (let i = 2; i < points.length; i++) indices.push(first, first + i - 1, first + i)
  }
  function casting(rows, color, mirror = 0, x = 0, z = 0) {
    const c = mirror ? 1 : z * Math.SQRT1_2, s = mirror ? 0 : x * Math.SQRT1_2
    let last
    for (const [h, w, d, k, r = 0] of rows) {
      const a = w * 0.5, b = d * 0.5
      const outline = k
        ? [[-a + k, b], [a - k, b], [a, b - k], [a, -b + k], [a - k, -b], [-a + k, -b], [-a, -b + k], [-a, b - k]]
        : [[-a, b], [a, b], [a, -b], [-a, -b]]
      const points = outline.map(([u, v]) => [c * u + s * (v + r), h, -s * u + c * (v + r)])
      if (last) {
        for (let i = 0; i < points.length; i++) {
          const j = (i + 1) % points.length
          panel([last[i], last[j], points[j], points[i]], color, mirror)
        }
      } else panel(points.slice().reverse(), color, mirror)
      last = points
    }
    panel(last, color, mirror)
  }
  casting([[-0.009, 0.256, 0.256, 0.046], [-0.004, 0.270, 0.270, 0.050],
    [0.004, 0.270, 0.270, 0.050], [0.009, 0.256, 0.256, 0.046]], 0xd4dfef, 1)
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    casting([[-0.154, 0.020, 0.015, 0, 0.139], [-0.049, 0.020, 0.015, 0, 0.139]], 0x89909b, 0, x, z)
    casting([[-0.058, 0.034, 0.030, 0.005, 0.139], [-0.053, 0.051, 0.042, 0.007, 0.146],
      [-0.034, 0.051, 0.042, 0.007, 0.146], [-0.031, 0.046, 0.037, 0.006, 0.146]], 0x464b52, 0, x, z)
    casting([[-0.047, 0.032, 0.012, 0, 0.169], [-0.030, 0.032, 0.012, 0, 0.169]], 0xe2a057, 0, x, z)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  g.setAttribute('color', new Float32BufferAttribute(paint, 3))
  g.setAttribute('floatingPlate', new Float32BufferAttribute(layer, 1))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  g.boundingSphere.radius += 0.008
  return g
}

const lidBoxTsl = Fn(([a]) => {
  const q = abs(a)
  return max(q.x, q.y).add(max(float(0.0), float(0.014).sub(abs(q.x.sub(q.y)))).mul(0.25))
})

const lidMetalTsl = Fn(([ray, uvCoord, px, clock]) => {
  const az = atan(ray.x, ray.z.add(0.00001))
  const ripple = sin(uvCoord.x.mul(3.5).add(uvCoord.y.mul(2.2)).sub(clock.mul(1.87)))
    .add(sin(uvCoord.y.mul(4.1).add(clock.mul(1.31))).mul(0.54))
  const bank = sin(az.mul(2.0)).mul(0.23).add(ray.y.mul(0.30)).add(ripple.mul(0.076))
  const h = uvCoord.y.add(uvCoord.x.mul(0.32)).add(bank).add(sin(uvCoord.x.mul(3.0).add(clock)).mul(0.068))
  const w = max(float(0.032), px.mul(0.56))
  const ground = mix(vec3(0.002, 0.004, 0.009), vec3(0.047, 0.074, 0.13), smoothstep(0.03, 0.92, h))
  const sky = mix(vec3(1.04, 1.19, 1.30), vec3(0.13, 0.21, 0.33), smoothstep(0.0, 0.89, h.negate()))
  const c = mix(sky, ground, smoothstep(w.negate(), w, h))
  const cloud = h.add(0.48).add(uvCoord.x.mul(0.17)).sub(ripple.mul(0.065)).div(float(0.11).add(px.mul(0.37)))
  const glint = h.sub(0.69).add(ripple.mul(0.09)).div(float(0.062).add(px.mul(0.27)))
  return c.add(
    vec3(0.81, 0.93, 1.0).mul(exp(cloud.mul(cloud).negate()).mul(1.10).add(exp(glint.mul(glint).negate()).mul(0.63))),
  )
})

// The same moving aperture is used by the field, depth and shadow passes.
// The mesh survives material substitution, so read the firing state from it.
const lidState = new WeakMap()
const lidParam = (key, initial) => uniform(initial).onObjectUpdate(({object}) => lidState.get(object)[key].value)
const u = {
  lidClock: lidParam('lidClock', 0),
  lidHover: lidParam('lidHover', 0),
  lidOpen: lidParam('lidOpen', 0),
  lidAge: lidParam('lidAge', 1),
  lidCell: lidParam('lidCell', new Vector2()),
  lidSpacing: lidParam('lidSpacing', new Vector2()),
}

function lidNodes() {
  const aPlate = attribute('floatingPlate', 'float')
  const vLidFrame = varying(vec3(positionGeometry.x, positionGeometry.z, aPlate), 'vLidFrame')

  const lidGap = p => {
    const gap = lidBoxTsl(abs(p).sub(u.lidSpacing))
    const heat = float(1.0).sub(smoothstep(0.07, 0.56, u.lidAge))
    const activePort = lidBoxTsl(p.sub(u.lidCell)).sub(heat.mul(0.014))
    return min(gap, activePort).sub(u.lidOpen.mul(0.034))
  }

  const positionNode = positionLocal.add(vec3(0.0, aPlate.mul(u.lidHover), 0.0))
  const maskNode = vLidFrame.z.lessThanEqual(0.5)
    .or(u.lidOpen.lessThanEqual(0.001))
    .or(lidGap(vLidFrame.xy).greaterThanEqual(0.0))

  const outputNode = Fn(() => {
    const base = output
    const lidUV = vLidFrame.xy.div(0.135)
    const lidPx = min(float(0.42), max(length(dFdx(lidUV)), length(dFdy(lidUV))))

    const at = vLidFrame.xy.sub(u.lidCell).div(0.135)
    const wave = lidBoxTsl(at)
    const life = float(1.0).sub(smoothstep(0.36, 1.0, u.lidAge))
    const bands = vec2(wave.sub(0.32).sub(u.lidAge.mul(1.70))).add(vec2(0.0, 0.28))
    const width = max(float(0.043), lidPx.mul(0.56))
    const highs = exp(bands.mul(bands).div(width.mul(width)).negate())
    const crest = life.mul(dot(highs, vec2(1.0, 0.65)))
    const fold = life.mul(dot(highs.mul(bands).div(width), vec2(1.0, 0.8)))

    const ray = transformNormalByInverseViewMatrix(
      reflect(positionViewDirection.negate(), normalViewGeometry),
      cameraViewMatrix,
    )
    let sky = lidMetalTsl(ray, lidUV.add(at.mul(fold.mul(0.27))), lidPx, u.lidClock)
    sky = sky.mul(clamp(vec3(0.61).add(STAGE_HEMI_UNIFORMS.skyColor.mul(0.36)), vec3(0.66), vec3(1.28)))

    const edgeDist = abs(lidUV)
    const edge = max(max(edgeDist.x, edgeDist.y), edgeDist.x.add(edgeDist.y).add(0.26).mul(0.707107))
    const lip = smoothstep(float(0.902).sub(lidPx.mul(0.38)), 0.985, edge)
    const well = float(1.0).sub(smoothstep(0.0, float(0.004).add(lidPx.mul(0.055)), lidGap(vLidFrame.xy))).mul(u.lidOpen)
    const spark = exp(abs(wave.sub(0.36)).mul(-10.0)).mul(float(1.0).sub(smoothstep(0.03, 0.30, u.lidAge)))

    const mirrorCol = sky
      .add(min(base.rgb, vec3(1.5)).mul(0.12))
      .add(vec3(0.76, 0.88, 1.0).mul(lip.mul(0.78).add(well.mul(0.57)).add(crest.mul(1.52))))
      .add(vec3(3.8, 1.17, 0.23).mul(spark))

    return vec4(select(vLidFrame.z.greaterThan(0.5), mirrorCol, base.rgb), base.a)
  })()

  return {positionNode, maskNode, outputNode}
}

const nodes = lidNodes()
function makeLid(s, pod) {
  const [x, y, z] = pod.cells[0]
  const state = {
    lidClock: {value: 0}, lidHover: {value: 0}, lidOpen: {value: 0}, lidAge: {value: 1},
    lidCell: {value: new Vector2()}, lidSpacing: {value: new Vector2(Math.abs(x), Math.abs(z))},
  }
  const material = new MeshStandardNodeMaterial({vertexColors: true, roughness: 0.41, metalness: 0.65})
  Object.assign(material, nodes)
  hardware ??= cassette()
  const mesh = new Mesh(hardware, material)
  lidState.set(mesh, state)
  mesh.customDepthMaterial = new MeshBasicNodeMaterial({colorWrite: false, fog: false, toneMapped: false})
  mesh.customDepthMaterial.positionNode = nodes.positionNode
  mesh.customDepthMaterial.maskNode = nodes.maskNode
  mesh.name = s.sign < 0 ? '04A.MirrorLid.R' : '04A.MirrorLid.L'
  mesh.position.copy(s.start)
  mesh.position.y += y + stowed
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.renderOrder = RENDER_ORDER.OPAQUE_WORLD
  mesh.raycast = () => {}
  s.module.add(mesh)
  return {s, u: state, mesh, y0: mesh.position.y}
}

export class FloatingLids {
  constructor(rack) {
    this.rack = rack
    this.parts = rack.sides.map(s => makeLid(s, rack.pod))
    users++
  }
  update(time) {
    const {opening, pod} = this.rack
    const extension = jsSmoothstep(opening, 0.16, 0.94), open = jsSmoothstep(opening, 0.37, 0.89)
    for (const {s, u, mesh, y0} of this.parts) {
      let last = -Infinity, slot = 0
      for (let i = 0; i < s.cells.length; i++) {
        const fired = s.cells[i].fired
        if (fired > last && fired <= time) {last = fired; slot = i}
      }
      const clock = time + 0.92 * s.sign
      const age = Math.min(1, (time - last) / pulse)
      mesh.position.y = y0 + travel * extension
      u.lidClock.value = clock
      u.lidHover.value = 0.006 * Math.sin(3.9 * clock) - 0.004 * (1 - jsSmoothstep(age, 0.0, 0.5))
      u.lidOpen.value = open
      u.lidAge.value = age
      const cell = pod.cells[slot]
      u.lidCell.value.set(s.sign * cell[0], cell[2])
    }
  }
  dispose() {
    if (!this.parts.length) return
    for (const {s, mesh} of this.parts) {
      s.module.remove(mesh)
      mesh.customDepthMaterial?.dispose()
      mesh.material.dispose()
    }
    this.parts.length = 0
    if (--users === 0) {hardware.dispose(); hardware = null}
  }
}
