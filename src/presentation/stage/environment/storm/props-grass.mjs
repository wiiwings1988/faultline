import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  attribute,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  positionView,
  select,
  sin,
  smoothstep,
  step,
  transformNormalByViewMatrix,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {wave, seeded} from '../terrain/surface.ts'
import {createWindTsl} from '../weather/wind-shader.mjs'
import {asUniformNode} from '../tsl-material.mjs'

// The short folded leaf of the soil study and the 03.3 four-segment reed
// share topology within a species. Root, shape, colour and wind phase belong
// to individual blades, so a clump is never tiled or rotated as one object.
const leafShape = [
  [0, 0, 0], [0.29, -0.87, 0], [0.29, 0, 1], [0.29, 0.87, 0],
  [0.68, -0.73, 0], [0.68, 0, 1], [0.68, 0.73, 0], [1, 0, 0],
]
const leafIndices = [0, 2, 1, 0, 3, 2, 1, 2, 4, 4, 2, 5, 2, 3, 5, 5, 3, 6, 4, 5, 7, 5, 6, 7]
const reedShape = [], reedIndices = []
for (let j = 0; j <= 4; j++) {
  for (const side of [-1, 1]) reedShape.push([Math.min(j / 2.5, 1), side, Math.max(0, (j - 2.5) / 1.5)])
  const i = 2 * j
  if (j) reedIndices.push(i - 2, i - 1, i + 1, i - 2, i + 1, i)
}

export function bladeMaterials(uniforms, isReed) {
  const colour = new MeshStandardNodeMaterial({
    vertexColors: false,
    roughness: 0.88,
    metalness: 0.012,
    side: T.DoubleSide,
    shadowSide: T.DoubleSide,
  })

  const {envBase, envSpring} = createWindTsl(uniforms)
  const uWind = uniforms.envWind
  const uTime = uniforms.envTime
  const uArid = asUniformNode(uniforms.shoreArid)
  const uWet = asUniformNode(uniforms.grassWet)
  const uSnow = asUniformNode(uniforms.grassSnow)

  const aRoot = attribute('plantRoot', 'vec3')
  const aStem = attribute('stem', 'vec4')
  const aForm = attribute('form', 'vec4')
  const aColor = attribute('color', 'vec3')

  const vColor = varying(aColor, 'vBladeColor')
  const vPlantVary = varying(
    isReed
      ? vec3(positionGeometry.x, positionGeometry.z.mul(step(0.0, aForm.w)), positionGeometry.y)
      : vec3(positionGeometry.x, positionGeometry.z, positionGeometry.y),
    'vPlantVary',
  )
  // The folded blade and its midrib already provide a moving normal.
  // Let water catch mostly on the upper fold, leaving the roots matte.
  const tip = smoothstep(.12,.93,vPlantVary.x)
  const exposed = isReed ? tip.mul(.72) : tip.mul(vPlantVary.y.mul(.26).add(.74))
  const moisture = exposed.mul(uWet).mul(smoothstep(.05,.64,uSnow).oneMinus())
  colour.roughnessNode = mix(.88,.36,moisture)

  colour.positionNode = Fn(() => {
    const lengthAlong = aStem.z
    let planar, height, lever

    if (isReed) {
      const f = positionGeometry.x
      const head = positionGeometry.z
      const spike = step(0.0, aForm.w)
      const spread = aForm.x
      const headHeight = head.mul(spike)
      const span = vec2(cos(aForm.y), sin(aForm.y))
      const wSpike = select(
        head.greaterThan(0.9), float(0.09),
        select(
          head.greaterThan(0.6), float(1.22),
          select(
            head.greaterThan(0.3), float(1.33),
            select(
              f.greaterThan(0.9), float(0.24),
              select(
                f.greaterThan(0.6), float(0.32),
                select(f.greaterThan(0.4), float(0.38), select(f.greaterThan(0.1), float(0.45), float(0.37))),
              ),
            ),
          ),
        ),
      )
      const wPlain = select(
        f.greaterThan(0.9), float(0.03),
        select(
          f.greaterThan(0.6), float(0.47),
          select(f.greaterThan(0.4), float(0.79), select(f.greaterThan(0.1), float(0.80), float(0.32))),
        ),
      )
      const w = select(spike.greaterThan(0.0), wSpike, wPlain)
      height = lengthAlong.mul(f.mul(float(1.0).sub(spread.mul(f).mul(0.19))).add(headHeight.mul(0.29)))
      const along = abs(aForm.w).mul(float(0.078).add(spread.mul(0.65))).mul(f).mul(f)
      planar = aStem.xy.mul(along).add(span.mul(positionGeometry.y.mul(w).mul(aStem.w))).add(vec2(headHeight.mul(1.3), 0.0))
      lever = lengthAlong.mul(f.mul(f).add(headHeight.mul(0.4)))
    } else {
      const f = positionGeometry.x
      const rib = positionGeometry.z
      const along = f.mul(lengthAlong)
      const width = positionGeometry.y.mul(aStem.w)
      const curve = select(f.greaterThan(0.9), float(0.16), sin(f.mul(Math.PI)))
      planar = aStem.xy.mul(along).add(vec2(aStem.y.negate(), aStem.x).mul(width.add(aForm.x.mul(curve))))
      const hBase = select(
        f.greaterThan(0.9), aForm.w,
        select(f.greaterThan(0.6), aForm.y, select(f.greaterThan(0.1), aForm.y.mul(0.78), float(0.0))),
      )
      height = hBase.add(rib.mul(float(0.19).add(aStem.w.mul(0.19))))
      lever = aForm.y.mul(0.32).mul(f).mul(f)
    }

    const gust = envBase(aRoot.xz)
    const strength = clamp(gust.div(0.78), 0.0, 1.6)
    const load = min(float(0.72), min(strength, float(1.0)).mul(0.08).add(float(1.0).sub(exp(max(float(0.0), gust).mul(-0.9))).mul(0.86)))
    const direction = uWind.xy
    const across = vec2(direction.y.negate(), direction.x)
    const flutter = strength.mul(0.055).mul(sin(uTime.mul(6.2).add(aForm.z).sub(dot(aRoot.xz, direction).mul(0.047))))
    const recoilRaw = envSpring(aRoot.xz, float(0.0))
    const recoil = recoilRaw.div(float(1.0).add(length(recoilRaw).div(0.48)))

    const pOut = planar.add(direction.mul(load).add(across.mul(flutter)).add(recoil).mul(lever))
    const hOut = height.sub(lever.mul(load.mul(0.18).add(load.mul(load).mul(0.42)).add(dot(recoil, recoil).mul(0.22))))
    return aRoot.add(vec3(pOut.x, hOut, pOut.y))
  })()

  colour.colorNode = Fn(() => {
    let rgb = vColor
    if (isReed) {
      let petal = mix(vec3(0.023, 0.039, 0.014), rgb, vPlantVary.x)
      petal = select(vPlantVary.y.greaterThan(0.01), mix(vec3(0.74, 0.456, 0.152), vec3(0.98, 0.81, 0.53), vPlantVary.y), petal)
      rgb = petal.mul(float(0.72).add(vPlantVary.x.mul(0.38))).mul(mix(vec3(1.0), vec3(1.23, 0.98, 0.61), uArid.mul(0.68)))
    } else {
      const rib = float(1.0).sub(smoothstep(0.035, 0.18, abs(vPlantVary.z)))
      const vein = float(1.0).sub(smoothstep(0.025, 0.11, abs(fract(vPlantVary.x.mul(6.5).add(abs(vPlantVary.z).mul(1.9))).sub(0.5))))
      rgb = rgb
        .mul(float(0.65).add(smoothstep(0.0, 0.64, vPlantVary.x).mul(0.54)))
        .mul(float(0.88).add(vPlantVary.y.mul(0.22)).add(rib.mul(0.08)).add(vein.mul(0.04)))
        .mul(mix(vec3(1.0), vec3(1.24, 0.92, 0.73), uArid))
    }
    rgb = rgb.mul(float(1.0).sub(uWet.mul(0.085)).sub(moisture.mul(.065)))
    const frost = uSnow.mul(smoothstep(0.52, 1.0, vPlantVary.x))
    rgb = mix(rgb, vec3(0.63, 0.73, 0.77), frost.mul(isReed ? 0.44 : 0.93))
    return vec4(rgb, 1.0)
  })()

  colour.normalNode = Fn(() => {
    const bladeN = normalize(cross(dFdx(positionView), dFdy(positionView)))
    return normalize(bladeN.add(cameraViewMatrix.mul(vec4(0.0, 0.42, 0.0, 0.0)).xyz))
  })()

  return {colour, depth: null, isReed, dispose() {colour.dispose()}}
}

class Blades {
  roots = []; stems = []; forms = []; colours = []
  constructor(footprints) {this.footprints = footprints}
  add(x, y, z, angle, length, width, bend, arc, phase, taper, tone, gain) {
    // Cull at the final root, not at the clump seed. This keeps every
    // unrelated tuft and its wind phase in exactly the same place.
    if (this.footprints?.length) for (const p of this.footprints) {
      const dx = x - p.x, dz = z - p.z
      if (Math.abs(p.c * dx - p.s * dz) < p.rx && Math.abs(p.s * dx + p.c * dz) < p.rz) return
    }
    this.roots.push(x, y, z)
    this.stems.push(Math.cos(angle), Math.sin(angle), length, width)
    this.forms.push(bend, arc, phase, taper)
    this.colours.push(tone.r * gain, tone.g * gain, tone.b * gain)
  }
  mesh(parent, {colour, depth, isReed}) {
    if (!this.roots.length) return
    const g = new T.InstancedBufferGeometry()
    const shape = isReed ? reedShape : leafShape
    g.setAttribute('position', new T.Float32BufferAttribute(shape.flat(), 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(shape.flatMap(() => [0, 1, 0]), 3))
    g.setIndex(isReed ? reedIndices : leafIndices)
    g.setAttribute('plantRoot', new T.InstancedBufferAttribute(new Float32Array(this.roots), 3))
    g.setAttribute('stem', new T.InstancedBufferAttribute(new Float32Array(this.stems), 4))
    g.setAttribute('form', new T.InstancedBufferAttribute(new Float32Array(this.forms), 4))
    g.setAttribute('color', new T.InstancedBufferAttribute(new Float32Array(this.colours), 3))
    g.instanceCount = this.roots.length / 3
    g.boundingBox = new T.Box3().setFromBufferAttribute(g.attributes.plantRoot).expandByScalar(isReed ? 110 : 32)
    g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere())
    const mesh = new T.Mesh(g, colour)
    mesh.name = isReed ? 'storm.river.reeds' : 'storm.meadow.bent-leaves'
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.userData.skipFieldDepth = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    if (depth) mesh.customDepthMaterial = depth
    parent.add(mesh)
    return {g, count: g.instanceCount, isReed}
  }
}

const green = [0x445b2b, 0x485d2e, 0x334628, 0x4f602c, 0x41572e, 0x596332].map(c => new T.Color(c))
const straw = [0xd9b45e, 0x96ac53, 0xbed37a, 0xebce7b, 0x779546].map(c => new T.Color(c))
const dryStraw = [0xa68154,0x806444,0x93754f,0xb0946b,0x6d5b3e].map(c => new T.Color(c))
const turn = 2 * Math.PI

function shortPatch(b, r, x, z, sample) {
  const azimuth = turn * wave(981, x / 175, z / 145) * 1.7, extent = 14 + r() * 31
  const tone = wave(174, x / 108, z / 165)
  for (let i = 0; i < 9; i++) {
    const a = r() * turn, d = Math.sqrt(r()) * extent
    const X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d * 0.77
    const s = sample(X, Z)
    if (!s || s.ramp || !s.walk || s.grass < 0.025 || r() > s.grass ** 0.82) continue
    const edge = Math.min(1, s.grass * 2.1), yaw = azimuth + (r() - 0.5) * (r() < 0.15 ? turn : 1.65)
    const len = (8 + r() * 15) * (0.69 + 0.31 * edge), width = (0.72 + r() * 1.18) * (0.77 + 0.23 * edge) * 1.18
    const bend = (r() - 0.5) * len * 0.34, crest = (1.8 + r() * 4.5) * (0.70 + 0.3 * edge)
    const col = green[Math.floor((tone * 0.7 + r() * 0.3) * green.length)]
    b.add(X, s.bed - 0.12, Z, yaw, len, width, bend, crest, r() * turn, 0.6 + r() * 1.6, col, 0.85 + r() * 0.33)
  }
}

function tuft(b, r, x, z, size, spikes, fieldAt, palette=straw) {
  const blades = Math.round(11 + r() * 9)
  for (let i = 0; i < blades; i++) {
    const theta = turn * r(), spread = r() ** 0.8
    const len = size * (0.55 + 0.68 * r()) * (1 - 0.2 * spread), width = (0.57 + r() * 0.87) * 1.12
    const offset = size * 0.42 * spread, X = x + Math.cos(theta) * offset, Z = z + Math.sin(theta) * offset
    const soil = fieldAt(X, Z)
    if (soil.bed < soil.water + 1 || soil.ramp) continue
    const bloom = spikes && i % 6 === 0
    b.add(X, soil.bed - 0.63, Z, theta, len, width, spread, theta + 0.8 * r(), turn * r(), bloom ? size : -size, palette[i % 5], 0.62 + 0.52 * r())
  }
}

function tallPatch(b, r, x, z, s, sample, {fieldAt, heightAt, layout}) {
  if (layout.id === 'lab' && (s.grass < 0.46 || r() > 0.12)) return
  const shore = layout.id !== 'lab' && (s.bed <= s.water + 38 ||
    Math.min(heightAt(x - 90, z), heightAt(x + 90, z),
      heightAt(x, z - 90), heightAt(x, z + 90)) <= s.water + 1)
  const angle = shore ? Math.atan2(s.flowZ, s.flowX) : r() * turn
  const ux = Math.cos(angle), uz = Math.sin(angle), patch = wave(619, x / 136, z / 171)
  if (!shore && r() > 0.29 + 0.27 * patch) return
  const count = shore ? 5 + Math.floor(6 * patch) : 3 + Math.floor(4 * patch)
  for (let j = 0; j < count; j++) {
    const along = (r() - 0.5) * 73, across = (r() - 0.5) * 27
    const X = x + ux * along - uz * across, Z = z + uz * along + ux * across, q = sample(X, Z)
    if (!q || q.ramp || q.bed < q.water + 2 || Math.abs(q.bed - s.bed) > 15) continue
    tuft(b, r, X, Z, (shore ? 18 : 10) + r() * (shore ? 15 : 12), shore || r() > 0.57, fieldAt)
  }
}

export function addGrass(parent, mats, tile, sample, flags) {
  const {x, z, width, height, seed, budget} = tile, r = seeded(seed)
  const lo = new Blades(tile.footprints), hi = new Blades(tile.footprints)
  if(tile.industrial){
    // Only dry pockets along the scarp support reeds. Follow the fitted
    // foundation, keep the pad, the ramp and the open route bare.
    const foot=(u,v)=>{
      const s=tile.region.fieldAt(u,v)
      return {...s,bed:tile.industrialFloor(u,v)}
    }
    for(let j=0;j<width*height*budget/6800;j++){
      const X=x+r()*width,Z=z+r()*height,s=sample(X,Z)
      if(!s||s.ramp||s.rock<.11||s.rock>.79||s.bed<s.water+4)continue
      const angle=r()*turn,dx=Math.cos(angle),dz=Math.sin(angle)
      const count=2+Math.floor(r()*5)
      for(let i=0;i<count;i++){
        const a=r()*42-21,u=X+dx*a,v=Z+dz*a,q=sample(u,v)
        if(!q||q.ramp||Math.abs(foot(u,v).bed-s.bed)>8)continue
        tuft(hi,r,u,v,7+r()*7,false,foot,dryStraw)
      }
    }
    return [hi.mesh(parent,mats.high)].filter(Boolean)
  }
  const inside = p => p.x >= x && p.x < x + width && p.y >= z && p.y < z + height
  for (let j = 0; j < width * height * budget / 700; j++) {
    const X = x + r() * width, Z = z + r() * height, s = sample(X, Z)
    if (!s || s.ramp || s.bed < s.water + 3) continue
    if (s.grass > 0.015 && s.walk) shortPatch(lo, r, X, Z, sample)
    if ((s.rock > 0.085 && s.walk) || (!s.walk && s.bed < s.water + 32)) tallPatch(hi, r, X, Z, s, sample, tile.region)
  }
  for (const p of flags.filter(inside)) {
    for (let i = 0; i < 8; i++) {
      const theta = turn * r(), d = 11 + r() * 18, X = p.x + Math.cos(theta) * d, Z = p.y + Math.sin(theta) * d
      const q = sample(X, Z)
      if (q && q.bed > q.water + 2 && !q.ramp) tuft(hi, r, X, Z, 10 + r() * 12, i % 2 === 0, tile.region.fieldAt)
    }
  }
  return [lo.mesh(parent, mats.low), hi.mesh(parent, mats.high)].filter(Boolean)
}
