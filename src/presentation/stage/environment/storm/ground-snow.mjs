import * as T from 'three'
import {SnowField} from '../terrain/snow-state.ts'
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
 state={marks:[]}
 tiles=new Map()
 uniform={value:trackTexture()}
 area={value:new T.Vector4(0,0,1,1)}
 constructor(size){
  this.size=size
  this.columns=Math.ceil(size.width/TILE)
  this.rows=Math.ceil(size.height/TILE)
 }
 update(time,intensity,poses,camera,mask){
  if(time<this.lastTime)this.reset()
  const flux=snowfall(this.lastTime??time,time,intensity)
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
  for(const tile of this.tiles.values())tile.poses.length=0
  for(const e of poses){
   if(e.team===2)continue
   const feet=snowFeet(e)
   if(!feet.length||mask&&!touchesBed(mask,e,feet))continue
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
  const bytes=texture.image.data
  this.state.marks.length=0
  for(const [key,tile] of this.tiles){
   const {poses,x,z,tw,th}=tile
   const x0=Math.max(x,u.start),z0=Math.max(z,v.start)
   const x1=Math.min(x+tw,u.start+u.length),z1=Math.min(z+th,v.start+v.length)
   const visible=x1>x0&&z1>z0
   if(tile.mask!==mask){
    tile.mask=mask
    tile.localMask=mask?(a,b)=>mask(a+x-PAD,b+z-PAD):undefined
    if(tile.sleeping&&mask)tile.sleeping=tile.sleeping.filter(m=>tile.localMask(m.x,m.z))
   }
   // Leave only compact records outside the active area. Keep integrating
   // actual snowfall; a stationary paused camera must not heal a footprint.
   if(tile.sleeping){
    tile.mass+=flux
    if(!visible&&!poses.length){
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
   const field=tile.field??=newField(tw,th)
   const changed=field.update(time,intensity,poses,tile.localMask)
   if(!poses.length&&!field.marks.length)this.tiles.delete(key)
   if(!visible){
    if(!poses.length){
     tile.sleeping=field.marks
     tile.mass=field.deposition
     tile.field=null
    }
    continue
   }
   for(const mark of field.marks){
    if(mark.x>=PAD&&mark.x<PAD+tw&&mark.z>=PAD&&mark.z<PAD+th)this.state.marks.push(mark)
   }
   if(!changed&&!refresh)continue
   for(let j=z0;j<z1;j+=v.step){
    let from=4*(((j-z+PAD)/CELL)*field.columns+(x0-x+PAD)/CELL)
    let to=4*((j-v.start)/v.step*w+(x0-u.start)/u.step)
    for(let i=x0;i<x1;i+=u.step,from+=4*u.step/CELL,to+=4){
     bytes[to]=field.data[from+2]       // trail
     bytes[to+1]=field.data[from+1]     // live sole pressure
     bytes[to+2]=field.data[from+3]     // displaced banks
     bytes[to+3]=255
    }
   }
   texture.needsUpdate=true
  }
 }
 reset(){
  this.lastTime=undefined
  this.tiles.clear()
  this.state.marks.length=0
  if(this.uniform.value.image.width!==1){
   this.uniform.value.dispose()
   this.uniform.value=trackTexture()
  }
 }
 dispose(){this.tiles.clear();this.state.marks.length=0;this.uniform.value.dispose()}
}
