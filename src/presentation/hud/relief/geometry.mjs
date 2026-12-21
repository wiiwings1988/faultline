import {BufferAttribute, BufferGeometry} from 'three'
import {windows,glassOffset} from './windows.mjs'

// All coordinates in the source are physical pixels on the unlabelled master.
// Pairwise window edges, rather than a single scalable rect, keep the instruments
// registered to the DOM. Only the selection window absorbs the changing width.
const dies = {
  zerg: {
    x: [14,421,607,640,1103,1345,1773,1800,2090,2156],
    y: [162,330,364,629,697], header: [44,130,802,1040,30,63,112,154],
  },
  protoss: {
    x: [16,401,588,607,1080,1341,1801,1820,2117,2155],
    y: [171,327,350,620,702], header: [26,188,827,1037,30,61,124,149],
  },
  terran: {
    x: [24,415,564,601,1117,1379,1779,1827,2093,2149],
    y: [252,344,381,609,690], header: [55,140,970,1049,43,102,170,207],
  },
}
const W=2172, H=724, STEP=4
const mix = (a,b,t) => a + (b-a)*t
const ramp = (x,a,b) => Math.max(0, Math.min(1,(x-a)/(b-a)))

function sampled(src,dst) {
  const values = []
  for (let i=1; i<src.length; i++) {
    const n = Math.ceil((src[i]-src[i-1])/STEP)
    for (let j=0; j<n; j++) {
      values.push([mix(src[i-1],src[i],j/n),mix(dst[i-1],dst[i],j/n)])
    }
  }
  values.push([src.at(-1),dst.at(-1)])
  return values
}

// The steel header has a straight section with no fasteners at x=380..640.
// Preserve the full silhouette, the two lamps, vents and warning stripes at
// the exact same scale in X and Y. Only cut lengths of straight rail to fit.
function steelWing(span,mirrored,viewport,header,patch) {
  const {gauge,screenW}=viewport
  const [left,,,right,top,,,bottom]=header
  const railStart=380, railEnd=640
  const rows=sampled([top,bottom],[-1,(bottom-top)*gauge-1])
  const columns=[]
  function segment(from,to,dest) {
    const strip=sampled([from,to],[dest,dest+(to-from)*gauge])
    // Coincident columns on each join keep separate UVs. Interpolating
    // across a wrap would squeeze a whole rail into a one-pixel seam.
    columns.push(...strip)
  }
  segment(left,railStart,0)
  const cap=span-(right-railEnd)*gauge
  for (let x=(railStart-left)*gauge; x<cap-.001; x+=(railEnd-railStart)*gauge) {
    segment(railStart,Math.min(railEnd,railStart+(cap-x)/gauge),x)
  }
  segment(railEnd,right,cap)
  if (mirrored) {
    columns.reverse()
    for (const col of columns) {
      col[0]=W-col[0]
      col[1]=screenW-col[1]
    }
  }
  patch(columns,rows,false)
}

export function makeRelief(race, field, viewport, width, scale, open) {
  const {x:rails,y,header} = dies[race]
  const {radar,radio} = windows[race]
  const x = [rails[0],radar.l,radar.r,...rails.slice(1,5),radio.l,radio.r,...rails.slice(5)]
  const {screenW,screenH,port,bank,outer,inner} = viewport
  const pieces=[]
  const patch=(columns,rows,isDeck)=>pieces.push({columns,rows,isDeck})
  if (race==='terran') {
    steelWing(port,false,viewport,header,patch)
    steelWing(bank,true,viewport,header,patch)
  } else {
    const [l,a,b,r,t,c,d,e]=header
    const hy = sampled([t,c,d,e],[-3,6,38,47])
    patch(sampled([l,a,b,r],[-3,outer,port-inner,port]),hy,false)
    patch(sampled([W-r,W-b,W-a,W-l],[screenW-bank,screenW-bank+inner,screenW-outer,screenW+3]),hy,false)
  }

  const topEdge=race==='terran'?-15:-64
  const toScreen = v => screenH+(v-234)*scale
  const deckY = sampled(y, [topEdge,18,36,205,235].map(toScreen))
  // Keep the glass planar. The outer crown and lower lip absorb the different
  // window heights, including the space reserved for the Protoss crystal.
  function glassY(sy,box) {
    const bottom=box.y+box.height
    if (sy<box.t) return toScreen(mix(topEdge,box.y,ramp(sy,y[0],box.t)))
    if (sy>box.b) return toScreen(mix(bottom,235,ramp(sy,box.b,y[4])))
    return toScreen(box.y+glassOffset(box,sy))
  }
  const mapEdges=[0,radar.x,radar.x+radar.width,222]
  const deck = (src,dst) => patch(sampled(src, dst.map(v=>v*scale)), deckY, true)
  if (!open) {
    deck(x,[...mapEdges,338,348,width-613,width+radio.x,width+radio.x+radio.width,
      width-458,width-195,width-186,width-20,width])
  } else {
    // Drop the portrait and order divider. Splice at the left frame seam
    // so the full rightmost opening can house the queue, even in compact mode.
    const wide=width>=819
    const start=wide ? 5 : 3
    const ends=wide ? [...mapEdges,338,348] : mapEdges
    const splice=width-471
    deck([...x.slice(0,start+2),(x[start+1]+x[start+2])/2],
      [...ends,width-478,splice])
    deck([(x[10]+x[11])/2,x[11],x[12],x[13]],[splice,width-464,width-17,width])
  }

  // Write directly into GPU buffers. Avoid temporary boxed vertex arrays
  // and their collection during a layout change in the middle of a match.
  let count=0, cells=0
  for (const {columns,rows} of pieces) {
    count+=columns.length*rows.length
    cells+=(columns.length-1)*(rows.length-1)
  }
  const positions=new Float32Array(count*3), uv=new Float32Array(count*2)
  const muscles=new Uint8Array(count)
  const indices=new (count>65535 ? Uint32Array : Uint16Array)(cells*6)
  let v=0, offset=0
  for (const {columns,rows,isDeck} of pieces) {
    const thickness=isDeck ? 12*scale : 5
    for (let j=0; j<rows.length; j++) {
      const [sy,py]=rows[j]
      const row=Math.floor(sy/STEP)*(W/STEP)
      const mapShift=isDeck ? glassY(sy,radar)-py : 0
      const faceShift=isDeck && !open ? glassY(sy,radio)-py : 0
      for (let i=0; i<columns.length; i++,v++) {
        const [sx,px]=columns[i]
        const k=(row+Math.floor(sx/STEP))*2
        const top=py + mapShift*(1-ramp(sx,radar.r,x[3])) +
          faceShift*ramp(sx,x[6],radio.l)*(1-ramp(sx,radio.r,x[9]))
        const z=field[k]*thickness/255
        positions[3*v]=px
        positions[3*v+1]=-top+.095*z
        positions[3*v+2]=z
        uv[2*v]=sx/W
        uv[2*v+1]=sy/H
        muscles[v]=field[k+1]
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
  geometry.setAttribute('tissue',new BufferAttribute(muscles,1,true))
  geometry.setIndex(new BufferAttribute(indices,1))
  geometry.computeVertexNormals()
  return geometry
}
