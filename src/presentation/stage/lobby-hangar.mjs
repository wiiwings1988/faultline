// PLACEHOLDER_SC2: Real-time 3D industrial hangar stage rendering StarCraft II StoryMode high-poly heroes
// onto a physical 3D steel-grate rotary turntable with canyon gantry back-rim lighting, drifting foundry smoke,
// and the Environment-03.3 `filmFrag` 12-tap depth AO / steel-sheen reflection / display grade.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture, positionLocal, screenUV,
  float, vec2, vec3, vec4,
  mix, smoothstep, clamp, abs, sin, cos, sqrt, min, max, dot,
  normalize, length, reflect, If, Loop, Break, select,
  getViewPosition, getScreenPositionFromClip, perspectiveDepthToViewZ,
  sRGBTransferOETF, sRGBTransferEOTF,
} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js'
import hangarUrl from '../../../assets/ui/v19/hangar-backdrop.webp'
import {STORYMODE_UI_HEROES} from '../sc2/storymode-ui-manifest.ts'
import {loadWc3Rig, hangarModels} from '../models/wc3/load.mjs'
import {presentationRace} from '../../units/sc2-terran.ts'
import {awaitAllPendingHdPacks, closeUnsharedBitmap, parseSc2Gltf, pumpHdTextureSwaps} from '../sc2/shared-textures.ts'
import {LobbyHangarDeck} from './lobby-hangar-deck.mjs'
import {
  attachDepthTexture,
  createPMREMGenerator,
  createRenderTarget,
  getMaxAnisotropy,
  getOutputRenderTarget,
  getSampledDepthTargetSamples,
  mutableTexture,
  supportsHalfFloat,
} from './renderer.mjs'

const SPARK_COUNT = 54

const hFilmLum = c => dot(c, vec3(0.238, 0.654, 0.108))
const hFilmDisplay = v => sRGBTransferOETF(max(v, vec3(0.0)))
const hFilmLinear = v => sRGBTransferEOTF(max(v, vec3(0.0)))
const hFilmTone3D = linIn => {
  const lin = max(linIn, vec3(0.0)).mul(0.96)
  return lin.mul(lin.mul(2.51).add(0.03)).div(lin.mul(lin.mul(2.43).add(0.59)).add(0.14))
}

function makeHangarBlackTex() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

class LobbyHangarComposite {
  size = new T.Vector2()
  target = null

  constructor() {
    this.#blackTex = makeHangarBlackTex()
    this.#dummyDepth = new T.DepthTexture(1, 1, T.UnsignedIntType)
    const u = {
      imageMap: mutableTexture(this.#blackTex),
      zMap: mutableTexture(this.#dummyDepth),
      px: uniform(new T.Vector2(1 / 1280, 1 / 720)),
      cameraNear: uniform(22),
      cameraFar: uniform(190),
      inverseProjection: uniform(new T.Matrix4()),
      cameraWorld: uniform(new T.Matrix4()),
      viewProjection: uniform(new T.Matrix4()),
      cameraPos: uniform(new T.Vector3()),
      bayLens: uniform(new T.Vector3()),
      steelDeck: uniform(1),
    }
    this.uniforms = u

    const sampleDepth = uvCoord => float(u.zMap.sample(clamp(uvCoord, vec2(0.0), vec2(1.0))))
    const linearDepth = d => perspectiveDepthToViewZ(d, u.cameraNear, u.cameraFar).negate()
    const filmAtDepth = (cuv, d) => {
      const clamped = clamp(cuv, vec2(0.0), vec2(1.0))
      const lin = u.imageMap.sample(clamped).level(0).rgb
      const mapped = select(
        d.lessThan(0.99985),
        hFilmTone3D(lin),
        lin.div(vec3(1.0).add(max(vec3(0.0), lin.sub(0.85)).mul(0.45))),
      )
      return hFilmDisplay(mapped)
    }
    const filmSample = uvCoord => {
      const at = clamp(uvCoord, vec2(0.0), vec2(1.0))
      return filmAtDepth(at, sampleDepth(at))
    }
    const filmWorld = (suv, z) => {
      const viewPos = getViewPosition(suv, z, u.inverseProjection)
      return u.cameraWorld.mul(vec4(viewPos, 1.0)).xyz
    }

    const filmSteelReflect = Fn(([colorIn, P], builder) => {
      const isWebGPU = builder.renderer.coordinateSystem === T.WebGPUCoordinateSystem
      const out = colorIn.toVar()
      const radial = length(P.xz)
      const brush = sin(P.x.mul(3.7).add(P.z.mul(2.3))).mul(0.011).add(cos(P.x.mul(7.1).sub(P.z.mul(5.9))).mul(0.007))
      const V = normalize(P.sub(u.cameraPos))
      const N = normalize(vec3(brush, 1.0, brush.mul(-0.7)))
      const D = reflect(V, N)
      If(D.y.greaterThan(0.01), () => {
        const hitUv = screenUV.toVar()
        const valid = float(0.0).toVar()
        Loop(12, ({i}) => {
          const jf = float(i).add(1.0)
          const t = float(0.55).add(jf.mul(1.35)).add(jf.mul(jf).mul(0.32))
          const probeW = P.add(vec3(0.0, 0.08, 0.0)).add(D.mul(t))
          const clip = u.viewProjection.mul(vec4(probeW, 1.0))
          If(clip.w.lessThanEqual(0.01), () => { Break() })
          const puv = getScreenPositionFromClip(clip)
          If(puv.x.lessThan(0.004).or(puv.x.greaterThan(0.996)).or(puv.y.lessThan(0.004)).or(puv.y.greaterThan(0.996)), () => { Break() })
          const ndcZ = clip.z.div(clip.w)
          const rayDepth = isWebGPU ? ndcZ : ndcZ.mul(0.5).add(0.5)
          const rayZ = linearDepth(rayDepth)
          const sceneD = sampleDepth(puv)
          If(sceneD.lessThan(0.99985), () => {
            const sceneZ = linearDepth(sceneD)
            const gap = rayZ.sub(sceneZ)
            If(gap.greaterThan(0.18).and(gap.lessThan(14.0)), () => {
              const edgeFade = smoothstep(0.0, 0.05, min(min(puv.x, float(1.0).sub(puv.x)), min(puv.y, float(1.0).sub(puv.y))))
              valid.assign(edgeFade.mul(float(1.0).sub(smoothstep(14.0, 34.0, t))).mul(float(1.0).sub(smoothstep(6.5, 14.0, gap))))
              hitUv.assign(puv)
              Break()
            })
          })
        })
        If(valid.greaterThanEqual(0.002), () => {
          const blur = vec2(2.2, 3.4).mul(u.px)
          const refl = filmSample(hitUv).mul(0.36)
            .add(
              filmSample(hitUv.add(blur))
                .add(filmSample(hitUv.sub(blur)))
                .add(filmSample(hitUv.add(vec2(blur.x.negate(), blur.y))))
                .add(filmSample(hitUv.add(vec2(blur.x, blur.y.negate()))))
                .mul(0.16),
            )
          const sheen = select(radial.greaterThan(24.6), float(0.135), float(0.092))
          out.assign(mix(out, refl.mul(vec3(0.84, 0.90, 0.96)).add(vec3(0.014, 0.021, 0.027)), valid.mul(sheen)))
        })
      })
      return out
    })

    this.material = new MeshBasicNodeMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.material.vertexNode = vec4(positionLocal.xy, 0.0, 1.0)
    this.material.colorNode = Fn(() => {
      const h = sampleDepth(screenUV)
      const raw = filmAtDepth(screenUV, h).toVar()
      const c = raw.toVar()
      const centerZ = linearDepth(h)
      const occ = float(0.0).toVar()
      const bay = u.bayLens.z.greaterThan(0.0)
      // The camera orbits the seated commander. Its world Z alone would
      // pull the focus plane in front of his face during a side view.
      const focusDistance = select(u.steelDeck.greaterThan(0.5), length(u.cameraPos.xz), u.cameraPos.z)
      // Keep the open Terran horizon and its fast shell trails legible.
      // Close cargo retains the old falloff; other rooms keep their lens.
      const outside = select(u.steelDeck.greaterThan(0.5), smoothstep(27.0, 40.0, centerZ.sub(focusDistance)), float(0.0))
      const distant = select(bay, smoothstep(6.0, 33.0, centerZ.sub(focusDistance)).mul(float(1.0).sub(outside.mul(0.82))), float(0.0))
      const surround = select(bay, float(1.0), float(0.0)).toVar()

      If(distant.greaterThan(0.001).and(screenUV.x.lessThan(u.bayLens.z)), () => {
        const sum = raw.toVar()
        const weight = float(1.0).toVar()
        const radius = float(2.1).add(distant.mul(3.6)).mul(min(1.9, float(1.0).div(u.px.y.mul(1000.0))))
        for (let j = 0; j < 16; j++) {
          const angle = j * 2.39996
          const srad = Math.sqrt(j + 0.4) * 0.25
          const at = screenUV.add(vec2(Math.cos(angle) * srad, Math.sin(angle) * srad).mul(radius).mul(u.px))
          const depth = sampleDepth(at)
          const k = smoothstep(3.0, 14.0, linearDepth(depth).sub(focusDistance))
          sum.addAssign(filmAtDepth(at, depth).mul(k))
          weight.addAssign(k)
        }
        const fade = float(1.0).sub(smoothstep(u.bayLens.z.sub(0.045), u.bayLens.z, screenUV.x))
        raw.assign(mix(raw, sum.div(weight), distant.mul(fade)))
        c.assign(raw)
      })

      If(h.lessThan(0.99985), () => {
        const world = filmWorld(screenUV, h)
        If(bay, () => {
          const rear = smoothstep(3.8, 17.0, world.z.negate())
          const wings = smoothstep(10.5, 17.0, abs(world.x))
          const floorDim = float(0.57).mul(float(1.0).sub(smoothstep(0.85, 1.65, world.y)))
          surround.assign(max(floorDim, max(rear, wings.mul(0.73))))
        })
        const onDeck = abs(world.y).lessThan(0.24).or(bay.and(abs(world.y.sub(0.88)).lessThan(0.08)))
        If(u.steelDeck.greaterThan(0.5).and(onDeck), () => {
          c.assign(filmSteelReflect(c, world))
        })
      })

      const bloom = vec3(0.0).toVar()
      const soft = vec3(0.0).toVar()
      for (let i = 0; i < 12; i++) {
        const r = 1.38 + i * 0.89
        const a = vec2(Math.cos(i * 2.40), Math.sin(i * 2.40))
        const delta = a.mul(u.px).mul(r)
        If(h.lessThan(0.99985), () => {
          const sampleD = sampleDepth(screenUV.add(delta))
          If(sampleD.lessThan(0.99985), () => {
            const dz = centerZ.sub(linearDepth(sampleD))
            occ.addAssign(smoothstep(0.26, 2.25, dz).mul(float(1.0).sub(smoothstep(9.5, 21.0, dz))))
          })
        })
        const b = filmSample(screenUV.add(delta.mul(1.12)))
        bloom.addAssign(b.mul(smoothstep(0.72, 0.98, hFilmLum(b).mul(0.54).add(max(b.r, max(b.g, b.b)).mul(0.46)))).mul(0.98 - i * 0.053))
        if (i < 4) soft.addAssign(filmSample(screenUV.add(u.px.mul(a).mul(0.89))))
      }

      c.mulAssign(float(1.0).sub(occ.mul(0.46 / 12.0)))
      c.addAssign(bloom.mul(select(bay, float(0.017), float(0.038))))
      const d = raw.sub(soft.mul(0.25))
      c.addAssign(clamp(d.mul(0.12), vec3(-0.026), vec3(0.026)).sub(d.mul(smoothstep(0.22, 0.61, abs(hFilmLum(d)))).mul(0.25)))
      c.assign(max(vec3(0.0), c.sub(0.193).mul(1.085).add(0.193)))
      c.assign(mix(vec3(hFilmLum(c)), c, 1.04))
      const offset = screenUV.sub(select(bay, u.bayLens.xy, vec2(0.5)))
      c.mulAssign(float(1.0).sub(select(bay, float(0.91), float(0.46)).mul(dot(offset, offset))))
      If(bay, () => {
        c.mulAssign(float(1.0).sub(surround.mul(mix(0.39, 0.085, outside))).sub(distant.mul(0.13)))
        c.assign(mix(c, c.mul(vec3(0.93, 0.984, 1.055)), float(1.0).sub(smoothstep(0.09, 0.56, hFilmLum(c)))))
        c.assign(mix(c, c.mul(vec3(1.03, 1.006, 0.977)), smoothstep(0.49, 0.9, hFilmLum(c))))
      })
      c.addAssign(vec3(0.011, 0.018, 0.023))
      return hFilmLinear(c)
    })()

    this.scene = new T.Scene()
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.material)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  }

  #blackTex = null
  #dummyDepth = null

  render(renderer, scene, camera, bayEdge = 0, steelDeck = true) {
    renderer.getDrawingBufferSize(this.size)
    const width = Math.max(1, Math.round(this.size.x))
    const height = Math.max(1, Math.round(this.size.y))

    if (!this.target) {
      this.target = createRenderTarget(width, height, {
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: true,
        type: supportsHalfFloat(renderer) ? T.HalfFloatType : T.UnsignedByteType,
      })
      this.target.samples = getSampledDepthTargetSamples(renderer, 4)
      attachDepthTexture(this.target, width, height, T.UnsignedIntType)
    } else if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height)
    }

    camera.updateMatrixWorld()
    this.uniforms.imageMap.value = this.target.texture
    this.uniforms.zMap.value = this.target.depthTexture
    this.uniforms.px.value.set(1 / width, 1 / height)
    this.uniforms.cameraNear.value = camera.near
    this.uniforms.cameraFar.value = camera.far
    const view = camera.view
    const cx = view?.enabled ? 0.5 - view.offsetX / view.fullWidth : 0.5
    // Top-down screenUV optical center: y=0 top, y=1 bottom
    const cy = view?.enabled ? 0.5 - view.offsetY / view.fullHeight : 0.5
    this.uniforms.bayLens.value.set(cx, cy, bayEdge)
    this.uniforms.steelDeck.value = steelDeck ? 1 : 0

    const prevTarget = getOutputRenderTarget(renderer, this.target)
    const prevToneMapping = renderer.toneMapping
    const prevExposure = renderer.toneMappingExposure
    renderer.toneMapping = T.NoToneMapping
    renderer.toneMappingExposure = 1.0

    try {
      renderer.setRenderTarget(this.target)
      renderer.clear()
      renderer.render(scene, camera)
      this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse)
      this.uniforms.cameraWorld.value.copy(camera.matrixWorld)
      this.uniforms.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      this.uniforms.cameraPos.value.setFromMatrixPosition(camera.matrixWorld)
      renderer.setRenderTarget(prevTarget)
      renderer.render(this.scene, this.camera)
    } finally {
      renderer.setRenderTarget(prevTarget)
      renderer.toneMapping = prevToneMapping
      renderer.toneMappingExposure = prevExposure
    }
  }

  dispose() {
    this.target?.dispose()
    this.target = null
    this.#blackTex?.dispose()
    this.#dummyDepth?.dispose()
    this.quad.geometry.dispose()
    this.material.dispose()
    this.scene.clear()
  }
}

function makeSparkTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 16)
  g.addColorStop(0, 'rgba(255, 238, 184, 1)')
  g.addColorStop(0.35, 'rgba(255, 152, 48, 0.85)')
  g.addColorStop(1, 'rgba(220, 78, 12, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 32)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

/**
 * Bakes a rear-backlit canyon hangar PMREM environment matching `hangar-backdrop.webp`:
 * - Twin bright warm sodium-amber floodlights high BEHIND left & right (`Z < 0`)
 * - Stormy overcast grey-slate canyon sky aperture overhead & front (`Z > 0`)
 * - Dark rocky canyon walls on the sides and glowing molten foundry fire rear-below
 */
function bakeCanyonHangarIBL(renderer) {
  const pmrem = createPMREMGenerator(renderer)
  pmrem.compileEquirectangularShader?.()

  const envScene = new T.Scene()
  envScene.background = new T.Color(0x16191c)

  const geometries = []
  const materials = []
  const addPanel = (w, h, colorHex, intensity, pos, lookAt) => {
    const geo = new T.PlaneGeometry(w, h)
    const col = new T.Color(colorHex).multiplyScalar(intensity)
    const mat = new T.MeshBasicMaterial({color: col, side: T.DoubleSide})
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(pos[0], pos[1], pos[2])
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2])
    envScene.add(mesh)
    geometries.push(geo)
    materials.push(mat)
  }

  // Rear-left & rear-right overhead gantry crane floodlights (matching backdrop lamps!)
  addPanel(14, 5, 0xffca7e, 2.8, [-12, 14, -12], [0, 2, 0])
  addPanel(14, 5, 0xffd596, 2.4, [13, 14.5, -11], [0, 2, 0])
  // Overcast storm-canyon sky opening overhead and forward
  addPanel(26, 16, 0x74889c, 1.35, [0, 17, 6], [0, 2, 0])
  addPanel(22, 11, 0x56687a, 0.95, [0, 8, 16], [0, 3, 0])
  // Molten canyon foundry glow behind & under the steel grating
  addPanel(22, 10, 0xe4621c, 1.55, [0, -2, -15], [0, 3, 0])
  addPanel(16, 16, 0xc85216, 0.85, [0, -10, 0], [0, 4, 0])
  // Dark canyon cliff bounce on left/right so dark cast-iron bevels hold subtle structure
  addPanel(16, 12, 0x35373a, 0.75, [-17, 4, 1], [0, 3, 0])
  addPanel(16, 12, 0x35373a, 0.75, [17, 4, 1], [0, 3, 0])

  const target = pmrem.fromScene(envScene, 0.04)
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
  pmrem.dispose()
  return target
}

function computeLiveSkinnedBounds(modelRoot) {
  modelRoot.updateMatrixWorld(true)
  const box = new T.Box3()
  const v = new T.Vector3()
  let count = 0

  modelRoot.traverse(node => {
    if (!node.isMesh || !node.visible || !node.geometry?.attributes?.position) return
    const mat = Array.isArray(node.material) ? node.material[0] : node.material
    if (mat?.transparent && mat?.blending === T.AdditiveBlending) return
    const pos = node.geometry.attributes.position
    const step = Math.max(1, Math.floor(pos.count / 2400))
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i)
      if (node.isSkinnedMesh && typeof node.applyBoneTransform === 'function') {
        node.applyBoneTransform(i, v)
      }
      v.applyMatrix4(node.matrixWorld)
      if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
        box.expandByPoint(v)
        count++
      }
    }
  })

  return count > 8 ? box : null
}

/**
 * Real-time 3D industrial canyon hangar stage for the Versus Lobby.
 * Combines a physical 3D steel-grate rotary turntable, rear-gantry floodlights casting forward shadows,
 * volumetric canyon smoke, and the Environment-03.3 `filmFrag` depth-composite grade.
 */
export class LobbyHangar {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(29, 16 / 9, 22, 190)
  turntable = new T.Group()
  deck = new LobbyHangarDeck()
  composite = new LobbyHangarComposite()
  gltfLoader = new GLTFLoader()
  gltfCache = new Map()
  bgTexture = null
  bgAspect = 16 / 9
  envTarget = null
  maxAnisotropy = 4
  activeRace = ''
  command = null
  loadToken = 0
  lastTimeSec = null
  leftSlot = null
  rightSlot = null
  bgReady = Promise.resolve()
  squadReady = Promise.resolve()
  disposed = false

  constructor(chunkLoader) {
    this.chunkLoader = chunkLoader

    const img = new Image()
    this.bgReady = new Promise(resolve => {
      img.onload = () => {
        if (!this.disposed) {
          const tex = new T.Texture(img)
          tex.colorSpace = T.SRGBColorSpace
          tex.needsUpdate = true
          this.bgAspect = img.width / Math.max(1, img.height)
          this.bgTexture = tex
          this.scene.background = tex
        }
        resolve()
      }
      img.onerror = () => resolve()
    })
    img.src = hangarUrl
    this.scene.background = new T.Color(0x131618)

    // Canyon air column lifting 3D black points into the smoky atmospheric floor of the canyon vista
    this.scene.fog = new T.FogExp2(0x1f2225, 0.0029)

    this.hemi = new T.HemisphereLight(0x7c90a4, 0x4a2c1a, 0.88)

    // Primary shadow-casting Rear-Left Gantry Crane Floodlight -> throws shadows FORWARD (+Z, +X) toward camera
    this.gantryLeftLight = new T.DirectionalLight(0xffca7e, 2.55)
    this.gantryLeftLight.position.set(-28, 48, -32)
    this.gantryLeftLight.target.position.set(0, 9, 2)
    this.gantryLeftLight.castShadow = true
    this.gantryLeftLight.shadow.mapSize.set(2048, 2048)
    this.gantryLeftLight.shadow.camera.near = 12
    this.gantryLeftLight.shadow.camera.far = 135
    this.gantryLeftLight.shadow.camera.left = -38
    this.gantryLeftLight.shadow.camera.right = 38
    this.gantryLeftLight.shadow.camera.top = 34
    this.gantryLeftLight.shadow.camera.bottom = -30
    this.gantryLeftLight.shadow.bias = -0.00035
    this.gantryLeftLight.shadow.normalBias = 0.022

    // Rear-Right Gantry Crane Floodlight -> carves warm golden-amber metallic rim along right shoulders/weapons
    this.gantryRightLight = new T.DirectionalLight(0xffd698, 2.05)
    this.gantryRightLight.position.set(32, 50, -28)
    this.gantryRightLight.target.position.set(0, 9, 2)

    // Open Overcast Storm-Canyon Sky Fill from above/front -> cool slate readability on front armor & visors
    this.skyFrontFill = new T.DirectionalLight(0x96adc4, 1.18)
    this.skyFrontFill.position.set(-8, 52, 42)
    this.skyFrontFill.target.position.set(0, 11, 0)

    // Rear canyon molten foundry glow + subtle under-grating furnace bounce
    this.forgeLight = new T.PointLight(0xea621c, 38, 108, 1.35)
    this.forgeLight.position.set(0, 5.2, -22)

    this.pitLight = new T.PointLight(0xd85818, 12, 34, 1.5)
    this.pitLight.position.set(0, 1.1, 0.5)

    // Grounded boot-stance contact AO decals attached to the rotating 3D grating platform
    const aoCanvas = document.createElement('canvas')
    aoCanvas.width = aoCanvas.height = 64
    const actx = aoCanvas.getContext('2d')
    const ag = actx.createRadialGradient(32, 32, 3, 32, 32, 32)
    ag.addColorStop(0, 'rgba(3, 5, 6, 0.62)')
    ag.addColorStop(0.55, 'rgba(3, 5, 6, 0.24)')
    ag.addColorStop(1, 'rgba(3, 5, 6, 0)')
    actx.fillStyle = ag
    actx.fillRect(0, 0, 64, 64)
    this.aoTex = new T.CanvasTexture(aoCanvas)
    this.aoGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.aoMat = new T.MeshBasicMaterial({
      map: this.aoTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    this.leftAo = new T.Mesh(this.aoGeo, this.aoMat)
    this.leftAo.position.set(-11.8, 0.03, 2.8)
    this.leftAo.scale.set(20, 1, 20)
    this.leftAo.visible = false

    this.rightAo = new T.Mesh(this.aoGeo, this.aoMat)
    this.rightAo.position.set(12.2, 0.03, -2.4)
    this.rightAo.scale.set(20, 1, 20)
    this.rightAo.visible = false

    this.turntable.add(this.deck.rotaryRoot, this.leftAo, this.rightAo)

    // Rising molten foundry embers biased toward the rear canyon chasm & rising around the platform
    this.sparkPos = new Float32Array(SPARK_COUNT * 3)
    this.sparkSeed = new Float32Array(SPARK_COUNT * 3)
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparkSeed[i * 3] = (Math.random() - 0.5) * 76
      this.sparkSeed[i * 3 + 1] = Math.random() * 44
      this.sparkSeed[i * 3 + 2] = -32 + Math.random() * 46
    }
    this.sparkGeo = new T.BufferGeometry()
    this.sparkGeo.setAttribute('position', new T.BufferAttribute(this.sparkPos, 3))
    this.sparkTex = makeSparkTexture()
    this.sparkMat = new T.PointsMaterial({
      size: 1.15,
      map: this.sparkTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: T.AdditiveBlending,
      fog: false,
    })
    this.sparks = new T.Points(this.sparkGeo, this.sparkMat)

    this.scene.add(
      this.hemi,
      this.gantryLeftLight,
      this.gantryLeftLight.target,
      this.gantryRightLight,
      this.gantryRightLight.target,
      this.skyFrontFill,
      this.skyFrontFill.target,
      this.forgeLight,
      this.pitLight,
      this.deck.stationaryRoot,
      this.turntable,
      this.sparks,
    )
  }

  #ensureEnvironment(renderer) {
    if (this.scene.environment || this.disposed) return
    this.maxAnisotropy = getMaxAnisotropy(renderer, 4)
    this.deck.ensureBuilt(this.maxAnisotropy)
    this.envTarget ??= bakeCanyonHangarIBL(renderer)
    this.scene.environment = this.envTarget.texture
  }

  async #loadStoryGltf(spec) {
    let cached = this.gltfCache.get(spec.id)
    if (!cached) {
      cached = (async () => {
        if (spec.wc3) {
          const gltf = await loadWc3Rig(this.chunkLoader, spec.id)
          const animations = gltf.animations.filter(clip => /^stand( [0-9]+)?$/i.test(clip.name))
          return {...gltf, animations}
        }
        const bytes = await this.chunkLoader.loadBinary(spec.packPath)
        return parseSc2Gltf(bytes, this.chunkLoader)
      })()
      this.gltfCache.set(spec.id, cached)
    }
    return cached
  }

  #tuneHeroMaterials(modelRoot) {
    const clonedMats = []
    modelRoot.traverse(node => {
      if (!node.isMesh) return
      node.frustumCulled = false

      const tuneSingle = srcMat => {
        if (!srcMat) return srcMat
        const mat = srcMat.clone()
        clonedMats.push(mat)

        for (const mapKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
          const tex = mat[mapKey]
          if (tex) tex.anisotropy = this.maxAnisotropy
        }

        const isEnergyVfx = mat.transparent && /energy/i.test(mat.name || '')
        if (isEnergyVfx) {
          mat.blending = T.AdditiveBlending
          mat.depthWrite = false
          if ('emissiveIntensity' in mat) mat.emissiveIntensity = 1.32
          node.castShadow = false
          node.receiveShadow = false
          return mat
        }

        if (mat.transparent && !mat.alphaTest) {
          mat.depthWrite = false
          node.castShadow = false
          node.receiveShadow = false
          return mat
        }

        node.castShadow = true
        node.receiveShadow = true
        if ('envMapIntensity' in mat) mat.envMapIntensity = 0.88
        if (mat.normalMap && mat.normalScale) mat.normalScale.set(1.12, 1.12)
        if ('emissiveIntensity' in mat) mat.emissiveIntensity = 1.16
        return mat
      }

      node.material = Array.isArray(node.material)
        ? node.material.map(tuneSingle)
        : tuneSingle(node.material)
    })
    return clonedMats
  }

  #mountStoryHero(spec, slotName, gltf) {
    const modelRoot = cloneSkeleton(gltf.scene)
    const clonedMats = this.#tuneHeroMaterials(modelRoot)

    const mixer = new T.AnimationMixer(modelRoot)
    const clips = gltf.animations
    const primaryIdx = Math.max(0, clips.findIndex(a => a.name === spec.primaryClip))

    // Measure live skinned bounds at frame 0 of the primary `Stand` clip first for rock-solid grounding on Y=0 grating
    if (clips.length > 0) {
      const firstAction = mixer.clipAction(clips[primaryIdx])
      if (clips.length > 1) {
        firstAction.setLoop(T.LoopOnce, 1)
        firstAction.clampWhenFinished = true
      }
      firstAction.play()
      mixer.update(0.001)
    }

    if (spec.wc3) modelRoot.traverse(node => { if (node.isMesh) node.visible = node.scale.x > .001 })
    const liveBox = computeLiveSkinnedBounds(modelRoot)
    let cx = spec.posedOrigin[0]
    let minY = spec.posedOrigin[1]
    let cz = spec.posedOrigin[2]
    let rawH = spec.posedSize[1]
    let rawSpan = Math.max(spec.posedSize[0], spec.posedSize[2])

    if (liveBox && !liveBox.isEmpty()) {
      cx = (liveBox.min.x + liveBox.max.x) * 0.5
      minY = liveBox.min.y
      cz = (liveBox.min.z + liveBox.max.z) * 0.5
      rawH = Math.max(0.15, liveBox.max.y - liveBox.min.y)
      rawSpan = Math.max(liveBox.max.x - liveBox.min.x, liveBox.max.z - liveBox.min.z)
    }

    let curClipIdx = primaryIdx
    let onFinished = null
    if (clips.length > 1) {
      let curAction = mixer.clipAction(clips[curClipIdx])
      mixer.update(slotName === 'right' ? 0.65 : Math.min(2.6, Math.max(0.1, clips[curClipIdx].duration * 0.42)))
      onFinished = () => {
        curClipIdx = (curClipIdx + 1) % clips.length
        const nextAction = mixer.clipAction(clips[curClipIdx])
        nextAction.reset()
        nextAction.setLoop(T.LoopOnce, 1)
        nextAction.clampWhenFinished = true
        nextAction.play()
        curAction.crossFadeTo(nextAction, 0.42, false)
        curAction = nextAction
      }
      mixer.addEventListener('finished', onFinished)
    } else if (clips.length === 1) {
      mixer.update(slotName === 'right' ? 0.85 : 0.05)
    }

    const scale = spec.targetHeight / Math.max(0.15, rawH)
    const isLeft = slotName === 'left'
    const slotX = spec.slotX ?? (isLeft ? -11.4 : 11.8)
    const slotZ = spec.slotZ ?? (isLeft ? 2.4 : -2.2)
    const inwardYaw = isLeft ? 0.24 : -0.26

    const pedestal = new T.Group()
    pedestal.position.set(slotX, 0, slotZ)
    pedestal.rotation.y = inwardYaw

    const yawGroup = new T.Group()
    yawGroup.rotation.y = spec.alignYaw

    const modelWrap = new T.Group()
    modelWrap.scale.setScalar(scale)
    modelWrap.position.set(-cx * scale, -minY * scale, -cz * scale)
    modelWrap.add(modelRoot)

    yawGroup.add(modelWrap)
    pedestal.add(yawGroup)
    this.turntable.add(pedestal)

    const aoSpan = Math.max(15, Math.min(24, rawSpan * scale * 1.05))
    const aoMesh = isLeft ? this.leftAo : this.rightAo
    aoMesh.position.set(slotX, 0.03, slotZ)
    aoMesh.scale.set(aoSpan, 1, aoSpan)
    aoMesh.visible = true

    return {
      pedestal,
      tick: dt => mixer.update(dt),
      cleanup: () => {
        if (onFinished) mixer.removeEventListener('finished', onFinished)
        mixer.stopAllAction()
        pedestal.removeFromParent()
        for (const m of clonedMats) m.dispose()
      },
    }
  }

  #clearSquad() {
    this.leftSlot?.cleanup()
    this.rightSlot?.cleanup()
    this.leftSlot = null
    this.rightSlot = null
    this.leftAo.visible = false
    this.rightAo.visible = false
  }

  #syncSquad(playerRace) {
    const race = presentationRace(playerRace)
    if (this.activeRace === playerRace) return
    this.activeRace = playerRace
    const token = ++this.loadToken

    this.#clearSquad()

    // Keep primary lighting anchored to the physical canyon gantry lamps while subtly shifting secondary accents
    if (race === 'zerg') {
      this.gantryRightLight.color.setHex(0xffc99e)
      this.skyFrontFill.color.setHex(0x98a4bc)
      this.forgeLight.color.setHex(0xdc5824)
    } else if (race === 'protoss') {
      this.gantryRightLight.color.setHex(0xffdfa6)
      this.skyFrontFill.color.setHex(0x90b6cc)
      this.forgeLight.color.setHex(0xe0822c)
    } else {
      this.gantryRightLight.color.setHex(0xffd698)
      this.skyFrontFill.color.setHex(0x96adc4)
      this.forgeLight.color.setHex(0xea621c)
    }
    this.deck.setFactionAccent(race)

    const wc = hangarModels[playerRace]
    const officer = (id, targetHeight) => ({
      id, wc3:true, primaryClip:'Stand 1', targetHeight, posedOrigin:[0,0,0], posedSize:[40,55,40], alignYaw:0,
    })
    const pair = wc ? {left:officer(wc[0], 27),right:officer(wc[1], 20)} : STORYMODE_UI_HEROES[race]
    if (!this.chunkLoader) {
      this.squadReady = Promise.resolve()
      return
    }

    const leftJob = this.#loadStoryGltf(pair.left)
      .then(gltf => {
        if (this.disposed || this.loadToken !== token) return
        this.leftSlot = this.#mountStoryHero(pair.left, 'left', gltf)
      })
      .catch(err => console.error('Failed to load left StoryMode hero:', pair.left.id, err))

    const rightJob = this.#loadStoryGltf(pair.right)
      .then(gltf => {
        if (this.disposed || this.loadToken !== token) return
        this.rightSlot = this.#mountStoryHero(pair.right, 'right', gltf)
      })
      .catch(err => console.error('Failed to load right StoryMode hero:', pair.right.id, err))

    this.squadReady = Promise.allSettled([leftJob, rightJob]).then(() => {})
  }

  async prepareRace(renderer, playerRace = 'terran') {
    if (this.disposed) return
    this.#ensureEnvironment(renderer)
    this.#syncSquad(playerRace)
    await Promise.all([this.bgReady, this.squadReady])
    await awaitAllPendingHdPacks()
    pumpHdTextureSwaps(renderer, 0, 256)
    this.draw(renderer, {playerRace, yaw: 0, pointerX: 0, pointerY: 0, now: performance.now()})
  }

  // The 05 room and the legacy pair use the same renderer before and after
  // handover to the match stage. A mount owns the lifetime of the room only.
  #drawCommand(renderer, args) {
    const {room} = args
    if (room.signal.aborted) return
    if (this.command?.signal !== room.signal) {
      this.command?.release()
      const lifetime = new AbortController()
      const state = {signal: room.signal, scene: null, painted: false}
      this.command = state
      state.release = () => {
        room.signal.removeEventListener('abort', state.release)
        lifetime.abort()
        state.scene?.dispose()
        state.scene = null
        if (this.command === state) this.command = null
      }
      room.signal.addEventListener('abort', state.release, {once: true})
      const optics = {LobbyHangarComposite, computeLiveSkinnedBounds, makeSparkTexture,
        environment: this.envTarget.texture}
      import('./command-room/index.mjs').then(({createCommandRoom}) => {
        lifetime.signal.throwIfAborted()
        return createCommandRoom(this.chunkLoader, optics, lifetime.signal)
      }).then(instance => {
        if (lifetime.signal.aborted) instance.dispose()
        else state.scene = instance
      }).catch(error => {
        if (!lifetime.signal.aborted) {
          state.release()
          room.onReady(error)
        }
      })
    }
    const state = this.command
    if (!state?.scene) return
    try {
      if (!state.scene.draw(renderer, args)) {
        state.painted = false
        return
      }
      if (!state.painted) {
        state.painted = true
        room.onReady()
      }
    } catch (error) {
      state.release()
      room.onReady(error)
    }
  }

  draw(renderer, args) {
    const {playerRace = 'terran', yaw = 0, pointerX = 0, pointerY = 0, now = 0, room} = args
    if (this.disposed || room?.signal.aborted) return
    if (room) this.envTarget ??= bakeCanyonHangarIBL(renderer)
    else this.#ensureEnvironment(renderer)

    const canvas = renderer.domElement
    const w = Math.max(1, canvas.clientWidth || window.innerWidth)
    const h = Math.max(1, canvas.clientHeight || window.innerHeight)
    const ratio = Math.min(1.75, window.devicePixelRatio || 1, 2400 / w)
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
    }

    if (room) return this.#drawCommand(renderer, args)
    const viewAspect = w / h
    this.camera.aspect = viewAspect
    this.camera.updateProjectionMatrix()

    // Isotropic backdrop framing: tuck the painted 2D floor & 2D railing below our real 3D cliff edge (`s_y ~ 0.318`),
    // while keeping both overhead gantry crane floodlights and the glowing canyon foundry smoke visible behind the 3D rails.
    if (this.bgTexture) {
      const k = viewAspect / this.bgAspect
      let ry = 0.9
      let rx = ry * k
      if (rx > 1.0) {
        rx = 1.0
        ry = 1.0 / k
      }
      const ox = (1.0 - rx) * 0.5
      const oy = Math.min(1.0 - ry, Math.max(0.0, 0.382 - 0.318 * ry))
      this.bgTexture.repeat.set(rx, ry)
      this.bgTexture.offset.set(ox, oy)
    }

    this.#syncSquad(playerRace)

    const t = now * 0.001
    const dt = this.lastTimeSec === null ? 0.016 : Math.min(0.08, Math.max(0, t - this.lastTimeSec))
    this.lastTimeSec = t

    this.turntable.rotation.y = yaw
    this.leftSlot?.tick(dt)
    this.rightSlot?.tick(dt)

    this.camera.position.set(pointerX * 2.2, 19.6 + pointerY * 0.85, 96)
    this.camera.lookAt(0, 13.6, 0)
    this.deck.update(t, this.camera.position)

    // Subtle organic furnace flicker on rear canyon & sub-grating molten glow
    const flicker = 1.0 + 0.07 * Math.sin(t * 4.3) + 0.04 * Math.cos(t * 9.1)
    this.forgeLight.intensity = 38 * flicker
    this.pitLight.intensity = 12 * flicker

    for (let i = 0; i < SPARK_COUNT; i++) {
      const sx = this.sparkSeed[i * 3]
      const sy = this.sparkSeed[i * 3 + 1]
      const sz = this.sparkSeed[i * 3 + 2]
      const cycle = ((sy + t * (2.4 + (i % 5) * 0.42)) % 44) - 2.0
      this.sparkPos[i * 3] = sx + Math.sin(t * 1.25 + i) * 1.8
      this.sparkPos[i * 3 + 1] = cycle
      this.sparkPos[i * 3 + 2] = sz + Math.cos(t * 1.05 + i * 0.7) * 1.4
    }
    this.sparkGeo.attributes.position.needsUpdate = true

    this.composite.render(renderer, this.scene, this.camera)
    pumpHdTextureSwaps(renderer, dt * 1000, 2)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.command?.release()
    this.#clearSquad()
    this.scene.environment = null
    this.envTarget?.dispose()
    this.envTarget = null
    this.bgTexture?.dispose()
    this.deck.dispose()
    this.composite.dispose()
    this.aoTex.dispose()
    this.aoGeo.dispose()
    this.aoMat.dispose()
    this.sparkGeo.dispose()
    this.sparkTex.dispose()
    this.sparkMat.dispose()
    this.gantryLeftLight.shadow?.dispose()
    const disposeGltf = gltf => {
      gltf?.scene?.traverse(node => {
        if (!node.isMesh) return
        node.geometry?.dispose()
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          if (!m) continue
          for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
            const tex = m[k]
            if (!tex) continue
            closeUnsharedBitmap(tex.source?.data ?? tex.image)
            tex.dispose?.()
          }
          m.dispose?.()
        }
      })
    }
    for (const p of this.gltfCache.values()) {
      Promise.resolve(p).then(disposeGltf).catch(() => {})
    }
    this.gltfCache.clear()
  }
}
