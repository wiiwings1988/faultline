import * as T from 'three'
import {dot, exp, uniform, vec3} from 'three/tsl'
import {terrainLab} from '../../../../domain/shared.ts'
import {buildFacade} from './facade.mjs'
import {buildPit} from './pit.mjs'
import {buildDischarge} from './discharge.mjs'
import {buildPaving, laneAt} from './paving.mjs'
import {buildRainMaterial} from '../weather/precipitation.mjs'
import {buildPumpWell} from './pump-well.mjs'
import {buildConduit} from './conduit.mjs'
import {buildRoof} from './roof.mjs'
import {buildYard, sampleYard} from './yard.mjs'
import {buildWatchHouse} from './watch-house.mjs'
import {buildServiceBay} from './service-bay.mjs'
import {buildBreach, damagedDrain} from './breach.mjs'
import {buildSediment} from './sediment.mjs'
import {buildDitchGrowth} from './ditch-growth.mjs'
import {ballastMaterial} from './ballast.mjs'
import {WaterTrails} from './water-trails.mjs'
import {buildExhaust} from './exhaust.mjs'
import {foundryFinish} from './foundry-finish.mjs'

const {scale} = terrainLab.road

// The holder is scaled with the GLB, but Three computes falloff and shadow
// distances in world units. Set illuminance at grade, independent of mast height.
function workLight({x,y,z,color,power}, key) {
  const height = (y-1.25)*scale
  const flux = height*height*power
  if (!key) {
    const lamp = new T.PointLight(color, flux*5.7, height*3.8, 2)
    lamp.position.set(x,y-1.25,z)
    return lamp
  }
  const lamp = new T.SpotLight(color, flux*6.4, height*4.5, 1.23, .72, 2)
  lamp.position.set(x+.4,y-1.25,z)
  lamp.target.position.set(x+y*.87,0,z+y*.48)
  lamp.shadow.mapSize.set(1024,1024)
  lamp.shadow.camera.near = 2.4
  lamp.shadow.bias = -.00026
  lamp.shadow.normalBias = .22
  lamp.shadow.radius = 2.2
  return lamp
}

export class NightShift {
  root = new T.Group()
  fixtures = new T.Group()
  constructor(road, surface, weather) {
    this.surface = surface
    this.root.name = 'lab.night-shift'
    this.paving = buildPaving(surface)
    this.trails = new WaterTrails()
    surface.waterTrails = this.trails.map
    this.facade = buildFacade()
    this.pit = buildPit()
    this.pump = buildPumpWell(surface)
    this.exhaust = buildExhaust(road,surface,weather.wind)
    const height = sampleYard(road,this.paving)
    this.drain = damagedDrain(road)
    const yard = buildYard(height,surface)
    const breach = buildBreach(height,surface)
    this.sediment = buildSediment(surface,height,[yard.root,breach.root])
    this.growth = buildDitchGrowth(height,weather.flight,surface.terrainWet)
    this.details = [buildRoof(),buildConduit(),yard,this.exhaust,
      buildWatchHouse(weather.flight),buildServiceBay(surface),breach,this.sediment,this.growth]
    this.discharge = buildDischarge()
    const lamps = [...this.facade.lamps, ...this.pit.lamps]
    this.lights = lamps.map((spec,i)=>workLight(spec,i===2))
    this.key = this.lights[2]
    // Diffuse return from the lit door sill and furnace windows. These broad,
    // soft sources illuminate the wall, the undersides of pipes and moving actors.
    const furnace = new T.PointLight(0xff9d65, 3800, 112, 2)
    furnace.position.set(-57,12,-13.5)
    const bounce = new T.PointLight(0xffb678, 5500, 135, 2)
    bounce.position.set(-53,9,-42)
    this.lights.push(furnace,bounce)
    this.rain = weather.precipitation.rain
    this.impacts = [weather.impacts.mesh,weather.impacts.splash].map(({material})=>[material,material.opacity])
    this.dayRain = this.rain.material
    this.flash = uniform(0)
    this.lampsOn = uniform(1)
    // Keep the same falling drops and splashes. Light their heads in space
    // so only rain passing through a work light picks up its colour.
    this.nightRain = buildRainMaterial(weather.flight, head => {
      const p = laneAt(head)
      const point = vec3(p.x,head.y.div(scale),p.y)
      let light = vec3(.066,.102,.125).add(this.flash.mul(.78))
      for (const {x,y,z,color,power} of lamps) {
        const d = point.sub(vec3(x,y,z)).div(y*1.26)
        const gain = exp(dot(d,d).negate()).mul(power).mul(this.lampsOn)
        light = light.add(vec3(...new T.Color(color).toArray()).mul(gain))
      }
      return light
    })
    this.fixtures.add(this.facade.root, this.pit.root, ...this.lights, this.key.target)
    this.fixtures.add(...this.details.map(part=>part.root))
    this.root.add(this.paving, this.fixtures, this.discharge.root, this.pump.root)
    this.reflectors = [road.getObjectByName('Foundry'), road.getObjectByName('Fittings'),
      this.fixtures, this.discharge.root].filter(Boolean)
    // Use only the isolated lab model's material instances. The pale aeolian
    // ground becomes wet, coal-stained ballast. Restore its exact colour on exit.
    this.ballast = new Map()
    this.grit = ballastMaterial(surface)
    this.sediment.receive(this.grit)
    this.sediment.receive(this.paving.material)
    this.finish = foundryFinish(road,surface,this.sediment)
    road.getObjectByName('Wind').traverse(node => {
      if (node.isMesh) this.ballast.set(node,node.material)
    })
    road.add(this.root)
  }
  show(active, details, vegetation) {
    this.root.visible = active
    if (!active && this.paved) { this.setGround(false); this.trails.reset() }
    this.rain.material = active ? this.nightRain : this.dayRain
    for(const [material,opacity] of this.impacts)material.opacity=active ? opacity*.34 : opacity
    this.lampsOn.value = details ? 1 : 0
    this.fixtures.visible = details
    this.growth.root.visible = vegetation
    this.drain.show(active && details)
    this.sediment.show(active && details)
  }
  setGround(paved) {
    if (paved===this.paved) return
    this.paved = paved
    this.finish.show(paved)
    for (const [node, original] of this.ballast) node.material = paved ? this.grit : original
    this.paving.visible = paved
  }
  update(time, flash, shadows, poses) {
    this.flash.value = flash
    this.key.castShadow = shadows
    this.discharge.update(time, flash)
    if(this.fixtures.visible)this.exhaust.update(time,flash)
    this.trails.update(time,poses)
    this.pump.update(time,this.surface.terrainWet.value,flash,this.fixtures.visible)
    // When snow settles, expose the factory's original track-receiving plates.
    this.setGround(this.surface.stormPackDepth.value < .015)
  }
  casters() {
    return this.root.visible && this.paving.visible &&
      Math.max(this.surface.terrainWet.value,this.surface.standingWater.value) > .02
      ? this.reflectors : null
  }
  dispose() {
    this.root.removeFromParent()
    this.setGround(false)
    this.drain.dispose()
    this.grit.dispose()
    this.finish.dispose()
    for (const part of this.details) part.dispose()
    this.pump.dispose()
    this.surface.laneMap.value.dispose()
    this.trails.dispose()
    delete this.surface.waterTrails
    delete this.surface.laneMap
    this.rain.material = this.dayRain
    for(const [material,opacity] of this.impacts)material.opacity=opacity
    this.nightRain.dispose()
    this.discharge.dispose()
    this.facade.dispose()
    this.pit.dispose()
    this.paving.geometry.dispose()
    this.paving.material.dispose()
    for (const lamp of this.lights) lamp.dispose()
    this.ballast.clear()
    this.fixtures.clear()
    this.root.clear()
  }
}
