// Both Firebat flame & vent-vapor effects run in the animated socket's coordinates (TSL).
// The factory owns one repeating 3D field: RGB for turbulent flow, A for elongated paint marks.
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture3D, varying, positionGeometry, positionViewDirection,
  modelViewMatrix, screenCoordinate,
  float, vec2, vec3, vec4, mat3,
  mix, smoothstep, clamp, step, abs, sin, cos, fract, floor, mod, exp, min, max, dot, normalize, length,
  If, Loop, Continue, Discard,
} from 'three/tsl'
import {RED_HEAT_PERCENT} from '../../firebat-heat.ts'

const RED_HEAT = RED_HEAT_PERCENT / 100

const dither = p => fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.982))
const travel = z => z.mul(float(0.34).add(z.mul(0.73)))

export function createFirebatVolumeMaterial(inputs, vapor = false) {
  const {
    noiseMap, tint, clock, seed, power, head, tail, curveSide,
    height, reachCoord, lateralCoord, heatLevel, originRatio, arcRatio, inward,
  } = inputs
  const ventDrift = inputs.ventDrift

  const vEntry = varying(positionGeometry.add(vec3(0.0, 0.0, 0.5)), 'vFbEntry')
  const vRay = varying(mat3(modelViewMatrix).inverse().mul(positionViewDirection.negate()), 'vFbRay')

  const wind = p => noiseMap.sample(p).level(0).sub(0.5)

  const knot = Fn(([index]) => {
    const a = fract(mod(index, 251.0).add(seed.mul(11.3)).mul(vec3(0.1031, 0.11369, 0.13787))).toVar()
    a.addAssign(dot(a, vec3(a.y, a.z, a.x).add(19.19)))
    return fract(vec3(a.x, a.x, a.y).add(vec3(a.y, a.z, a.z)).mul(vec3(a.z, a.y, a.x))).mul(2.0).sub(1.0)
  })

  const packet = Fn(([timeVal]) => {
    const i = floor(timeVal)
    const t = fract(timeVal)
    const s = float(1.0).sub(t)
    const a = s.mul(s).mul(s)
    const d = t.mul(t).mul(t)
    const b = float(4.0).sub(t.mul(t).mul(6.0)).add(d.mul(3.0))
    const c = float(4.0).sub(s.mul(s).mul(6.0)).add(a.mul(3.0))
    return knot(i.sub(1.0)).mul(a)
      .add(knot(i).mul(b))
      .add(knot(i.add(1.0)).mul(c))
      .add(knot(i.add(2.0)).mul(d))
      .div(6.0)
  })

  const tonguePhase = z => z.mul(float(0.50).add(z.mul(0.60))).sub(clock.mul(0.88))

  const tongue = Fn(([v, advect, rate, lane, phase, spread]) => {
    const at = advect.mul(rate).add(phase)
    const id = floor(at.add(0.5))
    const dice = knot(id.add(phase.mul(16.0)))
    const t = at.sub(id).sub(dice.z.mul(0.043)).div(float(0.426).add(dice.x.mul(0.021)))
    const off = lane.mul(float(0.83).add(dice.x.mul(0.22))).add(dice.y.mul(0.39))
    const c = vec2(dice.x.mul(0.49), off).mul(float(0.77).sub(t.mul(0.50)))
      .add(vec2(dice.y.mul(0.18), dice.z.mul(0.31)).mul(float(1.0).sub(t.mul(t).mul(2.35))))
    const d = v.sub(c).div(vec2(0.81, 0.70)).add(vec2(0.0, t.mul(0.12)))
    const radius = spread.mul(float(1.0).add(dice.z.mul(0.15)).sub(t.mul(0.16)))
    const density = radius.mul(float(1.0).sub(t.mul(t))).sub(length(d).mul(0.86))
    return mix(max(-0.61, density), -0.61, smoothstep(0.80, 1.0, abs(t)))
  })

  const roll = Fn(([age, y, size, spin]) => {
    const d = vec2(fract(age.mul(2.5).add(0.5)).sub(0.5).mul(0.68), y)
    const w = max(0.0, float(1.0).sub(dot(d, d).div(size.mul(size))))
    const t = spin.mul(w).mul(w)
    const shift = vec2(d.y.negate(), d.x).sub(d.mul(t)).mul(t.mul(2.0).div(float(1.0).add(t.mul(t))))
    return vec2(shift.x.div(1.7), shift.y)
  })

  const flameSpace = Fn(([p]) => {
    const z = p.z
    const loose = smoothstep(0.13, 0.38, z)
    const age = travel(z).sub(clock.mul(0.83))
    const slip = min(0.13, dot(p.xy, p.xy).mul(0.72))
    const pulse = vec3(0.0).toVar()
    If(z.greaterThan(0.19), () => {
      pulse.assign(packet(age.add(slip).mul(5.8).add(seed.mul(8.0))))
    })
    If(z.lessThan(0.46), () => {
      const swell = packet(age.add(slip).mul(2.67).add(seed.mul(4.1)))
      pulse.assign(mix(swell, pulse, smoothstep(0.19, 0.46, z)))
    })
    If(z.greaterThan(0.43), () => {
      const flutter = travel(z).sub(clock.mul(1.14)).add(slip.mul(0.74)).add(p.x.mul(0.12)).sub(p.y.mul(0.105))
      const whip = packet(flutter.mul(8.45).add(seed.mul(13.2)))
      pulse.assign(mix(pulse, pulse.mul(0.28).add(whip.mul(0.84)), smoothstep(0.43, 0.78, z)))
    })
    const q = p.xy.sub(vec2(0.104, 0.197).mul(loose).mul(pulse.xy)).sub(vec2(0.0, z.mul(z).mul(0.165))).toVar()
    const rim = float(0.044).add(z.mul(0.235))
    const size = float(0.081).add(z.mul(0.153))
    const drift = age.add(seed.mul(0.29)).add(q.x.mul(0.12)).add(slip.mul(0.53)).add(pulse.z.mul(0.08))
    const curl = roll(drift, q.y.sub(rim), size, float(-1.12)).add(roll(drift.add(0.18), q.y.add(rim), size, float(0.84)))
    q.y.addAssign(curl.y.mul(loose))
    return vec4(q.x, q.y, z.add(loose.mul(curl.x.add(slip).add(z.mul(0.055).mul(pulse.x)))), pulse.z)
  })

  const crown = Fn(([p, ignition, streak]) => {
    const z = p.z
    const r = length(p.xy)
    const around = p.xy.div(max(0.001, r))
    const tongues = wind(vec3(around.mul(0.38).add(seed), z.mul(2.5).sub(clock.mul(1.07)).add(seed))).xyz
    const size = float(1.0).sub(heatLevel.mul(0.34)).add(ignition.mul(0.23))
    const life = clamp(float(0.081).add(tongues.x.mul(0.27)).add(ignition.mul(0.032)).add(streak.mul(0.15)), 0.033, 0.19)
    const burning = float(1.0).sub(smoothstep(life.sub(0.035), life.add(0.015), z))
    const lip = mix(0.033, 0.025, heatLevel)
    const arc = lip.add(size.mul(float(0.116).add(tongues.y.mul(0.165)).add(streak.mul(0.067))).mul(float(1.0).sub(exp(z.mul(-17.0)))))
    const width = size.mul(float(0.012).add(burning.mul(0.016)).add(tongues.z.mul(0.015)))
    const dist = abs(r.sub(arc)).div(width)
    const mask0 = burning.mul(float(1.0).sub(smoothstep(0.09, 1.22, dist)))
    const mask = mask0.mul(mix(1.0, smoothstep(-0.24, 0.13, streak.add(tongues.z.mul(0.8))), smoothstep(0.012, 0.078, z)))
    const glow = float(1.0).sub(smoothstep(0.0, 0.104, z)).mul(float(1.0).sub(smoothstep(0.016, size.mul(0.116), r)))
    const hot = float(0.48).add(ignition.mul(0.29)).sub(dist.mul(0.25)).sub(z.mul(2.16)).add(tongues.z.mul(0.16)).add(streak.mul(0.42))
    return vec3(mask, hot, glow)
  })

  const fragments = Fn(([p]) => {
    const t = max(0.0, p.z.sub(0.53))
    const away = p.xy.sub(vec2(0.0, float(0.065).add(t.mul(t).mul(1.24))))
    const lane = away.div(float(0.72).add(t.mul(1.22)))
    const flight = p.z.add(t.mul(t).mul(1.78)).sub(clock.mul(0.59))
    const gust = wind(vec3(lane.mul(0.88).add(seed), flight.mul(0.97).add(clock.mul(0.043)))).xyz
    const path = vec3(lane.mul(1.56), flight.mul(1.64)).add(vec3(seed.mul(1.97), seed, seed.mul(0.17)))
      .add(vec3(gust.xy.mul(float(0.16).add(t.mul(0.24))), gust.z.mul(0.17)))
    const cell = noiseMap.sample(path).level(0)
    const mark = smoothstep(0.735, 0.991, cell.a.add(cell.y.sub(0.5).mul(0.44)).add(gust.z.mul(0.28)))
    const width = length(away.mul(vec2(1.0, 0.79)))
    const strength = mark.mul(smoothstep(0.5, 0.70, p.z)).mul(float(1.0).sub(smoothstep(0.27, 0.51, width)))
    return vec2(1.0, float(0.70).add(gust.x.mul(0.73)).add(cell.z.sub(0.5).mul(0.48)).sub(t.mul(0.25))).mul(strength)
  })

  const paint = Fn(([pigment, hot, mantle, basic, charge]) => {
    const red = smoothstep(0.0, 0.8, tint.r.sub(tint.b))
    const shade = mix(vec3(0.004, 0.007, 0.33), vec3(0.57, 0.001, 0.043), red)
    const light = mix(vec3(0.008, 0.84, 1.0), vec3(1.0, 0.34, 0.001), red)
    const edge0 = mix(shade, tint, smoothstep(0.09, 0.46, pigment))
    const edge = mix(edge0, light, smoothstep(0.46, 0.79, pigment))
    const gold = mix(vec3(1.0, 0.132, 0.008), vec3(1.0, 0.91, 0.025), smoothstep(0.18, 0.50, hot))
    const molten0 = mix(vec3(1.0, 0.018, 0.003), vec3(1.0, 0.245, 0.008), smoothstep(0.11, 0.48, hot))
    const molten = mix(molten0, vec3(1.0, 0.87, 0.15), smoothstep(0.49, 0.73, hot))
    const white = float(0.06).add(float(1.0).sub(basic).mul(0.28)).add(mix(heatLevel, charge, 0.55).mul(0.66))
      .mul(smoothstep(0.58, float(1.07).sub(charge.mul(0.26)), hot))
    const core = mix(mix(gold, molten, charge), vec3(1.0, 0.993, 0.9), white)
    return mix(edge, core, max(smoothstep(0.034, 0.192, hot), mantle.mul(charge)))
  })

  const out = Fn(() => {
    const dir = normalize(vRay)
    const boxPos = vEntry.add(vec3(0.5, 0.5, 0.0))
    const tBox = mix(boxPos, vec3(1.0).sub(boxPos), step(vec3(0.0), dir)).div(max(abs(dir), vec3(0.0000001)))
    const exitDist = min(tBox.x, min(tBox.y, tBox.z))
    const alpha = float(0.0).toVar()
    const heat = float(0.0).toVar()

    if (vapor) {
      const N = 20
      const visibleHead = head
      const tt = clock.mul(0.97)
      const stepSize = exitDist.div(N)
      const ds = length(vec3(dir.xy.mul(ventDrift.w).add(ventDrift.xy.mul(dir.z)), float(1.92).mul(float(1.0).add(ventDrift.z)).mul(dir.z))).mul(stepSize)
      const offset = float(0.46).add(dither(screenCoordinate.xy).mul(0.08))
      const p = vEntry.add(dir.mul(stepSize.mul(offset))).toVar()

      Loop(N, () => {
        const windLag = p.z.mul(float(1.0).sub(p.z)).mul(float(1.0).sub(p.z))
        const z = p.z.add(ventDrift.z.mul(windLag))
        const h = dot(height, vec4(p, 1.0))
        If(z.greaterThanEqual(tail.sub(0.04)).and(z.lessThanEqual(visibleHead.add(0.02))).and(h.greaterThanEqual(0.0)), () => {
          const q0 = p.xy.mul(ventDrift.w).add(ventDrift.xy.mul(windLag))
          const edgeDistance = abs(q0.x)
          const q = vec2(q0.x.add(curveSide.mul(0.321).mul(float(1.0).sub(exp(z.mul(-7.55))))), q0.y.sub(z.mul(z).mul(0.13)))
          const r0 = float(0.019).add(z.mul(0.115)).add(smoothstep(0.018, 0.19, z).mul(0.024))
          const r = max(0.019, r0.mul(mix(0.62, 1.0, smoothstep(0.28, 0.56, z))))
          If(length(q).lessThanEqual(r.mul(2.7)), () => {
            const f = vec3(q.mul(3.4), z.mul(1.16).sub(tt)).add(vec3(seed, clock.mul(0.27), seed))
            const a = wind(f)
            const b = wind(f.mul(2.8).add(vec3(a.y, a.x, a.z).mul(0.36)).add(vec3(0.0, tt.mul(0.13), tt.mul(0.86))))
            const w = length(q.div(r).add(a.xy.mul(float(0.48).add(z.mul(1.9)))).add(vec2(b.z, b.x).mul(0.49)))
            const fall = float(1.0).sub(smoothstep(0.36, 1.0, z))
            const turb = a.z.mul(0.7).add(b.y.mul(0.45))
            const rho0 = float(1.0).sub(smoothstep(0.1, 1.48, w.sub(turb))).mul(float(0.52).add(abs(turb).mul(1.45)))
            const rho1 = rho0.mul(float(0.63).add(smoothstep(-0.45, 0.2, cos(z.mul(24.0).sub(clock.mul(12.0)).add(seed).add(turb.mul(6.0)))).mul(0.37)))
            const rho2 = max(rho1, float(0.42).mul(float(1.0).sub(smoothstep(0.18, 1.05, length(q).div(r)))).mul(float(1.0).sub(smoothstep(0.42, 0.78, z))))
            const rho = rho2.mul(smoothstep(tail.sub(0.025), tail.add(0.015), z))
              .mul(float(1.0).sub(smoothstep(head.sub(0.17), head.add(0.023), z)))
              .mul(float(1.0).sub(smoothstep(0.44, 0.5, edgeDistance)))
            alpha.addAssign(rho.mul(fall).mul(ds).mul(19.5))
            heat.addAssign(rho.mul(fall).mul(ds).mul(float(1.0).sub(z)).mul(9.0))
          })
        })
        p.addAssign(dir.mul(stepSize))
      })

      If(alpha.lessThan(0.002), () => { Discard() })
      const col = mix(tint, vec3(0.66, 0.71, 0.75), float(0.23).add(clamp(heat, 0.0, 1.0).mul(0.35)))
      const opacity = float(1.0).sub(exp(alpha.negate())).mul(power).mul(0.95)
      return vec4(col, opacity)
    }

    // Flame mode
    const N = 20
    const basic = step(0.0001, arcRatio)
    const charge = smoothstep(0.02, RED_HEAT, heatLevel).mul(0.36)
      .add(smoothstep(RED_HEAT - 0.14, RED_HEAT, heatLevel).mul(0.64))
    const bandEnd = float(0.40).add(mix(heatLevel, charge, 0.66).mul(0.27))
    const tt = clock.mul(1.0375)
    const visibleHead = head
    const ignition = float(1.0).sub(smoothstep(0.65, 1.10, visibleHead))
    const pigment = float(0.0).toVar()
    const flecks = float(0.0).toVar()
    const glow = float(0.0).toVar()
    const mantle = float(0.0).toVar()

    const e = vec4(vEntry.x, vEntry.y, vEntry.x.negate(), vEntry.y.negate())
    const v = vec4(dir.x, dir.y, dir.x.negate(), dir.y.negate())
    const plane = vec4(float(0.095).add(vEntry.z.mul(0.87))).sub(e).div(v.sub(dir.z.mul(0.87)).add(0.0000001))
    const above = step(vec4(dir.z.mul(0.87)), v)
    const front = mix(plane, vec4(0.0), above)
    const start = max(0.0, max(max(front.x, front.y), max(front.z, front.w)))
    const back = mix(vec4(2.0), plane, above)
    const stop = min(exitDist, min(min(back.x, back.y), min(back.z, back.w)))
    If(stop.lessThanEqual(start), () => { Discard() })

    const mid = vEntry.add(dir.mul(clamp(dot(vEntry.xy, dir.xy).negate().div(max(0.001, dot(dir.xy, dir.xy))), 0.0, exitDist)))
    const bend = flameSpace(mid)
    const strand = vec3(bend.xy.mul(2.62), travel(bend.z).mul(1.25).sub(tt)).add(seed)
    const sweep = wind(strand.mul(vec3(0.51, 0.51, 0.81))).xyz
    const bristle = wind(strand.mul(vec3(2.87, 2.87, 1.27)).add(vec3(sweep.xy.mul(0.38), 0.0))).xyz
    const grain = bristle.z.add(wind(strand.mul(vec3(10.2, 10.2, 1.77)).add(sweep.mul(0.45))).y.mul(0.66))
    const grainWeight = smoothstep(0.06, 0.31, mid.z)
    const a0 = tonguePhase(mid.z)
    const arch = wind(vec3(bend.xy.mul(2.75), a0.mul(1.60)).add(seed.mul(1.43))).xyz
    const cut = wind(vec3(bend.xy.mul(5.6), a0.mul(2.43)).add(arch.mul(0.33)).add(seed)).xyz
    const thread = wind(vec3(bend.xy.mul(13.5), a0.mul(3.12)).add(cut.mul(0.42)).add(seed)).xyz
    const bite = smoothstep(0.035, 0.265, arch.y.mul(0.59).add(cut.y).add(thread.x.mul(0.58)))
    const rush = wind(vec3(bend.xy.mul(6.1), mid.z.mul(0.91).sub(clock.mul(1.53))).add(seed)).xyz

    const stepSize = stop.sub(start).div(N)
    const offset = float(0.42).add(dither(screenCoordinate.xy).mul(0.16))
    const p = vEntry.add(dir.mul(start.add(stepSize.mul(offset)))).toVar()

    Loop(N, () => {
      const z = p.z
      const h = dot(height, vec4(p, 1.0))
      const along = dot(reachCoord, vec4(p, 1.0))
      const lateral = abs(dot(lateralCoord, vec4(p, 1.0)))
      const limit = mix(originRatio, 1.0, clamp(along, 0.0, 1.0))
      const across = lateral.mul(arcRatio)
      const inRange = z.greaterThanEqual(tail.sub(0.04))
        .and(z.lessThanEqual(visibleHead.add(0.02)))
        .and(h.greaterThanEqual(0.0))
        .and(lateral.lessThan(limit))
        .and(along.mul(along).add(across.mul(across)).lessThanEqual(1.0))

      If(inRange, () => {
        const fade = smoothstep(0.0, 0.105, limit.sub(lateral))
          .mul(float(1.0).sub(smoothstep(0.425, 0.50, max(abs(p.x), abs(p.y)))))
          .mul(float(1.0).sub(smoothstep(0.93, 1.0, z))).toVar()
        If(visibleHead.lessThan(1.10), () => {
          const edgeV = p.xy.div(float(0.045).add(z.mul(0.38)))
          const lag = ignition.mul(dot(edgeV, edgeV).mul(0.095).add(float(0.5).sub(rush.y).mul(0.070)).add(cut.x.mul(0.038)))
          fade.mulAssign(smoothstep(0.0, 0.095, visibleHead.sub(z).sub(lag)))
        })
        If(tail.greaterThan(0.0), () => {
          const tear = clamp(arch.y.mul(0.25).add(cut.x.mul(0.14)).add(thread.z.mul(0.10)), -0.10, 0.035)
          fade.mulAssign(smoothstep(0.0, 0.12, z.sub(tail).add(tear)))
          fade.mulAssign(float(1.0).sub(tail.mul(smoothstep(0.06, 0.50, bite.add(bristle.y.mul(0.30))))))
        })
        If(z.lessThan(0.21), () => {
          const lip = crown(p, ignition, rush.x.add(bristle.y.mul(0.75)).add(grain.mul(0.45)))
          const light = lip.x.mul(fade)
          glow.assign(max(glow, lip.z.mul(fade).mul(0.66)))
          alpha.assign(max(alpha, max(light, glow)))
          heat.assign(max(heat, lip.y.mul(light)))
          pigment.assign(max(pigment, light.mul(0.65)))
        })
        If(z.greaterThan(0.5), () => {
          const shard = fragments(p).mul(fade)
          alpha.assign(max(alpha, shard.x))
          pigment.assign(max(pigment, shard.y))
        })

        const bent = flameSpace(p)
        const q = bent.xy.toVar()
        If(q.x.mul(lateralCoord.w).lessThan(0.0), () => {
          q.x.mulAssign(float(1.0).sub(inward.add(float(1.0).sub(basic).mul(0.09)).mul(smoothstep(0.04, 0.48, z))))
        })
        const flare = smoothstep(0.09, 0.41, z)
        const radius = mix(0.041, 0.026, heatLevel)
          .add(float(0.313).add(heatLevel.mul(0.035)).mul(z))
          .add(z.mul(float(1.0).sub(z)).mul(0.088))
          .mul(mix(0.78, 1.0, flare))
          .mul(float(1.0).add(float(0.09).add(flare.mul(0.17)).mul(bent.w)).add(flare.mul(sweep.y).mul(0.19)))
        const trail = travel(bent.z).mul(1.25).sub(tt)
        const awaken = smoothstep(0.027, 0.158, z)
        const local = float(1.0).sub(smoothstep(0.34, 0.59, z))
        const grow = local.mul(awaken)
        const uv0 = q.div(radius).sub(sweep.xy.mul(0.53).add(bristle.xy.mul(0.095)).mul(grainWeight))
        const uv1 = uv0.sub(arch.xy.mul(1.11).add(cut.xy.mul(0.21)).mul(grow))
          .div(float(1.0).add(grow.mul(float(0.015).add(arch.z.mul(0.42)).add(cut.z.mul(0.17)))))

        If(dot(uv1, uv1).lessThanEqual(4.8), () => {
          const advect = tonguePhase(z)
          const wave = advect.add(min(dot(uv1, uv1), 3.6).mul(0.032)).add(grow.mul(arch.x.mul(0.097).add(cut.z.mul(0.029)).add(thread.y.mul(0.008))))
          const laneUV = uv1.add(grow.mul(vec2(cut.y, cut.x).mul(0.29).add(thread.xy.mul(0.067))))
          const top = tongue(laneUV, wave, float(3.38), float(0.72), seed.mul(1.51), float(0.88))
          const lower = tongue(laneUV, wave.add(z.mul(0.074)).sub(clock.mul(0.036)), float(3.89), float(-0.76), seed.add(0.56), float(0.89))
          const middle = tongue(laneUV, wave.add(z.mul(0.042)).add(clock.mul(0.041)), float(4.68), float(0.0), seed.mul(1.29).add(0.83), float(0.94))
          const plume = max(max(top, lower), middle)

          const open = smoothstep(0.025, 0.211, z)
          const f = vec3(uv1.mul(0.31), trail).add(vec3(seed, seed.mul(0.41), seed))
          const flow = wind(f.mul(vec3(1.25, 1.25, 0.59)).add(vec3(0.0, clock.mul(0.08), 0.0)))
          const stroke = noiseMap.sample(f.add(vec3(flow.xy.mul(0.036), 0.0))).level(0)
          const ink = stroke.a
          const r = length(uv1.add(flow.xy.mul(open).mul(0.46)))
          const brush = ink.add(flow.z.mul(0.53)).add(stroke.y.sub(0.5).mul(0.17))
          const tip = smoothstep(0.52, 0.98, bent.z.sub(flow.x.mul(0.21)).sub(sweep.y.mul(0.11)))
          const flick = sweep.z.mul(0.84).add(bristle.x.mul(0.23)).add(grain.mul(0.15))
          const body0 = float(1.0).sub(r)
            .add(open.mul(brush.mul(0.54).sub(0.15).add(flick.mul(0.78))))
            .sub(tip.mul(float(1.54).sub(ink.mul(0.39))))
            .add(open.mul(float(1.0).sub(flare)).mul(rush.z.mul(0.66).add(bristle.x.mul(0.49))))
            .add(smoothstep(0.32, 0.8, z).mul(bristle.y.mul(0.53).add(grain.mul(0.39)).add(flow.y.mul(0.38)).sub(0.08)))
          const mixIn = flow.x.mul(0.36).add(bristle.x.mul(0.22)).add(grain.mul(0.16)).add(brush.mul(0.41)).add(thread.z.mul(0.27))
          const ridge = max(body0.sub(0.061), plume.add(0.12))
          const body = mix(body0, ridge.add(mixIn).sub(bite.mul(0.33)), grow)

          const dense = smoothstep(-0.06, 0.15, body)
          const halo = float(0.27).sub(grow.mul(0.12)).mul(smoothstep(float(-0.72).add(grow.mul(0.22)), 0.03, body))
          const fleck = smoothstep(0.64, 0.82, ink.add(grain.mul(0.115)).sub(r.mul(r).mul(0.054)).sub(tip.mul(tip).mul(0.12))).mul(smoothstep(0.22, 0.45, z))
          const cover = fade.mul(max(fleck, mix(halo, 1.0, dense)))
          If(heatLevel.greaterThan(0.0), () => {
            const band = float(1.0).sub(smoothstep(bandEnd.sub(0.19), bandEnd, z.add(flow.x.mul(0.13)).add(arch.z.mul(0.09))))
            mantle.assign(max(mantle, band.mul(cover).mul(dense).mul(float(1.0).sub(smoothstep(0.34, 1.04, r)))))
          })
          const haze = float(0.21).mul(float(1.0).sub(smoothstep(0.28, 1.0, z))).mul(float(1.0).sub(smoothstep(0.44, 1.91, r)))
          glow.assign(max(glow, haze.mul(fade)))
          alpha.assign(max(alpha, max(cover, glow)))
          const band = float(0.44).sub(r.mul(0.32)).add(brush.mul(0.69)).sub(tip.mul(0.48)).add(open.mul(flick.mul(0.76).sub(0.04)))
          pigment.assign(max(pigment, band.mul(cover)))
          flecks.assign(max(flecks, fade.mul(fleck)))

          const span = float(0.345).add(heatLevel.mul(0.172)).sub(basic.mul(0.035))
          const core0 = float(1.17).sub(bent.z.div(span)).sub(r.mul(0.78))
            .add(open.mul(brush.mul(0.55).sub(0.14).add(flick.mul(0.68)).add(flow.x.mul(0.33))))
          const shortCore = max(
            float(1.27).sub(z.mul(7.79)).sub(r.mul(1.09)).add(rush.y.mul(0.53)),
            float(1.62).sub(z.mul(10.13)).sub(r.mul(1.78)).add(rush.z.mul(0.28)),
          )
          const tongueHeat = plume.mul(0.91).add(0.022).add(mixIn.mul(0.88)).sub(bite.mul(0.48)).add(thread.y.mul(0.14)).add(cut.x.mul(0.18))
          const relief = float(1.0).sub(smoothstep(
            float(0.245).add(heatLevel.mul(0.043)),
            float(0.525).add(heatLevel.mul(0.10)),
            z.add(arch.x.mul(0.205)).add(cut.x.mul(0.089)).add(thread.y.mul(0.036)).add(r.mul(0.038)),
          ))
          const tongues = max(shortCore, tongueHeat.add(heatLevel.mul(0.086)).sub(z.mul(0.136)).mul(relief))
          const strong = core0.mul(float(0.71).sub(awaken.mul(0.23)).add(smoothstep(0.26, 0.55, z).mul(0.52)))
            .add(grow.mul(arch.x.mul(0.34).add(cut.z.mul(0.32)).sub(bite.mul(0.38))))
          const core = max(tongues, strong)
            .sub(grow.mul(max(0.0, cut.z.mul(0.21).add(thread.z.mul(0.36)).add(flow.y.mul(0.21)).add(bite.mul(0.26)).sub(0.04))))
            .add(grow.mul(0.09).mul(float(1.0).sub(smoothstep(0.3, 1.05, r))))
          heat.assign(max(heat, core.mul(cover)))
        })
      })
      p.addAssign(dir.mul(stepSize))
    })

    If(alpha.lessThan(0.002), () => { Discard() })
    const pigTotal = pigment.add(grainWeight.mul(grain.mul(0.35).add(bristle.x.mul(0.16))))
    const cooling = float(1.0).sub(smoothstep(0.0, 0.68, tail))
    const col0 = paint(max(pigTotal, flecks.mul(0.53)), heat.mul(cooling), mantle.mul(cooling), basic, charge)
    const aura = mix(vec3(1.0, 0.48, 0.023), tint, smoothstep(0.14, 0.48, mid.z))
    const col = mix(aura, col0, smoothstep(0.13, 0.54, alpha))
    return vec4(col, alpha.mul(min(1.0, power.mul(1.12))))
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  })
  mat.uniforms = inputs
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}
