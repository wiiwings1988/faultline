import {Color, Vector2} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, uniformArray, texture3D, varying, positionGeometry,
  modelViewMatrix, instanceIndex, referenceAttribute,
  float, vec3, vec4, mat3, mat4,
  mix, smoothstep, clamp, step, exp, sqrt, max, dot, normalize, length,
  If, Loop, Discard, select,
} from 'three/tsl'

// Fixed-capacity shared uniforms updated per-object so every Rupture, VaporTrail, and JetDust
// reuses one cached TSL graph per (noiseField, isRupture) and never triggers WebGPU shader rebuilds.
const MAX_CLOUD_INSTANCES = 24
const _cloudStateVecs = Array.from({length: MAX_CLOUD_INSTANCES}, () => new Vector2())

function resolveCloudConfig(object, material) {
  if (material?.cloudConfig) return material.cloudConfig
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.cloudConfig) return objMat[i].cloudConfig
    }
  } else if (objMat?.cloudConfig) {
    return objMat.cloudConfig
  }
  return null
}

const _cloudAgeSeedArr = uniformArray(_cloudStateVecs, 'vec2').onObjectUpdate(({object, material}) => {
  const cfg = resolveCloudConfig(object, material)
  const states = cfg?.states
  const count = states ? Math.min(MAX_CLOUD_INSTANCES, states.length >> 1) : 0
  for (let i = 0; i < count; i++) {
    _cloudStateVecs[i].set(states[2 * i], states[2 * i + 1])
  }
})
const _cloudIgnitionU = uniform(1.0).onObjectUpdate(({object, material}) => {
  const cfg = resolveCloudConfig(object, material)
  return cfg ? cfg.ignition : 1.0
})
const _cloudTintU = uniform(new Color(0x302c29)).onObjectUpdate(({object, material}, self) => {
  const cfg = resolveCloudConfig(object, material)
  if (cfg) self.value.copy(cfg.tint)
  else self.value.setHex(0x302c29)
})

const _vCloudState = varying(_cloudAgeSeedArr.element(instanceIndex), 'vCloudState')
const _vCloudEntry = varying(positionGeometry, 'vCloudEntry')
const _cloudRayNode = Fn((_, builder) => {
  const obj = builder.object
  const instMat = obj?.instanceMatrix ? referenceAttribute('instanceMatrix', 'mat4') : mat4()
  const viewMat = modelViewMatrix.mul(instMat)
  // Support both the orthographic battle camera and the perspective main-menu diorama camera.
  const viewPos = viewMat.mul(vec4(positionGeometry, 1.0))
  const viewDir = builder.camera?.isPerspectiveCamera ? normalize(viewPos.xyz) : vec3(0.0, 0.0, -1.0)
  return normalize(mat3(viewMat).inverse().mul(viewDir))
})()
const _vCloudRay = varying(_cloudRayNode, 'vCloudRay')

const _cloudNodeCache = new WeakMap()
const _cloudMaterialPool = new WeakMap()
const _cloudPoolMeta = new WeakMap()
const _idleCloudStates = new Float32Array(2)
const _idleCloudConfig = {states: _idleCloudStates, ignition: 1, tint: new Color(0x302c29)}

function getCloudNodes(fieldTex, isRupture) {
  let perField = _cloudNodeCache.get(fieldTex)
  if (!perField) {
    perField = new Map()
    _cloudNodeCache.set(fieldTex, perField)
  }
  const key = isRupture ? 1 : 0
  let cached = perField.get(key)
  if (cached) return cached

  const noise3d = texture3D(fieldTex)
  const out = Fn(() => {
    const entry = _vCloudEntry
    const ray = normalize(_vCloudRay)
    const mid = dot(entry, ray).negate()
    const d = float(0.25).sub(dot(entry, entry)).add(mid.mul(mid))
    If(d.lessThanEqual(0.0), () => { Discard() })

    const age = _vCloudState.x
    const seed = _vCloudState.y
    const halfSpan = sqrt(max(d, 1e-6))
    // 10-step integration preserves full chord optical depth (2*halfSpan/10 = halfSpan/5) at 29% fewer 3D fetches.
    const stepSize = halfSpan.div(5.0)
    const offset = mid.sub(halfSpan).add(stepSize.mul(0.5)).toVar()
    const density = float(0.0).toVar()
    const ridgeAcc = float(0.0).toVar()

    Loop(10, () => {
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
      const hot = _cloudIgnitionU.mul(float(1.0).sub(smoothstep(0.015, 0.23, age))).mul(step(0.0, seed))
      const dustCol = mix(vec3(0.21, 0.18, 0.15), vec3(0.5, 0.47, 0.43), age)
      const sootCol = mix(_cloudTintU, vec3(0.20, 0.22, 0.25), age)
      const smoke = select(seed.lessThan(0.0), dustCol, sootCol)
        .mul(float(0.76).add(crease.mul(0.42)))
      const lit = mix(smoke, vec3(2.85, 0.56, 0.038), hot.mul(float(0.52).add(density.mul(1.15)).add(crease.mul(0.35))))
      opacity.mulAssign(mix(0.56, 1.0, _cloudIgnitionU))
      return vec4(lit, opacity)
    }
    const smoke = mix(_cloudTintU, vec3(0.63, 0.70, 0.77), float(0.30).add(age.mul(0.48))).mul(float(0.84).add(crease.mul(0.28)))
    return vec4(smoke, opacity)
  })()

  cached = {colorNode: out.rgb, opacityNode: out.a, noise3d}
  perField.set(key, cached)
  return cached
}

// Both kinds of smoke integrate the same 3D field in TSL (WGSL on WebGPU, GLSL on WebGL2).
export function cloudMaterial(asset, tintHex, states, style) {
  const isRupture = Boolean(style)
  const ignition = style === 'char' ? 0 : 1
  const fieldTex = asset.field
  const poolKey = isRupture ? 1 : 0
  const nodes = getCloudNodes(fieldTex, isRupture)

  const poolBuckets = _cloudMaterialPool.get(fieldTex)
  const poolList = poolBuckets?.get(poolKey)
  let mat = poolList?.length ? poolList.pop() : null
  if (!mat) {
    mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    mat.colorNode = nodes.colorNode
    mat.opacityNode = nodes.opacityNode
    mat.cloudConfig = {states, ignition, tint: new Color(tintHex)}
    _cloudPoolMeta.set(mat, {fieldTex, poolKey})
  } else {
    mat.cloudConfig.states = states
    mat.cloudConfig.ignition = ignition
    mat.cloudConfig.tint.set(tintHex)
  }
  mat.uniforms = {ignition: _cloudIgnitionU, noiseMap: nodes.noise3d, tint: _cloudTintU, ageSeed: {value: states}}
  return mat
}

// Return cloud materials to the pool instead of calling mat.dispose() so NodeManager
// never drops usedTimes to 0 and never evicts the compiled cloud pipeline from nodeBuilderCache.
export function releaseCloudMaterial(mat) {
  if (!mat) return
  const meta = _cloudPoolMeta.get(mat)
  if (meta) {
    let buckets = _cloudMaterialPool.get(meta.fieldTex)
    if (!buckets) {
      buckets = new Map()
      _cloudMaterialPool.set(meta.fieldTex, buckets)
    }
    let list = buckets.get(meta.poolKey)
    if (!list) {
      list = []
      buckets.set(meta.poolKey, list)
    }
    if (list.length < 16) {
      mat.cloudConfig = {states: _idleCloudConfig.states, ignition: _idleCloudConfig.ignition, tint: mat.cloudConfig?.tint ?? new Color(0x302c29)}
      if (!list.includes(mat)) list.push(mat)
      return
    }
  }
  mat.dispose()
}
