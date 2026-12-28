import {
  Fn,
  If,
  abs,
  cameraViewMatrix,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  pow,
  sign,
  sin,
  smoothstep,
  transformNormalByInverseViewMatrix,
  transformNormalByViewMatrix,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {terrainLab} from '../../../domain/shared.ts'
import {isAtlasStyle} from './atlas-biomes.mjs'
import {AtlasMaterials} from './atlas-materials.mjs'
import {buildBasaltMaterial} from './terrain/materials.mjs'
import {buildCoastalSurfaceMaterial} from './coastal/materials.mjs'
import {getEnvMeta} from './tsl-material.mjs'
import {mineralSubstrate} from './storm/mineral-ground.mjs'
import {shaleGrain} from './storm/shale-grain.mjs'

const siteRandom = Fn(([cell]) => {
  const h = fract(vec3(cell.x, cell.y, cell.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar()
  h.addAssign(dot(h, vec3(h.y, h.x, h.z).add(33.33)))
  return fract(vec3(h.x, h.x, h.y).add(vec3(h.y, h.x, h.x)).mul(vec3(h.z, h.y, h.x)))
})

const siteFootprint = p => max(length(dFdx(p)), length(dFdy(p)))

const siteNormal = (n, p, height) => {
  const dx = dFdx(p)
  const dy = dFdy(p)
  const a = cross(dy, n)
  const b = cross(n, dx)
  const det = dot(dx, a)
  const grad = a.mul(dFdx(height)).add(b.mul(dFdy(height))).mul(sign(det)).div(max(abs(det), 0.0001))
  return normalize(n.sub(grad))
}

const forestLeaf = Fn(([v, width, blur]) => {
  const edge = abs(v.y.add(v.x.mul(v.x).mul(0.28)))
  const blade = width.mul(max(0.0, float(1.0).sub(v.x.mul(v.x))))
  const mask = float(1.0).sub(smoothstep(blade.sub(blur), blade.add(blur), edge))
    .mul(float(1.0).sub(smoothstep(0.8, 1.0, abs(v.x))))
  return vec2(mask, mask.mul(float(1.0).sub(smoothstep(0.005, blur.add(0.048), edge))))
})

const forestBlade = Fn(([p, blur]) => {
  const r = siteRandom(floor(p))
  const v0 = fract(p).sub(0.5).sub(r.xy.sub(0.5).mul(0.44))
  const axis = normalize(r.yz.sub(0.5).add(0.0001))
  // GLSL mat2(axis.x, -axis.y, axis.y, axis.x) * v0 -> (axis.x*v0.x + axis.y*v0.y, -axis.y*v0.x + axis.x*v0.y)
  const v = vec2(axis.x.mul(v0.x).add(axis.y.mul(v0.y)), axis.y.negate().mul(v0.x).add(axis.x.mul(v0.y)))
    .mul(float(3.43).add(r.x.mul(1.76)))
  return forestLeaf(v, float(0.17).add(r.y.mul(0.19)), blur).mul(smoothstep(0.12, 0.81, r.z))
})

const {angle: ROAD_ANGLE, scale: ROAD_SCALE} = terrainLab.road
const CROSS_LANE_X = Math.cos(ROAD_ANGLE)
const CROSS_LANE_Y = Math.sin(ROAD_ANGLE)

function createSiteFinish(style, wetNoise) {
  if (style === 'tree') {
    return (p, traffic) => {
      const px = siteFootprint(p)
      const q = p.mul(vec2(0.0046, 0.0064))
      const loam = wetNoise(q.add(vec2(52.1, -18.4)))
      const mulch = wetNoise(p.mul(0.027).add(loam.mul(1.61)))
      const leafBed = wetNoise(p.mul(0.098).add(mulch.mul(0.81)))
      const crumb = wetNoise(p.mul(0.44))
      const fines = wetNoise(p.mul(0.914))
      const path = abs(wetNoise(q.add(mulch.mul(0.34)).add(leafBed.mul(0.07))).sub(0.49))
      const border = path.add(mulch.sub(0.5).mul(0.13)).add(leafBed.sub(0.5).mul(0.15)).add(crumb.sub(0.5).mul(0.10))
      const growth = smoothstep(0.015, 0.17, border.sub(traffic.mul(0.13)))
      const grain = crumb.sub(0.5).mul(0.154).add(fines.sub(0.5).mul(0.10)).add(leafBed.sub(0.5).mul(0.075))
      let humus = mix(vec3(0.215, 0.16, 0.117), vec3(0.443, 0.339, 0.239), loam.mul(0.56).add(mulch.mul(0.44)))
      humus = humus.add(grain.mul(0.8)).add(vec3(0.067, 0.05, 0.028).mul(float(1.0).sub(smoothstep(0.01, 0.085, path))))
      const gravel = smoothstep(0.79, 0.94, crumb.mul(0.71).add(fines.mul(0.29)).add(leafBed.sub(0.5).mul(0.12)))
      humus = mix(humus, vec3(0.38, 0.361, 0.308).add(grain), gravel.mul(0.78))
      const density = loam.mul(0.39).add(mulch.mul(0.34)).add(leafBed.mul(0.27))
      let moss = mix(vec3(0.060, 0.139, 0.112), vec3(0.195, 0.340, 0.201), smoothstep(0.15, 0.87, density))
      const leaves = vec2(0.106, 0.024).toVar()
      If(px.lessThan(3.0), () => {
        const warp = vec2(mulch.sub(0.5), wetNoise(p.mul(0.031).add(7.1)).sub(0.5))
        const broad = forestBlade(p.mul(0.054).add(warp.mul(0.69)), px.mul(0.121))
        // GLSL mat2(.84, .543, -.543, .84) * p -> (.84*p.x - .543*p.y, .543*p.x + .84*p.y)
        const rotP = vec2(p.x.mul(0.84).sub(p.y.mul(0.543)), p.x.mul(0.543).add(p.y.mul(0.84)))
        const fine = forestBlade(rotP.mul(0.101).sub(warp.mul(0.82)), px.mul(0.182))
        leaves.assign(mix(max(broad, fine.mul(0.83)), leaves, smoothstep(0.72, 2.5, px)))
      })
      moss = moss.mul(float(0.87).add(leaves.x.mul(0.29)).add(leaves.y.mul(0.16))).add(grain.mul(0.55))
      moss = moss.add(vec3(0.056, 0.048, 0.008).mul(smoothstep(0.68, 0.85, mulch)))
      const h = crumb.mul(0.26).add(gravel.mul(0.19)).add(growth.mul(leaves.x.mul(0.32).add(leaves.y.mul(0.09)).add(0.42)))
      return vec4(mix(humus, moss, growth), h)
    }
  }

  return p => {
    const crossLane = vec2(CROSS_LANE_X, CROSS_LANE_Y)
    const yard = vec2(dot(p, crossLane), dot(p, vec2(-CROSS_LANE_Y, CROSS_LANE_X)))
    const px = siteFootprint(p)
    const detail = float(1.0).sub(smoothstep(1.6, 4.0, px))
    const grain = wetNoise(yard.mul(0.583))
    const dust = wetNoise(yard.mul(0.017))
    const fine = wetNoise(yard.mul(0.192))
    const grit = grain.sub(0.5).mul(0.087).add(fine.sub(0.5).mul(0.057)).add(dust.sub(0.5).mul(0.095))
    const wind = yard.div(ROAD_SCALE)
    const along = dot(wind, vec2(0.581, -0.814))
    const across = dot(wind, vec2(-0.814, -0.581))
    const eddy = wetNoise(vec2(along.mul(0.085), across.mul(0.061)))
    const shelter = wetNoise(vec2(along.mul(0.024), across.mul(0.054)).add(15.73))
    const warp = sin(wind.x.mul(0.068).sub(wind.y.mul(0.059))).mul(1.4).add(cos(wind.y.mul(0.117).add(wind.x.mul(0.057))).mul(0.9))
    const phase = across.add(warp).add(dust.mul(2.1)).add(eddy.mul(2.23)).add(shelter.mul(4.4)).add(fine.mul(0.27)).mul(0.82)
    const splitPhase = sin(wind.y.mul(-0.165).sub(wind.x.mul(0.16)).add(eddy.mul(2.86)))
    const ridge = float(0.5).add(sin(phase.add(splitPhase.mul(0.34))).mul(0.5))
    const splitRidge = float(0.5).add(cos(phase.mul(1.51).add(splitPhase.mul(2.26)).add(warp.mul(0.32)).add(eddy)).mul(0.5))
    const windExposure = smoothstep(0.26, 0.73, shelter.mul(0.65).add(dust.mul(0.35)))
    const relief = ridge.mul(ridge).mul(float(0.14).add(windExposure.mul(0.84)))
      .add(splitRidge.mul(splitRidge).mul(0.48).mul(float(1.0).sub(windExposure)))
      .mul(detail)
    const powder = vec3(0.355, 0.407, 0.481).add(grit.mul(0.77)).add(relief.mul(0.071))
    return vec4(powder, relief.mul(1.04))
  }
}

function themedMaterial(base, style, flat, footprint) {
  if (flat) {
    const cfg = getEnvMeta(base).basaltConfig
    if (!cfg) return base
    return buildBasaltMaterial(cfg.uniforms, {
      ...cfg,
      customFlatSubstrate: ctx => {
        const siteFinish = createSiteFinish(style, ctx.wetNoise)
        const finishSample = Fn(() => {
          const {wp, site} = ctx.evalBasalt()
          return siteFinish(wp.xz, max(site.r, site.a))
        })().toVar('themeFlatSample')

        const colorNode = Fn(() => {
          const {puddle} = ctx.evalBasalt()
          const baseCol = ctx.baseColorExpr()
          const dyed = pow(max(vec3(0.004), finishSample.rgb), vec3(2.2))
          const rgb = mix(baseCol.rgb, dyed.mul(float(1.0).sub(ctx.terrainWet.mul(0.19))), float(0.973).sub(puddle.mul(0.35)))
          return vec4(rgb, baseCol.a)
        })()

        const normalNode = Fn(() => {
          const {wp} = ctx.evalBasalt()
          const baseN = ctx.baseNormalExpr()
          const worldN = transformNormalByInverseViewMatrix(baseN, cameraViewMatrix)
          const raised = siteNormal(worldN, wp, finishSample.a)
          return normalize(transformNormalByViewMatrix(raised, cameraViewMatrix))
        })()

        return {colorNode, normalNode}
      },
    })
  }

  const cfg = getEnvMeta(base).coastalSurfaceConfig
  if (!cfg) return base
  return buildCoastalSurfaceMaterial(cfg.uniforms, {
    ...cfg,
    substrateHook: ctx => {
      const {world, N, light, H, nl, rockLit, sun, rainy, film, pool, road, slope, colour, wetNoise} = ctx
      const siteFinish = createSiteFinish(style, wetNoise)
      const finishSample = siteFinish(world.xz, road)
      const finishWeight = smoothstep(-30.0, -13.0, world.y).mul(float(1.0).sub(slope))
      const facet = siteNormal(N, world, finishSample.a)
      const litFacet = max(0.0, dot(light, facet))
      const diffuseSky = mix(vec3(0.68, 0.76, 0.84), vec3(0.65, 0.77, 0.9), rainy)
      const diffuseSun = mix(vec3(1.16, 1.06, 0.89), vec3(0.90, 0.97, 1.04), rainy)
      let finishLit = finishSample.rgb.mul(diffuseSky.mul(0.79).add(diffuseSun.mul(litFacet).mul(rockLit).mul(float(0.44).add(sun.mul(0.38)))))
      finishLit = finishLit.mul(float(0.78).add(rockLit.mul(0.22)))
      finishLit = finishLit.mul(float(1.0).sub(rainy.mul(0.16)).sub(film.mul(0.13)))
      finishLit = finishLit.add(vec3(0.095, 0.118, 0.145).mul(pow(max(0.0, dot(facet, H)), 24.0)).mul(rockLit).mul(float(0.24).add(rainy.mul(0.76))))
      colour.assign(mix(colour, finishLit, finishWeight.mul(float(0.956).sub(film.mul(0.23)).sub(pool.mul(0.61)))))
      footprint?.shade(ctx)

      if (style === 'tree') {
        If(slope.greaterThan(0.05), () => {
          const wallUV = vec2(world.x.mul(0.79).add(world.z.mul(0.42)), world.y)
          const fault = wetNoise(world.xz.mul(0.028)).mul(25.0).add(wetNoise(wallUV.mul(0.062)).mul(7.0))
          const fold = vec2(wallUV.x, wallUV.y.add(fault).add(wallUV.x.mul(0.13)))
          const fracture = wetNoise(fold.mul(vec2(0.032, 0.112)))
          const vein = wetNoise(fold.mul(vec2(0.087, 0.225)))
          const grain = wetNoise(wallUV.mul(0.43))
          const strataLight = float(0.39).add(grain.mul(0.25)).add(fracture.mul(0.42)).add(vein.mul(0.30))
          const bounce = vec3(0.081, 0.09, 0.094).mul(strataLight)
          let ledge = colour.mul(vec3(0.90, 0.88, 0.76)).add(bounce.mul(float(1.0).sub(nl.mul(rockLit).mul(0.73))).mul(float(1.0).sub(rainy.mul(0.42))))
          const mossBed = smoothstep(0.50, 0.79, wetNoise(wallUV.mul(0.039)).mul(0.63).add(grain.mul(0.37))).mul(smoothstep(0.1, 0.68, N.y))
          ledge = mix(ledge, vec3(0.13, 0.23, 0.105).mul(float(0.67).add(rockLit.mul(0.36)).add(grain.mul(0.36))), mossBed.mul(0.56))
          colour.assign(mix(colour, ledge, slope.mul(smoothstep(-36.0, -20.0, world.y))))
        })
      }
      if (cfg.stormMode) {
        const hard = road.mul(.36).add(style === 'tree' ? .17 : .31)
        const retention = hard.mul(smoothstep(.76,.97,facet.y))
        return max(pool.mul(.93), film.mul(retention)).mul(finishWeight)
      }
    },
  })
}

export class ThemeMaterials {
  constructor(surface) {
    this.surface = surface
    this.flat = !surface.ground && !surface.materials.surface
    this.original = surface.ground?.soilMaterial ?? surface.floor.material
    this.meshes = []
    const root = surface.ground?.root ?? surface.floor
    root.traverse(node => {
      if (node.isMesh && node.material === this.original) this.meshes.push(node)
    })
    this.variants = new Map()
  }
  // Preparing a variant may span several frames. Do not change any
  // material on the live terrain or its weather uniforms until set().
  prepareIndustrial(footprint) {
    if(this.variants.has('road'))return
    const ground=this.surface.ground
    ground.prepareIndustrial()
    this.shale??=shaleGrain()
    const build=(base,wall)=>{
      const cfg=getEnvMeta(base).coastalSurfaceConfig
      return buildCoastalSurfaceMaterial(cfg.uniforms,{
        ...cfg,mineral:true,substrateHook:ctx=>{
          const finish=mineralSubstrate(ctx,wall,ground.marks.map,ground.uniforms.coastalMapSize,siteNormal,this.shale)
          if(!wall)footprint?.shade(ctx,finish)
          return finish?.receiver
        },
      })
    }
    this.industrialRock=build(ground.rockMaterial,true)
    this.variants.set('road',build(this.original,false))
  }
  // Build the exact target materials without swapping a live mesh. A second
  // palette uses the same atlas nodes and must keep the first one's selector
  // and contact uniforms untouched until the switch commits.
  prepare(style, textures, footprint) {
    if (isAtlasStyle(style)) {
      if (!textures?.color || !textures.normal || !textures.mask) throw Error('缺少地表材质图集')
      this.atlas ??= new AtlasMaterials(this.surface, this.meshes, this.original)
      if (!this.atlas.active) {
        const u = this.atlas.uniforms
        u.atlasColor.value = textures.color
        u.atlasNormal.value = textures.normal
        u.atlasMask.value = textures.mask
      }
      return this.atlas.applied
    }
    if (style === 'road' && this.surface.ground?.uniforms?.industrialStrength) this.prepareIndustrial(footprint)
    if (style === 'tree' || style === 'road') {
      if (!this.variants.has(style)) this.variants.set(style, themedMaterial(this.original, style, this.flat, footprint))
    }
    return {soil: this.variants.get(style) ?? this.original, rock: style === 'road' ? this.industrialRock : null}
  }
  set(style, textures, source = null, footprint) {
    const target = this.prepare(style, textures, footprint)
    if (isAtlasStyle(style)) {
      this.atlas.set(style, textures, source)
    } else {
      this.atlas?.bind(false)
      for (const mesh of this.meshes) mesh.material = target.soil
    }
    const ground = this.surface.ground
    if (ground?.uniforms?.industrialStrength) ground.setIndustrial(style === 'road')
    return target
  }
  dispose() {
    this.set(null)
    this.industrialRock?.dispose()
    this.shale?.value.dispose()
    this.atlas?.dispose()
    // Textures, shadow depth and wind uniforms still belong to the base map.
    for (const material of this.variants.values()) material.dispose()
    this.variants.clear()
    this.meshes.length = 0
  }
}
