import * as T from 'three'
import {labRoadCoordinates,terrainLab} from '../../../../domain/shared.ts'
import {smooth} from '../terrain/surface.ts'
import {groundSnow} from '../terrain/snowpack.ts'
import {createWindUniforms,updateWindUniforms} from '../weather/wind-shader.mjs'
import {addBanners} from './props-banner.mjs'
import {addGrass,bladeMaterials} from './props-grass.mjs'
import {addRocks} from './props-rocks.mjs'

const blockSize=1024

// Keep the approach to each base and the spaces between the crystals clear.
// Objects near a block boundary still read the same continuous world surface.
function siteSampler({x,z,width:spanX,height:spanZ,region},{width,height}){
  const {layout,vents}=region
  const sites=[]
  for(const [points,radius] of [[layout.starts,170],[layout.bays,116],[layout.ores,45],[vents,54]]){
    for(const p of points){
      const reach=radius+84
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
function sectors(size,camera){
  const {width,height}=size
  const view=camera?.bounds?.()??{x:0,y:0,w:width,h:height}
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
  counts={flags:0,reeds:0,leaves:0,outcrops:0,scree:0}
  constructor(root,{wind,coastal,ground,region,size}){
    this.wind=wind
    this.root.name='storm.landmarks'
    this.vegetationRoot.name='storm.vegetation'
    this.root.add(this.vegetationRoot)
    this.size=size
    this.region=region
    this.rock=ground.rockMaterial
    const flags=region.flags.map(p=>dryFooting(p,region,size)).filter(Boolean)
    this.uniforms={
      ...createWindUniforms(),
      shoreArid:{value:0},grassWet:ground.uniforms.terrainWet,grassSnow:ground.uniforms.coastalSnow
    }
    this.mats={low:bladeMaterials(this.uniforms,false),high:bladeMaterials(this.uniforms,true)}
    this.flagRoot=new T.Group()
    this.vegetationRoot.add(this.flagRoot)
    if(flags.length)this.banners=addBanners(this.flagRoot,flags,coastal,this.uniforms,region.heightAt)
    this.flags=flags
    this.counts.flags=flags.length
    root.add(this.root)
  }
  drop(key,part){
    for(const group of [part.rocks,part.plants]){
      group.removeFromParent()
      group.traverse(node=>node.geometry?.dispose())
    }
    this.blocks.delete(key)
  }
  setSourceCover(cover,seats){
    if(cover===this.sourceCover&&seats===this.seats)return
    this.sourceCover=cover
    this.seats=seats
    this.flagRoot.visible=!cover
    for(const [key,part] of this.blocks)this.drop(key,part)
    this.window=null
  }
  populate(camera){
    const {left,right,top,bottom,budget}=this.region.layout.id==='storm'
      ? {left:0,right:this.size.width,top:0,bottom:this.size.height,budget:1}
      : sectors(this.size,camera)
    const key=[left,right,top,bottom,budget].join()
    if(key===this.window)return false
    this.window=key
    for(const [k,part] of this.blocks){
      const {x,z}=part
      if(this.budget!==budget||x<left||x>=right||z<top||z>=bottom)this.drop(k,part)
    }
    this.budget=budget
    for(let z=top;z<bottom;z+=blockSize)for(let x=left;x<right;x+=blockSize){
      const k=x+','+z
      if(this.blocks.has(k))continue
      const seed=Math.imul(x/blockSize+1,0x45d9f3b)^Math.imul(z/blockSize+1,0x27d4eb2d)^0x316917
      const width=Math.min(blockSize,this.size.width-x),height=Math.min(blockSize,this.size.height-z)
      const tile={x,z,width,height,seed,budget,region:this.region}
      const sampleSite=siteSampler(tile,this.size)
      // Exclude the complete footprint and the possible overhang of a
      // neighbouring generated boulder, not only the boulder's centre.
      const seats=this.seats?.filter(p=>p.x+p.radius+65>x&&p.x-p.radius-65<x+width&&
        p.z+p.radius+65>z&&p.z-p.radius-65<z+height)
      const sample=!seats?.length?sampleSite:(X,Z)=>{
        if(seats.some(p=>(X-p.x)**2+(Z-p.z)**2<(p.radius+48)**2))return null
        return sampleSite(X,Z)
      }
      const rocks=new T.Group(),plants=new T.Group()
      const cover=this.sourceCover
      const rockSite=cover?(x,z)=>cover(x,z)===2?sample(x,z):null:sample
      const grassSite=cover?(x,z)=>{
        if(cover(x,z)!==1)return null
        const p=sample(x,z)
        return p&&p.walk?{...p,grass:.34+.66*p.grass,rock:0}:null
      }:sample
      const {outcrops,scree,fine}=addRocks(rocks,this.rock,tile,rockSite)
      const blades=addGrass(plants,this.mats,tile,grassSite,cover?[]:this.flags)
      this.root.add(rocks)
      this.vegetationRoot.add(plants)
      this.blocks.set(k,{x,z,rocks,plants,outcrops,scree,fine,blades})
    }
    this.counts={flags:this.sourceCover?0:this.flags.length,reeds:0,leaves:0,outcrops:0,scree:0}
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
    this.uniforms.shoreArid.value=settings.weather==='sand'?1:Math.min(1,groundSnow(settings))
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
    }
  }
  stats(){return {...this.counts}}
  dispose(){
    if(this.disposed)return
    this.disposed=true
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
