import {BufferAttribute, Vector2, Vector3} from 'three'
import {
  Fn,
  atan,
  attribute,
  cos,
  float,
  length,
  min,
  mix,
  select,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {chainMaskNode, coalNoiseTsl, getBaseOutput} from '../tsl-node-material.mjs'

// Shared per-object wound uniform: vec2(age, seed), shadow-pass safe via `object.material` fallback.
// Keeping the TSL graph shared lets cached Remains materials hit 100% nodeBuilderCache.
function resolveWoundParams(object, material) {
  if (material?.deathSurfaceParams) return material.deathSurfaceParams
  const objMat = object?.material
  if (Array.isArray(objMat)) {
    for (let i = 0; i < objMat.length; i++) {
      if (objMat[i]?.deathSurfaceParams) return objMat[i].deathSurfaceParams
    }
  } else if (objMat?.deathSurfaceParams) {
    return objMat.deathSurfaceParams
  }
  return null
}

const _woundRef = uniform(new Vector2(0, 0)).onObjectUpdate(({object, material}, self) => {
  const src = resolveWoundParams(object, material)
  if (src) self.value.copy(src)
  else self.value.set(0, 0)
})
const _vSuitBind = varying(attribute('suitBind', 'vec3'), 'vSuitBind')

const _meltCompute = Fn(() => {
  const woundAge = _woundRef.x
  const woundSeed = _woundRef.y
  const p = _vSuitBind.add(vec3(woundSeed, 0.0, 0.0))
  const pit = coalNoiseTsl(p.mul(3.8))
    .mul(0.56)
    .add(coalNoiseTsl(p.mul(13.0)).mul(0.27))
    .add(coalNoiseTsl(p.mul(29.0)).mul(0.17))
  const rim = pit
    .sub(smoothstep(0.08, 2.34, woundAge).mul(0.92))
    .add(0.15)
    .sub(_vSuitBind.y.mul(0.22))
    .add(float(1.0).sub(smoothstep(0.0, 0.42, woundAge)).mul(0.73))
  return vec3(rim, pit, 1.0)
})

const _cleaveCompute = Fn(() => {
  const woundAge = _woundRef.x
  const woundSeed = _woundRef.y
  const mirrorX = select(woundSeed.lessThan(0.5), float(-1.0), float(1.0))
  const p = vec3(_vSuitBind.x.mul(mirrorX), _vSuitBind.y, _vSuitBind.z)
  const chips = coalNoiseTsl(p.mul(14.0))
    .mul(0.064)
    .add(coalNoiseTsl(p.mul(33.0)).mul(0.024))
  const upper = length(p.sub(vec3(0.34, 2.60, 0.12)).mul(vec3(0.85, 1.0, 0.87)))
  const lower = length(p.sub(vec3(-0.61, 1.94, -0.25)).mul(vec3(0.91, 0.88, 0.86)))
  const teeth = cos(atan(p.z.add(0.14), p.x.add(0.01)).mul(16.0)).mul(0.038)
  const rim = min(
    upper.sub(smoothstep(0.035, 0.42, woundAge).mul(1.50)),
    lower.sub(smoothstep(0.34, 0.77, woundAge).mul(1.31)),
  )
    .add(chips)
    .add(teeth)
  return vec3(rim, 0.0, 0.0)
})

const _meltKeepMask = _meltCompute().x.greaterThanEqual(0.0)
const _cleaveKeepMask = _cleaveCompute().x.greaterThanEqual(0.0)

// A common bind-space position across rigid parts keeps the cut attached to
// each shell as the suit falls. The depth and colour passes share one mask.
export function prepareDeathSurface(geometry, bones) {
  const {position, skinIndex} = geometry.attributes
  const points = new Float32Array(position.count * 3)
  const p = new Vector3()
  for (let i = 0; i < position.count; i++) {
    const b = bones[skinIndex.getX(i)]
    p.fromBufferAttribute(position, i).applyMatrix4(b.matrixWorld).toArray(points, 3 * i)
  }
  geometry.setAttribute('suitBind', new BufferAttribute(points, 3))
}

export class DeathSurface {
  constructor(type, id) {
    this.key = type
    this.params = new Vector2(0, (id * 0.61803398875) % 1)
    this.age = {
      get value() { return this._p.x },
      set value(v) { this._p.x = v },
      _p: this.params,
    }
  }

  setAge(v) {
    this.params.x = v
  }

  bindToMaterial(mat) {
    mat.deathSurfaceParams = this.params
  }

  applyToMaterial(mat) {
    this.bindToMaterial(mat)
    const melt = this.key === 'disintegrate'
    const compute = melt ? _meltCompute : _cleaveCompute
    chainMaskNode(mat, melt ? _meltKeepMask : _cleaveKeepMask)

    const prevOut = getBaseOutput(mat)
    mat.outputNode = Fn(() => {
      const base = prevOut
      const data = compute()
      const rim = data.x
      const pit = data.y
      if (melt) {
        const etch = float(1.0).sub(smoothstep(0.035, 0.25, rim))
        const fizz = float(1.0).sub(smoothstep(0.005, 0.078, rim))
        const col = mix(base.rgb, base.rgb.mul(vec3(0.32, 0.55, 0.09)), etch).add(
          vec3(0.16, 0.57, 0.012).mul(fizz).mul(float(0.78).add(sin(_woundRef.x.mul(17.0).add(pit.mul(18.0))).mul(0.22))),
        )
        return vec4(col, base.a)
      }
      const col = mix(vec3(0.19, 0.013, 0.004), base.rgb, smoothstep(0.01, 0.12, rim))
      return vec4(col, base.a)
    })()
  }
}
