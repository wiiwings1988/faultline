import * as T from 'three'
import {SnowField} from '../terrain/snow-state.ts'
import {SnowUpload} from '../terrain/snow-upload.mjs'
import {snowFeet,snowHeading} from '../terrain/snow-contact.ts'
import {snowfall} from '../terrain/snowpack.ts'

const TILE=256,CELL=2,PAD=40,SPAN=2048
// This layer carries pressure, not terrain height. The shader samples the
// real wind profile in world coordinates; there is no per-tile noise bed.
const pressureBed={settle(base){base.fill(2)}}
function newField(w,h){
 const field=new SnowField(w+PAD*2,h+PAD*2,pressureBed,CELL)
 field.configure()
 return field
}
function trackTexture(width=1,height=1){
 const texture=new T.DataTexture(new Uint8Array(width*height*4),width,height,T.RGBAFormat)
 texture.name='storm.snowTracks'
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.unpackAlignment=1
 texture.needsUpdate=true
 return texture
}

// The chassis centre can lie on exposed ice while just one track crosses
// a 16-unit strip of powder. Include all cells under the actual foot box.
function touchesBed(mask,e,feet){
 if(mask(e.x,e.y))return true
 const a=snowHeading(e),s=Math.sin(a),c=Math.cos(a)
 for(const foot of feet){
  const x=e.x+s*foot.x+c*foot.z,z=e.y-c*foot.x+s*foot.z
  const r=Math.hypot(foot.width,foot.length)*.5
  for(let j=Math.floor((z-r)/16);j<=Math.floor((z+r)/16);j++){
   for(let i=Math.floor((x-r)/16);i<=Math.floor((x+r)/16);i++){
    if(mask(i*16+8,j*16+8))return true
   }
  }
 }
 return false
}

// 2 world units per texel at normal camera distance. The visible part of
// a large map is paged on whole tile boundaries; no resizing during a pan.
function windowAxis(length,center,visible){
 if(length<=SPAN)return {start:0,length,step:CELL}
 if(visible>SPAN-2*TILE){
   let step=CELL
   while(length>step*2048)step*=2
   return {start:0,length,step}
 }
 const origin=TILE*Math.round((center-SPAN/2)/TILE)
 return {start:Math.min(length-SPAN,Math.max(0,origin)),length:SPAN,step:CELL}
}

export class StormSnow {
 #upload=new SnowUpload()
 state={marks:[]}
 tiles=new Map()
 uniform={value:trackTexture()}
 area={value:new T.Vector4(0,0,1,1)}
 lastRasterTick=-Infinity
 constructor(size){
  this.size=size
  this.columns=Math.ceil(size.width/TILE)
  this.rows=Math.ceil(size.height/TILE)
 }
 update(time,intensity,poses,camera,mask){
  this.#upload.clear()
  if(time<this.lastTime)this.reset()
  const flux=snowfall(this.lastTime??time,time,intensity)
  const sameTime=this.lastTime===time
  this.lastTime=time
  const {width,height}=this.size,view=camera?.bounds?.()
  const u=windowAxis(width,camera?.center?.x??width/2,view?.w??width)
  const v=windowAxis(height,camera?.center?.y??height/2,view?.h??height)
  const w=u.length/u.step,h=v.length/v.step
  const area=this.area.value
  let texture=this.uniform.value
  const resize=texture.image.width!==w||texture.image.height!==h
  const refresh=resize||u.start!==area.x||v.start!==area.y||u.length!==area.z||v.length!==area.w
  if(resize){
   texture.dispose()
   texture=this.uniform.value=trackTexture(w,h)
  }else if(refresh){
   texture.image.data.fill(0)
   texture.needsUpdate=true
  }
  area.set(u.start,v.start,u.length,v.length)
  let anyMoving=false
  for(const tile of this.tiles.values())tile.poses.length=0
  for(let pi=0;pi<poses.length;pi++){
   const e=poses[pi]
   if(e.team===2)continue
   const feet=snowFeet(e)
   if(!feet.length||mask&&!touchesBed(mask,e,feet))continue
   if(e.moving)anyMoving=true
   const r=e.kind==='hq'||e.kind==='bay'?150:72
   const left=Math.max(0,Math.floor((e.x-r)/TILE)),right=Math.min(this.columns-1,Math.floor((e.x+r)/TILE))
   const top=Math.max(0,Math.floor((e.y-r)/TILE)),bottom=Math.min(this.rows-1,Math.floor((e.y+r)/TILE))
   for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
    const key=j*this.columns+i
    let tile=this.tiles.get(key)
    if(!tile){
     const x=i*TILE,z=j*TILE,tw=Math.min(TILE,width-x),th=Math.min(TILE,height-z)
     tile={poses:[],x,z,tw,th}
     this.tiles.set(key,tile)
    }
    tile.poses.push({...e,x:e.x-tile.x+PAD,y:e.y-tile.z+PAD})
   }
  }
  // Align all tiles onto one shared raster clock so staggered tile updates never
  // trigger 30+ full 1024x1024 GPU writeTexture uploads per second.
  const cadence=anyMoving ? .145 : .195
  const allowRaster=refresh||sameTime||time-this.lastRasterTick>=cadence||this.lastRasterTick===-Infinity
  if(allowRaster)this.lastRasterTick=time
  const bytes=texture.image.data
  this.state.marks.length=0
  let left=w,top=h,right=0,bottom=0
  for(const [key,tile] of this.tiles){
   const {poses:tilePoses,x,z,tw,th}=tile
   const x0=Math.max(x,u.start),z0=Math.max(z,v.start)
   const x1=Math.min(x+tw,u.start+u.length),z1=Math.min(z+th,v.start+v.length)
   const visible=x1>x0&&z1>z0
   const maskChanged=tile.mask!==mask
   if(maskChanged){
    tile.mask=mask
    tile.localMask=mask?(a,b)=>mask(a+x-PAD,b+z-PAD):undefined
    if(tile.sleeping&&mask)tile.sleeping=tile.sleeping.filter(m=>tile.localMask(m.x,m.z))
   }
   // Leave only compact records outside the active area. Keep integrating
   // actual snowfall; a stationary paused camera must not heal a footprint.
   if(tile.sleeping){
    tile.mass+=flux
    if(!visible&&!tilePoses.length){
     if(!tile.sleeping.length||tile.mass-tile.sleeping.at(-1).mass>=14.9)this.tiles.delete(key)
     continue
    }
    tile.field=newField(tw,th)
    for(const mark of tile.sleeping){
     mark.mass-=tile.mass
     tile.field.marks.push(mark)
    }
    tile.sleeping=null
   }
   const isNewField=!tile.field
   const field=tile.field??=newField(tw,th)
   // A stationary last occupant can vanish between raster ticks. Clear its
   // pressure before discarding the only field that remembers the old bounds.
   const leaving=!tilePoses.length&&!field.marks.length
   const changed=field.update(time,intensity,tilePoses,tile.localMask,allowRaster||maskChanged||isNewField||leaving)
   if(!tilePoses.length&&!field.marks.length&&(!sameTime||changed||refresh))this.tiles.delete(key)
   if(!visible){
    if(!tilePoses.length){
     tile.sleeping=field.marks
     tile.mass=field.deposition
     tile.field=null
    }
    continue
   }
   for(let mi=0;mi<field.marks.length;mi++){
    const mark=field.marks[mi]
    if(mark.x>=PAD&&mark.x<PAD+tw&&mark.z>=PAD&&mark.z<PAD+th)this.state.marks.push(mark)
   }
   if(!changed&&!refresh)continue
   // When only a small dirty sub-rect changed inside the tile, copy just that sub-rect.
   let bx0=x0,bx1=x1,bz0=z0,bz1=z1
   if(!refresh&&!isNewField&&!maskChanged&&field.lastDirty){
    const d=field.lastDirty
    if(d.x0>d.x1||d.z0>d.z1)continue
    const dx0=x-PAD+d.x0*CELL,dx1=x-PAD+(d.x1+1)*CELL
    const dz0=z-PAD+d.z0*CELL,dz1=z-PAD+(d.z1+1)*CELL
    bx0=Math.max(x0,Math.floor(dx0/u.step)*u.step)
    bx1=Math.min(x1,Math.ceil(dx1/u.step)*u.step)
    bz0=Math.max(z0,Math.floor(dz0/v.step)*v.step)
    bz1=Math.min(z1,Math.ceil(dz1/v.step)*v.step)
    if(bx0>=bx1||bz0>=bz1)continue
   }
   const stepX=4*u.step/CELL
   const fdata=field.data,fcols=field.columns
   for(let j=bz0;j<bz1;j+=v.step){
    let from=4*(((j-z+PAD)/CELL)*fcols+(bx0-x+PAD)/CELL)
    let to=4*((j-v.start)/v.step*w+(bx0-u.start)/u.step)
    for(let i=bx0;i<bx1;i+=u.step,from+=stepX,to+=4){
     bytes[to]=fdata[from+2]       // trail
     bytes[to+1]=fdata[from+1]     // live sole pressure
     bytes[to+2]=fdata[from+3]     // displaced banks
     bytes[to+3]=255
    }
   }
   left=Math.min(left,(bx0-u.start)/u.step)
   top=Math.min(top,(bz0-v.start)/v.step)
   right=Math.max(right,(bx1-u.start)/u.step)
   bottom=Math.max(bottom,(bz1-v.start)/v.step)
  }
  // Recenter/resize also clears pixels outside the dirty rectangle.
  this.#upload.mark(texture,left,top,right,bottom,refresh)
 }
 flushUploads(renderer){this.#upload.flush(renderer,this.uniform.value)}
 reset(){
  this.#upload.clear()
  this.lastTime=undefined
  this.lastRasterTick=-Infinity
  this.tiles.clear()
  this.state.marks.length=0
  if(this.uniform.value.image.width!==1){
   this.uniform.value.dispose()
   this.uniform.value=trackTexture()
  }
 }
 dispose(){this.#upload.clear();this.tiles.clear();this.state.marks.length=0;this.uniform.value.dispose()}
}
