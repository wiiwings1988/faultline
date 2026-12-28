import * as T from 'three'
import {BLIGHT_CELL, hasRelief, isBlighted, isFactionBase, mapSize, stormRegion} from '../../../domain/shared.ts'
import {BlightMaterial} from './blight-field.mjs'

// Only touched regions have geometry. The shared player mask controls the
// ragged border and suppresses foreground reeds at their root, not at the tip.
const SPAN=512, CELLS=64, STEP=SPAN/CELLS
function tile(ox,oz,map,material,sampleHeight){
  const {width,height}=mapSize(map)
  const geo=new T.PlaneGeometry(SPAN,SPAN,CELLS,CELLS).rotateX(-Math.PI/2)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++){
    const x=Math.min(width,ox+(i%(CELLS+1))*STEP), z=Math.min(height,oz+Math.floor(i/(CELLS+1))*STEP)
    const relief=.14*Math.sin(.103*x+.031*z)*Math.cos(.179*z)
    p.setXYZ(i,x,sampleHeight(x,z)+.67+relief,z)
    geo.attributes.uv.setXY(i,(x+12*Math.sin(.029*z)+4*Math.sin(.044*x))/355,
      (z+11*Math.cos(.033*x)+3*Math.cos(.05*z))/355)
  }
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,material)
  mesh.name='wc3.blight.'+ox+'.'+oz
  mesh.receiveShadow=true
  mesh.renderOrder=1
  return mesh
}

function motes() {
  const pixels=new Uint8Array(32*32*4)
  for(let j=0;j<32;j++)for(let i=0;i<32;i++){
    const at=4*(j*32+i),d=Math.hypot(i-15.5,j-15.5)/16
    pixels.set([140,255,133,Math.round(255*Math.max(0,1-d)**3)],at)
  }
  const map=new T.DataTexture(pixels,32,32)
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const material=new T.SpriteMaterial({map,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false})
  return {map,material}
}

export class Blight {
  root=new T.Group()
  tiles=new Map()
  shadowedPads=new Set()
  skin=new BlightMaterial()
  revision=0
  mask=null
  sparks=[]
  aura=null
  constructor(scene){
    this.root.name='wc3.blight'
    scene.add(this.root)
  }

  coverFoliage(...args){this.skin.coverFoliage(...args)}
  isCoveredAt(x,z){return Boolean(this.mask && isBlighted({x,y:z},this.mask))}

  accept(frame,map,surface,sampleHeight) {
    if(frame.tick===0 || this.map!==map) this.reset()
    this.map=map
    for(const e of frame.entities??[]) {
      if(!e.kind.startsWith('wc3_') || !isFactionBase(e.kind))continue
      for(const mesh of surface?.root.children??[]){
        if (!mesh.name.startsWith('storm.apron.')&&!mesh.name.startsWith('coastal.original-03-3-landing-apron-'))continue
        if((e.x-mesh.position.x)**2+(e.y-mesh.position.z)**2>150**2)continue
        mesh.visible=false
        this.shadowedPads.add(mesh)
      }
    }
    const snap=frame.blight
    const sources=(frame.entities??[]).filter(e=>e.kind.startsWith('wc3_u') && (isFactionBase(e.kind) || e.kind==='wc3_ugol') && (e.build??1)>=1)
    const sig=sources.map(a=>a.id).join(',')
    if(this.mask?.revision===snap?.revision && this.sources===sig && this.heightFn===sampleHeight)return
    if(this.heightFn!==sampleHeight)this.clearGround()
    this.heightFn=sampleHeight
    this.sources=sig
    if(!snap) {
      if(this.mask)this.clearGround()
      return
    }
    const region=hasRelief(map)?stormRegion(map):undefined
    const height=sampleHeight??((x,z)=>region?.heightAt(x,z)??0)
    if(this.mask?.revision!==snap.revision)this.skin.setField(snap)
    this.mask=snap
    const groups=new Map()
    const {width,height:depth}=mapSize(map)
    for(let i=0;i<snap.runs.length;i+=2){
      const index=snap.runs[i], x=(index%snap.cols)*BLIGHT_CELL, z=Math.floor(index/snap.cols)*BLIGHT_CELL
      const right=x+snap.runs[i+1]*BLIGHT_CELL
      for(let ox=Math.max(0,Math.floor((x-20)/SPAN)*SPAN);ox<Math.min(width,right+20);ox+=SPAN)
        for(let oz=Math.max(0,Math.floor((z-20)/SPAN)*SPAN);oz<Math.min(depth,z+BLIGHT_CELL+20);oz+=SPAN)
          groups.set(ox+':'+oz,{ox,oz})
    }
    for(const [key,mesh] of this.tiles)if(!groups.has(key)){
      mesh.removeFromParent()
      mesh.geometry.dispose()
      this.tiles.delete(key)
    }
    for(const [key,{ox,oz}] of groups){
      if(this.tiles.has(key))continue
      const mesh=tile(ox,oz,map,this.skin.build(()=>{this.revision++}),height)
      this.tiles.set(key,mesh)
      this.root.add(mesh)
    }
    let count=0
    for(const source of sources) {
      const base=isFactionBase(source.kind)
      for(let i=0;i<(base?20:9) && count<120;i++){
        const angle=i*2.4+source.id
        const distance=(base?71:41)+((i*59+source.id*43)% (base?199:135))
        const x=source.x+Math.sin(angle)*distance,z=source.y+Math.cos(angle)*distance
        if(!isBlighted({x,y:z},snap))continue
        let dot=this.sparks[count]
        if(!dot){
          this.aura??=motes()
          dot=new T.Sprite(this.aura.material)
          dot.renderOrder=3
          this.sparks.push(dot)
          this.root.add(dot)
        }
        dot.visible=true
        dot.userData={x,y:height(x,z),z,phase:i*5.17+source.id}
        count++
      }
    }
    for(let i=count;i<this.sparks.length;i++) this.sparks[i].visible=false
    this.revision++
  }

  update(settings,time) {
    this.skin.update(settings,time,this.snowSurface)
    for(const dot of this.sparks){
      if(!dot.visible)continue
      const {x,y,z,phase}=dot.userData
      const f=(time*(.14+.06*Math.sin(phase))+phase)%1
      const brightness=Math.sin(f*Math.PI)**2
      dot.position.set(x+6*Math.sin(time+phase),y+2+f*21,z+5*Math.cos(time*.82+phase))
      dot.scale.setScalar(.2+brightness*(7+2*Math.sin(phase)))
    }
  }

  clearGround(){
    for(const mesh of this.tiles.values()){
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    for (const dot of this.sparks)dot.visible=false
    this.skin.active.value=0
    this.mask=null
    this.tiles.clear()
    this.revision++
  }

  reset(){
    for(const mesh of this.shadowedPads)mesh.visible=true
    this.shadowedPads.clear()
    this.clearGround()
    this.sources=''
  }

  dispose(){
    this.reset()
    this.root.removeFromParent()
    this.aura?.material.dispose()
    this.aura?.map.dispose()
    this.skin.dispose()
  }
}
