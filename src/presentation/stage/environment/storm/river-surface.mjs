import {
  Fn, If, abs, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, length,
  max, mix, normalize, sin, smoothstep, transformNormalByInverseViewMatrix, vec2, vec3,
} from 'three/tsl'
import {STAGE_LIGHT_UNIFORMS} from '../tsl-material.mjs'

// Shading only. The waterline, vertex waves, foam around intake feet and the
// rain collision surface still use the map survey and shared ocean geometry.
export function industrialRiverSurface(tex, time, wind, rain, snow) {
  const noise = p => tex.sample(p.div(256)).level(0).r
  const crosswind = vec2(wind.y.negate(),wind.x)
  const force = max(.16,wind.z)
  const exposure = clamp(force.mul(.34),0,1)

  // Capillary rings disturb the normals around the larger ballistic impacts.
  // A ring dies before reaching its cell edges, even at maximum eccentricity.
  const ring = Fn(([p]) => {
    const cell = floor(p)
    const seed = noise(cell.add(.5))
    const center = vec2(noise(cell.add(43.5)),noise(cell.add(18.5))).sub(.5).mul(.41)
    const d = fract(p).sub(.5).sub(center)
    const age = fract(time.mul(.88).add(seed.mul(4.83)))
    const radial = length(d)
    const offset = radial.sub(age.mul(.26))
    const life = smoothstep(.01,.16,age).mul(smoothstep(.48,.9,age).oneMinus())
    const front = sin(offset.mul(106)).mul(exp(offset.mul(offset).mul(-495)))
    return d.div(max(radial,.001)).mul(front).mul(life).mul(smoothstep(.12,.49,seed))
  })

  const normal = Fn(([p]) => {
    // Analytical slope of oceanWaveHeightTsl plus crossed wind ripples.
    const long = dot(p,wind.xy).mul(.038).sub(time.mul(force.mul(.6).add(1.6)))
    const side = dot(p,crosswind).mul(.067).sub(time.mul(1.1))
    const slope = wind.xy.mul(cos(long).mul(force.mul(.5).add(1)).mul(-.038))
      .add(crosswind.mul(cos(side).mul(-.0469)))
    const travel = p.sub(wind.xy.mul(time.mul(force.mul(2.6).add(.8))))
    const shear = noise(travel.mul(.026)).sub(.5)
    const curl = noise(travel.yx.mul(.037).add(shear)).sub(.5)
    const chop = travel.add(vec2(shear,curl).mul(16))
    const a = noise(vec2(chop.x.mul(.096),chop.y.add(chop.x.mul(.27)).mul(.242))).sub(.5)
    const b = noise(vec2(chop.y.mul(.113),chop.x.sub(chop.y.mul(.53)).mul(.22))).sub(.5)
    const ripple = vec2(b,a).mul(float(.28).add(exposure.mul(.16)))
    const n = slope.add(ripple).toVar()
    If(rain.greaterThan(.01), () => {
      const drops = ring(p.div(37)).add(ring(p.div(23).add(31)).mul(.68))
      n.addAssign(drops.mul(rain).mul(.22))
    })
    return normalize(vec3(n.x,1,n.y))
  })

  // The crest line bends where two swells cross. A slower moving envelope
  // groups the breakers into patches. The trailing face falls into shadow
  // while a narrower cap crumbles into detached filaments behind the lip.
  const breaker = Fn(([phase,packet,chop,spray]) => {
    const distance = abs(sin(phase.mul(.5)))
    const slope = sin(phase)
    const strength = smoothstep(.32,.72,packet)
    const back = smoothstep(.06,.91,slope).mul(smoothstep(.29,.9,distance).oneMinus())
    const forward = smoothstep(.02,.67,slope.negate()).mul(smoothstep(.34,.91,distance).oneMinus())
    const face = back.sub(forward.mul(.79)).mul(strength)
    const line = distance.add(chop.sub(.5).mul(.129))
    const lip = smoothstep(.005,.098,line).oneMinus()
    const fringe = smoothstep(.03,.31,line).oneMinus().mul(smoothstep(-.035,.15,slope))
    const debris = smoothstep(.48,.73,spray.mul(.61).add(chop.mul(.39)))
    const white = lip.mul(float(.17).add(debris.mul(.83))).add(fringe.mul(debris.mul(.63)))
    return vec2(face,white.mul(strength))
  })

  // Assemble in the same display space as the regular ocean. Linearisation
  // and real battlefield point lights are handled by the common output stage.
  const color = Fn(([p,flowing,depth,shore,n,sunlit,beam]) => {
    const rough = flowing.y.sub(.5)
    const eddy = flowing.x.sub(.5)
    const bed = noise(p.mul(.0093))
    const warp = p.add(vec2(eddy,rough).mul(vec2(11,5.2)))
    const down = warp.sub(wind.xy.mul(time.mul(force.add(.8))))
    const surge = noise(down.mul(.033).add(vec2(-.061,.012).mul(time)))
    // Broken highlights on short diagonal crests. The secondary wave front
    // runs across the first so neither bank develops long straight bars.
    const eddies = noise(down.yx.mul(.012).add(vec2(.042,-.073).mul(time)))
    const q = down.add(vec2(surge.sub(.5),eddies.sub(.5)).mul(vec2(9,27)))
    const crestUV = vec2(q.x.mul(.065),q.y.add(q.x.mul(.21)).mul(.251))
    const crest = noise(crestUV.add(surge.mul(1.75)).add(vec2(.076,-.31).mul(time)))
    const breakUV = vec2(down.x.sub(down.y.mul(.41)),down.y.add(down.x.mul(.14)))
    const flake = noise(breakUV.mul(vec2(.26,.46)).add(vec2(-.14,.38).mul(time)))
    const chop = noise(breakUV.mul(vec2(.145,.268)).add(crest.mul(.48)))
    const swell = dot(p,vec2(.024,.081)).sub(time.mul(float(.89).add(force.mul(.14))))
      .add(sin(dot(p,vec2(.046,-.018)).add(time.mul(.38))).mul(.92))
      .add(eddies.mul(2.94)).add(surge.mul(.77)).add(eddy.mul(1.63))
    const cross = dot(p,vec2(-.044,.103)).sub(time.mul(1.16))
      .add(cos(dot(p,vec2(.024,.033)).sub(time.mul(.37))).mul(1.48))
      .add(bed.mul(2.83)).add(surge.mul(.82)).add(rough.mul(.79))
    const windward = breaker(swell,eddies.mul(.55).add(surge.mul(.45)),chop,flake)
    const returnWave = breaker(cross,bed.mul(.5).add(flowing.x.mul(.5)),crest,flake)
    const faces = windward.x.add(returnWave.x.mul(.69))
    const caps = max(windward.y,returnWave.y.mul(.86))
    const facet = smoothstep(-.14,.15,n.z.sub(n.x.mul(.42)))
    const tone = clamp(bed.mul(.13).add(flowing.x.mul(.23)).add(facet.mul(.23))
      .add(surge.mul(.18)).add(chop.mul(.23)),0,1)
    const day = mix(vec3(.084,.153,.177),vec3(.212,.298,.306),tone)
    const storm = mix(vec3(.058,.087,.093),vec3(.166,.223,.218),tone)
    const light = float(.74).add(sunlit.mul(.26))
    const base = mix(day,storm,rain).mul(light).mul(float(.94).add(beam.mul(.075)))
    const shoal = smoothstep(3,29,depth.add(eddy.mul(8))).oneMinus()
    const shale = smoothstep(.46,.79,bed.mul(.58).add(surge.mul(.42)))
    const silty = mix(vec3(.16,.28,.294),vec3(.342,.336,.257),shale)
    const relief = float(1).add(faces.mul(float(.23).add(rain.mul(.38))))
    const tint = mix(base.mul(relief),silty.mul(light),shoal.mul(.44).mul(float(1).sub(rain.mul(.68))))

    const eye = transformNormalByInverseViewMatrix(vec3(0,0,1),cameraViewMatrix)
    const half = normalize(eye.add(STAGE_LIGHT_UNIFORMS.sunDir))
    const glint = smoothstep(.952,.994,dot(n,half))
    const glitter = smoothstep(.632,.788,crest.mul(.49).add(flake.mul(.28)).add(chop.mul(.23)))
    const skim = smoothstep(.379,.692,flowing.x.mul(.43).add(surge.mul(.57)).add(faces.mul(.14)))
    const flecks = glitter.mul(skim.mul(.81).add(.19)).mul(float(.78).add(exposure.mul(.22)))
    const sun = mix(vec3(.91,.964,.988),vec3(.41,.50,.51),rain)
    const reflected = sun.mul(flecks.mul(.77).add(glint.mul(.24).mul(flake)))
      .mul(float(.75).add(beam.mul(.25))).mul(sunlit)
    const flash = smoothstep(2.7,5.7,STAGE_LIGHT_UNIFORMS.sunIntensity)
    const sky = vec3(.175,.226,.263).mul(facet.mul(.68).add(.32)).mul(flash.add(snow.mul(.29)))

    // A ragged wet fringe, with the second receding crest interrupted by
    // creeks and exposed shelves. At depth the bank term reaches zero.
    const front = depth.add(eddy.mul(9)).add(rough.mul(4.5)).add(faces.mul(3))
    const inside = smoothstep(.25,6.7,front).oneMinus()
    const outside = abs(front.sub(8.2).add(sin(time.mul(1.58).add(surge.mul(5.9))).mul(2.1)))
    const lace = smoothstep(.32,3.48,outside).oneMinus().mul(smoothstep(.39,.7,surge))
    const churn = smoothstep(.39,.71,flake.mul(.37).add(flowing.y.mul(.38)).add(crest.mul(.25)))
    const froth = inside.mul(.67).add(lace.mul(.51)).add(shore.mul(.23))
      .mul(.21).add(churn.mul(inside.add(lace.mul(.66)).add(shore.mul(.31))))
    const breakers = caps.mul(float(.18).add(exposure.mul(.21)).add(rain.mul(.68)).add(shore.mul(.36)))
    const foam = clamp(froth.mul(float(.89).add(exposure.mul(.18)).add(rain.mul(.24))).add(breakers),0,.94)
    return mix(tint.add(reflected).add(sky),vec3(.74,.805,.81).mul(light),foam)
  })
  return {normal,color}
}
