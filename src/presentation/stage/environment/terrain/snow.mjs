import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  max,
  mix,
  normalize,
  output,
  positionGeometry,
  positionLocal,
  smoothstep,
  texture,
  transformNormalByViewMatrix,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {SnowField, snowHeightScale} from './snow-state.ts'
import {SnowUpload} from './snow-upload.mjs'
import {groundSnow} from './snowpack.ts'
import {groundGeometry} from './geometry.mjs'
import {chainEnvMask, envNoise21Tsl, safeEnvMaterialColor} from '../tsl-material.mjs'

const snowGrainTsl = Fn(([p]) => {
  return envNoise21Tsl(p).mul(0.48)
    .add(envNoise21Tsl(p.mul(2.45)).mul(0.27))
    .add(envNoise21Tsl(p.mul(5.91)).mul(0.16))
    .add(envNoise21Tsl(p.mul(11.5)).mul(0.09))
})

export class SnowSurface {
  #upload = new SnowUpload()
  #previous = null

  constructor(root, width, height, site, makeGeometry = step => groundGeometry(width, height, step), makeMaterial = mineralSnow) {
    this.state = new SnowField(width, height, site)
    this.size = {width, height, cell: this.state.cell, columns: this.state.columns, rows: this.state.rows, heightScale: snowHeightScale}
    this.texture = new T.DataTexture(this.state.data, this.state.columns, this.state.rows, T.RGBAFormat)
    this.texture.name = 'terrain.snowSurface'
    this.texture.minFilter = this.texture.magFilter = T.LinearFilter
    this.texture.needsUpdate = true

    const uSnow = texture(this.texture)
    uSnow.mergeable = false
    const uSnowSize = uniform(new T.Vector2(width, height))
    const uSnowTexel = uniform(new T.Vector2(1 / this.state.columns, 1 / this.state.rows))
    const uSnowWind = uniform(new T.Vector2(1, 0))
    this.uniforms = {
      terrainSnow: uSnow,
      terrainSnowSize: uSnowSize,
      terrainSnowTexel: uSnowTexel,
      snowWind: uSnowWind,
    }

    const fDepthScale = float(snowHeightScale)
    const vertSnowUV = positionGeometry.xz.div(uSnowSize).mul(vec2(1.0).sub(uSnowTexel)).add(uSnowTexel.mul(0.5))
    const vSnowUV = varying(vertSnowUV, 'vSnowWorldUV')
    const snowAt = delta => uSnow.sample(vSnowUV.add(delta.mul(uSnowTexel))).level(0).r.mul(fDepthScale)

    const snowCtx = {
      uSnow,
      uSnowSize,
      uSnowTexel,
      uSnowWind,
      vSnowUV,
      snowAt,
      depthScale: fDepthScale,
    }

    this.material = makeMaterial(snowCtx)
    // Flat fields and the coastal shore render a separate, fully lit snow
    // mesh. Preserve the shore's feathered alpha and the original hue while
    // rolling off sunlit powder before the scene's display conversion.
    const litSnow = this.material.outputNode ?? output
    this.material.outputNode = Fn(() => {
      const energy = dot(litSnow.rgb, vec3(.24, .67, .09))
      const shoulder = float(1).add(max(0, energy.sub(.32)).mul(1.08))
      return vec4(litSnow.rgb.div(shoulder), litSnow.a)
    })()
    this.material.positionNode = Fn(() => {
      const h = uSnow.sample(vertSnowUV).level(0).r.mul(fDepthScale).add(0.025)
      return positionLocal.add(vec3(0.0, h, 0.0))
    })()

    this.mesh = new T.Mesh(makeGeometry(this.state.cell), this.material)
    this.mesh.receiveShadow = true; this.mesh.castShadow = false
    this.mesh.visible = false
    this.mesh.geometry.computeBoundingSphere()
    this.mesh.geometry.boundingSphere.radius += snowHeightScale
    this.mesh.name = 'environment.snow.surface'
    root.add(this.mesh)
  }
  update(time, settings, poses) {
    this.#upload.clear()
    const {windDirection = -18, windStrength = 0.75} = settings
    const snowDepth = groundSnow(settings)
    const falling = settings.weatherBlend
      ? settings.weatherBlend.snow
      : (settings.weather === 'snow' ? (settings.intensity ?? settings.weatherIntensity ?? 0.75) : 0)
    this.mesh.visible = snowDepth > 0
    if (!this.mesh.visible && !(settings.snowDepth === 0 && falling > 0)) {
      if (this.active) this.reset()
      return
    }
    this.active = true
    this.state.configure(snowDepth, windDirection, windStrength)
    const angle = windDirection * Math.PI / 180
    this.uniforms.snowWind.value.set(Math.cos(angle), Math.sin(angle))
    const mask = settings.snowStored === false ? settings.snowBed : undefined
    if (this.state.update(time, falling, poses, mask)) {
      // SnowField includes the last vertex in each direction. Preserve it at
      // the far edge of the non-power-of-two training and coastal textures.
      this.#markChanges(this.state.lastDirty)
    }
  }
  #markChanges({x0, z0, x1, z1}) {
    const {width, height, data} = this.texture.image
    const area = (x1 - x0 + 1) * (z1 - z0 + 1)
    // Opposite static mine pads can span most of the terrain even when only
    // one vehicle moved. Narrow those conservative bounds at the byte level.
    // Uniform snow-height changes and small rectangles need no comparison.
    if (area < width * height / 2 || area === width * height) {
      this.#previous = null
      this.#upload.mark(this.texture, x0, z0, x1 + 1, z1 + 1)
      return
    }
    const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height)
    const previous = this.#previous
    if (!previous) {
      this.#previous = pixels.slice()
      this.#upload.mark(this.texture, x0, z0, x1 + 1, z1 + 1)
      return
    }
    let left = width, top = height, right = 0, bottom = 0
    for (let z = z0; z <= z1; z++) {
      const start = z * width
      let i = x0, end = x1
      while (i <= end && previous[start + i] === pixels[start + i]) i++
      if (i > end) continue
      while (end > i && previous[start + end] === pixels[start + end]) end--
      previous.set(pixels.subarray(start + i, start + end + 1), start + i)
      left = Math.min(left, i)
      right = Math.max(right, end + 1)
      top = Math.min(top, z)
      bottom = z + 1
    }
    this.#upload.mark(this.texture, left, top, right, bottom)
  }
  flushUploads(renderer) {this.#upload.flush(renderer, this.texture)}
  reset() {
    this.#upload.clear()
    this.#previous = null
    if (this.active) this.texture.needsUpdate = true
    this.active = false
    this.state.reset()
  }
  heightAt(x, z) {return this.state.heightAt(x, z)}
  dispose() {
    this.#upload.clear()
    this.#previous = null
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.texture.dispose()
  }
}

function mineralSnow({uSnow, uSnowSize, uSnowTexel, uSnowWind, vSnowUV, snowAt, depthScale}) {
  const material = new MeshStandardNodeMaterial({color: 0xc1cdd8, roughness: 0.94, metalness: 0.015})

  // Evaluate snow map + base grain/salt ONCE per fragment via shared VarNodes
  // instead of duplicating across maskNode, colorNode, normalNode, and roughnessNode.
  const snowDataVar = uSnow.sample(vSnowUV).level(0).toVar('minSnowData')
  const snowPVar = vSnowUV.sub(uSnowTexel.mul(0.5)).div(vec2(1.0).sub(uSnowTexel)).mul(uSnowSize).toVar('minSnowP')
  const snowBaseVar = Fn(() => {
    const grain = snowGrainTsl(snowPVar.mul(0.239))
    const salt = envNoise21Tsl(snowPVar.mul(0.775))
    const h = snowDataVar.r.mul(depthScale)
    const intact = h.add(max(snowDataVar.g, snowDataVar.b).mul(3.0))
    return vec4(grain, salt, h, intact)
  })().toVar('minSnowBase')

  chainEnvMask(material, Fn(() => {
    const grain = snowBaseVar.x
    const salt = snowBaseVar.y
    const intact = snowBaseVar.w
    return intact.greaterThanEqual(float(0.12).add(grain.mul(0.51)).add(salt.mul(0.19)))
  })())

  material.colorNode = Fn((_, builder) => {
    if (builder.material?.isShadowPassMaterial) return vec4(1.0)
    const snowData = snowDataVar
    const p = snowPVar
    const grain = snowBaseVar.x
    const salt = snowBaseVar.y
    const h = snowBaseVar.z
    const intact = snowBaseVar.w
    const air = vec2(dot(p, uSnowWind), dot(p, vec2(uSnowWind.y.negate(), uSnowWind.x)))
    const sweep = snowGrainTsl(air.add(snowGrainTsl(p.mul(0.042)).mul(2.1)).mul(vec2(0.026, 0.147)))
    const dune = snowGrainTsl(p.mul(vec2(0.015, 0.022)).add(grain.mul(0.17)))

    const wideL = snowAt(vec2(-3.1, 0.0)), wideR = snowAt(vec2(3.1, 0.0))
    const wideT = snowAt(vec2(0.0, -3.1)), wideB = snowAt(vec2(0.0, 3.1))
    const bowl = clamp(wideL.add(wideR).add(wideT).add(wideB).mul(0.25).sub(h).mul(0.212), 0.0, 1.0)
    const powder = smoothstep(0.42, 3.6, intact.add(sweep.sub(0.5).mul(0.65)))
    const crest = smoothstep(4.3, 10.0, h)

    let rgb = safeEnvMaterialColor().rgb.mul(
      float(0.70).add(dune.mul(0.12)).add(sweep.mul(0.15)).add(grain.mul(0.10)).add(salt.sub(0.5).mul(0.065)),
    )
    rgb = rgb.mul(mix(vec3(0.52, 0.64, 0.73), vec3(0.98, 1.0, 1.02), powder))
    rgb = rgb.add(vec3(0.081, 0.079, 0.064).mul(crest))

    const relief = snowAt(vec2(-5.0, -3.8)).sub(snowAt(vec2(5.0, 3.8)))
    const pocket = smoothstep(0.4, 6.8, relief).mul(snowData.g.oneMinus())
    rgb = rgb.mul(mix(vec3(1.0), vec3(0.68, 0.79, 0.92), pocket))
    rgb = mix(rgb, rgb.mul(vec3(0.66, 0.76, 0.85)), snowData.b.mul(0.78))
    rgb = rgb.mul(float(1.0).sub(bowl.mul(0.24).mul(snowData.g.oneMinus())))
    rgb = rgb.add(vec3(0.04, 0.045, 0.05).mul(snowData.a))
    return vec4(rgb, 1.0)
  })()

  material.normalNode = Fn(() => {
    const snowData = snowDataVar
    const p = snowPVar
    const lo = snowAt(vec2(-1.0, 0.0)), hi = snowAt(vec2(1.0, 0.0))
    const top = snowAt(vec2(0.0, -1.0)), bottom = snowAt(vec2(0.0, 1.0))
    const wideL = snowAt(vec2(-3.1, 0.0)), wideR = snowAt(vec2(3.1, 0.0))
    const wideT = snowAt(vec2(0.0, -3.1)), wideB = snowAt(vec2(0.0, 3.1))
    const dx = snowGrainTsl(p.mul(0.239).add(vec2(0.55, 0.0))).sub(snowGrainTsl(p.mul(0.239).sub(vec2(0.55, 0.0))))
    const dz = snowGrainTsl(p.mul(0.239).add(vec2(0.0, 0.55))).sub(snowGrainTsl(p.mul(0.239).sub(vec2(0.0, 0.55))))
    const gradient = vec2(lo.sub(hi), top.sub(bottom)).add(vec2(wideL.sub(wideR), wideT.sub(wideB)).mul(0.26)).mul(float(1.0).sub(snowData.g.mul(0.58)))
    return normalize(transformNormalByViewMatrix(vec3(gradient.x.add(dx.mul(0.51)), 6.8, gradient.y.add(dz.mul(0.51))), cameraViewMatrix))
  })()

  material.roughnessNode = Fn(() => mix(float(0.94), float(0.73), snowDataVar.b))()
  return material
}
