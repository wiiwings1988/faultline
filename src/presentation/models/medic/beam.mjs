import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, attribute, varying, positionGeometry, uv,
  modelViewMatrix, cameraProjectionMatrix,
  float, vec2, vec3, vec4, mat3,
  mix, smoothstep, sin, cos, fract, exp, sqrt, min, max, dot, normalize, length, distance,
  If, Discard, select,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

function makeFlowFns(originU, patientU, nozzleU) {
  const flow = t => {
    const delta = patientU.sub(originU)
    const reach = length(delta)
    const bend = nozzleU.mul(reach).sub(delta).mul(min(0.72, float(0.52).div(max(0.001, reach))))
    const omt = float(1.0).sub(t)
    return mix(originU, patientU, t)
      .add(bend.mul(t).mul(omt).mul(omt))
      .add(vec3(0.0, min(0.31, reach.mul(0.085)).mul(t).mul(omt), 0.0))
  }
  const spread = t => {
    const grow = smoothstep(0.0, 0.72, t)
    return float(0.07).add(grow.mul(0.19)).sub(smoothstep(0.77, 1.0, t).mul(0.07))
  }
  return {flow, spread}
}

function motes() {
  const g = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const seeds = []
  const add = (count, kind) => {
    for (let i = 0; i < count; i++) {
      seeds.push((i * 0.618034) % 1, (i * 0.414214 + 0.22) % 1, (i * 0.754878 + 0.15) % 1, kind)
    }
  }
  add(52, 0) // stream
  add(8, 1)  // rising motes
  add(1, 2)  // emitter
  add(1, 3)  // receiver
  g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 4))
  g.instanceCount = seeds.length / 4
  return g
}

export class RescueBeam {
  constructor(parent) {
    this.mesh = new T.Group()
    this.mesh.name = 'Treatment'
    parent.add(this.mesh)

    const originU = uniform(new T.Vector3())
    const patientU = uniform(new T.Vector3())
    const nozzleU = uniform(new T.Vector3())
    const ageU = uniform(0)
    this.uniforms = {origin: originU, patient: patientU, nozzle: nozzleU, age: ageU}

    const {flow, spread} = makeFlowFns(originU, patientU, nozzleU)

    // 1. Translucent mist ribbon
    const ribbon = varying(uv(), 'vBeamRibbon')
    const mistMat = new MeshBasicNodeMaterial({
      blending: T.NormalBlending,
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
      side: T.DoubleSide, forceSinglePass: true,
    })
    mistMat.vertexNode = Fn(() => {
      const t = uv().y
      const pos = modelViewMatrix.mul(vec4(flow(t), 1.0)).xyz.toVar()
      const tangent = mat3(modelViewMatrix).mul(flow(t.add(0.01)).sub(flow(t.sub(0.01))))
      const dir = select(length(tangent.xy).greaterThan(0.0001), normalize(tangent.xy), vec2(0.0, 1.0))
      const viewScale = length(modelViewMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz)
      const radius = spread(t).mul(viewScale)
      pos.xy.addAssign(vec2(dir.y.negate(), dir.x).mul(uv().x.mul(2.0).sub(1.0)).mul(radius))
      return cameraProjectionMatrix.mul(vec4(pos, 1.0))
    })()
    const mistOut = Fn(() => {
      const t = ribbon.y
      const phase = t.mul(17.0).sub(ageU.mul(9.0))
      const x = ribbon.x.mul(2.0).sub(1.0)
      const edge = max(0.0, float(1.0).sub(x.mul(x)))
      const drift = sin(phase).mul(0.21).add(sin(phase.mul(1.61).add(x.mul(2.0))).mul(0.12))
      const dx = x.sub(drift)
      const haze = edge.mul(edge).mul(float(0.17).add(exp(dx.mul(dx).mul(-6.0)).mul(0.26)))
        .mul(float(0.79).add(cos(phase.add(sin(x.mul(11.0).add(ageU)).mul(0.7))).mul(0.21)))
        .mul(smoothstep(0.0, 0.04, t)).mul(float(1.0).sub(smoothstep(0.86, 1.0, t)))
      return vec4(mix(vec3(0.015, 0.53, 0.28), vec3(0.08, 0.98, 0.54), edge.mul(edge)), haze)
    })()
    mistMat.colorNode = mistOut.rgb
    mistMat.opacityNode = mistOut.a

    const mistMesh = new T.Mesh(new T.PlaneGeometry(1, 1, 1, 20), mistMat)
    mistMesh.frustumCulled = false
    mistMesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
    mistMesh.raycast = () => {}
    this.mesh.add(mistMesh)

    // 2. Seeded camera-facing motes
    const aSeed = attribute('seed', 'vec4')
    const vDisc = varying(positionGeometry.xy.mul(2.0), 'vBeamDisc')
    const vLight = varying(vec2(0.0), 'vBeamLight')

    const moteMat = new MeshBasicNodeMaterial({
      blending: T.AdditiveBlending,
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
      side: T.DoubleSide, forceSinglePass: true,
    })
    moteMat.vertexNode = Fn(() => {
      const kind = aSeed.w
      const size = float(0.1).toVar()
      const alpha = float(0.0).toVar()
      const center = vec3(0.0).toVar()
      const pulse = cos(ageU.mul(9.0)).mul(0.5).add(0.5)
      const reach = distance(originU, patientU)
      const span = smoothstep(0.05, 1.65, reach)

      If(kind.lessThan(0.5), () => {
        const t = fract(aSeed.x.add(ageU.mul(float(1.12).add(aSeed.y.mul(0.53)))))
        const angle = aSeed.y.mul(6.283185).add(t.mul(float(1.2).add(aSeed.z.mul(3.0))))
        const r = spread(t).mul(sqrt(max(aSeed.z, 0.0))).mul(float(0.49).add(span.mul(0.48)))
        center.assign(flow(t).add(vec3(cos(angle), sin(angle), sin(angle.add(aSeed.x.mul(6.0))).mul(0.25)).mul(r)))
        size.assign(mix(0.053, 0.15, aSeed.x.mul(aSeed.x)).mul(float(0.72).add(span.mul(0.28))))
        alpha.assign(float(0.34).add(aSeed.y.mul(0.62)).mul(smoothstep(0.0, 0.055, t)).mul(float(1.0).sub(smoothstep(0.88, 1.0, t))).mul(float(0.28).add(span.mul(0.72))))
      }).ElseIf(kind.lessThan(1.5), () => {
        const t = fract(aSeed.x.add(ageU.mul(float(1.65).add(aSeed.z.mul(0.7)))))
        const a = aSeed.y.mul(6.283185)
        center.assign(patientU.add(vec3(cos(a).mul(float(0.07).add(t.mul(0.16))), t.mul(float(0.29).add(aSeed.z.mul(0.28))), sin(a).mul(0.14))))
        size.assign(float(0.11).add(aSeed.z.mul(0.075)))
        alpha.assign(sin(t.mul(3.14159)).mul(0.84))
      }).Else(() => {
        const source = kind.lessThan(2.5)
        center.assign(select(source, originU, patientU))
        size.assign(select(source, float(0.50), float(0.76).add(pulse.mul(0.12))))
        alpha.assign(select(source, float(0.80), float(0.52).add(pulse.mul(0.23))))
      })

      const pos = modelViewMatrix.mul(vec4(center, 1.0))
      const viewScale = length(modelViewMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz)
      vLight.assign(vec2(alpha, kind))
      return cameraProjectionMatrix.mul(vec4(pos.xy.add(positionGeometry.xy.mul(size).mul(viewScale)), pos.z, pos.w))
    })()
    const moteOut = Fn(() => {
      const d = dot(vDisc, vDisc)
      If(d.greaterThan(1.0), () => { Discard() })
      const core = exp(d.mul(-11.0))
      const skirt = float(1.0).sub(d).mul(float(1.0).sub(d))
      const power = select(vLight.y.greaterThan(1.5), skirt.mul(0.41).add(core.mul(0.59)), skirt.mul(0.26).add(core.mul(0.91)))
      const tint = mix(vec3(0.018, 0.96, 0.42), vec3(0.68, 1.0, 0.88), core.mul(0.87))
      return vec4(tint, vLight.x.mul(power))
    })()
    moteMat.colorNode = moteOut.rgb
    moteMat.opacityNode = moteOut.a

    const moteMesh = new T.Mesh(motes(), moteMat)
    moteMesh.frustumCulled = false
    moteMesh.renderOrder = RENDER_ORDER.VFX_GLOW
    moteMesh.raycast = () => {}
    this.mesh.add(moteMesh)
  }

  link(emitter, point, radius, time) {
    const {origin, patient, nozzle, age} = this.uniforms
    origin.value.setFromMatrixPosition(emitter.matrixWorld)
    nozzle.value.set(0, 0, 1).transformDirection(emitter.matrixWorld)
    const parent = this.mesh.parent
    parent.worldToLocal(patient.value.copy(point))
    const gap = patient.value.distanceTo(origin.value)
    patient.value.lerp(origin.value, Math.min(0.65, radius / (parent.scale.x * Math.max(0.001, gap))))
    age.value = time
    this.mesh.visible = true
  }

  dispose() {
    this.mesh.removeFromParent()
    for (const layer of this.mesh.children) {
      layer.geometry.dispose()
      layer.material.dispose()
    }
  }
}
