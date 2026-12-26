import * as T from 'three'
import {texture} from 'three/tsl'
import {seeded,saturate,smooth} from '../terrain/surface.ts'

// Mip-filterable small relief only. The shader determines rock type, exposed
// seams, colours and wind scour in continuous world coordinates. Each cell
// contributes a tilted slate face with a bevel along its broken edges.
const side=512, cells=19, unit=side/cells
export function shaleGrain(){
  const random=seeded(0x37607a)
  const bytes=new Uint8Array(side*side*4)
  const sites=Array.from({length:cells*cells},()=>({
    x:.12+.76*random(),y:.12+.76*random(),dx:random()-.5,dy:random()-.5,
    base:.39+.33*random(),wear:.55+.45*random(),
  }))
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const u=x/unit,v=y/unit,i=Math.floor(u),j=Math.floor(v)
    const k=(y*side+x)*4
    let d0=Infinity,d1=Infinity,h=0,luster=0
    for(let b=j-1;b<=j+1;b++)for(let a=i-1;a<=i+1;a++){
      const q=sites[((b+cells)%cells)*cells+(a+cells)%cells]
      const dx=u-a-q.x,dy=v-b-q.y,d=dx*dx+dy*dy
      if(d<d0){
        d1=d0;d0=d
        h=q.base+.46*(q.dx*dx+q.dy*dy)
        luster=q.wear
      }else if(d<d1)d1=d
    }
    const edge=(Math.sqrt(d1)-Math.sqrt(d0))*unit
    const chips=1-smooth(.24,2.3,edge+random()*.59)
    const bevel=smooth(0,2.2,edge)*(1-smooth(2.4,5.7,edge))
    bytes[k]=Math.round(255*chips*luster)
    bytes[k+1]=Math.round(255*saturate(h+bevel*.16-chips*.44+(random()-.5)*.085))
    bytes[k+2]=0
    bytes[k+3]=128
  }
  // Separate raised gravel and pigment. Leave empty spaces between groups.
  // Each clast has a broken crest, an oblong footprint and a dark outer rim.
  for(let i=0;i<4100;i++){
    const u=random()*side,v=random()*side,angle=random()*Math.PI
    const ca=Math.cos(angle),sa=Math.sin(angle)
    const r=1.2+random()**3*4.5,w=r*(.35+random()*.42)
    const tone=.18+random()*.81,lean=random()-.5
    for(let y=Math.floor(v-r);y<=v+r;y++)for(let x=Math.floor(u-r);x<=u+r;x++){
      const a=((x-u)*ca+(y-v)*sa)/r,b=((x-u)*sa-(y-v)*ca)/w
      const d=Math.max(Math.abs(a),Math.abs(b),.76*Math.abs(a+b),.71*Math.abs(a-b))
      if(d>=1)continue
      const k=(((y+side)%side)*side+(x+side)%side)*4
      const top=1-smooth(.43,.93,d)
      const crown=top*(.72-.43*lean*a-.21*Math.abs(b))
      if(bytes[k+2]>255*crown)continue
      bytes[k+2]=Math.round(255*crown)
      bytes[k+3]=Math.round(255*(.24+top*(tone-.24)))
    }
  }
  const tile=new T.DataTexture(bytes,side,side,T.RGBAFormat)
  tile.name='storm.industrial.shale-grain'
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.magFilter=T.LinearFilter
  tile.minFilter=T.LinearMipmapLinearFilter
  tile.generateMipmaps=true
  tile.needsUpdate=true
  return texture(tile)
}
