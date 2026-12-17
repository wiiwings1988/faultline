import * as T from 'three'
import {SnowField} from '../terrain/snow-state.ts'

const TILE=512,CELL=4,PAD=48,SPAN=2048*CELL
function trackTexture(width=1,height=1){
 const texture=new T.DataTexture(new Uint8Array(width*height*2),width,height,T.RGFormat)
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.unpackAlignment=1
 texture.needsUpdate=true
 return texture
}

// At battle scale the rolling window always retains the original 4-unit
// spacing. Only strategic views can require two samples per axis to merge.
function windowAxis(length,center,visible){
 if(length<=SPAN)return {start:0,length,step:CELL}
 if(visible>SPAN-2*TILE)return {start:0,length,step:CELL*2}
 const origin=TILE*Math.round((center-SPAN/2)/TILE)
 return {start:Math.min(length-SPAN,Math.max(0,origin)),length:SPAN,step:CELL}
}

// Retain the normal four-unit imprint resolution without updating the snow
// simulation over unoccupied river and mountain tiles. Duplicate only the
// guard band around each tile so a track crossing a boundary is continuous.
export class StormSnow {
 state={marks:[]}
 tiles=new Map()
 uniform={value:trackTexture()}
 area={value:new T.Vector4(0,0,1,1)}
 constructor(size){
  this.size=size
  this.columns=Math.ceil(size.width/TILE)
  this.rows=Math.ceil(size.height/TILE)
 }
 update(time,intensity,poses,camera){
  const {width,height}=this.size,view=camera?.bounds?.()
  const u=windowAxis(width,camera?.center?.x??width/2,view?.w??width)
  const v=windowAxis(height,camera?.center?.y??height/2,view?.h??height)
  const w=u.length/u.step,h=v.length/v.step
  const area=this.area.value
  let texture=this.uniform.value
  const resize=texture.image.width!==w||texture.image.height!==h
  const refresh=resize||u.start!==area.x||v.start!==area.y
  if(resize){
   texture.dispose()
   texture=this.uniform.value=trackTexture(w,h)
  }else if(refresh){
   texture.image.data.fill(0)
   texture.needsUpdate=true
  }
  area.set(u.start,v.start,u.length,v.length)
  for(const tile of this.tiles.values())tile.poses.length=0
  for(const e of poses){
   if(e.team===2||e.hp<=0)continue
   const r=e.kind==='hq'||e.kind==='bay'?150:72
   const left=Math.max(0,Math.floor((e.x-r)/TILE)),right=Math.min(this.columns-1,Math.floor((e.x+r)/TILE))
   const top=Math.max(0,Math.floor((e.y-r)/TILE)),bottom=Math.min(this.rows-1,Math.floor((e.y+r)/TILE))
   for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
    const key=j*this.columns+i
    let tile=this.tiles.get(key)
    if(!tile){
     const x=i*TILE,z=j*TILE,tw=Math.min(TILE,width-x),th=Math.min(TILE,height-z)
     const field=new SnowField(tw+PAD*2,th+PAD*2)
     tile={field,poses:[],x,z,tw,th}
     this.tiles.set(key,tile)
    }
    tile.poses.push({...e,x:e.x-tile.x+PAD,y:e.y-tile.z+PAD})
   }
  }
  const bytes=texture.image.data
  this.state.marks.length=0
  for(const [key,tile] of this.tiles){
   const {field,poses,x,z,tw,th}=tile
   const changed=field.update(time,intensity,poses)
   for(const mark of field.marks){
    if(mark.x>=PAD&&mark.x<PAD+tw&&mark.z>=PAD&&mark.z<PAD+th)this.state.marks.push(mark)
   }
   if(changed&&!poses.length&&!field.marks.length)this.tiles.delete(key)
   if(!changed&&!refresh)continue
   const x0=Math.max(x,u.start),z0=Math.max(z,v.start)
   const x1=Math.min(x+tw,u.start+u.length),z1=Math.min(z+th,v.start+v.length)
   if(x1<=x0||z1<=z0)continue
   for(let j=z0;j<z1;j+=v.step){
    let from=4*(((j-z+PAD)/CELL)*field.columns+(x0-x+PAD)/CELL)
    let to=2*((j-v.start)/v.step*w+(x0-u.start)/u.step)
    for(let i=x0;i<x1;i+=u.step,from+=4*u.step/CELL,to+=2){
     bytes[to]=field.data[from+2]
     bytes[to+1]=field.data[from+1]
    }
   }
   texture.needsUpdate=true
  }
 }
 reset(){
  this.tiles.clear()
  this.state.marks.length=0
  if(this.uniform.value.image.width!==1){
   this.uniform.value.dispose()
   this.uniform.value=trackTexture()
  }
 }
 dispose(){this.tiles.clear();this.state.marks.length=0;this.uniform.value.dispose()}
}
