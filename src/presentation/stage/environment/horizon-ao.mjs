import {
  Fn, If, Loop, abs, clamp, dot, float, floor, fract, int, max, min,
  normalize, screenUV, select, smoothstep, sqrt, vec2, vec3,
} from 'three/tsl'

// Orthographic view space with Y pointing down the display and Z towards
// the eye. Both backends expose sampled depth in [0,1]. A unit step along
// each screen axis spans aoPitch world units, independent of the map size.
export function horizonAO(u) {
  const depth = p => float(u.zMap.sample(p).level(0))
  return Fn(() => {
    const pixel = u.px
    const pitch = u.aoPitch
    // Use the upper-left pixel of each 2x2 cell. Rounding the midpoint
    // directly can select different texels at odd render resolutions.
    const center = floor(screenUV.mul(u.aoGrid.xy)).mul(2).add(.5).mul(pixel)
    const z = depth(center)
    const occ = float(0).toVar()
    If(z.lessThan(.9998), () => {
      // Use the neighbour on the same surface at a discontinuity. Taking
      // derivatives across a silhouette makes a unit's side a false slope.
      const slope = (offset, length) => {
        const a = z.sub(depth(center.add(offset)))
        const b = depth(center.sub(offset)).sub(z)
        return select(abs(a).lessThan(abs(b)),a,b).mul(u.depthRange).div(length)
      }
      const dx = slope(vec2(pixel.x,0),pitch.x)
      const dy = slope(vec2(0,pixel.y),pitch.y)
      const normal = normalize(vec3(dx.negate(),dy.negate(),1)).toVar()
      const reliable = smoothstep(2.8,6.5,max(abs(dx),abs(dy))).oneMinus()
      If(reliable.greaterThan(0), () => {
        const bias = max(.09,max(pitch.x,pitch.y).mul(.075))
        const direction = vec2(.92387953,.38268343).toVar()
        const rotation = u.aoTurn
        const sample = radius => {
          // Snap the vector as well as the sample: using the requested
          // radius here instead would shade a sloping but perfectly flat bed.
          const delta = floor(direction.mul(radius).div(pitch).add(.5))
          const uv = center.add(delta.mul(pixel))
          const dz = z.sub(depth(uv)).mul(u.depthRange)
          const v = vec3(delta.mul(pitch),dz)
          const d2 = dot(v,v)
          const facing = max(0,dot(normal,v).sub(bias).div(sqrt(max(.0001,d2))).sub(.062))
          // 3D separation, not just screen radius, rejects high aircraft
          // and unrelated surfaces seen through a gap in a cliff.
          const falloff = smoothstep(49,625,d2).oneMinus()
          const border = min(uv,uv.oneMinus())
          return select(min(border.x,border.y).greaterThan(0),facing.mul(falloff),0)
        }
        // Fixed angles keep the horizon stable at rest. A farther sample
        // contributes only if it rises above the nearer obstruction.
        Loop({start:0,end:int(u.aoRays)}, () => {
          const near = sample(2.1)
          const horizon = max(near,sample(7.8)).toVar()
          If(u.aoQuality.greaterThan(2.5), () => {
            horizon.assign(max(horizon,sample(14.5)))
          })
          If(u.aoQuality.greaterThan(3.5), () => {
            horizon.assign(max(horizon,sample(4.35)))
          })
          occ.addAssign(horizon.mul(.82).add(near.mul(.18)))
          direction.assign(vec2(
            direction.x.mul(rotation.x).sub(direction.y.mul(rotation.y)),
            direction.y.mul(rotation.x).add(direction.x.mul(rotation.y)),
          ))
        })
        occ.mulAssign(reliable.div(u.aoRays))
      })
    })
    // RGBA8, nearest filtered. Two bytes retain sub-unit depth accuracy
    // over the full field-camera range without requiring a float target.
    const key = floor(clamp(z,0,1).mul(65535).add(.5))
    const high = floor(key.div(256))
    return vec3(occ,high.div(255),key.sub(high.mul(256)).div(255))
  })()
}

// Joint bilateral upsampling inside the existing presentation pass. The
// centre's actual full-resolution depth decides which neighbours can shade
// it. Thin silhouettes with no reliable support receive no borrowed AO.
export function resolveHorizonAO(u,z,color) {
  const peak = max(color.r,max(color.g,color.b))
  const chroma = peak.sub(min(color.r,min(color.g,color.b)))
  const neutral = smoothstep(.10,.37,chroma).mul(.65).oneMinus()
  const midtones = smoothstep(.046,.20,peak).mul(smoothstep(.59,.94,peak).mul(.86).oneMinus())
  const out = float(0).toVar()
  If(midtones.greaterThan(0), () => {
    const cell = screenUV.div(u.px).sub(.5).mul(.5)
    const f = fract(cell)
    const origin = floor(cell).add(.5)
    const result = vec2(0).toVar()
    const pitch = max(u.aoPitch.x,u.aoPitch.y)
    const inner = pitch.mul(1.75).add(.28)
    const outer = pitch.mul(3.25).add(.75)
    for (let j=0;j<2;j++) for (let i=0;i<2;i++) {
      const uv = origin.add(vec2(i,j)).mul(u.aoGrid.zw)
      const sample = u.aoMap.sample(uv).level(0)
      const neighbour = sample.g.mul(256/257).add(sample.b.mul(1/257))
      const delta = abs(z.sub(neighbour)).mul(u.depthRange)
      const area = (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus())
      const weight = area.mul(smoothstep(inner,outer,delta).oneMinus())
      result.addAssign(vec2(sample.r,1).mul(weight))
    }
    const occlusion = min(.31,result.x.div(max(.45,result.y)).mul(.74))
    out.assign(occlusion.mul(neutral).mul(midtones))
  })
  return out
}
