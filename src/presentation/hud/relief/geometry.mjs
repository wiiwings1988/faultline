import {BufferAttribute, BufferGeometry} from 'three'
import {atlasWidth as W,atlasHeight as H,dies,fitRail,instruments} from './layout.mjs'

const FIELD_STEP=4
const MESH_STEP=8
function samples(a,b,left,right) {
  const n=Math.max(1,Math.ceil(Math.abs(b-a)/MESH_STEP))
  return Array.from({length:n+1},(_,i)=>[a+(b-a)*i/n,left+(right-left)*i/n])
}

// A single projection for every material. A UV seam always gets a separate
// column so a cropped strip cannot interpolate through the skipped artwork.
export function reliefPieces(race,viewport,width,scale,open) {
  const {screenW,screenH,port,bank,gauge}=viewport
  const {deck:[l,r,top,bottom],header,rail,pitch,orders,skills,insert,joins}=dies[race]
  const {y0}=instruments(race)
  const pieces=[]
  const headRows=samples(header[4],header[7],-1,(header[7]-header[4])*gauge-1)
  for(const [span,right] of [[port,false],[bank,true]]) {
    const runs=fitRail(header[0],header[3],0,span,gauge,rail)
    for (const [from,to,x1,x2] of runs) {
      const columns=right ? samples(W-to,W-from,screenW-x2,screenW-x1) : samples(from,to,x1,x2)
      pieces.push({columns,rows:headRows,isDeck:false})
    }
  }

  const y=sy=>screenH+(y0+sy*pitch-234)*scale
  const rows=samples(top,bottom,y(top),y(bottom))
  function deck(a,b,left,right,strip) {
    for(const [from,to,x1,x2] of fitRail(a,b,left,right,pitch,strip)) {
      pieces.push({columns:samples(from,to,x1*scale,x2*scale),rows,isDeck:true})
    }
  }
  if (!open) {
    deck(l,r,0,width,insert)
  } else {
    // Use the complete divider between the last two wells. Splice in blank
    // glass, at matched columns on the two rails, never across a crest.
    const seam=width-472
    const divider=(skills[2]+orders[0])/2
    const [a,b]=joins[width<960 ? 0 : 1]
    const joint=(a-l)*pitch
    deck(l,a,0,joint,[l,a])
    deck(b,divider,joint,seam,[skills[0]+58,b])
    deck(divider,r,seam,width,[orders[0]+58,orders[1]-48])
  }
  // At a cut the two source columns differ. Blend their adjoining material
  // over a short distance; a mirrored return already shares a source column.
  const ordered=[...pieces].sort((a,b)=>Number(a.isDeck)-Number(b.isDeck)||a.columns[0][1]-b.columns[0][1])
  for (let i=1;i<ordered.length;i++) {
    const a=ordered[i-1],b=ordered[i]
    if (a.isDeck!==b.isDeck) continue
    const [u,x]=a.columns.at(-1),[v,y]=b.columns[0]
    if (Math.abs(x-y)>.01 || Math.abs(u-v)<1) continue
    a.endOffset=v-u
    b.startOffset=u-v
  }
  return pieces
}

export function makeRelief(race,field,viewport,width,scale,open) {
  const pieces=reliefPieces(race,viewport,width,scale,open)
  // Write directly into GPU buffers. Avoid temporary boxed vertex arrays
  // and their collection during a layout change in the middle of a match.
  let count=0, cells=0
  for (const {columns,rows} of pieces) {
    count+=columns.length*rows.length
    cells+=(columns.length-1)*(rows.length-1)
  }
  const positions=new Float32Array(count*3), uv=new Float32Array(count*2)
  const tissue=new Uint8Array(count),join=new Float32Array(count*2)
  const indices=new (count>65535 ? Uint32Array : Uint16Array)(cells*6)
  let v=0, offset=0
  for (const {columns,rows,isDeck,startOffset=0,endOffset=0} of pieces) {
    const thickness=isDeck ? 12*scale : 5
    const first=columns[0][0],last=columns.at(-1)[0]
    const feather=Math.min(17,Math.abs(last-first)*.5)
    for (let j=0; j<rows.length; j++) {
      const [sy,py]=rows[j]
      const row=Math.floor(sy/FIELD_STEP)*(W/FIELD_STEP)
      for (let i=0; i<columns.length; i++,v++) {
        const [sx,px]=columns[i]
        const k=(row+Math.floor(sx/FIELD_STEP))*2
        const z=field[k]*thickness/255
        positions[3*v]=px
        positions[3*v+1]=-py
        positions[3*v+2]=z
        uv[2*v]=sx/W
        uv[2*v+1]=sy/(dies[race].height ?? H)
        const distance=Math.min(Math.abs(sx-first),Math.abs(sx-last))
        tissue[v]=field[k+1]*Math.min(1,distance/11)
        if (startOffset || endOffset) {
          const offset=Math.abs(sx-first)<Math.abs(sx-last)?startOffset:endOffset
          const weight=Math.max(0,1-distance/feather)
          join[2*v]=offset/W
          join[2*v+1]=offset ? .5*weight*weight : 0
        }
        if (i && j) {
          const a=v-columns.length-1
          indices[offset++]=a
          indices[offset++]=v-1
          indices[offset++]=a+1
          indices[offset++]=a+1
          indices[offset++]=v-1
          indices[offset++]=v
        }
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  geometry.setAttribute('uv',new BufferAttribute(uv,2))
  geometry.setAttribute('tissue',new BufferAttribute(tissue,1,true))
  geometry.setAttribute('seam',new BufferAttribute(join,2))
  geometry.setIndex(new BufferAttribute(indices,1))
  geometry.computeVertexNormals()
  return geometry
}
