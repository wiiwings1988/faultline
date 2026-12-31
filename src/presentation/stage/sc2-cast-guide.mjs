// PLACEHOLDER_SC2. Reuse the stage depth and terrain sampler. The opaque
// boundary of the art, not the texture's outer glow, is the gameplay edge.
import * as T from 'three'
import {hasRelief} from '../../domain/shared.ts'
import {sc2RaceForKind} from '../../units/sc2-terran.ts'
import {castImage, loadCastSkin} from '../models/sc2-cast/art.ts'
import {sc2CastPacks} from '../sc2/cast-assets.ts'
import {castDetails} from './cast-details.mjs'
import {animatedProjection, projectionImages} from './sc2-ability-guide-motion.mjs'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'
import {safeCompile, safeInitTexture} from './renderer.mjs'

const maps = ['range', 'hover', 'area']
const sc2Maps = ['scRadar', 'scRadarHover', 'scScan', 'scLiberator', 'scStorm']

export function castSurface(name, calibration, width, height) {
  const geometry = new T.PlaneGeometry(1, 1, 40, 40)
  const {position, uv} = geometry.attributes
  const xy = new Float32Array(position.count * 2)
  const [x, y, r] = calibration
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    xy[i * 2] = (u * width - x) / r
    xy[i * 2 + 1] = ((1 - v) * height - y) / r
  }
  position.setUsage(T.DynamicDrawUsage)
  let lastX, lastY, lastR, lastHeight, lastTime
  function fit(center, radius, _wave, heightAt, time) {
    if (
      center.x === lastX && center.y === lastY && radius === lastR &&
      lastHeight === heightAt && time >= lastTime && time - lastTime < .2
    ) return
    lastX = center.x; lastY = center.y; lastR = radius
    lastHeight = heightAt; lastTime = time
    for (let i = 0; i < position.count; i++) {
      const wx = center.x + xy[i * 2] * radius
      const wz = center.y + xy[i * 2 + 1] * radius
      position.setXYZ(i, wx, (heightAt?.(wx, wz) ?? 0) + 1.1, wz)
    }
    position.needsUpdate = true
  }
  return {geometry, fit}
}

function decal(name, image, calibration) {
  const map = new T.Texture(image)
  map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  const {geometry, fit} = castSurface(name, calibration, image.width, image.height)
  const material = applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map, transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false, fog: false,
  }), 6.8)
  material.forceSinglePass = true
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Cast · ' + name
  mesh.renderOrder = name === 'range' || name === 'scRadar' ? 6 : 8
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.raycast = () => {}
  return {
    mesh,
    fit,
    maps: [map],
    update(_ms, opacity) { material.opacity = opacity },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}

export class Sc2CastGuide {
  root = new T.Group()
  skins = new Map()
  jobs = new Map()
  details = castDetails()
  constructor(scene, loader) {
    this.loader = loader
    this.root.add(this.details.mesh)
    scene.add(this.root)
  }

  prepare(frame, playerRace) {
    const race = frame?.playerRace ?? playerRace
    if (this.race === race && this.job) return this.job
    this.clear()
    this.race = race
    if (!race) return
    this.load(race)
    this.ownedSkins(frame?.entities, frame?.viewerTeam ?? 0)
    return this.job = Promise.all(this.jobs.values())
  }

  ownedSkins(entities, team) {
    if (!this.race || !entities) return
    for (const e of entities) {
      if (e.team !== team) continue
      if (e.kind.startsWith('sc2_')) {
        const key = sc2RaceForKind(e.kind)
        if (!this.jobs.has(key)) this.load(key)
      }
    }
  }

  load(race) {
    if (!sc2CastPacks[race] || !this.loader?.loadModule) return
    const generation = this.generation
    const job = loadCastSkin(this.loader, race).then(async skin => {
      if (!skin || generation !== this.generation) return
      const names = maps.concat(sc2Maps.filter(name => skin.maps[name] && skin.calibration[name]))
      const motion = skin.sc2Motion
      const [layers, images] = await Promise.all([
        projectionImages(motion).catch(error => console.warn('技能投影动画解析失败，使用静态贴图', race, error)),
        Promise.all(names.map(name => motion?.decals?.[name] ? null : castImage(skin.maps[name]))),
      ])
      if (!layers && motion) await Promise.all(names.map(async (name, i) => {
        if (!images[i]) images[i] = await castImage(skin.maps[name])
      }))
      if (generation !== this.generation) return
      const decals = new Map()
      for (const [i, name] of names.entries()) {
        const calibration = skin.calibration[name]
        const item = layers && motion?.decals?.[name]
          ? animatedProjection(name, castSurface(name, calibration, 512, 512), motion.decals[name], layers)
          : decal(name, images[i], calibration)
        decals.set(name, item)
        this.root.add(item.mesh)
      }
      this.skins.set(race, decals)
      if (this.preparation) await this.warm([decals], this.preparation)
    }).catch(error => {
      if (generation === this.generation) console.warn('施法指示图加载失败，保留通用提示', race, error)
    })
    this.jobs.set(race, job)
  }

  async prewarm(renderer, camera, scene, target) {
    const generation = this.generation
    await Promise.all(this.jobs.values())
    if (generation !== this.generation || !this.skins.size || this.warmed) return
    this.preparation = {renderer, camera, scene, target}
    await this.warm(this.skins.values(), this.preparation)
    if (generation === this.generation) this.warmed = true
  }

  async warm(sets, {renderer, camera, scene, target}) {
    const holder = new T.Group()
    const details = this.details.mesh.clone(false)
    details.visible = true
    holder.add(details)
    for (const decals of sets) for (const {mesh, maps: texList} of decals.values()) {
      for (const map of texList) safeInitTexture(renderer, map)
      const sample = mesh.clone()
      sample.visible = true
      holder.add(sample)
    }
    try {
      await safeCompile(renderer, holder, camera, scene, target)
    } finally {
      holder.clear()
    }
  }

  draw(view, poses, _hoverId, heightAt, time, fallback, sc2Plan) {
    this.root.visible = false
    if (view.modal || !sc2Plan) return false
    this.ownedSkins(view.selection, view.frame.viewerTeam ?? 0)
    const action = sc2Plan.hover ? view.abilityPreview?.actionId : view.mode
    if (action !== this.action || time < this.start) {
      this.start = time
      this.action = action
    }
    const {caster, race} = sc2Plan
    if (this.active) for (const {mesh} of this.active.values()) mesh.visible = false
    this.root.visible = true
    const sample = hasRelief(view.frame.map) ? heightAt : null
    const active = this.active = this.skins.get(race ?? view.frame.playerRace ?? view.playerRace)
    const native = !!active?.size
    this.details.draw(sc2Plan, sample)
    if (!native) {
      if (sc2Plan.reach) fallback.circle(caster, sc2Plan.reach, 0x97ee42)
      if (sc2Plan.circle) fallback.circle(sc2Plan.circle.center, sc2Plan.circle.radius, 0x93cbeb)
      return true
    }
    const place = (name, center, radius, opacity = 1) => {
      const generic = name === 'scRadar' ? 'range' : name === 'scRadarHover' ? 'hover' : 'area'
      const {mesh, fit, update} = active.get(name) ?? active.get(generic)
      fit(center, radius, null, sample, time)
      update((time - this.start) * 1000, opacity)
      mesh.visible = true
    }
    if (sc2Plan.reach) place(sc2Plan.rangeTexture ?? (sc2Plan.hover ? 'hover' : 'range'), caster, sc2Plan.reach, 1)
    const opacity = sc2Plan.approach ? .55 : 1
    if (sc2Plan.circle) place(sc2Plan.circle.texture, sc2Plan.circle.center, sc2Plan.circle.radius, opacity)
    return true
  }

  generation = 0
  clear() {
    this.generation++
    this.job = null
    this.warmed = false
    this.preparation = null
    this.action = null
    this.active = null
    this.jobs.clear()
    for (const decals of this.skins.values()) for (const item of decals.values()) item.dispose()
    this.skins.clear()
  }
  dispose() {
    this.clear()
    this.details.dispose()
    this.root.removeFromParent()
  }
}
