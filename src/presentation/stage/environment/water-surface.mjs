import {vec2, sin, dot, max, float} from 'three/tsl'

// The sea mesh and rain contacts must agree on height at the same scene time.
export const oceanWaveShader=`
float oceanWaveHeight(vec2 p,vec3 wind,float time){
 vec2 d=wind.xy;float f=max(.16,wind.z);
 return (1.+f*.5)*sin(dot(p,d)*.038-time*(1.6+f*.6))+.7*sin(dot(p,vec2(-d.y,d.x))*.067-time*1.1);
}
`

export function oceanWaveHeightTsl(p, wind, time) {
  const d = wind.xy
  const f = max(0.16, wind.z)
  return float(1.0).add(f.mul(0.5))
    .mul(sin(dot(p, d).mul(0.038).sub(time.mul(float(1.6).add(f.mul(0.6))))))
    .add(sin(dot(p, vec2(d.y.negate(), d.x)).mul(0.067).sub(time.mul(1.1))).mul(0.7))
}
