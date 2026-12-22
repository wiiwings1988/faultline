import * as T from 'three'
import {W,H,mapLayout,coastalWalkable} from '../../../../domain/shared.ts'
import {groundGeometry} from '../terrain/geometry.mjs'
import {SnowSurface} from '../terrain/snow.mjs'
import {disposeTree} from '../resources.mjs'
import {snowGeometry,shoreline,landGeometry,coastDistanceTexture,createCoastalRelief,coastalSeaLevel} from './geometry.mjs'
import {CoastalMaterials,oceanMaterial} from './materials.mjs'
import {addBasePads,addCrossings,createLandmarks,addIndustrialDecor} from './props.mjs'
import {CoastalShore} from './shore.mjs'
import {CoastalSnowBed} from './snow-bed.ts'
import {CoastalSnowCaps} from './snow-caps.mjs'
import {coastalPowder} from './powder.mjs'
import {createPuddles} from './puddles.mjs'

/** Coastal visual scene. No entities, match clock, camera or rules live here. */
export class CoastalTerrain {
 root=new T.Group()
 seaLevel=coastalSeaLevel
 constructor(scene,{wind}={}){
  if(!wind)throw Error('CoastalTerrain requires the stage WindField')
  this.wind=wind;this.width=W;this.height=H;this.root.name='environment.coastal'
  this.materials=new CoastalMaterials();this.ready=this.materials.ready
  // Only this terrain has a separate physical pack. The storm renderer
  // borrows the shader hooks but has its own materials and snow profile.
  this.materials.surface.soil.defines.COASTAL_SNOW_BED=1
  this.materials.surface.rock.defines.COASTAL_SNOW_BED=1
  this.floor=new T.Mesh(landGeometry(),this.materials.surface.soil);this.floor.position.y=-.18;this.floor.receiveShadow=true;this.floor.name='coastal.actual-land-mask';this.root.add(this.floor)
  this.pools=createPuddles(this.materials)
  this.root.add(this.pools)
  const relief=createCoastalRelief()
  this.cliffs=new T.Mesh(relief.shore,this.materials.surface.rock);this.cliffs.castShadow=this.cliffs.receiveShadow=true;this.cliffs.name='coastal.original-grotto-shores';this.root.add(this.cliffs)
  this.rocks=new T.Mesh(relief.rocks,this.materials.surface.rock);this.rocks.castShadow=this.rocks.receiveShadow=true;this.rocks.name='coastal.public-blocking-ridges';this.root.add(this.rocks)
  this.scree=new T.Mesh(relief.scree,this.materials.surface.rock);this.scree.receiveShadow=true;this.scree.name='coastal.original-mineral-scree';this.root.add(this.scree)
  this.shoreMask=coastDistanceTexture()
  const sea=oceanMaterial(this.shoreMask);this.oceanUniforms=sea.uniforms
  const geo=groundGeometry(W+1200,H+1000,24).translate(-600,0,-500)
  this.ocean=new T.Mesh(geo,sea.material);this.ocean.position.y=this.seaLevel;this.ocean.receiveShadow=true;this.ocean.name='coastal.open-sea-and-lagoon';this.root.add(this.ocean)
  this.padMaterial=addBasePads(this.root,this.materials)
  addCrossings(this.root,this.materials)
  this.landmarks=createLandmarks(this.root,this.materials)
  this.decor=addIndustrialDecor(this.root,this.materials,relief.rockHeightAt)
  this.plants=new CoastalShore(this.root,wind);this.vegetationRoot=this.plants.root
  const {rocks,starts}=mapLayout('coastal')
  const bed=new CoastalSnowBed({rocks,starts,shore:shoreline(),rockHeightAt:relief.rockHeightAt,
   tufts:this.plants.snowAnchors,layout:this.materials.surface.layout.image})
  this.snow=new SnowSurface(this.root,W,H,bed,snowGeometry,
   ()=>coastalPowder(this.materials.noise,this.materials.uniforms.coastalSnow))
  this.caps=new CoastalSnowCaps(this.root,relief.rocks)
  this.snow.mesh.name='coastal.masked-snow'
  this.snow.mesh.renderOrder=1
  this.snowTexture=this.snow.texture;this.snowSize=this.snow.size
  scene.add(this.root)
 }
 update(time,settings={},poses=[]){
  if(this.disposed)return
  this.materials.update(time,settings)
  this.pools.visible=this.materials.uniforms.standingWater.value>.012
  const w=this.wind.sample(time)
  this.oceanUniforms.coastalTime.value=time;this.oceanUniforms.coastalWind.value.set(w.x,w.z,w.strength)
  this.oceanUniforms.coastalWet.value=this.materials.uniforms.terrainWet.value;this.oceanUniforms.coastalSnow.value=this.materials.uniforms.coastalSnow.value
  this.plants.update(time,settings)
  this.snow.update(time,settings,poses)
  this.caps.update(settings)
 }
 reset(){this.snow.reset()}
 surfaceHeightAt(x,z){return this.snow.mesh.visible&&coastalWalkable({x,y:z})?this.snow.heightAt(x,z):0}
 heightAt(x,z){return this.surfaceHeightAt(x,z)}
 stats(){return {seaLevel:this.seaLevel,landTriangles:this.floor.geometry.index.count/3,shoreTriangles:(this.cliffs.geometry.index?.count??this.cliffs.geometry.attributes.position.count)/3,snowTriangles:this.snow.mesh.geometry.index.count/3,basePads:4,campMarkers:4,neutralMarker:true,pumpActive:false,vegetation:this.vegetationRoot.visible,snowTracks:this.snow.state.marks.length}}
 dispose(){
  if(this.disposed)return;this.disposed=true
  this.root.removeFromParent();this.snow.dispose();this.plants.dispose()
  // Detach shared factory materials before traversal; their factory disposes
  // them and the albedo/layout textures once after geometry has been released.
  const owned=new Set([this.materials.surface.soil,this.materials.surface.rock,this.materials.concrete,this.materials.bridge,this.materials.steel,this.materials.ochre,this.materials.rail])
  this.root.traverse(n=>{if(n.material&&owned.has(n.material))n.material=null})
  disposeTree(this.root);this.materials.dispose();this.shoreMask.dispose();this.root.clear()
 }
}
