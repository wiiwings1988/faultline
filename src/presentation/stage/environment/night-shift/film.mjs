import * as T from 'three'
import {
  Fn, If, Loop, abs, clamp, dot, exp, float, floor, fract, getScreenPositionFromClip,
  length, max, min, mix, sin, smoothstep, textureSize, vec2, vec3, vec4,
} from 'three/tsl'
import {terrainLab} from '../../../../domain/shared.ts'
import {facadeLamps} from './facade.mjs'
import {pitLamps} from './pit.mjs'
import {laneAt,waterOnLane} from './paving.mjs'
import {bedAt} from './road-bed.mjs'

const {scale,angle} = terrainLab.road
const cos = Math.cos(angle), sinA = Math.sin(angle)
const lamps = [...facadeLamps,...pitLamps].map(lamp => {
  const tint = new T.Color(lamp.color)
  return {...lamp, tint:[tint.r**.64,tint.g**.64,tint.b**.64]}
})
const falloff = d => exp(dot(d,d).negate())

// Added only to the lab's night film. The stage supplies a linear mirror, its
// projection and the first opaque surface under each pixel. No extra scene clock.
export function createNightFilm(u, display) {
  const noise = p => u.noiseMap.sample(p.div(256)).level(0).r
  const poolAt = waterOnLane(u)
  const lit = u.nightFlags.x
  const rain = u.terrainWet.mul(u.nightFlags.y)
  const flash = u.nightFlags.z

  // A second, fine ripple scale for the reflection normals, between the
  // larger ballistic impact rings. Both decay before their cell boundaries.
  const ripple = Fn(([p]) => {
    const tile = floor(p)
    const seed = noise(tile.add(.5))
    const offset = vec2(seed,noise(tile.add(41.5))).sub(.5).mul(.3)
    const axis = fract(p).sub(.5).sub(offset)
    const r = length(axis)
    const age = fract(u.terrainTime.mul(.81).add(seed.mul(7.3)))
    const phase = r.sub(age.mul(.43))
    return axis.div(max(.01,r)).mul(sin(phase.mul(79))).mul(exp(phase.mul(phase).mul(-235)))
      .mul(smoothstep(0,.09,age)).mul(smoothstep(.32,.82,age).oneMinus())
  })

  const water = Fn(([color,world,q]) => {
    const channel = abs(q.x)
    const curb = smoothstep(1.4,7.8,abs(channel.sub(39))).oneMinus()
    const rough = noise(q.mul(.76))
    const pool = poolAt(q)
    const wet = max(u.terrainWet,pool)
    const bed = bedAt(u.laneMap,q)
    const seam = smoothstep(.12,.49,bed.b).oneMinus()
    const mask = clamp(pool.mul(.83).add(wet.mul(.08)).add(curb.mul(wet).mul(.17)),0,1)
    const trail = bedAt(u.waterTrails,q).rg.sub(128/255)
    const wake = vec2(trail.x.mul(cos).sub(trail.y.mul(sinA)),trail.x.mul(sinA).add(trail.y.mul(cos)))
    const wave = ripple(q.mul(.115)).add(ripple(q.mul(.083).add(19.7))).mul(rain.mul(.36)).add(wake.mul(3))
    const path = world.xz.mul(vec2(.072,.24)).sub(u.filmDrift).add(u.terrainTime.mul(.14))
    const runoff = noise(vec2(abs(q.x).mul(.82).sub(u.terrainTime.mul(2.4)),q.y.mul(1.62)))
    const stream = seam.mul(runoff.sub(.5)).mul(rain)
    const slope = vec2(noise(path),noise(path.yx.add(29))).sub(.5)
      .add(vec2(rough,noise(q.mul(.95))).sub(.5).mul(.52)).add(wave.mul(.82)).add(stream)
    const drain = smoothstep(1,5,abs(channel.sub(32))).oneMinus()
    const floorColor = color.mul(mix(1,.65,pool)).mul(float(1).sub(drain.mul(.23))).toVar()
    // Reflect only where the depth sample lies on the pavement or shoulder.
    // Sky openings remain in patches that do not see any solid geometry.
    const sky = vec3(.072,.146,.134).mul(float(.51).add(slope.y.mul(.22))).mul(pool)
    floorColor.addAssign(sky)
    If(u.mirrorActive.greaterThan(.5).and(mask.greaterThan(.085)), () => {
      const uv = getScreenPositionFromClip(u.mirrorProjection.mul(vec4(world,1)))
      const texel = vec2(1).div(vec2(textureSize(u.mirrorMap)))
      const warped = uv.add(slope.mul(texel).mul(vec2(3.2,5.6)))
      const border = min(warped,vec2(1).sub(warped))
      const fade = smoothstep(.003,.026,min(border.x,border.y))
      const spread = texel.mul(vec2(.65,1.34))
      const sample = u.mirrorMap.sample(warped).level(0).mul(.54)
        .add(u.mirrorMap.sample(warped.sub(spread)).level(0).mul(.23))
        .add(u.mirrorMap.sample(warped.add(spread)).level(0).mul(.23))
      const reflected = display(sample.rgb.div(max(.01,sample.a)))
      floorColor.assign(mix(floorColor, reflected.mul(vec3(.91,.95,.97)),
        sample.a.mul(fade).mul(mask).mul(.56)))
    })

    // Broaden the highlight along the projected reflection of each actual
    // fixture. Uneven stone and capillary waves break up its outline.
    const eye = u.viewDirection
    const invSlope = eye.z.div(min(eye.y,-.01))
    for (const lamp of lamps) {
      const lampX = (lamp.x*cos-lamp.z*sinA)*scale+terrainLab.road.x
      const lampZ = (lamp.x*sinA+lamp.z*cos)*scale+terrainLab.road.y
      const foot = vec2(lampX,float(lampZ).add(invSlope.mul(float(lamp.y*scale).sub(world.y))))
      const d = world.xz.sub(foot).div(scale).add(slope.mul(vec2(3.2,6.8)))
      const spec = falloff(d.div(vec2(1.65,7))).mul(.2).add(falloff(d.div(vec2(6,16))).mul(.125))
      const tone = vec3(...lamp.tint).mul(spec).mul(lamp.power).mul(lit)
      floorColor.addAssign(tone.mul(wet).mul(mask.mul(.85).add(.23)).mul(rough.mul(.84).add(.58)))
    }
    floorColor.addAssign(vec3(.064,.097,.092).mul(wave.x.add(wave.y).add(stream)).mul(pool))
    floorColor.addAssign(vec3(.17,.22,.22).mul(length(wake)).mul(mask))
    return floorColor
  })

  // Integrate a shallow layer of spray up the eye ray, starting at the
  // reconstructed surface, so a roof, person or gantry cuts off the fog behind it.
  const air = Fn(([color,world,q]) => {
    const y = world.y.div(scale)
    const along = u.viewDirection.z.div(min(u.viewDirection.y,-.01))
    const eye = vec2(sinA,cos).mul(along)
    const start = max(-10,y)
    const step = max(0,float(42).sub(start)).div(7)
    const density = float(0).toVar()
    const scatter = vec3(0).toVar()
    const drift = vec2(u.filmDrift.x.mul(cos).add(u.filmDrift.y.mul(sinA)),
      u.filmDrift.y.mul(cos).sub(u.filmDrift.x.mul(sinA))).mul(1.7)
    const humidity = float(.24).add(rain.mul(.76))
    Loop(7,({i}) => {
      const h = start.add(float(i).add(.5).mul(step))
      const p = q.add(eye.mul(h.sub(y)))
      const eddy = p.sub(drift).add(vec2(h.mul(.73),h.mul(-.52)))
      const bank = noise(eddy.mul(.029)).mul(.68).add(noise(eddy.mul(.078).add(u.terrainTime.mul(.11))).mul(.32))
      const vapor = smoothstep(.26,.84,bank)
      const hollow = falloff(p.sub(vec2(88,5)).div(vec2(37,45)))
      const back = smoothstep(29,107,p.y.negate().add(p.x.mul(.51)))
      const low = exp(abs(h.sub(5)).mul(-.087))
      const mist = float(.0025).add(back.mul(.078)).add(hollow.mul(.021)).mul(low)
        .mul(float(.21).add(vapor.mul(1.85))).mul(humidity).mul(step)
      density.addAssign(mist)
      const windows=vec3(p.x.sub(96).div(13),h.sub(12).div(6.5),p.y.add(4).div(8))
      scatter.addAssign(vec3(.016,.008,.0025).mul(falloff(windows)).mul(step))
      for (const lamp of lamps) {
        const delta = p.sub(vec2(lamp.x,lamp.z))
        const depth = float(lamp.y).sub(h)
        const radius = max(0,depth).mul(.56).add(5.6)
        const cone = falloff(delta.div(radius)).mul(smoothstep(-6,3,depth))
        const halo = exp(dot(delta,delta).add(depth.mul(depth)).mul(-.0048))
        const weight = cone.mul(.004).add(halo.mul(.0105)).mul(step).mul(lamp.power)
        scatter.addAssign(vec3(...lamp.tint).mul(weight).mul(float(.6).add(vapor.mul(.8))))
      }
    })
    // Integrate the much tighter aureoles separately. Only the part of each
    // light's air column in front of the first visible object contributes.
    for(const lamp of lamps){
      const h = float(lamp.y).sub(y)
      const delta = q.add(eye.mul(h)).sub(vec2(lamp.x,lamp.z))
      const r2 = dot(delta,delta).sub(dot(eye,delta).mul(dot(eye,delta)).div(dot(eye,eye).add(1)))
      const fog = exp(r2.mul(-.0075)).mul(.145).add(exp(r2.mul(-.076)).mul(.32))
      scatter.addAssign(vec3(...lamp.tint).mul(fog).mul(smoothstep(-6,4,h)).mul(lamp.power))
    }
    const haze = vec3(.5,.606,.562).add(flash.mul(.43))
    const k = exp(density.negate())
    return mix(haze,color,k).add(scatter.mul(lit).mul(humidity))
  })

  return Fn(([rgb,world]) => {
    const q = laneAt(world)
    const col = rgb.toVar()
    const extent = max(abs(q.x),abs(q.y))
    If(extent.lessThan(224), () => {
      const film = col.toVar()
      // The mill light falls away quickly outside the maintenance strip.
      // Keep material hues and shadow depth when the key flashes.
      const shadow = smoothstep(.065,.33,dot(rgb,vec3(.28,.63,.09))).oneMinus()
      film.mulAssign(mix(vec3(1),vec3(.91,.89,.8),shadow))
      const paving = abs(q.x).lessThan(68).and(world.y.greaterThan(-6.7)).and(world.y.lessThan(.77))
      If(paving.and(max(u.terrainWet,u.standingWater).greaterThan(.02)), () => {
        film.assign(water(film,world,q))
      })
      If(world.y.lessThan(42*scale), () => {
        film.assign(air(film,world,q))
      })
      col.assign(mix(film,col,smoothstep(171,224,extent)))
    })
    return col
  })
}
