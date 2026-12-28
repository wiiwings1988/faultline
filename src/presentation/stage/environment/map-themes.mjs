import * as T from 'three'
import {hasRelief,stormRegion,mapLayout,mapSize,coastalWalkable} from '../../../domain/shared.ts'
import {createWindUniforms,updateWindUniforms} from './weather/wind-shader.mjs'
import {groundSnow} from './terrain/snowpack.ts'
import {permanentBed} from './terrain/snow-bed.mjs'
import {loadTerrainPiece,finishTerrainPiece,releaseTerrainPieces} from './terrain-lab.mjs'
import {ThemeMaterials} from './theme-materials.mjs'
import {AtlasAssets} from './atlas-assets.mjs'
import {AmbientLayer} from './decoration-motion.mjs'
import {resolveSource} from './source-layout.mjs'
import {SourceDecor} from './source-decor.mjs'
import {getWarcraftScenery} from './warcraft-scenery.mjs'
import {warcraftLand} from './warcraft-land.mjs'
import {surfaceIds} from './atlas-materials.mjs'
import {warcraftDoodads} from './warcraft-doodads.mjs'
import {sourceRelief} from './source-relief.mjs'
import {placementIds,populateAtlas} from './atlas-placement.mjs'
import {fitLandmarks,separation} from './prop-seats.mjs'
import {factorySkirts} from './factory-skirt.mjs'
import {mountStormFoundry} from './industrial/storm-foundry.mjs'
import {createStationLights} from './industrial/station-lights.mjs'
import {propContact} from './prop-contact.mjs'
import {isAtlasStyle} from './atlas-biomes.mjs'
import {beddingFor} from './storm/natural-strata.mjs'
import {fitOutcrop,wrapShore,frontLedge,seatLedge} from './rooted-cliff.mjs'
import {seeded} from './terrain/surface.ts'
import {safeCloneEnvMaterial} from './tsl-material.mjs'

// Landmark positions are selected once from public map geometry. Never place
// a solid at a pointer, a camera position, or an actor's last known position.
async function sites({map,layout,size,region},yieldFrame,shouldYield){
  if(!region)return layout.rocks.filter(r=>r.r>=44).map(({x,y,r})=>({
    x,z:y,h:r*.21,r:Math.min(100,r),relief:false,
  }))
  const candidates=[],sites=[],{width,height}=size
  // The south quay is long but very narrow. A circular search would skip
  // this face entirely. Fit the existing shelf, from the tide to the lip.
  if(map==='storm'){
    const x=1310,z=6780
    let blocked=true
    for(let dx=-110;dx<=110;dx+=5)for(let dz=-30;dz<=30;dz+=5){
      if(region.walkable({x:x+dx,y:z+dz}))blocked=false
    }
    if(blocked)sites.push({x,z,r:108,h:region.fieldAt(x,z).water,relief:true,quay:true})
  }
  const resources=[...layout.ores,...region.vents]
  const step=Math.max(32,Math.ceil(Math.max(width,height)/256))
  const sample=(x,z)=>region.fieldAt(x,z)
  for(let z=56;z<height-48;z+=step)for(let x=56;x<width-48;x+=step){
    if(yieldFrame&&x===56&&shouldYield?.())await yieldFrame()
    if(region.walkable({x,y:z}))continue
    const p=sample(x,z)
    if(p.walk||p.flooded||p.bed<=p.water+6)continue
    // Prefer a dry rim next to an approach rather than inaccessible ridgelines.
    if(![[0,144],[0,-144],[144,0],[-144,0]].some(([dx,dz])=>region.walkable({x:x+dx,y:z+dz})))continue
    if(resources.some(q=>(x-q.x)**2+(z-q.y)**2<132**2))continue
    const near=layout.homes.some(q=>(x-q.x)**2+(z-q.y)**2<490**2)
    let r=0
    for(const radius of [36,52,68,84,100]){
      if(x<radius||z<radius||x>width-radius||z>height-radius)break
      let fits=true
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8
        const q=sample(x+radius*Math.cos(a),z+radius*Math.sin(a))
        if(q.walk||q.flooded||q.bed<=q.water+1){fits=false;break}
      }
      if(!fits)break
      r=radius
    }
    if(r>=36)candidates.push({x,z,r,h:p.bed,relief:true,rank:r+(near?160:0)+11*Math.sin(x*.76+z*.13)})
  }
  candidates.sort((a,b)=>b.rank-a.rank)
  for(const p of candidates){
    if(sites.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<(q.quay?240:425)**2))continue
    // Check the interior too: a narrow ramp can split a broad rock.
    let fits=true
    for(let i=-p.r;i<=p.r&&fits;i+=8)for(let j=-p.r;j<=p.r;j+=8){
      if(i*i+j*j<=p.r*p.r&&region.walkable({x:p.x+i,y:p.z+j})){fits=false;break}
    }
    if(!fits)continue
    sites.push(p)
    if(sites.length>=96)break
  }
  return sites
}

function copyNodes(source,names){
  const group=new T.Group()
  for(const name of names){
    const original=source.getObjectByName(name)
    const copy=original.clone()
    // Three's Mesh.copy does not preserve the custom shadow pass.
    copy.customDepthMaterial=original.customDepthMaterial
    group.add(copy)
  }
  return group
}

async function fitTrees(layer,source,anchors,wings,region,yieldFrame,shouldYield){
  const names=source.children.map(n=>n.name)
  if(anchors.some(p=>p.quay)){
    const shore=copyNodes(source,names)
    shore.name='theme.rooted-cliff'
    for(const node of wings.children)shore.add(node.clone())
    for(const node of shore.children)if(!node.name.startsWith('D52_'))node.geometry=node.geometry.clone()
    layer.add(shore)
    await wrapShore(shore,region,anchors.find(p=>p.quay),yieldFrame,shouldYield)
  }
  // Break up identical silhouettes along a single ridge. Distant sites can
  // share one model, with individually fitted faces reserved for steep lips.
  const used=anchors.filter(p=>p.quay),isolated=[]
  let ledges=0
  for(const p of anchors){
    if(p.quay||used.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<590**2))continue
    const ledge=ledges<6&&frontLedge(p,region)
    used.push(p)
    if(!ledge){isolated.push(p);continue}
    const group=copyNodes(source,names)
    group.name='theme.rooted-cliff'
    for(const node of wings.children)group.add(node.clone())
    layer.add(group)
    await seatLedge(group,p,ledge,region,yieldFrame,shouldYield)
    ledges++
  }
  await fitOutcrop(source,yieldFrame,shouldYield)
  for(const {x,z,r,h,relief} of isolated){
    const group=copyNodes(source,names)
    for(const n of group.children)if(n.name.startsWith('D52_'))n.position.set(-14,0,-12)
    group.name='theme.rooted-cliff'
    group.scale.setScalar(r/87)
    if(Math.sin(x*.091+z*.034)<0)group.scale.x*=-1
    group.position.set(x,h-(relief?9:3),z)
    group.rotation.y=.31*Math.sin(x*.026-z*.009)
    layer.add(group)
  }
}

// Only the ground-level sprigs of the original fern clumps belong on clear
// soil. Keep the high ledge leaves with the rock that supports them.
function fernPatches(layer,source,{map,region,layout,size},liveCreep=null){
  const fern=source.getObjectByName('D1_Ferns'),geo=fern.geometry
  const position=geo.attributes.position,idx=geo.index,indices=[]
  const at=i=>idx?idx.getX(i):i
  for(let i=0;i<(idx?.count??position.count);i+=3){
    const a=at(i),b=at(i+1),c=at(i+2)
    if(Math.max(position.getY(a),position.getY(b),position.getY(c))<22)indices.push(a,b,c)
  }
  if(!indices.length)return
  const g=geo.clone()
  g.setIndex(indices)
  const rand=seeded(9521),seeds=[]
  const {width,height}=size
  const keep=[...layout.bays,...layout.homes,...layout.ores,...(region?.vents??[])]
  // Sparse banks, with an open approach to each building and mineral line.
  for(let j=0;j<Math.min(1500,width*height/40500);j++){
    const x=80+rand()*(width-160),z=72+rand()*(height-144)
    if(keep.some(p=>(p.x-x)**2+(p.y-z)**2<104**2))continue
    if(region){
      const s=region.fieldAt(x,z)
      if(s.ramp||!region.walkable({x,y:z},44))continue
      if(Math.abs(region.heightAt(x+38,z)-s.bed)>1||Math.abs(region.heightAt(x-38,z)-s.bed)>1)continue
    }
    if(map==='coastal'&&!coastalWalkable({x,y:z},48))continue
    const h=region?.heightAt(x,z)??0
    seeds.push({x,z,h,a:rand()*Math.PI*2,s:.45+rand()*.54})
  }
  if(!seeds.length){g.dispose();return}
  let fernMat=fern.material
  if(liveCreep&&fernMat?.isNodeMaterial){
    fernMat=safeCloneEnvMaterial(fernMat)
    liveCreep.coverGroundMask(fernMat)
  }
  const inst=new T.InstancedMesh(g,fernMat,seeds.length)
  inst.castShadow=false
  inst.receiveShadow=true
  inst.name='theme.ferns'
  const dummy=new T.Object3D()
  for(let i=0;i<seeds.length;i++){
    const {x,z,h,a,s}=seeds[i]
    dummy.position.set(x,h-.34,z)
    dummy.rotation.set(0,a,0)
    dummy.scale.set(s,s*.83,s)
    dummy.updateMatrix()
    inst.setMatrixAt(i,dummy.matrix)
  }
  inst.instanceMatrix.needsUpdate=true
  inst.computeBoundingSphere()
  layer.add(inst)
}

// Mount the shaft as an enclosed service box on a blocked outcrop. Its
// rim stands above the old terrain, keeping the recess off the walking plane.
function fitStructures(layer,source,anchors){
  const skirt=factorySkirts(source)
  const hardware=['Foundry','Fittings'],well=['Shaft','Jib']
  for(const [i,spot] of anchors.entries()){
    const {x,z,r,h,relief,quay}=spot
    const room=relief?r:separation(spot,anchors)
    if(room<18)continue
    const shaft=i%3===1||r<56
    const group=copyNodes(source,shaft?well:hardware)
    group.name=shaft?'theme.service-shaft':'theme.foundry'
    for(const n of group.children){
      if(shaft)n.position.set(0,0,0)
      else n.position.set(115,0,21)
    }
    skirt(group,shaft)
    const s=room/(shaft?63:91)
    const top=relief?h:Math.min(h*.55,10)
    group.scale.set(s,shaft?s*.76:s,s)
    group.rotation.y=-.637
    group.position.set(x,top+(shaft?50*group.scale.y:3*s),z)
    if(!quay)group.userData.seat={x,z,radius:room*.96,host:r,top}
    if(quay){
      group.scale.set(1.95,2.08,.54)
      group.rotation.y=0
      group.position.y=h+40
    }
    layer.add(group)
  }
}

function releasePlacement(root){
  // Geometry customized to a particular cliff and the private surfaces
  // of a ruin have shorter lives than the shared atlas bank.
  root.removeFromParent()
  for(const node of root.children)node.userData.dispose?.()
  root.clear()
}

export class MapThemes {
  layers=new Map()
  style=null
  constructor(environment){
    const {surface,map,coastal,wind,liveCreep}=environment
    this.surface=surface
    this.wind=wind
    this.liveCreep=liveCreep??null
    this.plantCover={
      isCoveredAt:(x,z,r)=>liveCreep?.isCoveredAt(x,z,r)||environment.blight?.isCoveredAt(x,z),
      coverGroundMask:mat=>{
        liveCreep?.coverGroundMask(mat)
        environment.blight?.skin.coverGroundMask(mat)
      }
    }
    this.ground=new ThemeMaterials(surface)
    // Store only references to the original lattice, never the current
    // seat-adjusted clone of an outgoing layer.
    this.terraces=surface.ground?.root.children.filter(n=>n.name==='storm.terrace')
      .map(mesh=>({mesh,geometry:mesh.geometry}))
    const region=hasRelief(map)?stormRegion(map):null
    this.context={map,layout:mapLayout(map),size:mapSize(map),region}
    this.windUniforms=createWindUniforms()
    this.uniforms=surface.uniforms??{
      ...surface.materials.uniforms,noiseMap:environment.sharedCoastalMaps.uniforms.noiseMap,
      coastalSnow:{value:0},stormTracks:{value:surface.snowTexture},
      stormSnowArea:{value:new T.Vector4(0,0,this.context.size.width,this.context.size.height)}
    }
  }
  async prepare(style,loader,art,yieldFrame,shouldYield){
    // A manual palette and the original map may share a biome but never
    // a placement layer. Keep the two choices independently restorable.
    const key=art?'original':style
    if(this.layers.has(key))return
    const root=new T.Group()
    root.name='environment.theme.'+key
    root.visible=false
    if(isAtlasStyle(style)){
      this.atlas??=new AtlasAssets(loader,this.uniforms,this.windUniforms)
      const layout=art?resolveSource(art,this.context.region):null
      const ids=layout?[...new Set(layout.anchors.map(p=>p.id))]:placementIds(style)
      await this.atlas.prepare(ids,yieldFrame)
      if(yieldFrame)await yieldFrame()
      if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
      if(this.layers.has(key))return
      let decor,contact,ambient,sceneryProps
      try{
        if(layout){
          const relief=sourceRelief(layout,this.context.region)
          const scene=layout.warcraft&&getWarcraftScenery(this.context.region)
          if(scene){
            layout.native=await warcraftLand(scene,style,surfaceIds,this.atlas.textures,loader)
            sceneryProps=await warcraftDoodads(scene,this.context.region,loader,relief)
            if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
            if(this.layers.has(key)){layout.native?.dispose();sceneryProps?.dispose();return}
            if(sceneryProps)root.add(sceneryProps.root)
          }
          decor=new SourceDecor(root,this.atlas,{...this.context.region,heightAt:relief.heightAt},layout,this.wind)
          if(yieldFrame)await yieldFrame()
          contact=await propContact(this.atlas,this.context.size,root,decor,yieldFrame,shouldYield,sceneryProps?.groups)
          if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
          layout.stats.props+=sceneryProps?.count??0
          this.layers.set(key,{root,layout,decor,sceneryProps,relief,contact,snowBed:permanentBed(style,layout,this.context.region)})
        }else{
          this.anchors??=await sites(this.context,yieldFrame,shouldYield)
          if(yieldFrame)await yieldFrame()
          if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
          if(this.layers.has(key))return
          await populateAtlas(root,this.atlas,style,this.context,this.anchors,yieldFrame,shouldYield)
          if(yieldFrame)await yieldFrame()
          const fit=fitLandmarks(root,this.surface,this.context.region)
          if(yieldFrame)await yieldFrame()
          contact=await propContact(this.atlas,this.context.size,root,null,yieldFrame,shouldYield)
          if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
          ambient=new AmbientLayer(root,this.wind)
          // Freeze static atlas prop subtrees so scene.updateMatrixWorld() skips thousands of
          // stationary rock/tree/ruin child nodes every frame while keeping ambient joints live.
          const animatedProps=new Set(ambient.list.map(p=>p.object))
          root.updateMatrixWorld(true)
          for(const child of root.children){
            if(animatedProps.has(child)||child===ambient.particles?.mesh)continue
            child.matrixAutoUpdate=false
            child.matrixWorldAutoUpdate=false
          }
          this.layers.set(key,{root,...fit,contact,ambient,snowBed:permanentBed(style,null,this.context.region)})
        }
      }catch(error){
        layout?.native?.dispose()
        sceneryProps?.dispose()
        ambient?.dispose()
        contact?.map.dispose()
        decor?.dispose()
        releasePlacement(root)
        throw error
      }
      this.surface.root.add(root)
      return
    }
    const source=await loadTerrainPiece(loader,style)
    let foundry,stations
    try{
      if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
      if(this.layers.has(key)){releaseTerrainPieces(source);return}
      this.anchors??=await sites(this.context,yieldFrame,shouldYield)
      if(yieldFrame)await yieldFrame()
      if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
      if(this.layers.has(key)){releaseTerrainPieces(source);return}
      finishTerrainPiece(source,this.uniforms,this.windUniforms)
      if(yieldFrame)await yieldFrame()
      if(style==='tree'){
        const wings=this.anchors.some(p=>p.quay||frontLedge(p,this.context.region))?await loadTerrainPiece(loader,'wings'):null
        if(wings){
          root.add(wings)
          if(this.disposed)throw Error('地图已切换，请重新选择风貌。')
          finishTerrainPiece(wings,this.uniforms,this.windUniforms)
        }
        await fitTrees(root,source,this.anchors,wings,this.context.region,yieldFrame,shouldYield)
        // Only fitted copies enter the scene. Retain the template for disposal.
        if(wings)source.add(wings)
        fernPatches(root,source,this.context,this.plantCover)
      }else{
        // Only freestanding industrial props on surveyed obstructions.
        // Road, apron and channel meshes belong to TerrainLab alone.
        fitStructures(root,source,this.anchors)
      }
      const fit=style==='road'?fitLandmarks(root,this.surface,this.context.region):null
      if(style==='road'&&this.context.map==='storm'){
        if(yieldFrame)await yieldFrame()
        const lights=this.surface.siteLights
        foundry=mountStormFoundry(root,this.context.region,this.uniforms,this.wind,this.surface.ground,lights)
        stations=createStationLights(root,this.uniforms,lights.station)
      }
      this.layers.set(style,{source,root,...fit,foundry,stations,ambient:style==='road'?new AmbientLayer(root,this.wind):null})
      this.surface.root.add(root)
    }catch(error){
      stations?.dispose()
      foundry?.dispose()
      root.add(source)
      releaseTerrainPieces(root)
      throw error
    }
  }
  // Compile detached representatives against the current scene so culling,
  // camera position and the old style stay intact while the GPU is busy.
  async warm(style,original,compile,uploadTexture,yieldFrame,bounds,shouldYield){
    const layer=this.layers.get(original?'original':style)
    if(!layer||this.active===layer)return
    if(bounds)await layer.decor?.rims.prepare(bounds,yieldFrame,shouldYield)
    if(layer.warmed)return
    await yieldFrame()
    if(layer.foundry){
      const fit=layer.relief.prepare(this.terraces)
      await yieldFrame()
      layer.foundry.prepareSeat(fit??layer.relief)
      await yieldFrame()
    }
    const target=this.ground.prepare(style,this.atlas?.textures,layer.foundry?.ground)
    if(isAtlasStyle(style)){
      if(!this.ground.atlas.active){
        for(const texture of Object.values(this.atlas.textures)){
          uploadTexture(texture)
          await yieldFrame()
        }
      }
      if(layer.contact?.map)uploadTexture(layer.contact.map)
    }
    await yieldFrame()
    const group=new T.Group(),seen=new Set()
    const add=(node,material=node?.material)=>{
      if(!node?.isMesh||node.isSkinnedMesh||node.isInstancedMesh||!material)return
      // Quantized GLBs and fitted versions can share a material but require
      // different GPU vertex layouts. Warm each layout once in a single batch.
      const layout=Object.entries(node.geometry.attributes).map(([key,a])=>
        key+':'+a.array.constructor.name+'/'+a.itemSize+(a.normalized?'N':'')).join(',')
      const ids=Array.isArray(material)?material.map(m=>m.id).join(','):material.id
      const signature=ids+'|'+layout+'|'+node.receiveShadow
      if(seen.has(signature))return
      seen.add(signature)
      const mesh=new T.Mesh(node.geometry,material)
      mesh.frustumCulled=false
      mesh.receiveShadow=node.receiveShadow
      mesh.castShadow=node.castShadow
      group.add(mesh)
    }
    let decor
    try{
      const surface=this.surface
      if(!isAtlasStyle(style)||!this.ground.atlas.active){
        add(this.ground.meshes[0],target.soil)
        if(layer.foundry?.riverMaterial){
          add(surface.ground.root.getObjectByName('storm.river'),layer.foundry.riverMaterial)
        }
        if(target.rock){
          if(surface.props){
            for(const tile of surface.props.blocks.values()){
              const rock=tile.rocks.children.find(node=>node.isMesh)
              if(rock){add(rock,target.rock);break}
            }
          }else add(surface.cliffs??surface.shelf,target.rock)
        }
        if(target.liquid){
          const liquid=surface.ground?.root.getObjectByProperty('material',this.ground.atlas.base.liquid)
          add(liquid??surface.ocean??surface.water,target.liquid)
        }
      }
      decor=layer.decor?.buildPrewarmGroup()
      const placements=decor??layer.root
      placements.traverse(node=>add(node))
      if(group.children.length)await compile(group)
      await yieldFrame()
      layer.warmed=true
    }finally{
      // The real meshes own the shared geometries and materials.
      group.clear()
      decor?.clear()
    }
  }
  async stageWindow(style,original,aftermath,bounds,yieldFrame,shouldYield=()=>false){
    const props=this.surface.props
    const layer=this.layers.get(original?'original':style)
    if(!props||!bounds()||(layer===this.active&&props.blocks.size))return
    if(shouldYield())await yieldFrame()
    const fit=layer?.relief?.prepare?.(this.terraces)
    const {map,region}=this.context
    let arrangement
    try{
      if(fit)await fit.prepareGeometry(yieldFrame,shouldYield)
      if(shouldYield())await yieldFrame()
      if(aftermath?.ready)arrangement=await aftermath.prepareLayout(map,style,layer,
        fit??layer?.relief,region.heightAt,yieldFrame,shouldYield)
      const target=this.ground.prepare(style,this.atlas?.textures,layer?.foundry?.ground)
      const industrial=map==='storm'&&style==='road'
      const incoming={
        industrial,industrialFloor:industrial?(fit?.heightAt??region.heightAt):undefined,
        sourceCover:layer?.decor?.cover,seats:layer?.seats,
        footprints:arrangement?.footprints,
        bedding:original||layer?.layout?null:beddingFor(style),
        rock:target.rock??this.surface.ground.rockMaterial,
      }
      const window=await props.prepareWindow(incoming,bounds,yieldFrame,shouldYield)
      return {window,fit,arrangement}
    }catch(error){
      fit?.disposePending()
      arrangement?.dispose()
      throw error
    }
  }
  set(style,original=false,prepared){
    const layer=this.layers.get(original?'original':style)
    const props=this.surface.props,previousRock=props?.rock
    let target
    if(this.active!==layer){
      this.active?.foundry?.leave()
      try{
        target=this.ground.set(style,this.atlas?.textures,layer?.layout,layer?.foundry?.ground)
        this.active?.relief?.restore()
        layer?.relief?.apply(this.surface.ground,prepared?.fit)
        layer?.foundry?.seat(layer.relief)
      }catch(error){
        layer?.relief?.restore()
        this.ground.set(this.style,this.atlas?.textures,this.active?.layout,this.active?.foundry?.ground)
        this.active?.relief?.apply(this.surface.ground)
        this.active?.foundry?.seat(this.active.relief)
        throw error
      }
    }else target=this.ground.set(style,this.atlas?.textures,layer?.layout,layer?.foundry?.ground)
    if(props){
      props.setSourceCover(layer?.decor?.cover,layer?.seats)
      // bind() updates existing meshes. New and detached sectors must use
      // the same surface as those meshes, including after an atlas switch.
      props.rock=target.rock??this.surface.ground.rockMaterial
      if(previousRock!==props.rock)props.clearPrepared?.()
      if(this.context.map==='storm')props.setIndustrial(style==='road',layer?.relief?.heightAt)
      props.setBiome?.(original||layer?.layout?null:style,props.rock)
    }
    this.style=style
    this.active=layer
    this.ground.atlas?.contact(layer?.contact,this.allowPlants)
    for(const other of this.layers.values()){
      if(other.root.visible&&other!==layer){
        other.ambient?.reset()
        other.decor?.reset()
      }
      other.root.visible=other===layer
    }
    this.showRockDetails(this.surface.props?.factor)
    if(this.surface.scree)this.surface.scree.visible=style!=='road'
    if(this.surface.meshes)for(const n of this.surface.meshes){
      if(n.name==='environment.basalt.gravel')n.visible=style!=='road'
    }
  }
  // Only index models actually placed on the current map. Keep distant
  // instances discoverable when they are outside the camera's detail range.
  catalogLocations(){
    const layer=this.active
    if(!layer)return
    if(layer.decor)return layer.decor.locations(this.allowPlants)
    if(layer.locations&&layer.plants===this.allowPlants)return layer.locations
    const result=new Map()
    for(const node of layer.root.children){
      const tree=node.name==='theme.rooted-cliff'
      const {id,ids,plant,height}=node.userData
      if((plant||tree)&&!this.allowPlants)continue
      if(!tree&&!id)continue
      const {x,y,z}=node.position
      const lift=y+(height?height*.45:tree?77*node.scale.y:0)
      const point={x,y:z-lift/Math.tan(.70),depth:Math.max(325,(height??0)*2.15)}
      for(const key of ids??[tree?'D52-02':id]){
        if(!result.has(key))result.set(key,[])
        result.get(key).push(point)
      }
    }
    layer.plants=this.allowPlants
    layer.locations=result
    return result
  }
  landmark(center){
    if(!this.style||(this.style==='tree'&&!this.allowPlants))return
    if(this.active.foundry)return this.active.foundry.focus
    if(this.active.decor)return this.active.decor.landmark(center,this.allowPlants)
    const root=this.active.root
    const candidates=root.children.filter(node=>isAtlasStyle(this.style)?node.userData.landmark:this.style==='tree'
      ?node.name==='theme.rooted-cliff'
      :node.name==='theme.foundry'||node.name==='theme.service-shaft')
    const featured=candidates.some(node=>node.userData.feature&&(!node.userData.plant||this.allowPlants))
    let score=Infinity,focus
    for(const node of candidates){
      if(featured&&!node.userData.feature)continue
      if(node.userData.plant&&!this.allowPlants)continue
      const {x,y,z}=node.position
      const span=node.userData.height
      const lift=span?y+span*.45:this.style==='tree'?y+77*node.scale.y:y+(node.name==='theme.foundry'?21*node.scale.y:0)
      const rank=Math.hypot(x-center.x,z-center.y)-(node.userData.landmarkScale??Math.abs(node.scale.x))*245
      if(rank<score){
        score=rank
        focus={x,y:z-lift/Math.tan(.70),depth:this.style==='tree'?(span?span*2.13:368*node.scale.y):450}
      }
    }
    return focus
  }
  showPlants(visible){
    this.allowPlants=visible
    this.ground.atlas?.contact(this.active?.contact,visible)
    const root=this.layers.get('tree')?.root
    if(root)root.visible=this.style==='tree'&&visible
  }
  showRockDetails(factor){
    if(!this.surface.props)return
    for(const tile of this.surface.props.blocks.values()){
      if(tile.fine)tile.fine.visible=this.style!=='road'&&factor>.32
      for(const mesh of tile.rocks.children){
        const g=mesh.geometry
        if(g.userData.seatedCount!==undefined)g.setDrawRange(0,this.style==='tree'?g.userData.seatedCount:Infinity)
      }
    }
  }
  update(time,settings,camera,profile,poses){
    if(!this.style)return
    if(!this.surface.uniforms)this.uniforms.coastalSnow.value=T.MathUtils.smoothstep(groundSnow(settings),0,.58)
    updateWindUniforms(this.windUniforms,this.wind,time)
    if(this.active.decor){
      this.active.sceneryProps?.update(time,this.allowPlants,camera,poses,this.wind)
      this.active.decor.update(time,camera,this.allowPlants,this.plantCover)
      return
    }
    const {x,y,w,h}=camera.bounds()
    const {root:active,ambient}=this.active
    const creep=this.plantCover
    for(const node of active.children){
      const p=node.position
      const withinDetail=!node.userData.id||node.userData.landmark||camera.factor>.45
      const buried=!!(creep&&/^D0[67]-/.test(node.userData.id||'')&&creep.isCoveredAt(p.x,p.z,6))
      node.visible=withinDetail&&(!node.userData.plant||this.allowPlants)&&!buried&&
        p.x>=x-220&&p.x<=x+w+220&&p.z>=y-185&&p.z<=y+h+440
    }
    this.active.foundry?.update(time,camera,profile)
    this.active.stations?.update(time,camera,profile)
    ambient?.update(time)
    if(ambient&&profile?.tier!=='low'){
      ambient.lightRain(this.surface.siteLights?.station,camera,settings.weatherBlend?.rain??0)
    }
    this.showRockDetails(camera.factor)
  }
  dispose(){
    this.disposed=true
    this.set(null)
    this.ground.dispose()
    for(const {root,source,ambient,decor,contact,foundry,stations,layout,sceneryProps} of this.layers.values()){
      layout?.native?.dispose()
      sceneryProps?.dispose()
      stations?.dispose()
      contact?.map.dispose()
      decor?.dispose()
      ambient?.dispose()
      foundry?.dispose()
      if(source){root.add(source);releaseTerrainPieces(root)}
      else releasePlacement(root)
    }
    this.atlas?.dispose()
    this.layers.clear()
  }
}
