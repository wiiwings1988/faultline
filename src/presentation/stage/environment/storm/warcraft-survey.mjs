import {projectedDepth,waterProfile} from './warcraft-depth.mjs'

// Warcraft source masks use one entry per 16-world-unit navigation cell.
// Nothing here writes to imported heights, pathing or the shared field.
const STEP=16
const clamp=(x,max)=>Math.max(0,Math.min(x,max))

export function surveyWarcraft(region,layout,scenery){
  const width=layout.width*4,height=layout.height*4,stride=width+1
  const count=width*height
  const wet=new Uint8Array(count),ramps=new Uint8Array(count)
  const {walk,water}=layout
  const {shallow,flooded}=scenery??{}
  const hasSource=shallow?.length===count && flooded?.length===count
  let waters=0
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const i=z*width+x
    const ramp=walk[i] && region.fieldAt(x*STEP+8,z*STEP+8).ramp
    if(ramp)ramps[i]=1
    // A passable bridge is dry unless the source file positively identifies
    // the ford. A cliff flagged dry takes precedence over nearby water.
    if(walk[i]){
      if(hasSource && shallow[i] && !ramp)wet[i]=1
    }else if(water?.[i] || (hasSource && flooded[i]))wet[i]=2
    if(wet[i])waters++
  }
  const index=(x,z)=>clamp(Math.floor(z/STEP),height-1)*width+clamp(Math.floor(x/STEP),width-1)
  const sample=(x,z)=>wet[index(x,z)]
  const vertices=(width/3+1)*(height/3+1)
  const sourceDepth=hasSource && scenery.depth?.length===vertices ? scenery.depth : undefined
  const cliffs=hasSource && scenery.cliffs?.length===vertices ? scenery.cliffs : undefined
  const falls=scenery?.props?.filter(p=>p.kindId==='LWw0')
  return {width,height,stride,walk,ramps,wet,waters,hasSource,index,sample,sourceDepth,cliffs,tileset:scenery?.tileset,falls}
}

// Sample all four incident cells, not just the cell southeast of the vertex.
// The same vertex occurs in up to four independent render chunks.
export function warcraftVertices(region,grid) {
  const {width:w,height:h,stride,walk,ramps,wet}=grid
  const sea=region.fieldAt(0,0).water
  const n=(h+1)*stride
  const y=new Float32Array(n),coverage=new Float32Array(n),deep=new Float32Array(n)
  const ramp=new Uint8Array(n),pinned=new Uint8Array(n),dry=new Uint8Array(n)
  for(let z=0;z<=h;z++)for(let x=0;x<=w;x++) {
    const i=z*stride+x
    let bath=0,water=0,total=0
    for(let j=Math.max(0,z-1);j<=Math.min(z,h-1);j++)for(let k=Math.max(0,x-1);k<=Math.min(x,w-1);k++){
      const c=j*w+k
      if(walk[c]){
        pinned[i]=1
        if(!wet[c])dry[i]=1
      }
      if(ramps[c])ramp[i]=1
      if(wet[c])water++
      if(wet[c]===2)bath++
      total++
    }
    y[i]=region.heightAt(x*STEP,z*STEP)
    coverage[i]=ramp[i]?0:water/total
    deep[i]=bath/total
  }
  const surface=grid.hasSource && grid.waters ? connectWater(y,coverage,deep,w,h,sea) : y
  const depth=deep.slice(),wash=coverage.slice(),bank=y.slice()
  const measured=waterProfile(grid)?new Float32Array(n):null
  if(grid.hasSource && grid.waters)for(let z=0;z<=h;z++)for(let x=0;x<=w;x++){
    const k=x+z*stride
    if(ramp[k])continue
    let density=0,bath=0,dryEdge=0
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      const q=clamp(z+j,h)*stride+clamp(x+i,w)
      const gain=(3-Math.abs(i))*(3-Math.abs(j))/81
      density+=coverage[q]*gain
      bath+=deep[q]*gain
      dryEdge+=dry[q]*gain
    }
    depth[k]=.89*bath+.11*deep[k]
    wash[k]=.44*density+.56*coverage[k]
    if(measured){
      const d=measured[k]=projectedDepth(grid,x,z)
      // Keep the WPM distinction legible even when the water's corner
      // interpolation is much shallower or deeper than its centre sample.
      depth[k]=.56*depth[k]+.44*Math.max(0,Math.min(1,(d-10)/62))
      const cover=Math.min(1,d/25)
      wash[k]=Math.min(1,.48*coverage[k]+.36*density+.16*cover)
      if(!coverage[k])wash[k]=Math.min(.2,wash[k])
    }
    // Dry bridge and ramp corners bound the wash exactly. Across the wet
    // side, use a world-space, low-frequency contour instead of a stepped
    // row of equally opaque quads. Only opacity changes here.
    if(dry[k])wash[k]=0
    else if(dryEdge){
      const bend=.65*Math.sin(x*.39+z*.31)+.35*Math.sin(x*.91-z*.47)
      wash[k]*=Math.max(.24,1-dryEdge*(1.4+.5*bend))
    }
    if(pinned[k] || surface[k]<=sea+.5 || density<.08 || coverage[k]===0 || y[k]<=surface[k]+.36)continue
    // Round only submerged, non-traversable lips. Never move the foot,
    // walking ledge or actual W3E terrain used by units and picking.
    const chip=1.6*Math.sin(x*.68+z*.93)+.95*Math.sin(x*1.91-z*.34)
    const rim=surface[k]+(.44-wash[k])*19+chip
    bank[k]=Math.max(y[k]-24,Math.min(y[k],rim))
  }
  if(measured && grid.tileset==='Z')carveHeadlands(grid,y,surface,bank,coverage,pinned,sea)
  return {y,surface,coverage,deep,ramp,dry,sea,depth,wash,bank,pinned,measured}
}

// Two-tier Sunken Ruins cliffs can drop 96 units in three cells.
// A constant cut at the toe leaves parallel square steps sticking out
// through the water. Erode only the blocked seaward side of the drop.
// Read the unmodified heights so independent sectors give identical rims.
function carveHeadlands(grid,y,surface,bank,coverage,pinned,sea){
  const {width,height,stride,falls}=grid
  for(let z=3;z<=height-3;z++)for(let x=3;x<=width-3;x++){
    const k=z*stride+x
    if(pinned[k] || y[k]<sea+6)continue
    let high=y[k],level=Infinity,near=0,total=0
    for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
      const q=k+i+j*stride
      high=Math.max(high,y[q])
      if(coverage[q]>=.5 && surface[q]>sea+.5 && y[q]<=surface[q]+3){
        level=Math.min(level,surface[q])
        near+=Math.max(0,4-Math.hypot(i,j))
      }
      if(Math.abs(i)<=1 && Math.abs(j)<=1)total+=y[q]
    }
    if(!near || high-level<41 || y[k]<level+5)continue
    // The explicit brick wall chart in the temple keeps its dressed edge.
    if(grid.cliffs?.[Math.round(x/3)+Math.round((height-z)/3)*(width/3+1)]===1)continue
    // Never refit the terrain that sets the waterfall lip, landing or spray.
    if(falls?.some(f=>(f.x-x*STEP)**2+(f.y-z*STEP)**2<126**2))continue
    const cleft=.5*Math.sin(.74*x+.61*z)+.32*Math.cos(.67*x-1.12*z)+.18*Math.sin(1.84*x+1.7*z)
    const point=Math.max(0,y[k]-total/9)
    const exposure=Math.min(1,near/12)
    const strength=Math.min(1,(high-level-41)/22)
    const cut=exposure*(18+16*coverage[k]+18*cleft)+point*.81
    const target=Math.max(level-15,y[k]-Math.min(55,cut))
    bank[k]+=strength*(Math.min(bank[k],target)-bank[k])
  }
}

// Extend the shoreline elevation across each connected flooded basin. A WC
// channel can lie 36–60 units below its ford in the movement survey. Dropping
// a sheet down those steps stretched whole wave fronts along vertical faces.
// Seeds are exact walkable shallows. Dry surfaces and the actual terrain
// mesh are never edited. One halo of dry vertices clips into the bank.
function connectWater(y,coverage,deep,w,h,sea) {
  const stride=w+1,n=y.length,queue=new Int32Array(n),known=new Uint8Array(n)
  const sheet=y.slice()
  let count=0
  for(let k=0;k<n;k++)if(coverage[k]>deep[k]){
    queue[count++]=k
    known[k]=1
  }
  const seeds=count
  function flood(k,q){
    if(known[q] || coverage[q]===0)return
    sheet[q]=sheet[k]
    known[q]=1
    queue[count++]=q
  }
  function expand(first){
    for(let i=first;i<count;i++){
      const k=queue[i],x=k%stride
      if(x>0)flood(k,k-1)
      if(x<w)flood(k,k+1)
      if(k>=stride)flood(k,k-stride)
      if(k<n-stride)flood(k,k+stride)
    }
  }
  expand(0)
  const anchored=count
  // Some isolated pools have no walkable shore samples. Use only their own
  // submerged lip, with a low percentile rejecting spikes from a cliff above.
  for(let k=0;k<n;k++){
    if(known[k] || !coverage[k])continue
    const first=count,lip=[],thinLip=[]
    flood(k,k)
    expand(first)
    for(let i=first;i<count;i++){
      const q=queue[i]
      if(y[q]<=sea+.5)continue
      if(deep[q]>.5)lip.push(y[q])
      else if(deep[q]===.5)thinLip.push(y[q])
    }
    // A one-cell enclosed channel never has a fully submerged corner.
    // Fall back to its half-wet vertices when there is no deeper anchor.
    const samples=lip.length?lip:thinLip
    const level=samples.length ? samples.sort((a,b)=>a-b)[Math.floor(samples.length*.25)] : sea
    for(let i=first;i<count;i++)sheet[queue[i]]=level
  }
  // Remove the nearest-source bisectors while keeping each ford anchored.
  const scratch=sheet.slice()
  for(let pass=0;pass<10;pass++){
    for(let i=seeds;i<anchored;i++){
      const k=queue[i],x=k%stride
      let sum=sheet[k],samples=1
      if(x>0 && known[k-1]){sum+=sheet[k-1];samples++}
      if(x<w && known[k+1]){sum+=sheet[k+1];samples++}
      if(known[k-stride]){sum+=sheet[k-stride];samples++}
      if(known[k+stride]){sum+=sheet[k+stride];samples++}
      scratch[k]=sum/samples
    }
    for(let i=seeds;i<anchored;i++)sheet[queue[i]]=scratch[queue[i]]
  }
  for(let k=0;k<n;k++){
    if(coverage[k])continue
    let sum=0,m=0
    const x=k%stride
    if(x>0 && known[k-1]){sum+=sheet[k-1];m++}
    if(x<w && known[k+1]){sum+=sheet[k+1];m++}
    if(known[k-stride]){sum+=sheet[k-stride];m++}
    if(known[k+stride]){sum+=sheet[k+stride];m++}
    if(m)sheet[k]=Math.min(y[k],sum/m)
  }
  return sheet
}

// W3E ramps climb a full tier in only three 16-unit samples. Feather their
// shading into the two landings, retaining every surveyed vertex and index.
export function shadeWarcraftRamps(root,grid,vertices,channels){
  const {ramp,y,bank}=vertices,{width,height,stride}=grid
  const changed=[]
  if(!ramp.includes(1) && !grid.waters)return ()=>{}
  const weight=new Float32Array(ramp.length)
  for(let i=0;i<ramp.length;i++){
    if(!ramp[i])continue
    const X=i%stride,Z=Math.floor(i/stride)
    for(let z=Math.max(0,Z-3);z<=Math.min(height,Z+3);z++)for(let x=Math.max(0,X-3);x<=Math.min(width,X+3);x++){
      const k=z*stride+x
      const distance=Math.hypot(x-X,z-Z)
      // The blocked shoulders retain the native rock face. Roll the ramp
      // lighting into the actual dry landings, where the grade continues.
      const shoulder=vertices.pinned[k]?1:.5
      weight[k]=Math.max(weight[k],Math.max(0,1-distance/3.6)*shoulder)
    }
  }
  for(let k=0;k<weight.length;k++)if(weight[k]){
    channels[4*k+1]=Math.round(channels[4*k+1]*(1-weight[k]))
    channels[4*k+3]=Math.round(channels[4*k+3]*(1-weight[k])+115*weight[k])
  }
  const at=(x,z)=>bank[clamp(x,width)+clamp(z,height)*stride]
  for(const mesh of root.children){
    if(mesh.name!=='storm.terrace')continue
    const {position,normal}=mesh.geometry.attributes
    let original,positions
    for(let i=0;i<position.count;i++){
      const x=position.getX(i)/16,z=position.getZ(i)/16,k=x+z*stride
      const cut=bank[k]<y[k]
      if(cut){
        positions??=position.array.slice()
        position.setY(i,bank[k])
        channels[4*k+2]=Math.round((bank[k]+64)*255/320)
      }
      const shore=cut || (x>0 && bank[k-1]<y[k-1]) || (x<width && bank[k+1]<y[k+1]) ||
        bank[k-stride]<y[k-stride] || bank[k+stride]<y[k+stride]
      const amount=shore?1:weight[k]
      if(!amount)continue
      original??=normal.array.slice()
      const d=shore?2:3
      const dx=(at(x-d,z)-at(x+d,z))/(32*d),dz=(at(x,z-d)-at(x,z+d))/(32*d)
      const scale=amount/Math.hypot(dx,1,dz)
      const fx=dx*scale+normal.getX(i)*(1-amount)
      const fy=scale+normal.getY(i)*(1-amount)
      const fz=dz*scale+normal.getZ(i)*(1-amount)
      const len=Math.hypot(fx,fy,fz)
      normal.setXYZ(i,fx/len,fy/len,fz/len)
    }
    if(original){normal.needsUpdate=true;changed.push({attr:normal,data:original})}
    if(positions){position.needsUpdate=true;changed.push({attr:position,data:positions})}
  }
  return ()=>{
    for(const {attr,data} of changed){attr.array.set(data);attr.needsUpdate=true}
  }
}
