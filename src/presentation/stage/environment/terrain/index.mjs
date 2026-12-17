import * as T from 'three'
import {W,H,rocks as obstacles,mapLayout} from '../../../../domain/shared.ts'
import {boundaryHeight} from './surface.ts'
import {groundGeometry,shelfGeometry,obstacleGeometry,gravelGeometry} from './geometry.mjs'
import {GroundMaterials} from './materials.mjs'
import {SnowSurface} from './snow.mjs'

/** Formal mineral shelf. Composes meshes into the existing Three.js scene;
 * never owns a renderer, camera, light, rules, actor model, or input transform. */
export class Terrain {
 root=new T.Group()
 constructor(scene,{width=W,height=H,rocks=obstacles}={}){
  this.width=width;this.height=height;this.root.name='environment.terrain'
  this.materials=new GroundMaterials();this.ready=this.materials.ready
  this.meshes=[]
  const add=(name,geometry,material,cast=true)=>{
   const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=cast;this.root.add(mesh);this.meshes.push(mesh);return mesh
  }
  this.floor=add('environment.basalt.ground',groundGeometry(width,height),this.materials.soil,false)
  this.floor.position.y=-.035
  this.shelf=add('environment.basalt.strata',shelfGeometry(width,height),this.materials.rock)
  this.obstacles=add('environment.basalt.obstacles',obstacleGeometry(rocks),this.materials.rock)
  add('environment.basalt.gravel',gravelGeometry(width,height,rocks),this.materials.rock,false)
  this.waterMaterial=new T.MeshStandardMaterial({color:0x126177,emissive:0x042e45,emissiveIntensity:.2,metalness:.38,roughness:.28})
  this.waterTime={value:0}
  this.waterMaterial.onBeforeCompile=shader=>{
   shader.uniforms.terrainWaterTime=this.waterTime
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float terrainWaterTime;varying vec2 terrainWaterXZ;')
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    terrainWaterXZ=position.xz;
    transformed.y+=1.5*sin(position.x*.031+terrainWaterTime*.9)+.7*cos(position.z*.05-terrainWaterTime*1.2);
   `)
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float terrainWaterTime;varying vec2 terrainWaterXZ;')
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float ripple=sin(terrainWaterXZ.x*.043+terrainWaterXZ.y*.079-terrainWaterTime*1.7+sin(terrainWaterXZ.y*.027));
    float foam=smoothstep(.83,.99,ripple)*(.4+.6*sin(terrainWaterXZ.x*.031+terrainWaterXZ.y*.017));
    diffuseColor.rgb*=.82+.18*ripple;
    diffuseColor.rgb+=vec3(.10,.23,.26)*max(0.,foam);
   `)
  }
  this.waterMaterial.customProgramCacheKey=()=> 'faultline.mineral.brine.1'
  this.water=add('environment.mineral.brine',groundGeometry(width+1100,height+1100,64),this.waterMaterial,false)
  this.water.position.set(-550,-118,-550)
  const {homes,bays}=mapLayout('training')
  this.snow=new SnowSurface(this.root,width,height,{rocks,pads:[...homes,...bays]})
  this.snowTexture=this.snow.texture
  this.snowSize=this.snow.size
  scene.add(this.root)
 }
 update(time,settings={},poses=[]){
  const amount=settings.intensity??settings.weatherIntensity??.72
  this.materials.update(time,settings.weather==='rain'?amount:0)
  this.waterTime.value=time
  this.snow.update(time,settings,poses)
 }
 heightAt(x,z,{snow=this.snow.mesh.visible}={}){
  const base=boundaryHeight(x,z,this.width,this.height)
  if(snow&&x>=0&&x<=this.width&&z>=0&&z<=this.height)return this.snow.heightAt(x,z)
  return base
 }
 snowHeightAt(x,z){return this.snow.mesh.visible?this.snow.heightAt(x,z):0}
 surfaceHeightAt(x,z){return this.heightAt(x,z)}
 reset(){this.snow.reset()}
 dispose(){
  this.root.removeFromParent();this.snow.dispose()
  for(const mesh of this.meshes)mesh.geometry.dispose()
  this.materials.dispose();this.waterMaterial.dispose();this.root.clear()
 }
}
