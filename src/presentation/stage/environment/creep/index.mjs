import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Break,
  Continue,
  Fn,
  If,
  Loop,
  cameraViewMatrix,
  clamp,
  cos,
  distance,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  length,
  max,
  mix,
  mod,
  normalize,
  positionLocal,
  pow,
  sRGBTransferEOTF,
  sin,
  smoothstep,
  step,
  texture,
  textureSize,
  transformNormalByViewMatrix,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import atlasUri from '../../../../../assets/environment/creep/01/field.png'
import vesicleUri from '../../../../../assets/environment/creep/01/vesicles.png'
import {D, W, H} from '../../../../domain/shared.ts'
import {CreepState} from './state.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {disposeTree} from '../resources.mjs'

const hashB = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453123)))

const noiseB = Fn(([p]) => {
  const i = floor(p)
  const f0 = fract(p)
  const f = f0.mul(f0).mul(vec2(3.0).sub(f0.mul(2.0)))
  return mix(
    mix(hashB(i), hashB(i.add(vec2(1.0, 0.0))), f.x),
    mix(hashB(i.add(vec2(0.0, 1.0))), hashB(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  )
})

// The inherited atlas preserves the old branching growth, feeding cords and
// vesicles; only placement and Three PBR lighting change with the main stage.
export class Creep {
  root = new T.Group()
  state = new CreepState()
  origin = new T.Vector2(650, 530)
  extent = new T.Vector2(1024, 896)
  constructor(scene, terrain) {
    this.terrain = terrain
    this.root.name = 'creep-surface'
    scene.add(this.root)
    this.dummyTex = new T.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1, T.RGBAFormat)
    this.dummyTex.needsUpdate = true
    const contactArr = Array.from({length: 32}, () => new T.Vector3())
    this.uniforms = {
      uTissue: Object.assign(texture(this.dummyTex), {mergeable: false}),
      uVesicles: Object.assign(texture(this.dummyTex), {mergeable: false}),
      uTime: uniform(0),
      uColonized: uniform(0),
      uRain: uniform(0),
      uSnow: uniform(0),
      uSinceFall: uniform(0),
      uSnowMap: Object.assign(texture(this.dummyTex), {mergeable: false}),
      uSnowScale: uniform(0),
      uFieldSize: uniform(new T.Vector2(W, H)),
      uOrigin: uniform(this.origin),
      uExtent: uniform(this.extent),
      uContactCount: uniform(0, 'int'),
      uContacts: uniformArray(contactArr, 'vec3'),
    }
    const u = this.uniforms

    const tissueSample = p => {
      const q = u.uTissue.sample(p).level(0)
      return vec4(q.r, q.g, q.b, u.uVesicles.sample(p).level(0).r)
    }

    const tissueHeight = q => {
      return float(0.10).add(
        smoothstep(0.003, 0.071, u.uColonized.sub(q.r)).mul(
          float(3.60)
            .add(q.g.mul(1.40))
            .add(q.a.mul(0.90))
            .add(sin(u.uTime.mul(1.47).sub(q.r.mul(15.0))).mul(0.07)),
        ),
      )
    }

    const rainReliefB = Fn(([p]) => {
      const cell = floor(p.div(19.0))
      const ripple = vec3(0.0).toVar()
      Loop({start: -1, end: 2, name: 'j'}, ({j}) => {
        Loop({start: -1, end: 2, name: 'i'}, ({i}) => {
          const id = cell.add(vec2(float(i), float(j)))
          const seed = hashB(id)
          const period = float(2.3).add(seed.mul(1.1))
          const age = mod(u.uTime.add(seed.mul(13.7)), period)
          const center = id.add(vec2(float(0.19).add(hashB(id.add(13.0)).mul(0.62)), float(0.19).add(hashB(id.add(37.0)).mul(0.62)))).mul(19.0)
          const off = p.sub(center)
          const r = max(length(off), 0.01)
          const radius = age.mul(7.4)
          const delta = r.sub(radius)
          const envelope = smoothstep(0.0, 0.10, age).mul(float(1.0).sub(smoothstep(0.54, 1.03, age)))
          const bell = exp(float(-0.57).mul(delta).mul(delta)).mul(envelope)
          const wave = sin(delta.mul(3.5))
          const h = float(0.092).mul(bell).mul(wave)
          const derivative = float(0.092).mul(bell).mul(cos(delta.mul(3.5)).mul(3.5).sub(delta.mul(1.14).mul(wave)))
          const grad = off.mul(derivative.div(r))
          ripple.addAssign(vec3(h, grad.x, grad.y))
        })
      })
      return ripple
    })

    const snowPatchesB = Fn(([p]) => {
      const cell = floor(p.div(13.0))
      const cover = vec3(0.0).toVar()
      const flux = float(1.0).add(sin(u.uTime.mul(0.45)).mul(0.39)).add(cos(u.uTime.mul(1.2)).mul(0.14)).div(1.53)
      Loop({start: -1, end: 2, name: 'j'}, ({j}) => {
        Loop({start: -1, end: 2, name: 'i'}, ({i}) => {
          const id = cell.add(vec2(float(i), float(j)))
          const seed = hashB(id)
          const period = float(7.2).add(seed.mul(2.1))
          const age = mod(u.uTime.add(seed.mul(21.3)), period)
          If(age.lessThan(u.uSinceFall), () => { Continue() })
          const cycle = floor(u.uTime.add(seed.mul(21.3)).div(period))
          const random = hashB(id.add(cycle.mul(0.731)))
          If(hashB(id.mul(1.31).add(cycle.mul(1.19)).add(83.0)).greaterThan(0.28), () => { Continue() })
          const center = id.add(vec2(
            float(0.06).add(hashB(id.add(cycle).add(7.0)).mul(0.88)),
            float(0.06).add(hashB(id.sub(cycle).add(29.0)).mul(0.88)),
          )).mul(13.0)
          const off = p.sub(center)
          const angle = hashB(id.add(cycle).add(57.0)).mul(6.2831853)
          const ca = cos(angle)
          const sa = sin(angle)
          const local = vec2(ca.mul(off.x).sub(sa.mul(off.y)), sa.mul(off.x).add(ca.mul(off.y)))
          const stretch = float(0.72).add(hashB(id.sub(cycle).add(43.0)).mul(0.85))
          const attach = smoothstep(0.0, 0.45, age)
          const melt = smoothstep(1.85, 5.15, age)
          const larger = float(1.0).add(step(0.83, random).mul(0.22))
          const radius = float(3.65).add(random.mul(2.9)).mul(larger).mul(attach).mul(float(1.0).sub(melt.mul(0.93)))
          const broad = noiseB(p.mul(0.205).add(id.mul(7.1)))
          const torn = noiseB(p.mul(0.67).add(id.mul(13.7)))
          const fine = noiseB(p.mul(1.73).add(id.mul(2.3)))
          const edgeNoise = broad.sub(0.5).mul(3.35).add(torn.sub(0.5).mul(1.65)).add(fine.sub(0.5).mul(0.47))
          const r = length(local.mul(vec2(stretch, float(1.0).div(stretch))))
          const edge = r.sub(radius).add(edgeNoise.mul(attach).mul(float(1.0).sub(melt.mul(0.58))))
          const life = float(1.0).sub(smoothstep(4.45, 5.35, age)).mul(smoothstep(0.0, 0.17, age))
          const broken = smoothstep(float(0.16).add(melt.mul(0.35)), float(0.39).add(melt.mul(0.35)), broad.mul(0.52).add(torn.mul(0.34)).add(fine.mul(0.14)))
          const powder = float(1.0).sub(smoothstep(-0.68, 0.58, edge)).mul(life).mul(broken).mul(float(0.73).add(smoothstep(0.17, 0.79, fine).mul(0.27)))
          const rim = exp(float(-1.8).mul(edge).mul(edge)).mul(smoothstep(0.80, 2.65, age)).mul(float(1.0).sub(smoothstep(4.8, 5.7, age))).mul(float(0.54).add(broken.mul(0.46)))
          const film = float(1.0).sub(smoothstep(4.1, 6.45, age)).mul(smoothstep(1.65, 3.15, age))
            .mul(float(1.0).sub(smoothstep(float(3.7).add(random.mul(2.7)), float(6.3).add(random.mul(2.7)), r.add(edgeNoise.mul(0.65)))))
          const supply = smoothstep(0.12, 0.65, flux.add(seed.mul(0.20)))
          cover.assign(max(cover, vec3(powder, rim, film).mul(supply)))
        })
      })
      return cover
    })

    const geo = new T.PlaneGeometry(this.extent.x, this.extent.y, 256, 224).rotateX(-Math.PI / 2)
    const p = geo.attributes.position, uvAttr = geo.attributes.uv
    for (let i = 0; i < p.count; i++) uvAttr.setXY(i, (p.getX(i) + this.extent.x / 2) / this.extent.x, (p.getZ(i) + this.extent.y / 2) / this.extent.y)

    const material = new MeshStandardNodeMaterial({
      color: 0x573148,
      roughness: 0.44,
      metalness: 0.03,
      transparent: true,
      depthWrite: true,
      side: T.DoubleSide,
    })

    const vTissueUv = varying(uv(), 'vCreepTissueUv')
    const vTissueXZ = varying(u.uOrigin.add(uv().mul(u.uExtent)), 'vCreepTissueXZ')
    const vCreepObjN = varying(Fn(() => {
      const tUv = uv()
      const texel = vec2(1.0 / 1024.0, 1.0 / 896.0)
      const hl = tissueHeight(tissueSample(tUv.sub(vec2(texel.x, 0.0))))
      const hr = tissueHeight(tissueSample(tUv.add(vec2(texel.x, 0.0))))
      const hd = tissueHeight(tissueSample(tUv.sub(vec2(0.0, texel.y))))
      const hu = tissueHeight(tissueSample(tUv.add(vec2(0.0, texel.y))))
      return normalize(vec3(hl.sub(hr).mul(0.7), 1.0, hd.sub(hu).mul(0.7)))
    })(), 'vCreepObjN')

    material.positionNode = Fn(() => {
      const tUv = uv()
      const xz = u.uOrigin.add(tUv.mul(u.uExtent))
      const tissue = tissueSample(tUv)
      const contact = float(0.0).toVar()
      Loop(32, ({i}) => {
        If(int(i).greaterThanEqual(u.uContactCount), () => { Break() })
        const c = u.uContacts.element(i)
        const r = c.z
        contact.assign(max(contact, float(1.0).sub(smoothstep(r.mul(0.92), r.mul(1.20), distance(xz, c.xy)))))
      })
      const pixel = vec2(1.0).div(vec2(textureSize(u.uSnowMap)))
      const snowUv = xz.div(u.uFieldSize).mul(vec2(1.0).sub(pixel)).add(pixel.mul(0.5))
      const snowBed = u.uSnowMap.sample(snowUv).level(0).rg
      If(u.uSnowScale.greaterThan(0.0), () => { contact.assign(snowBed.y) })
      const y = snowBed.x.mul(u.uSnowScale).add(tissueHeight(tissue).mul(float(1.0).sub(contact))).add(0.06)
      return vec3(positionLocal.x, y, positionLocal.z)
    })()

    material.maskNode = Fn(() => {
      const q = tissueSample(vTissueUv)
      const front = u.uColonized.sub(q.r).add(noiseB(vTissueXZ.mul(0.77)).sub(0.5).mul(0.007))
      return front.greaterThan(-0.008).and(q.r.lessThanEqual(0.978))
    })()

    material.maskShadowNode = Fn(() => {
      const q = u.uTissue.sample(vTissueUv).level(0)
      return q.r.lessThanEqual(0.978).and(u.uColonized.sub(q.r).greaterThanEqual(0.008))
    })()

    const snowSample = Fn(() => {
      const out = vec3(0.0).toVar()
      If(u.uSnow.greaterThan(0.0), () => {
        out.assign(snowPatchesB(vTissueXZ).mul(u.uSnow))
      })
      return out
    })().toVar('creepSnowSample')

    const fragColorAlpha = Fn(() => {
      const q = tissueSample(vTissueUv)
      const front = u.uColonized.sub(q.r).add(noiseB(vTissueXZ.mul(0.77)).sub(0.5).mul(0.007))
      const body = smoothstep(0.006, 0.061, front)
      const roots = smoothstep(0.10, 0.53, q.b)
      const opacity = smoothstep(-0.008, 0.008, front).mul(mix(float(0.23).add(roots.mul(0.72)), float(0.992), body))
      const grain = noiseB(vTissueXZ.mul(0.135))
      const salt = noiseB(vTissueXZ.mul(0.37))
      const pulse = pow(float(0.5).add(sin(u.uTime.mul(3.33).sub(length(vTissueUv.sub(vec2(0.79, 0.52)).mul(vec2(32.0, 34.0)))).add(grain.mul(1.9))).mul(0.5)), 4.0)
      const meat = mix(vec3(0.113, 0.057, 0.121), vec3(0.269, 0.124, 0.215), clamp(q.g.mul(0.36).add(grain.mul(0.44)).add(salt.mul(0.20)), 0.0, 1.0))
      const cord = mix(vec3(0.186, 0.078, 0.159), vec3(0.357, 0.150, 0.244), q.b.mul(0.55).add(pulse.mul(0.20)))
      const tissueColor = mix(meat, cord, q.b.mul(mix(float(0.87), float(0.48), body))).toVar()
      tissueColor.assign(mix(tissueColor, vec3(0.281, 0.104, 0.255).add(vec3(0.094, 0.031, 0.055).mul(pulse)), smoothstep(0.14, 0.78, q.a).mul(0.42)))
      tissueColor.mulAssign(float(0.91).add(grain.mul(0.09)))
      If(u.uRain.greaterThan(0.0), () => {
        const stream = pow(float(0.5).add(sin(vTissueXZ.x.mul(0.16).add(vTissueXZ.y.mul(0.13)).sub(u.uTime.mul(4.9)).add(q.g.mul(15.0))).mul(0.5)), 7.0)
        tissueColor.mulAssign(mix(float(1.0), float(0.86), u.uRain))
        tissueColor.addAssign(vec3(0.024, 0.035, 0.043).mul(stream).mul(q.b).mul(u.uRain))
      })
      If(u.uSnow.greaterThan(0.0), () => {
        tissueColor.assign(mix(tissueColor, vec3(0.34, 0.48, 0.61), snowSample.y.mul(0.31)))
        tissueColor.assign(mix(tissueColor, vec3(0.77, 0.855, 0.94), snowSample.x.mul(0.96)))
      })
      return vec4(sRGBTransferEOTF(tissueColor), opacity)
    })().toVar('creepColorAlpha')

    material.colorNode = vec4(fragColorAlpha.rgb, 1.0)
    material.opacityNode = fragColorAlpha.a

    material.normalNode = Fn(() => {
      const baseN = transformNormalByViewMatrix(normalize(vCreepObjN), cameraViewMatrix).toVar()
      If(u.uRain.greaterThan(0.001), () => {
        const impacts = rainReliefB(vTissueXZ)
        baseN.assign(normalize(baseN.add(transformNormalByViewMatrix(vec3(impacts.y.negate(), 0.0, impacts.z.negate()).mul(u.uRain), cameraViewMatrix))))
      })
      return baseN
    })()

    material.roughnessNode = Fn(() => {
      const wetFilm = snowSample.z.add(snowSample.y.mul(0.38))
      return mix(float(0.51), float(0.22), clamp(u.uRain.mul(0.8).add(wetFilm), 0.0, 1.0))
    })()

    this.mesh = new T.Mesh(geo, material)
    this.mesh.position.set(this.origin.x + this.extent.x / 2, 0, this.origin.y + this.extent.y / 2)
    this.mesh.receiveShadow = true
    this.mesh.castShadow = true
    this.mesh.renderOrder = 1
    this.root.add(this.mesh)
  }
  async load() {
    const maps = await Promise.allSettled([atlasUri, vesicleUri].map(uri => new T.TextureLoader().loadAsync(uri)))
    if (this.disposed || maps.some(m => m.status === 'rejected')) {
      for (const m of maps) if (m.status === 'fulfilled') m.value.dispose()
      throw Error('Creep material failed to load')
    }
    [this.atlas, this.vesicles] = maps.map(m => m.value)
    for (const t of [this.atlas, this.vesicles]) {t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter}
    this.uniforms.uTissue.value = this.atlas
    this.uniforms.uVesicles.value = this.vesicles
  }
  update(time, settings, poses) {
    const state = this.state.update(time, settings), u = this.uniforms
    this.root.visible = settings.scene === 'terrain' && settings.creep
    const cover = groundSnow(settings)
    u.uTime.value = time; u.uColonized.value = state.colonized; u.uRain.value = state.rain
    u.uSinceFall.value = state.sinceFall
    u.uSnow.value = state.snow * Math.min(1, cover * 6, settings.snowDepth ?? 1)
    u.uSnowMap.value = this.terrain.snowTexture || this.atlas || this.dummyTex
    u.uSnowScale.value = cover > 0 ? this.terrain.snowSize.heightScale : 0
    const contacts = poses.filter(e => e.kind !== 'ore' && e.x > this.origin.x - 80 && e.x < this.origin.x + this.extent.x + 80 && e.y > this.origin.y - 80 && e.y < this.origin.y + this.extent.y + 80).slice(0, 32)
    u.uContactCount.value = contacts.length
    const list = u.uContacts.array ?? u.uContacts.value
    contacts.forEach((e, i) => list[i].set(e.x, e.y, D[e.kind].r * 1.50))
  }
  reset() {this.state.reset()}
  // A ring over living tissue also clears the maximum height of its folds.
  ringClearance(x, z, r) {
    if (!this.root.visible) return 0
    const {origin, extent} = this
    if (x + r < origin.x || x - r > origin.x + extent.x || z + r < origin.y || z - r > origin.y + extent.y) return 0
    return 6.2
  }
  diagnostics() {return {enabled: this.root.visible, atlas: [1024, 896], contacts: this.uniforms.uContactCount.value}}
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.mesh.customDepthMaterial?.dispose()
    disposeTree(this.root)
    this.dummyTex?.dispose()
    this.atlas?.dispose()
    this.vesicles?.dispose()
  }
}
