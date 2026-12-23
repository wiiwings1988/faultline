import {Vector3, Vector4} from 'three'
import {
  Fn, uniform, uniformArray, float, int, vec2, vec3, vec4,
  mix, smoothstep, clamp, sin, cos, pow, exp, min, max, dot, length,
  If, Loop, Break, Continue,
} from 'three/tsl'

export function createWindUniforms() {
  const envEventsArr = Array.from({length: 4}, () => new Vector4())
  const envShapesArr = Array.from({length: 4}, () => new Vector4())
  return {
    envTime: uniform(0),
    envWind: uniform(new Vector3(1, 0, 0.75)),
    envTravel: uniform(0),
    envCount: uniform(0, 'int'),
    envEvents: uniformArray(envEventsArr, 'vec4'),
    envShapes: uniformArray(envShapesArr, 'vec4'),
  }
}

export function updateWindUniforms(uniforms, wind, time) {
  const global = wind.sample(time), events = wind.renderEvents(time)
  uniforms.envTime.value = time
  uniforms.envWind.value.set(global.x, global.z, global.strength)
  uniforms.envTravel.value = global.travel
  uniforms.envCount.value = events.length
  const evList = uniforms.envEvents.array ?? uniforms.envEvents.value
  const shList = uniforms.envShapes.array ?? uniforms.envShapes.value
  events.forEach((e, i) => {
    evList[i].set(e.x, e.z, e.start, e.radius)
    shList[i].set(e.strength, e.life, e.speed, e.width)
  })
}

export function createWindTsl(u) {
  const {envTime, envTravel, envWind, envCount, envEvents, envShapes} = u

  const envPulse = Fn(([e, s, p, height]) => {
    const out = vec4(0.0).toVar()
    const delta = p.sub(e.xy)
    const dist = length(delta)
    If(dist.lessThan(e.w), () => {
      const ratio = dist.div(max(0.001, e.w.mul(0.65)))
      const spatial = float(1.0).sub(smoothstep(e.w.mul(0.04), e.w, dist)).div(float(1.0).add(ratio.mul(ratio)))
      const shear = sin(delta.x.mul(0.071).add(delta.y.mul(0.053))).mul(0.12)
      const dir = vec2(delta.x.sub(delta.y.mul(shear)), delta.y.add(delta.x.mul(shear))).div(max(8.0, dist))
      out.assign(vec4(dir.x, dir.y, s.x.mul(spatial).mul(exp(max(0.0, height).negate().div(140.0))), dist.div(max(1.0, s.z))))
    })
    return out
  })

  const envDuration = (s, arrival) => min(clamp(s.w.mul(2.0).div(max(1.0, s.z)), 0.14, 0.45), max(0.0, s.y.sub(arrival)))

  const envParticle = Fn(([timeVal, p, height, born, material]) => {
    const total = vec3(0.0).toVar()
    const k = material.y
    Loop(4, ({i}) => {
      If(int(i).greaterThanEqual(envCount), () => { Break() })
      const e = envEvents.element(i)
      const s = envShapes.element(i)
      const pulse = envPulse(e, s, p, height)
      const duration = envDuration(s, pulse.w)
      const now = timeVal.sub(e.z).sub(pulse.w)
      const lo = max(0.0, born.sub(e.z).sub(pulse.w))
      const hi = min(now, duration)
      If(pulse.z.greaterThan(0.0).and(duration.greaterThan(0.0)).and(hi.greaterThan(lo)), () => {
        const w = float(3.141592654).div(duration)
        const scale = pulse.z.mul(70.0).mul(material.x)
        const v = scale.mul(k).div(k.mul(k).add(w.mul(w))).mul(
          exp(k.negate().mul(now.sub(hi))).mul(k.mul(sin(w.mul(hi))).sub(w.mul(cos(w.mul(hi)))))
            .sub(exp(k.negate().mul(now.sub(lo))).mul(k.mul(sin(w.mul(lo))).sub(w.mul(cos(w.mul(lo)))))),
        )
        const distance = max(0.0, scale.mul(cos(w.mul(lo)).sub(cos(w.mul(hi)))).div(w).sub(max(0.0, v).div(k)))
        total.addAssign(vec3(pulse.x, material.z, pulse.y).mul(distance))
      })
    })
    return total
  })

  const envSpring = Fn(([p, soft]) => {
    const total = vec2(0.0).toVar()
    const frequency = mix(8.0, 5.5, soft)
    const damping = mix(2.3, 1.7, soft)
    Loop(4, ({i}) => {
      If(int(i).greaterThanEqual(envCount), () => { Break() })
      const e = envEvents.element(i)
      const s = envShapes.element(i)
      const pulse = envPulse(e, s, p, float(0.0))
      const now = envTime.sub(e.z).sub(pulse.w)
      If(pulse.z.greaterThan(0.0).and(now.greaterThan(0.0)).and(envDuration(s, pulse.w).greaterThan(0.0)), () => {
        total.addAssign(pulse.xy.mul(pulse.z).mul(mix(0.20, 0.26, soft)).mul(exp(damping.negate().mul(now))).mul(sin(frequency.mul(now))))
      })
    })
    return total
  })

  const envBase = p => {
    const q = dot(p, envWind.xy)
    return max(0.05, float(0.78).add(sin(envTime.mul(0.9).sub(q.mul(0.006))).mul(0.22)).add(sin(envTime.mul(2.1).add(0.8).sub(q.mul(0.02))).mul(0.13))).mul(envWind.z)
  }

  const envTravelAt = t => {
    return envWind.z.mul(
      t.mul(0.78)
        .add(float(1.0).sub(cos(t.mul(0.9))).mul(0.22 / 0.9))
        .add(float(Math.cos(0.8)).sub(cos(t.mul(2.1).add(0.8))).mul(0.13 / 2.1)),
    ).mul(70.0)
  }

  return {envPulse, envDuration, envParticle, envSpring, envBase, envTravelAt, envTime, envTravel, envWind}
}

// Legacy GLSL string export retained until Phase 3 environment shaders finish migrating.
export const windShader=`
uniform float envTime,envTravel;uniform vec3 envWind;uniform int envCount;uniform vec4 envEvents[4],envShapes[4];
vec4 envPulse(vec4 e,vec4 s,vec2 p,float height){
 vec2 delta=p-e.xy;float dist=length(delta);if(dist>=e.w)return vec4(0.);
 float spatial=(1.-smoothstep(.04*e.w,e.w,dist))/(1.+pow(dist/(e.w*.65),2.));float shear=.12*sin(delta.x*.071+delta.y*.053);
 return vec4(vec2(delta.x-delta.y*shear,delta.y+delta.x*shear)/max(8.,dist),s.x*spatial*exp(-max(0.,height)/140.),dist/max(1.,s.z));
}
float envDuration(vec4 s,float arrival){return min(clamp(2.*s.w/max(1.,s.z),.14,.45),max(0.,s.y-arrival));}
vec3 envParticle(float time,vec2 p,float height,float born,vec3 material){
 vec3 total=vec3(0.);float k=material.y;
 for(int i=0;i<4;i++){
  if(i>=envCount)break;
  vec4 e=envEvents[i],s=envShapes[i],pulse=envPulse(e,s,p,height);float duration=envDuration(s,pulse.w),now=time-e.z-pulse.w,lo=max(0.,born-e.z-pulse.w),hi=min(now,duration);
  if(pulse.z<=0.||duration<=0.||hi<=lo)continue;
  float w=3.141592654/duration,scale=70.*pulse.z*material.x;
  float v=scale*k/(k*k+w*w)*(exp(-k*(now-hi))*(k*sin(w*hi)-w*cos(w*hi))-exp(-k*(now-lo))*(k*sin(w*lo)-w*cos(w*lo)));
  float distance=max(0.,scale*(cos(w*lo)-cos(w*hi))/w-max(0.,v)/k);
  total+=vec3(pulse.x,material.z,pulse.y)*distance;
 }
 return total;
}
vec2 envSpring(vec2 p,float soft){
 vec2 total=vec2(0.);float frequency=mix(8.,5.5,soft),damping=mix(2.3,1.7,soft);
 for(int i=0;i<4;i++){
  if(i>=envCount)break;vec4 e=envEvents[i],s=envShapes[i],pulse=envPulse(e,s,p,0.);float now=envTime-e.z-pulse.w;
  if(pulse.z<=0.||now<=0.||envDuration(s,pulse.w)<=0.)continue;
  total+=pulse.xy*pulse.z*mix(.20,.26,soft)*exp(-damping*now)*sin(frequency*now);
 }
 return total;
}
float envBase(vec2 p){float q=dot(p,envWind.xy);return max(.05,.78+.22*sin(.9*envTime-q*.006)+.13*sin(2.1*envTime+.8-q*.02))*envWind.z;}
float envTravelAt(float t){return envWind.z*(.78*t+(.22/.9)*(1.-cos(.9*t))+(.13/2.1)*(cos(.8)-cos(2.1*t+.8)))*70.;}
`
