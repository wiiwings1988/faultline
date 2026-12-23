import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, attribute, varying, positionGeometry, uv, frontFacing,
  modelViewMatrix, cameraProjectionMatrix,
  float, vec3, vec4,
  mix, smoothstep, abs, sin, cos, fract, exp, min, max, dot, length, fwidth, select,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

const TAU = 6.28318530718
const contour = h => float(0.71).add(sin(h.mul(3.14159)).mul(0.33)).sub(smoothstep(0.76, 1.0, h).mul(0.22))

function glintGeometry() {
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const data = []
  for (let i = 0; i < 32; i++) data.push((i * 0.618 + 0.1) % 1, (i * 0.38197) % 1, (i * 0.75488 + 0.5) % 1, 0)
  for (let i = 0; i < 4; i++) data.push(i * 0.25 + 0.08, (i * 0.75 + 0.06) % 1, 0.56, 1)
  g.setAttribute('flight', new T.InstancedBufferAttribute(new Float32Array(data), 4))
  g.instanceCount = data.length / 4
  return g
}

export class RecoveryAura {
  root = new T.Group()
  clock = uniform(0)

  constructor() {
    this.root.name = 'MedicRecovery'
    const clockU = this.clock

    // 1. Rising broken veil cylinder
    const vFlow = varying(uv(), 'vRecFlow')
    const veilMat = new MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
      side: T.DoubleSide, forceSinglePass: true,
    })
    veilMat.positionNode = Fn(() => {
      const h = uv().y
      const angle = uv().x.mul(TAU)
      const swell = cos(angle.mul(3.0).sub(clockU.mul(4.0)).add(h.mul(6.0))).mul(0.025)
      const rad = contour(h).add(swell)
      return vec3(positionGeometry.x.mul(rad), float(0.012).add(h.mul(1.12)), positionGeometry.z.mul(rad))
    })()
    const veilOut = Fn(() => {
      const h = vFlow.y
      const a = vFlow.x.mul(TAU)
      const phase = h.mul(1.67).add(vFlow.x).sub(clockU.mul(0.82)).add(sin(a.mul(2.0).add(h.mul(9.0)).sub(clockU.mul(3.0))).mul(0.027))
      const ribbon = abs(fract(phase.add(0.5)).sub(0.5))
      const crest = float(1.0).sub(smoothstep(0.004, 0.039, ribbon))
      const feather = float(1.0).sub(smoothstep(0.0, 0.235, ribbon))
      const shafts = sin(a.mul(13.0).add(sin(a.mul(4.0).sub(clockU.mul(1.9))).mul(2.5)).add(h.mul(2.8)).sub(clockU.mul(1.1))).mul(0.5).add(0.5)
      const win = smoothstep(0.0, 0.17, h).mul(float(1.0).sub(smoothstep(0.69, 1.0, h)))
      const broken = float(0.58).add(cos(a.mul(2.0).sub(clockU.mul(3.1)).add(h.mul(5.0))).mul(0.42))
      const alpha0 = win.mul(float(0.044).add(shafts.mul(shafts).mul(0.085)).add(feather.mul(0.24).add(crest.mul(0.41)).mul(broken)))
      const alpha = select(frontFacing, alpha0, alpha0.mul(0.57))
      const mint = mix(vec3(0.004, 0.48, 0.19), vec3(0.045, 0.96, 0.49), feather)
      const col = mix(mint, vec3(0.55, 1.0, 0.86), crest.mul(broken))
      return vec4(col, alpha)
    })()
    veilMat.colorNode = veilOut.rgb
    veilMat.opacityNode = veilOut.a

    const veilMesh = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 48, 12, true), veilMat)
    veilMesh.frustumCulled = false
    veilMesh.raycast = () => {}
    veilMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
    this.root.add(veilMesh)

    // 2. Orbiting healing crosses & motes
    const aFlight = attribute('flight', 'vec4')
    const vDisc = varying(positionGeometry.xy.mul(2.0), 'vRecDisc')
    const vPower = varying(float(0.0), 'vRecPower')
    const vSign = varying(aFlight.w, 'vRecSign')

    const glintMat = new MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
      side: T.DoubleSide, forceSinglePass: true,
    })
    glintMat.vertexNode = Fn(() => {
      const h = fract(aFlight.x.add(clockU.mul(float(0.54).add(aFlight.z.mul(0.22)))))
      const angle = aFlight.y.mul(TAU).sub(clockU.mul(0.92)).add(sin(h.mul(TAU).add(aFlight.x.mul(4.0))).mul(0.19))
      const r = contour(h).mul(float(0.90).add(aFlight.z.mul(0.21)).add(aFlight.w.mul(0.08)))
      const centre = vec3(r.mul(sin(angle)), float(0.045).add(h.mul(1.105)), r.mul(cos(angle)))
      const pwr = smoothstep(0.0, 0.16, h).mul(float(1.0).sub(smoothstep(0.69, 1.0, h)))
      vPower.assign(pwr)
      const size = mix(float(0.028).add(aFlight.z.mul(0.053)), float(0.235).add(aFlight.z.mul(0.055)), aFlight.w)
      const viewScaleY = length(modelViewMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz)
      const p = modelViewMatrix.mul(vec4(centre, 1.0))
      return cameraProjectionMatrix.mul(vec4(p.xy.add(positionGeometry.xy.mul(size).mul(float(0.67).add(pwr.mul(0.33))).mul(viewScaleY)), p.z, p.w))
    })()
    const glintOut = Fn(() => {
      const q = abs(vDisc)
      const d = dot(q, q)
      const halo = max(0.0, float(1.0).sub(d))
      const edge = max(min(q.x, q.y).sub(0.152), max(q.x, q.y).sub(0.53))
      const aa = max(0.018, fwidth(edge).mul(0.65))
      const crossShape = float(1.0).sub(smoothstep(aa.negate(), aa, edge))
      const core = mix(exp(d.mul(-8.0)), crossShape, vSign)
      const alpha = vPower.mul(halo.mul(halo).mul(0.53).add(core.mul(0.90)))
      const col = mix(vec3(0.008, 0.72, 0.30), vec3(0.78, 1.0, 0.94), core)
      return vec4(col, min(0.98, alpha))
    })()
    glintMat.colorNode = glintOut.rgb
    glintMat.opacityNode = glintOut.a

    const glintMesh = new T.Mesh(glintGeometry(), glintMat)
    glintMesh.frustumCulled = false
    glintMesh.raycast = () => {}
    glintMesh.renderOrder = RENDER_ORDER.VFX_GLOW
    this.root.add(glintMesh)
  }

  update(time, height, radius) {
    this.clock.value = time
    const width = T.MathUtils.clamp(radius * 1.12, height * 0.49, height * 0.68)
    this.root.scale.set(width, height, width)
  }

  dispose() {
    this.root.removeFromParent()
    for (const mesh of this.root.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
