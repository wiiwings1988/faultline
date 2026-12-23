import {Color, DynamicDrawUsage, Vector2, WebGPUCoordinateSystem} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, uniformArray, texture3D, varying, positionGeometry,
  modelViewMatrix, cameraProjectionMatrix, instanceIndex,
  instancedDynamicBufferAttribute, instancedBufferAttribute,
  float, vec2, vec3, vec4, mat3, mat4,
  mix, smoothstep, clamp, step, exp, sqrt, min, max, dot, normalize, length,
  If, Loop, Discard, select,
} from 'three/tsl'

// Both kinds of smoke integrate the same 3D field in TSL (WGSL on WebGPU, GLSL on WebGL2).
export function cloudMaterial(asset, tintHex, states, style) {
  const count = Math.max(1, Math.floor(states.length / 2))
  const stateVecs = Array.from({length: count}, () => new Vector2())
  const ageSeedArr = uniformArray(stateVecs, 'vec2').onObjectUpdate(() => {
    for (let i = 0; i < count; i++) {
      stateVecs[i].set(states[2 * i], states[2 * i + 1])
    }
  })
  const ignitionU = uniform(style === 'char' ? 0 : 1)
  const tintU = uniform(new Color(tintHex))
  const noise3d = texture3D(asset.field)
  const isRupture = Boolean(style)

  const vState = varying(ageSeedArr.element(instanceIndex), 'vCloudState')
  const vEntry = varying(positionGeometry, 'vCloudEntry')
  const rayNode = Fn((_, builder) => {
    const obj = builder.object
    const instMat = obj?.instanceMatrix
      ? (obj.instanceMatrix.usage === DynamicDrawUsage
        ? instancedDynamicBufferAttribute(obj.instanceMatrix)
        : instancedBufferAttribute(obj.instanceMatrix))
      : mat4()
    const viewMat = modelViewMatrix.mul(instMat)
    return normalize(mat3(viewMat).inverse().mul(vec3(0.0, 0.0, -1.0)))
  })()
  const vRay = varying(rayNode, 'vCloudRay')

  const out = Fn(() => {
    const entry = vEntry
    const ray = normalize(vRay)
    const mid = dot(entry, ray).negate()
    const d = float(0.25).sub(dot(entry, entry)).add(mid.mul(mid))
    If(d.lessThanEqual(0.0), () => { Discard() })

    const age = vState.x
    const seed = vState.y
    const halfSpan = sqrt(max(d, 1e-6))
    const stepSize = halfSpan.div(7.0)
    const offset = mid.sub(halfSpan).add(stepSize.mul(0.5)).toVar()
    const density = float(0.0).toVar()
    const ridgeAcc = float(0.0).toVar()

    Loop(14, () => {
      const p = entry.add(ray.mul(offset))
      const uvw = p.mul(0.78).add(vec3(seed, age.mul(-0.24), age.mul(0.17)))
      const curl = noise3d.sample(uvw).level(0).xyz.sub(0.5)
      const grain = noise3d.sample(uvw.mul(2.65).add(curl.mul(0.38))).level(0).x.sub(0.5)
      const micro = noise3d.sample(uvw.mul(5.6).add(curl.mul(0.52))).level(0).y.sub(0.5)
      const edge = float(1.0).sub(smoothstep(0.15, 0.49, length(p.add(curl.mul(0.32)).add(micro.mul(0.05)))))
      const field = curl.z.add(grain.mul(0.68)).add(micro.mul(0.34)).add(0.14).sub(age.mul(0.19))
      const rho = edge.mul(float(1.0).sub(smoothstep(0.39, 0.5, length(p)))).mul(smoothstep(-0.29, 0.21, field))
      density.addAssign(rho.mul(stepSize))
      ridgeAcc.addAssign(rho.mul(smoothstep(0.02, 0.28, field)).mul(stepSize))
      offset.addAssign(stepSize)
    })

    const fade = smoothstep(0.0, 0.035, age).mul(float(1.0).sub(smoothstep(0.42, 1.0, age)))
    const opacity = float(1.0).sub(exp(density.mul(-4.1))).mul(fade).mul(0.72).toVar()
    If(opacity.lessThan(0.004), () => { Discard() })

    const crease = clamp(ridgeAcc.div(max(0.02, density)), 0.0, 1.0)
    if (isRupture) {
      const hot = ignitionU.mul(float(1.0).sub(smoothstep(0.015, 0.23, age))).mul(step(0.0, seed))
      const dustCol = mix(vec3(0.21, 0.18, 0.15), vec3(0.5, 0.47, 0.43), age)
      const sootCol = mix(tintU, vec3(0.20, 0.22, 0.25), age)
      const smoke = select(seed.lessThan(0.0), dustCol, sootCol)
        .mul(float(0.76).add(crease.mul(0.42)))
      const lit = mix(smoke, vec3(2.85, 0.56, 0.038), hot.mul(float(0.52).add(density.mul(1.15)).add(crease.mul(0.35))))
      opacity.mulAssign(mix(0.56, 1.0, ignitionU))
      return vec4(lit, opacity)
    }
    const smoke = mix(tintU, vec3(0.63, 0.70, 0.77), float(0.30).add(age.mul(0.48))).mul(float(0.84).add(crease.mul(0.28)))
    return vec4(smoke, opacity)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  mat.uniforms = {ignition: ignitionU, noiseMap: noise3d, tint: tintU, ageSeed: {value: states}}
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}
