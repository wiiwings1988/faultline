import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  cos,
  float,
  max,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {W, H, rocks as obstacles, mapLayout} from '../../../../domain/shared.ts'
import {boundaryHeight} from './surface.ts'
import {groundGeometry, shelfGeometry, obstacleGeometry, gravelGeometry} from './geometry.mjs'
import {GroundMaterials} from './materials.mjs'
import {SnowSurface} from './snow.mjs'
import {safeEnvMaterialColor, setEnvMeta} from '../tsl-material.mjs'

/** Formal mineral shelf. Composes meshes into the existing Three.js scene;
 * never owns a renderer, camera, light, rules, actor model, or input transform. */
export class Terrain {
  root = new T.Group()
  constructor(scene, {width = W, height = H, rocks = obstacles} = {}) {
    this.width = width; this.height = height; this.root.name = 'environment.terrain'
    this.materials = new GroundMaterials(); this.ready = this.materials.ready
    this.meshes = []
    const add = (name, geometry, material, cast = true) => {
      const mesh = new T.Mesh(geometry, material)
      mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = cast
      this.root.add(mesh); this.meshes.push(mesh); return mesh
    }
    this.floor = add('environment.basalt.ground', groundGeometry(width, height), this.materials.soil, false)
    this.floor.position.y = -0.035
    this.shelf = add('environment.basalt.strata', shelfGeometry(width, height), this.materials.rock)
    this.obstacles = add('environment.basalt.obstacles', obstacleGeometry(rocks), this.materials.rock)
    add('environment.basalt.gravel', gravelGeometry(width, height, rocks), this.materials.rock, false)

    this.waterTime = uniform(0)
    const uTime = this.waterTime
    const vWaterXZ = varying(positionGeometry.xz, 'vTerrainWaterXZ')
    this.waterMaterial = new MeshStandardNodeMaterial({
      color: 0x126177,
      emissive: 0x042e45,
      emissiveIntensity: 0.2,
      metalness: 0.38,
      roughness: 0.28,
    })
    this.waterMaterial.positionNode = Fn(() => {
      const waveY = sin(positionGeometry.x.mul(0.031).add(uTime.mul(0.9))).mul(1.5)
        .add(cos(positionGeometry.z.mul(0.05).sub(uTime.mul(1.2))).mul(0.7))
      return positionLocal.add(vec3(0.0, waveY, 0.0))
    })()
    this.waterMaterial.colorNode = Fn((_, builder) => {
      if (builder.material?.isShadowPassMaterial) return vec4(1.0)
      const ripple = sin(vWaterXZ.x.mul(0.043).add(vWaterXZ.y.mul(0.079)).sub(uTime.mul(1.7)).add(sin(vWaterXZ.y.mul(0.027))))
      const foam = smoothstep(0.83, 0.99, ripple).mul(float(0.4).add(sin(vWaterXZ.x.mul(0.031).add(vWaterXZ.y.mul(0.017))).mul(0.6)))
      const col = safeEnvMaterialColor().rgb.mul(float(0.82).add(ripple.mul(0.18))).add(vec3(0.10, 0.23, 0.26).mul(max(float(0.0), foam)))
      return vec4(col, 1.0)
    })()
    setEnvMeta(this.waterMaterial, {
      liquidKind: 'flat',
      waterPosNode: vWaterXZ,
      waterTimeNode: uTime,
    })

    this.water = add('environment.mineral.brine', groundGeometry(width + 1100, height + 1100, 64), this.waterMaterial, false)
    this.water.position.set(-550, -118, -550)
    const {homes, bays} = mapLayout('training')
    this.snow = new SnowSurface(this.root, width, height, {rocks, pads: [...homes, ...bays]})
    this.snowTexture = this.snow.texture
    this.snowSize = this.snow.size
    scene.add(this.root)
  }
  update(time, settings = {}, poses = []) {
    const amount = settings.intensity ?? settings.weatherIntensity ?? 0.72
    const wet = settings.weatherBlend ? settings.weatherBlend.surfaceWet : (settings.weather === 'rain' ? amount : 0)
    this.materials.update(time, wet)
    this.waterTime.value = time
    this.snow.update(time, settings, poses)
  }
  heightAt(x, z, {snow = this.snow.mesh.visible} = {}) {
    const base = boundaryHeight(x, z, this.width, this.height)
    if (snow && x >= 0 && x <= this.width && z >= 0 && z <= this.height) return this.snow.heightAt(x, z)
    return base
  }
  snowHeightAt(x, z) {return this.snow.mesh.visible ? this.snow.heightAt(x, z) : 0}
  surfaceHeightAt(x, z) {return this.heightAt(x, z)}
  reset() {this.snow.reset()}
  dispose() {
    this.root.removeFromParent(); this.snow.dispose()
    for (const mesh of this.meshes) mesh.geometry.dispose()
    this.materials.dispose(); this.waterMaterial.dispose(); this.root.clear()
  }
}
