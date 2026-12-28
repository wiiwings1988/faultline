import * as T from 'three'
import {mapSize,stormRegion} from '../../../../domain/shared.ts'
import {landingPadGeometry} from '../coastal/landing-pad.mjs'
import {Weather} from '../weather/index.mjs'
import {StormGround,stormSurfaceSampling} from './ground.mjs'
import {StormProps} from './props.mjs'
import {addWellheads} from './wellheads.mjs'
import {wetDeck} from '../wet-film.mjs'

// Everything here belongs to the shared stage. The map is mounted on first
// use, after the coastal source charts have finished loading.
export class StormTerrain {
  root=new T.Group()
  constructor(parent,{wind,coastal,scene,map='storm'}){
    // Keep the survey with its stage instance. A newly selected file may
    // replace the next match's region while this one is being disposed.
    const region=stormRegion(map),size=mapSize(map)
    this.root.name='environment.'+map
    this.ground=new StormGround(this.root,{wind,coastal,region,size})
    this.props=new StormProps(this.root,{wind,coastal,ground:this.ground,region,size})
    this.vegetationRoot=this.props.vegetationRoot
    this.snow=this.ground.snow
    this.uniforms=this.ground.uniforms
    this.seaLevel=this.ground.seaLevel
    this.pad=landingPadGeometry()
    this.metal=wetDeck(new T.MeshStandardMaterial({vertexColors:true,roughness:.71,metalness:.32,side:T.DoubleSide}),this.uniforms)
    const pads = region.crosscraft?.source === 'warcraft' ? [] : region.layout.starts
    for(const site of pads){
      const mesh=new T.Mesh(this.pad,this.metal)
      mesh.name='storm.apron.'+site.id
      mesh.position.set(site.x,region.heightAt(site.x,site.y)+.08,site.y)
      if(site.team)mesh.rotation.y=Math.PI
      mesh.receiveShadow=true
      this.root.add(mesh)
    }
    this.wells=addWellheads(this.root,region)
    this.weather=new Weather(parent,wind,{...size,sourceScene:scene,
      wetSurface:{sampling:stormSurfaceSampling,uniforms:this.uniforms,mask:'stormWetMask(p)'}})
    this.weather.setRelief(this.ground.shoreMask,this.seaLevel)
    parent.add(this.root)
    // Hiding the survey's terrain must not change the light list of every
    // lit unit. Both views share these exact slots, parked dark in whitebox.
    if(map==='storm'){
      const slot=name=>{
        const light=new T.PointLight(0xffffff,0,.01,2)
        light.name='storm.industrial.'+name
        scene.add(light)
        return light
      }
      this.siteLights={door:slot('door'),road:slot('road'),station:slot('station')}
    }
  }
  selectSiteLights(active,formal){
    if(!this.siteLights)return
    // The storm surface stays cached when switching to a flat map.
    for(const key in this.siteLights){
      const light=this.siteLights[key]
      light.visible=active
      if(!active||!formal)light.intensity=0
    }
  }
  update(time,settings,poses,camera){
    // MapThemes updates only the active layer after this call. A hidden
    // fixture simply leaves its slot dark, without changing the light list.
    if(this.siteLights){
      const {door,road,station}=this.siteLights
      door.intensity=road.intensity=station.intensity=0
    }
    this.ground.update(time,settings,poses,camera)
    this.props.update(time,settings,poses,camera)
  }
  surfaceHeightAt(x,z){return this.ground.surfaceHeightAt(x,z)}
  stats(){return {...this.props.stats(),seaLevel:this.seaLevel}}
  reset(){this.ground.reset()}
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.root.removeFromParent()
    this.weather.dispose()
    this.props.dispose()
    this.wells?.dispose()
    if(this.siteLights)for(const light of Object.values(this.siteLights)){
      light.removeFromParent()
      light.dispose()
    }
    this.ground.dispose()
    this.pad.dispose()
    this.metal.dispose()
    this.root.clear()
  }
}
