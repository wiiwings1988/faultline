import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {terrainLab} from '../../../domain/shared.ts'
import {wetDeck} from './wet-film.mjs'
import {windShader,createWindUniforms} from './weather/wind-shader.mjs'
import {AmbientLayer} from './decoration-motion.mjs'
import {buildIndustrialAssembly,industrialSets} from './industrial-assemblies.mjs'
import {addAnchoringRoots,blendLabEnds,tintCliffPart} from './rooted-cliff.mjs'

const optional = new Set(['C_Rootlets','C_Anchors','D1_Ferns','D2_Understory','D3_Scree','D4_Creepers',
  'D52_Crown','E03_Sprays','E03_Stones','Fasteners','Gravel','Fittings','Jib'])
const leaves = new Set(['D1_Ferns','D2_Understory','D4_Creepers','D52_Crown','E03_Sprays'])
const pieces = {
  tree:['A_Slate','B_Buttress','D52_UpperBoughs','D52_Crown'],
  wings:['E03_East','E03_West'],
  road:['Road','Apron','Wind','Foundry','Shaft'],
}
const upperBoughs='93.,188.'
function windRange(node){
  if(/^D0[1-7]-/.test(node.name))return '0.,65.'
  if(/^D52-01_(bark|leaf)$/.test(node.name))return '64.,113.'
  if(node.name==='D52_Crown'||node.name==='D52_UpperBoughs')return upperBoughs
}

// Both passes bend from the same branch height and receive the stage's
// local blast springs. The roots and rock interfaces stay anchored.
function sway(material,wind,range){
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey()
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    Object.assign(shader.uniforms,wind)
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\n'+windShader)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 treePoint=(modelMatrix*vec4(position,1.)).xyz;
        float leverage=smoothstep(${range},position.y);
        vec2 drift=envWind.xy*envBase(treePoint.xz)+4.*envSpring(treePoint.xz,.55);
        transformed.xz+=leverage*drift*1.42;
      `)
  }
  material.customProgramCacheKey=()=>key+'.foliage.'+range
  return material
}

function coat(material,uniforms){
  wetDeck(material,uniforms)
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey()
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    const {coastalSnow,stormTracks,stormSnowArea}=uniforms
    Object.assign(shader.uniforms,{coastalSnow,stormTracks,stormSnowArea})
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform sampler2D stormTracks;
        uniform vec4 stormSnowArea;
        uniform float coastalSnow;
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        diffuseColor.rgb*=1.-.19*coat;
        if(coastalSnow>.001){
          vec2 uvTrack=(plateWorld.xz-stormSnowArea.xy)/stormSnowArea.zw;
          float tread=0.;
          if(abs(plateWorld.y)<7. && all(greaterThanEqual(uvTrack,vec2(0.))) && all(lessThan(uvTrack,vec2(1.))))
            tread=texture2D(stormTracks,uvTrack+.5/vec2(textureSize(stormTracks,0))).r;
          float top=inverseTransformDirection(normal,viewMatrix).y;
          float snow=coastalSnow*smoothstep(.33,.92,top)*smoothstep(-8.,-.8,plateWorld.y)
            *(.44+.53*wetNoise(plateWorld.xz*.061))*(1.-.86*tread);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.71,.8,.88),snow);
          metalnessFactor*=1.-snow;
          roughnessFactor=mix(roughnessFactor,.86,snow);
        }
      `)
  }
  material.customProgramCacheKey=()=>key+'.lab.snow'
}

export function releaseTerrainPieces(root){
  const resources=new Set(),images=new Set()
  root.traverse(node=>{
    if(!node.isMesh)return
    resources.add(node.geometry)
    if(node.customDepthMaterial)resources.add(node.customDepthMaterial)
    for(const material of [node.material].flat()){
      resources.add(material)
      for(const texture of Object.values(material))if(texture?.isTexture){
        resources.add(texture)
        images.add(texture.image)
      }
    }
  })
  root.removeFromParent()
  for(const resource of resources)resource.dispose()
  for(const image of images)image?.close?.()
  root.clear()
}

export async function loadTerrainPiece(loader,id){
  const bytes=await loader.loadBinary('presentation/maps/packs/terrain-lab-'+id+'.js')
  const buffer=bytes.byteOffset||bytes.byteLength!==bytes.buffer.byteLength?bytes.slice().buffer:bytes.buffer
  const {scene}=await new GLTFLoader().parseAsync(buffer,'')
  for(const name of pieces[id])if(!scene.getObjectByName(name)){
    releaseTerrainPieces(scene)
    throw Error('地貌资源缺少部件 '+name)
  }
  if(id!=='road')scene.traverse(node=>{if(node.isMesh)tintCliffPart(node)})
  if(id==='tree')addAnchoringRoots(scene)
  // Foundry is shared by the original two-zone site and the freestanding
  // industrial landmarks. These are the grille centres in wall.py, Y up.
  if(id==='road')for(let slot=0;slot<3;slot++){
    const exhaust=new T.Object3D()
    exhaust.name='FoundryVent'+slot
    exhaust.position.set(-136,44.6,1-30*slot)
    exhaust.userData.ambient={kind:'vent',axis:[0,1,0],amount:.72,slot}
    scene.getObjectByName('Foundry').add(exhaust)
  }
  return scene
}

function foliageTranslucency(material){
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey()
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        {
          vec3 leafV=normalize(vViewPosition);
          vec3 leafL=directionalLights[0].direction;
          float back=pow(clamp(dot(leafV,-leafL),0.,1.),2.2);
          float wrap=clamp((dot(normal,leafL)+.55)/1.55,0.,1.);
          float sss=(.14*wrap+.26*back)*smoothstep(.08,.55,diffuseColor.g);
          outgoingLight+=diffuseColor.rgb*vec3(1.08,1.22,.56)*directionalLights[0].color*sss*.42;
        }
      #endif
      #include <opaque_fragment>`)
  }
  material.customProgramCacheKey=()=>key+'.sss.1'
  return material
}

export function finishTerrainPiece(root,uniforms,wind){
  const coated=new Set(),growing=new Map()
  root.traverse(node=>{
    if(!node.isMesh)return
    node.castShadow=node.receiveShadow=true
    const range=windRange(node)
    const isFoliage=Boolean(leaves.has(node.name)||/leaf|Crown/i.test(node.name)||(range&&!/bark/i.test(node.name)))
    // The same bark/ice/leaf material can also occur on rigid props.
    // Share the bent variant only among plants, including their shadow pass.
    if(range&&range!==upperBoughs){
      if(!growing.has(node.material))growing.set(node.material,node.material.clone())
      node.material=growing.get(node.material)
    }
    if(range)node.customDepthMaterial=sway(new T.MeshDepthMaterial({
      depthPacking:T.RGBADepthPacking,side:range===upperBoughs?node.material.side:T.DoubleSide
    }),wind,range)
    for(const mat of [node.material].flat()){
      if(coated.has(mat)||!mat.isMeshStandardMaterial)continue
      coated.add(mat)
      mat.envMapIntensity=isFoliage?.32:.82
      coat(mat,uniforms)
      if(isFoliage)foliageTranslucency(mat)
      if(range)sway(mat,wind,range)
    }
  })
}

// The isolated catalog doesn't run the battlefield weather pass. Give its
// foliage a single breeze, never mutating the shared model bank.
export function previewDecoration(sample){
  const layer=new AmbientLayer(sample,null,true)
  const foliage=[],air=createWindUniforms()
  sample.traverse(node=>{
    const range=windRange(node)
    if(!node.isMesh||!range)return
    const source=node.material
    node.material=sway(source.clone(),air,range)
    foliage.push({node,source})
  })
  if(!foliage.length)return layer
  return {
    active:true,hasParticles:layer.hasParticles,hasSpores:layer.hasSpores,
    update(time){
      const t=time%5.8
      air.envTime.value=t
      air.envWind.value.z=1.48*Math.sin(Math.min(1,t/3)*Math.PI)**2
      const moving=layer.update(time)
      return moving||t<=3.08
    },
    reset(){air.envWind.value.z=0;layer.reset()},
    dispose(){
      layer.dispose()
      for(const {node,source} of foliage){node.material.dispose();node.material=source}
    },
  }
}

export class TerrainLab {
  root=new T.Group()
  annex=new T.Group()
  assemblies=new Map()
  settings={labDecor:true,labLight:'day',labAssembly:'foundry'}
  details=[]
  static async load(loader,assets){
    const lab=new TerrainLab()
    lab.assets=assets
    // A failed pack cannot replace the running match with a half-built map.
    const tasks=Object.keys(pieces).map(async id=>{
      const scene=await loadTerrainPiece(loader,id)
      lab.root.add(scene)
      if(id==='wings')blendLabEnds(scene)
      const site=id==='road'?terrainLab.road:terrainLab.tree
      scene.name='lab.'+id
      // A small overlap covers the rotated boundary without coplanar shimmer.
      scene.position.set(site.x,id==='road' ? .08 : 0,site.y)
      scene.rotation.y=-(site.angle??0)
      scene.scale.setScalar(site.scale)
    })
    tasks.push(Promise.all([assets.surfaces(),assets.models('nature'),assets.models('structures'),assets.models('edges')]))
    const result=await Promise.allSettled(tasks)
    const failure=result.find(r=>r.status==='rejected')
    try{
      if(failure)throw failure.reason
      const road=lab.root.getObjectByName('lab.road')
      road.updateMatrix()
      const p=new T.Vector3(-115,20,-21).applyMatrix4(road.matrix)
      lab.factoryFocus={x:p.x,y:p.z-p.y/Math.tan(.7),depth:580}
      lab.locations=new Map([['D52-02',[{...terrainLab.tree.focus,depth:615}]]])
      lab.foundry=road.getObjectByName('Foundry')
      lab.fittings=road.getObjectByName('Fittings')
      for(const key of Object.keys(industrialSets)){
        const group=buildIndustrialAssembly(key,assets)
        lab.annex.add(group)
        const locations=new Map(lab.locations),structural=new Map(lab.locations)
        lab.assemblies.set(key,{group,locations,structural})
        // Sockets, plume drift and local blast impulses use world units.
        // Apply the road's surveyed transform once to the top-level parts.
        for(const part of group.children){
          part.applyMatrix4(road.matrix)
          const {id}=part.userData
          if(!id)continue
          const center=new T.Box3().setFromObject(part).getCenter(new T.Vector3())
          const point={x:center.x,y:center.z-center.y/Math.tan(.7),depth:355}
          if(!locations.has(id))locations.set(id,[])
          locations.get(id).push(point)
          // Removable equipment shares the existing detail switch. Keep
          // the blocked building shell, stairs and deck edges in place.
          if(/^D(19|31|36|37|38|39|41|44|45|49)-/.test(id))lab.details.push(part)
          else structural.set(id,locations.get(id))
        }
        group.visible=false
      }
    }catch(error){
      lab.dispose()
      throw Error('地貌资源加载失败，保留当前对局。'+(error?.message??error))
    }
    return lab
  }
  attach(storm){
    this.root.name='environment.lab.pieces'
    finishTerrainPiece(this.root,storm.uniforms,storm.props.uniforms)
    this.root.traverse(node=>{if(optional.has(node.name))this.details.push(node)})
    this.ambient=new AmbientLayer(this.root,storm.props.wind)
    finishTerrainPiece(this.annex,storm.uniforms,storm.props.uniforms)
    for(const kit of this.assemblies.values())kit.ambient=new AmbientLayer(kit.group,storm.props.wind)
    this.root.add(this.annex)
    storm.root.add(this.root)
  }
  configure(patch){
    if(patch.labDecor!==undefined)this.settings.labDecor=!!patch.labDecor
    if(['day','cloud','dusk'].includes(patch.labLight))this.settings.labLight=patch.labLight
    const key=patch.labAssembly
    if(key!==this.settings.labAssembly&&(key==='foundry'||this.assemblies.has(key))){
      this.activeMotion()?.reset()
      this.settings.labAssembly=key
    }
  }
  activeMotion(){
    return this.assemblies.get(this.settings.labAssembly)?.ambient??this.ambient
  }
  catalogLocations(){
    const kit=this.assemblies.get(this.settings.labAssembly)
    return kit?(this.settings.labDecor?kit.locations:kit.structural):this.locations
  }
  show(vegetation){
    for(const node of this.details)node.visible=this.settings.labDecor&&(!leaves.has(node.name)||vegetation)
    const {labAssembly,labDecor}=this.settings
    this.foundry.visible=labAssembly==='foundry'
    if(this.fittings)this.fittings.visible=this.foundry.visible&&labDecor
    for(const [key,{group}] of this.assemblies)group.visible=key===labAssembly
  }
  update(time){
    if(this.settings.labDecor)this.activeMotion().update(time)
    else this.activeMotion().reset()
  }
  dispose(){
    this.ambient?.dispose()
    this.annex.removeFromParent()
    for(const {group,ambient} of this.assemblies.values()){
      ambient?.dispose()
      group.userData.dispose()
    }
    this.assemblies.clear()
    this.annex.clear()
    this.assets?.dispose()
    releaseTerrainPieces(this.root)
    this.details.length=0
  }
}
