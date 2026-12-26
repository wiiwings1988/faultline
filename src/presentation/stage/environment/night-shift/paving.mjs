import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn, abs, cameraViewMatrix, clamp, float, max, mix, normalWorldGeometry, normalize,
  positionLocal, positionWorld, smoothstep, texture, transformNormalByViewMatrix, vec2, vec3, vec4,
} from 'three/tsl'
import {terrainLab} from '../../../../domain/shared.ts'
import {bedAt,surveyBed} from './road-bed.mjs'
import {damageAt,fracturedSlab} from './fracture.mjs'

// Keep the original armoured chassis, cast channels, inspection plates, anchor bolts
// and door sills. The paving is inset between the two longitudinal service strips.
// Local +Z is down the lane. The crown stays below the rain impact clearance.
function buildStones(survey) {
  let state = 793413
  const rand = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  const positions = [], colors = []
  function triangle(a, b, c, tint, weights) {
    positions.push(...a, ...b, ...c)
    for (const k of weights) colors.push(tint.r*k, tint.g*k, tint.b*k)
  }
  const palette = [0x665e56, 0x8a7a62, 0x393c39, 0x978875, 0x574537, 0x61635d, 0x414444, 0x786353]
  const bed = x => -1.34*T.MathUtils.smoothstep(-x,37.65,49)
  function stone(x0, x1, z0, z1) {
    const tint = new T.Color(palette[Math.floor(rand()*palette.length)]).multiplyScalar(.79 + rand()*.38)
    const h = .071 + rand()*.078
    survey.stone(x0,x1,z0,z1,h)
    const dx = (rand()-.5)*.065, dz = (rand()-.5)*.06
    const broken = rand() < .32
    const limit = .4*Math.min(x1-x0,z1-z0)
    const cut = () => Math.min(limit,.15 + rand()**2*(broken ? 1.19 : .74))
    const outline = [
      [x0+cut(), z0], [x0, z0+cut()], [x0, z1-cut()], [x0+cut(), z1],
      [x1-cut(), z1], [x1, z1-cut()], [x1, z0+cut()], [x1-cut(), z0],
    ]
    // Split long edges into several dressed facets with an occasional
    // missing chip. Keep all chips inside their parent's surveyed footprint.
    const cx = (x0+x1)/2, cz = (z0+z1)/2
    const rim=[]
    for (let i=0;i<8;i++){
      const [x,z]=outline[i], [u,v]=outline[(i+1)%8]
      rim.push([x,z])
      if (i%2===0 || Math.hypot(x-u,z-v)<2.4) continue
      const f=.32+rand()*.36
      const inset=.04+rand()**3*(broken ? .76 : .24)
      rim.push([x+f*(u-x)+(x===u?Math.sign(cx-x)*inset:0),
        z+f*(v-z)+(z===v?Math.sign(cz-z)*inset:0)])
    }
    const center = [cx, bed(cx)+h+.033, cz]
    const top = rim.map(([x,z]) => {
      const a = Math.sign(cx-x), b = Math.sign(cz-z)
      const amount = .1+rand()*(broken ? .31 : .19)
      const u = x+a*amount
      return [u, bed(u)+h+a*dx+b*dz-rand()*.032, z+b*amount]
    })
    const foot = rim.map(([x,z]) => [x, bed(x)-.024, z])
    // Leave the rest of the lane's seeded layout identical across revisions.
    const damage=damageAt(cx,cz)
    if(damage>.08){
      fracturedSlab(outline,center,damage,triangle,bed,survey,tint)
      return
    }
    for (let i=0; i<rim.length; i++) {
      const j = (i+1)%rim.length
      triangle(center,top[i],top[j],tint,[1.18,.78,.78])
      triangle(top[i],foot[i],foot[j],tint,[.92,.28,.28])
      triangle(top[i],foot[j],top[j],tint,[.92,.28,.92])
      if (x0 < -37) {
        const a = [foot[i][0], -2.75, foot[i][2]], b = [foot[j][0], -2.75, foot[j][2]]
        triangle(foot[i],a,b,tint,[.28,.09,.09])
        triangle(foot[i],b,foot[j],tint,[.28,.09,.28])
      }
    }
  }
  // Break up the running bond with two original steel crossings. Each row
  // has independent joints, aggregate colour, chips, camber and slab widths.
  for (const [start,end] of [[-222,-54.5],[-48,32.5],[39,222]]) {
    let z = start
    while (z < end) {
      const next = end-z < 9.4 ? end : z+3.8+rand()*3.35
      let x = -26.6
      while (x < 26.6) {
        const stop = 26.6-x < 12.8 ? 26.6 : x+4.6+rand()*6.65
        if (next-z>6 && rand()<.25) {
          const split=z+(next-z)*(.46+rand()*.08)
          stone(x+.09,stop-.09,z+.09,split-.09)
          stone(x+.09,stop-.09,split+.09,next-.09)
        } else stone(x+.09,stop-.09,z+.09,next-.09)
        x = stop
      }
      z = next
    }
  }
  // The smaller setts follow the surveyed shoulder down to the factory.
  // Leave the two marked threshold plates exposed.
  for (const [start,end] of [[-82,-55],[-31,22]]) {
    const stations = [-59.8,-54,-49,-45.1,-41.6,-37.85]
    for (let i=1; i<stations.length; i++) {
      let z = start
      while (z < end) {
        const next = end-z < 8.8 ? end : z+3.3+rand()*2.2
        stone(stations[i-1]+.065,stations[i]-.065,z+.065,next-.065)
        z = next
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  return geometry
}

const {angle,scale,x,y} = terrainLab.road
const c = Math.cos(angle), s = Math.sin(angle)
export function laneAt(world) {
  const d = world.xz.sub(vec2(x,y)).div(scale)
  return vec2(d.x.mul(c).add(d.y.mul(s)), d.y.mul(c).sub(d.x.mul(s)))
}

// Stable basins in the wheel ruts. This function also owns the film pass's
// reflection mask, so standing water, surface normals and glints coincide.
export function waterOnLane(u) {
  return Fn(([lane]) => {
    const bed = bedAt(u.laneMap,lane)
    const level = max(u.standingWater,u.terrainWet.mul(.78))
    const sheet = smoothstep(.49,.63,bed.a.add(level.mul(.28)))
    const gutter = smoothstep(29.7,30.5,abs(lane.x)).mul(smoothstep(33,33.8,abs(lane.x)).oneMinus())
    const verge = smoothstep(37,52,lane.x).add(smoothstep(59,64,lane.x.negate()))
    return smoothstep(.02,.52,level).mul(sheet).mul(gutter.oneMinus()).mul(verge.oneMinus())
  })
}

export function buildPaving(u) {
  const survey = surveyBed()
  const geometry = buildStones(survey)
  u.laneMap = texture(survey.bake())
  const material = new MeshStandardNodeMaterial({vertexColors:true, metalness:.09})
  const noise = p => u.noiseMap.sample(p.div(256)).level(0).r
  const lane = positionLocal.xz
  const stratum = bedAt(u.laneMap,lane)
  const pool = waterOnLane(u)(lane)
  const wet = max(u.terrainWet, pool)
  const grain = noise(lane.mul(2.3))
  const crust = noise(lane.mul(.74).add(grain.mul(.46)))
  const wear = noise(lane.mul(vec2(.24,.018))).mul(.38).add(grain.mul(.23)).add(crust.mul(.39))
  const frost = smoothstep(.04,.78,u.coastalSnow)
  material.colorNode = Fn(() => {
    const flaw = smoothstep(.14,.34,wear)
    const salt = smoothstep(.7,.91,wear)
    const aggregate = float(.58).add(wear.mul(.81)).mul(mix(.52,1,flaw)).mul(float(1).add(salt.mul(.56)))
    const ore = smoothstep(.56,.83,noise(lane.mul(.092)).mul(.72).add(crust.mul(.28)))
    const basalt = mix(vec3(.88,.94,1),vec3(1.18,.76,.46),ore).mul(aggregate)
    const ink = smoothstep(.08,.19,abs(abs(lane.x).sub(24.9))).oneMinus()
      .mul(smoothstep(.36,.68,wear)).mul(smoothstep(.38,.53,noise(lane.mul(.08))))
    const silt = smoothstep(.44,.88,stratum.a).mul(wear)
    const scored = mix(basalt,vec3(.38,.255,.14),silt).mul(stratum.b.mul(stratum.b).mul(1.97).add(.055))
    const rgb = mix(scored,vec3(3.6,2.28,.56),ink).mul(float(1).sub(wet.mul(.29)).sub(pool.mul(.42)))
    return vec4(mix(rgb,vec3(3.9,4.6,5.2),frost),1)
  })()
  material.roughnessNode = clamp(mix(float(.82),float(.12).add(wear.mul(.4)),wet)
    .sub(pool.mul(.155)).add(frost.mul(.56)),.16,.95)
  material.normalNode = Fn(() => {
    const cleave = vec2(crust, noise(lane.mul(.63).add(25))).sub(.5)
    const grit = vec2(grain,noise(lane.mul(2.56).add(18))).sub(.5)
    const streak = vec2(noise(lane.mul(vec2(.97,.19))),noise(lane.mul(.21))).sub(.5)
    const grad = stratum.rg.sub(.5)
    const tilt = vec2(grad.x.mul(c).sub(grad.y.mul(s)),grad.y.mul(c).add(grad.x.mul(s)))
    const rock = cleave.mul(.085).add(grit.mul(.065)).add(streak.mul(.085)).add(tilt.mul(.83))
    const flow = positionWorld.xz.mul(vec2(.043,.18)).sub(u.filmDrift).add(u.terrainTime.mul(.23))
    const waves = vec2(noise(flow),noise(flow.yx.add(32))).sub(.5).mul(.086)
    const slope = mix(rock,waves,pool)
    const geometric = normalWorldGeometry
    const n = normalize(mix(geometric,vec3(0,1,0),pool.mul(.69)).add(vec3(slope.x,0,slope.y)))
    return transformNormalByViewMatrix(n,cameraViewMatrix)
  })()
  const mesh = new T.Mesh(geometry,material)
  mesh.name = 'night-shift.basalt'
  mesh.receiveShadow = true
  return mesh
}
