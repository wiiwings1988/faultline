import {BufferAttribute, Vector3} from 'three'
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
    this.age = uniform(0)
    this.seed = uniform((id * 0.61803398875) % 1)
  }

  _buildRimAndPit() {
    const vSuitBind = varying(attribute('suitBind', 'vec3'), 'vSuitBind')
    const woundAge = this.age
    const woundSeed = this.seed
    const melt = this.key === 'disintegrate'
    if (melt) {
      const compute = Fn(() => {
        const p = vSuitBind.add(vec3(woundSeed, 0.0, 0.0))
        const pit = coalNoiseTsl(p.mul(3.8))
          .mul(0.56)
          .add(coalNoiseTsl(p.mul(13.0)).mul(0.27))
          .add(coalNoiseTsl(p.mul(29.0)).mul(0.17))
        const rim = pit
          .sub(smoothstep(0.08, 2.34, woundAge).mul(0.92))
          .add(0.15)
          .sub(vSuitBind.y.mul(0.22))
          .add(float(1.0).sub(smoothstep(0.0, 0.42, woundAge)).mul(0.73))
        return vec3(rim, pit, 1.0)
      })
      return {melt: true, compute}
    }
    const compute = Fn(() => {
      const mirrorX = select(woundSeed.lessThan(0.5), float(-1.0), float(1.0))
      const p = vec3(vSuitBind.x.mul(mirrorX), vSuitBind.y, vSuitBind.z)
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
    return {melt: false, compute}
  }

  applyToMaterial(mat) {
    const {melt, compute} = this._buildRimAndPit()
    chainMaskNode(mat, compute().x.greaterThanEqual(0.0))

    const prevOut = getBaseOutput(mat)
    const woundAge = this.age
    mat.outputNode = Fn(() => {
      const base = prevOut
      const data = compute()
      const rim = data.x
      const pit = data.y
      if (melt) {
        const etch = float(1.0).sub(smoothstep(0.035, 0.25, rim))
        const fizz = float(1.0).sub(smoothstep(0.005, 0.078, rim))
        const col = mix(base.rgb, base.rgb.mul(vec3(0.32, 0.55, 0.09)), etch).add(
          vec3(0.16, 0.57, 0.012).mul(fizz).mul(float(0.78).add(sin(woundAge.mul(17.0).add(pit.mul(18.0))).mul(0.22))),
        )
        return vec4(col, base.a)
      }
      const col = mix(vec3(0.19, 0.013, 0.004), base.rgb, smoothstep(0.01, 0.12, rim))
      return vec4(col, base.a)
    })()
  }
}
