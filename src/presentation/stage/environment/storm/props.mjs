import * as T from 'three'
import {isOwnedByViewer,labRoadCoordinates,terrainLab} from '../../../../domain/shared.ts'
import {smooth} from '../terrain/surface.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {createWindUniforms,updateWindUniforms} from '../weather/wind-shader.mjs'
import {addBanners} from './props-banner.mjs'
import {addGrass,bladeMaterials} from './props-grass.mjs'
import {rockLayers} from './props-rocks.mjs'
import {beddingFor} from './natural-strata.mjs'

const blockSize=1024
const baseKinds=new Set(['hq','sc2_command_center','sc2_orbital_command','sc2_planetary_fortress',
  'sc2_hatchery','sc2_lair','sc2_hive','sc2_nexus'])

// Keep the approach to each base and the spaces between the crystals clear.
// Objects near a block boundary still read the same continuous world surface.
function siteSampler({x,z,width:spanX,height:spanZ,region,industrial},{width,height}){
  const {layout,vents}=region
  const sites=[]
  for(const [points,radius] of [[layout.starts,170],[layout.bays,116],[layout.ores,45],[vents,54]]){
    for(const p of points){
      const reach=radius+(industrial?178:84)
      if(p.x<x-reach||p.x>x+spanX+reach||p.y<z-reach||p.y>z+spanZ+reach)continue
      sites.push({x:p.x,z:p.y,r2:radius*radius})
    }
  }
  return (X,Z)=>{
    if(X<12||X>width-12||Z<12||Z>height-12)return null
    if(layout.id==='lab'){
      if(labRoadCoordinates(X,Z).inset>-8)return null
      const {x,y,scale}=terrainLab.tree,u=(X-x)/scale,v=(Z-y)/scale
      if(u>-146&&u<210&&v>-53&&v<62)return null
    }
    for(const p of sites)if((X-p.x)**2+(Z-p.z)**2<p.r2)return null
    return region.fieldAt(X,Z)
  }
}

// Move a marker only when the surveyed bank would submerge its foot, put it
// on a ramp, or leave the guy wires spanning a cliff. Stay on a local ledge.
function dryFooting(p,{fieldAt,heightAt,vents},{width,height}){
  for(let r=0;r<=144;r+=12){
    const count=r===0?1:16
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count
      const x=p.x+r*Math.cos(a),y=p.y+r*Math.sin(a)
      if(x<12||y<12||x>width-12||y>height-12)continue
      if(vents.some(v=>(x-v.x)**2+(y-v.y)**2<54**2))continue
      const s=fieldAt(x,y)
      if(s.ramp||s.bed<s.water+11)continue
      const tilt=Math.max(Math.abs(heightAt(x-10,y-2)-s.bed),Math.abs(heightAt(x+10,y+2)-s.bed))
      if(tilt<5)return {x,y}
    }
  }
}

// Include the offset of cliffs projected towards the camera and the longest
// moving flag and shadow. Adjacent blocks are ready before the seam is visible.
function sectors(size,view){
  const {width,height}=size
  view??={x:0,y:0,w:width,h:height}
  const start=(v)=>Math.max(0,Math.floor((v-512)/blockSize)*blockSize)
  const end=(v,max)=>Math.min(max,Math.ceil((v+512)/blockSize)*blockSize)
  const left=start(view.x),right=end(view.x+view.w,width)
  const top=start(view.y),bottom=end(view.y+view.h,height)
  // Quantise only when viewing large portions of a map. Use projected
  // area, not the current block count, so panning never changes density.
  const area=Math.min(width,view.w+1024)*Math.min(height,view.h+1024)
  const budget=1/Math.pow(2,Math.max(0,Math.ceil(Math.log2(area/(24*blockSize*blockSize)))))
  return {left,right,top,bottom,budget}
}

/** Blocks use global seeds, so returning to an evicted sector restores the
 * same individual stones, blades and wind phase. The ground shader carries
 * full coverage even when the strategic view displays fewer instances. */
export class StormProps {
  root=new T.Group()
  vegetationRoot=new T.Group()
  blocks=new Map()
  prepared=new Map()
  industrial=false
  bedding=null
  counts={flags:0,reeds:0,leaves:0,outcrops:0,scree:0}
  constructor(root,{wind,coastal,ground,region,size}){
    this.wind=wind
    this.root.name='storm.landmarks'
    this.vegetationRoot.name='storm.vegetation'
    this.root.add(this.vegetationRoot)
    this.size=size
    this.region=region
    this.rock=ground.rockMaterial
    this.ground=ground
    const flags=region.flags.map(p=>dryFooting(p,region,size)).filter(Boolean)
    this.uniforms={
      ...createWindUniforms(),
      shoreArid:{value:0},grassWet:ground.uniforms.terrainWet,grassSnow:ground.uniforms.coastalSnow
    }
    this.mats={low:bladeMaterials(this.uniforms,false),high:bladeMaterials(this.uniforms,true)}
    this.flagRoot=new T.Group()
    this.vegetationRoot.add(this.flagRoot)
    if(flags.length)this.banners=addBanners(this.flagRoot,flags,coastal,this.uniforms,region.heightAt,region.layout)
    this.flags=flags
    this.counts.flags=flags.length
    root.add(this.root)
  }
  syncBanners(frame){
    this.banners?.syncBanners?.(frame)
    if((this.industrial||this.bedding)&&!this.disposed)this.prepareBase(frame)
  }
  // Use only the local player's snapshot. Prepare a single offscreen base,
  // one full-density block per idle slice, never adding it to the scene.
  prepareBase(frame){
    const view=this.lastView
    if(!view||this.budget!==1||!globalThis.requestIdleCallback)return
    const base=frame?.entities?.find(e=>isOwnedByViewer(e.team,frame)&&e.hp>0&&!e.flying&&baseKinds.has(e.kind)&&
      (e.x<view.x||e.y<view.y||e.x>view.x+view.w||e.y>view.y+view.h))
    if(!base){
      this.clearPrepared()
      return
    }
    const {w,h}=view
    const {left,right,top,bottom}=sectors(this.size,{x:base.x-w/2,y:base.y-h/2,w,h})
    if((right-left)*(bottom-top)>16*blockSize*blockSize){
      this.clearPrepared()
      return
    }
    const target=[left,right,top,bottom].join()
    if(target!==this.target){
      this.clearPrepared()
      this.target=target
    }
    if(this.idle!=null)return
    for(let z=top;z<bottom;z+=blockSize)for(let x=left;x<right;x+=blockSize){
      const key=x+','+z
      if(this.blocks.has(key)||this.prepared.has(key))continue
      this.idle=globalThis.requestIdleCallback(deadline=>{
        this.idle=null
        if(deadline.timeRemaining()<3||this.blocks.has(key))return
        this.prepared.set(key,this.buildBlock(x,z,1))
      })
      return
    }
  }
  clearPrepared(){
    if(this.idle!=null)globalThis.cancelIdleCallback(this.idle)
    this.idle=null
    this.target=null
    for(const [key,part] of this.prepared)this.drop(key,part,this.prepared)
  }
  drop(key,part,store=this.blocks){
    for(const group of [part.rocks,part.plants]){
      group.removeFromParent()
      group.traverse(node=>node.geometry?.dispose())
    }
    store.delete(key)
  }
  setSourceCover(cover,seats){
    if(cover===this.sourceCover&&seats===this.seats)return
    this.sourceCover=cover
    this.seats=seats
    this.flagRoot.visible=!this.industrial&&this.flags.length>0&&!(cover&&this.region.crosscraft?.source==='warcraft')
    this.clearWindow()
  }
  setBiome(style,material=this.rock){
    // Authored cells, built structures and the industrial survey each
    // own their geometry. Only a manual natural palette reshapes basalt.
    const bedding=this.industrial||this.sourceCover?null:beddingFor(style)
    this.rock=material
    if(this.bedding!==bedding){
      this.bedding=bedding
      this.clearWindow()
    }else{
      // Detached blocks aren't visited by the terrain material swap.
      for(const blocks of [this.blocks,this.prepared]){
        for(const part of blocks.values())for(const mesh of part.rocks.children)mesh.material=material
      }
    }
  }
  setAftermath(footprints){
    this.footprints=footprints
    this.clearWindow()
  }
  setIndustrial(active,heightAt){
    const enabled=this.region.layout.id==='storm'&&!!active
    const floor=enabled?(heightAt??this.region.heightAt):undefined
    if(this.industrial===enabled&&this.industrialFloor===floor)return
    this.industrial=enabled
    this.flagRoot.visible=!enabled&&this.flags.length>0
    this.industrialFloor=floor
    this.clearWindow()
  }
  clearWindow(){
    this.clearPrepared()
    this.lastView=null
    for(const [key,part] of this.blocks)this.drop(key,part)
    this.window=null
  }
  // Generate a complete incoming window without touching the current scene,
  // its banner/plant visibility or its offscreen base cache. A moving camera
  // gets one catch-up pass; populate still covers any later movement.
  async prepareWindow(config,bounds,yieldFrame,shouldYield){
    const blocks=new Map()
    const dispose=()=>{
      for(const [key,part] of blocks)this.drop(key,part,blocks)
    }
    let budget
    try{
      for(let pass=0;pass<2;pass++){
        const view=bounds()
        if(!view)break
        const area=sectors(this.size,view)
        const {left,right,top,bottom}=area
        const next=this.region.layout.id==='storm'&&!config.industrial?1:area.budget
        for(const [key,part] of blocks){
          if(next!==budget||part.x<left||part.x>=right||part.z<top||part.z>=bottom)this.drop(key,part,blocks)
        }
        budget=next
        for(let z=top;z<bottom;z+=blockSize)for(let x=left;x<right;x+=blockSize){
          const key=x+','+z
          if(blocks.has(key))continue
          if(shouldYield())await yieldFrame()
          if(!config.industrial){
            blocks.set(key,this.buildBlock(x,z,budget,config))
            continue
          }
          // The largest ironstone sector alone can exceed a frame.
          // Pause between complete strata, without reseeding the layout.
          const job=this.blockLayers(x,z,budget,config)
          try{
            let part=job.next()
            while(!part.done){
              if(shouldYield())await yieldFrame()
              part=job.next()
            }
            blocks.set(key,part.value)
          }finally{job.return()}
        }
      }
      if(shouldYield())await yieldFrame()
      return {blocks,budget,dispose}
    }catch(error){
      dispose()
      throw error
    }
  }
  installWindow({blocks,budget}){
    if(!blocks.size)return
    this.clearWindow()
    this.budget=budget
    for(const [key,part] of blocks){
      this.root.add(part.rocks)
      this.vegetationRoot.add(part.plants)
      this.blocks.set(key,part)
    }
    blocks.clear()
  }
  buildBlock(x,z,budget,config=this){
    const job=this.blockLayers(x,z,budget,config)
    let result=job.next()
    while(!result.done)result=job.next()
    return result.value
  }
  *blockLayers(x,z,budget,config){
    const seed=Math.imul(x/blockSize+1,0x45d9f3b)^Math.imul(z/blockSize+1,0x27d4eb2d)^0x316917
    const width=Math.min(blockSize,this.size.width-x),height=Math.min(blockSize,this.size.height-z)
    const {industrial,industrialFloor,sourceCover:cover,footprints,rock}=config
    const tile={x,z,width,height,seed,budget,region:this.region,industrial,industrialFloor}
    if(!cover&&!industrial)tile.bedding=config.bedding
    const reach=industrial?178:65
    tile.footprints=footprints?.filter(p=>{
      const edge=industrial?reach+Math.hypot(p.rx,p.rz):80
      return p.x+edge>x&&p.x-edge<x+width&&p.z+edge>z&&p.z-edge<z+height
    })
    const sampleSite=siteSampler(tile,this.size)
    // Exclude the complete footprint and the possible overhang of a
    // neighbouring generated boulder, not only the boulder's centre.
    const seats=config.seats?.filter(p=>p.x+p.radius+reach>x&&p.x-p.radius-reach<x+width&&
      p.z+p.radius+reach>z&&p.z-p.radius-reach<z+height)
    // Industrial strata sample the entire ledge, including its ends and
    // toe. Retain the larger centre-only margin for the old boulder field.
    const pad=industrial?5:48
    const sample=!seats?.length?sampleSite:(X,Z)=>{
      if(seats.some(p=>(X-p.x)**2+(Z-p.z)**2<(p.radius+pad)**2))return null
      return sampleSite(X,Z)
    }
    const rocks=new T.Group(),plants=new T.Group()
    const warcraft=this.ground.warcraftSurvey
    if(warcraft){tile.warcraft=warcraft;tile.cliffSite=sample}
    const rockSite=cover?(x,z)=>!warcraft?.sample(x,z)&&cover(x,z)===2?sample(x,z):null:sample
    const grassSite=cover?(x,z)=>{
      if(warcraft?.sample(x,z)||cover(x,z)!==1)return null
      const p=sample(x,z)
      return p&&p.walk?{...p,grass:.34+.66*p.grass,rock:0}:null
    }:sample
    let complete=false
    try{
      const {outcrops,scree,fine,talus}=yield* rockLayers(rocks,rock,tile,rockSite)
      if(industrial)yield
      // Native terrain already carries painted ground cover and authored clumps.
      if(warcraft)tile.budget*=.48
      const blades=addGrass(plants,this.mats,tile,grassSite,cover||industrial?[]:this.flags)
      complete=true
      return {x,z,rocks,plants,outcrops,scree,fine,talus,blades}
    }finally{
      if(!complete)for(const group of [rocks,plants])group.traverse(node=>node.geometry?.dispose())
    }
  }
  populate(camera){
    // Switching back from the industrial layer must not regenerate every
    // offscreen sector of the 8192-wide map on the same frame.
    this.lastView=camera?.bounds?.()
    const area=sectors(this.size,this.lastView)
    const {left,right,top,bottom}=area
    const budget=this.region.layout.id==='storm'&&!this.industrial?1:area.budget
    const key=[left,right,top,bottom,budget].join()
    if(key===this.window)return false
    this.window=key
    if(this.budget!==budget)this.clearPrepared()
    for(const [k,part] of this.blocks){
      const {x,z}=part
      if(this.budget!==budget||x<left||x>=right||z<top||z>=bottom)this.drop(k,part)
    }
    this.budget=budget
    for(let z=top;z<bottom;z+=blockSize)for(let x=left;x<right;x+=blockSize){
      const k=x+','+z
      if(this.blocks.has(k))continue
      const part=this.prepared.get(k)??this.buildBlock(x,z,budget)
      this.prepared.delete(k)
      this.root.add(part.rocks)
      this.vegetationRoot.add(part.plants)
      this.blocks.set(k,part)
    }
    this.counts={flags:this.industrial?0:this.flags.length,reeds:0,leaves:0,outcrops:0,scree:0}
    for(const part of this.blocks.values()){
      this.counts.outcrops+=part.outcrops
      this.counts.scree+=part.scree
      for(const group of part.blades)this.counts[group.isReed?'reeds':'leaves']+=group.count
    }
    return true
  }
  update(time,settings,poses,camera){
    if(this.disposed)return
    this.vegetationRoot.visible=settings.vegetation!==false
    const sandArid=settings.weatherBlend?settings.weatherBlend.arid:(settings.weather==='sand'?1:0)
    this.uniforms.shoreArid.value=Math.max(sandArid,Math.min(1,groundSnow(settings)))
    updateWindUniforms(this.uniforms,this.wind,time)
    const factor=camera?.factor??1
    if(!this.populate(camera)&&factor===this.factor)return
    this.factor=factor
    const density=smooth(.22,.90,factor),canopy=.08+.92*smooth(.15,.88,factor)
    for(const part of this.blocks.values()){
      for(const {g,count,isReed} of part.blades){
        g.instanceCount=Math.round(count*Math.min(1,(isReed?canopy:density)/this.budget))
      }
      if(part.fine)part.fine.visible=factor>.32
      if(part.talus)part.talus.visible=factor>.32
    }
  }
  stats(){return {...this.counts}}
  dispose(){
    if(this.disposed)return
    this.disposed=true
    this.clearPrepared()
    this.root.removeFromParent()
    this.root.traverse(node=>node.geometry?.dispose())
    this.root.clear()
    this.vegetationRoot.clear()
    this.mats.low.dispose()
    this.mats.high.dispose()
    this.banners?.dispose()
    this.blocks.clear()
    // StormGround owns the basalt material and its shared textures.
  }
}
