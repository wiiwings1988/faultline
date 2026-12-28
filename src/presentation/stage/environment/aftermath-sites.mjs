import {coastalWalkable,hasRelief,mapLayout,mapSize,stormRegion} from '../../../domain/shared.ts'
import {seeded} from './terrain/surface.ts'
import {aftermathById} from './aftermath-items.mjs'
import {getWarcraftScenery} from './warcraft-scenery.mjs'

// The lead faces local +Z. Each partner has a bearing from the lead, a gap
// between their footprints, and its own yaw relative to the lead (radians).
// Rotate the whole encounter together. Keep the rear of a crash clear.
const encounters=[
  ['补给站失守','W01-01',['W04-01',-2.6,12,.12],['W02-01',.42,14,3.45]],
  ['空投失事','W06-01',['W05-01',1.84,8,.46],['W02-01',.38,12,3.22]],
  ['短兵相接','W03-01',['W02-02',-.28,10,2.98]],
  ['雷兽冲阵','W02-06',['W05-02',.24,12,3.66]],
  ['狙击点遇袭','W05-03',['W03-04',-2.18,9,.81]],
  ['虫后截击','W06-02',['W02-05',-.72,21,2.58]],
  ['炮位争夺','W01-02',['W03-05',.21,24,3.32],['W03-06',-.68,18,2.72]],
  ['迫降拦截','W06-03',['W03-02',1.12,17,4.16]],
  ['矿区突袭','W01-03',['W02-04',-.5,13,.63]],
  ['重甲对峙','W03-03',['W02-03',.32,23,3.54]],
]
const tau=2*Math.PI
const spokes=Array.from({length:12},(_,i)=>[Math.cos(i*tau/12),Math.sin(i*tau/12)])
const spatialCell=192

// Build a transient index from public map data only. A large footprint
// reserves every bucket that it touches, including long diagonal bridges.
function exclusions(layout,region,layer){
  const cells=new Map()
  function reserve(x,z,r){
    const p={x,z,r}
    for(let j=Math.floor((z-r)/spatialCell);j<=Math.floor((z+r)/spatialCell);j++){
      for(let i=Math.floor((x-r)/spatialCell);i<=Math.floor((x+r)/spatialCell);i++){
        const key=j*4096+i
        if(!cells.has(key))cells.set(key,[])
        cells.get(key).push(p)
      }
    }
  }
  const bases=layout.starts.length?layout.starts:layout.homes
  for(const p of [...bases,...layout.bays])reserve(p.x,p.y,255)
  for(const p of [...layout.ores,...(region?.vents??[])]){
    reserve(p.x,p.y,125)
    // Keep the return trip clear too, including widely spaced starting
    // minerals on authored maps. No unit orders are consulted.
    for(const b of bases){
      const dx=p.x-b.x,dz=p.y-b.y,distance=Math.hypot(dx,dz)
      if(distance>720)continue
      for(let s=180;s<distance;s+=82)reserve(b.x+dx*s/distance,b.y+dz*s/distance,80)
    }
  }
  for(const p of layout.rocks)reserve(p.x,p.y,p.r+20)
  // The authored objects and the shared war relics use different layers.
  // Reserve the true transformed footprints, including asymmetric rocks.
  for(const group of layer?.sceneryProps?.groups.values()??[]){
    const {min,max}=group.bounds
    const width=Math.max(Math.abs(min[0]),Math.abs(max[0]))
    const depth=Math.max(Math.abs(min[2]),Math.abs(max[2]))
    for(const p of group.items){
      reserve(p.x,p.y,Math.hypot(width*p.scaleX,depth*p.scaleY)+6)
    }
  }
  for(const p of layer?.layout?.anchors??[])reserve(p.x,p.z,Math.hypot(p.w,p.h)*32+8)
  if(!layer?.decor)for(const obj of layer?.root.children??[]){
    const {id,landmark,seat}=obj.userData
    const r=seat?.radius??(landmark?105:id?.startsWith('E')?68:id?19:0)
    if(r)reserve(obj.position.x,obj.position.z,r)
  }
  function free(x,z,r){
    for(let j=Math.floor((z-r)/spatialCell);j<=Math.floor((z+r)/spatialCell);j++){
      for(let i=Math.floor((x-r)/spatialCell);i<=Math.floor((x+r)/spatialCell);i++){
        const list=cells.get(j*4096+i)
        if(list?.some(q=>(q.x-x)**2+(q.z-z)**2<(r+q.r)**2))return false
      }
    }
    return true
  }
  return {reserve,free}
}

export function aftermathSites(map,style,layer,templates=aftermathById){
  const {width,height}=mapSize(map),layout=mapLayout(map)
  const region=hasRelief(map)?stormRegion(map):null
  const scenery=layer?.layout?.warcraft?getWarcraftScenery(region):null
  const floor=layer?.relief?.heightAt??region?.heightAt
  const open=region?.walkable??(map==='coastal'?coastalWalkable:null)
  const sites=[],candidates=[],used=exclusions(layout,region,layer)
  let seed=width^Math.imul(height,3989)
  for(const letter of map+(style??''))seed=Math.imul(seed^letter.charCodeAt(0),16777619)
  for(const p of layout.ores)seed=Math.imul(seed^Math.round(p.x*7+p.y*31),16777619)
  const rand=seeded(seed)
  const start=layout.starts[0]??layout.homes[0]
  const area=width*height,quota=Math.min(88,Math.max(6,Math.round(area/535000)))
  const stride=Math.max(124,Math.sqrt(area/2304))
  const separation=Math.max(290,Math.sqrt(area/quota)*.54)
  // The field camera looks toward -Z at .70 radians. A flat site just
  // behind a cliff can still be hidden, even in the catalogue close-up.
  const slope=Math.tan(.70)
  function inView(x,z,r){
    if(!floor)return true
    const y=floor(x,z)
    for(const dx of [-r*.5,0,r*.5]){
      const front=z+r*.55
      for(let d=16;d<256&&front+d<height;d+=16){
        if(floor(x+dx,front+d)>y+d*slope)return false
      }
    }
    return true
  }
  function flat(x,z,r){
    if(x<r+28||z<r+28||x>width-r-28||z>height-r-28||!used.free(x,z,r))return false
    if(open&&!open({x,y:z},r+7))return false
    if(!region)return true
    // A ford is walkable. It cannot support a burning wreck or a blood pool.
    if(scenery){
      const {columns,rows,shallow,flooded}=scenery
      for(let j=Math.max(0,Math.floor((z-r-12)/16));j<=Math.min(rows-1,Math.floor((z+r+12)/16));j++){
        for(let i=Math.max(0,Math.floor((x-r-12)/16));i<=Math.min(columns-1,Math.floor((x+r+12)/16));i++){
          if(shallow[j*columns+i]||flooded[j*columns+i])return false
        }
      }
    }
    const y=floor(x,z)
    if(region.fieldAt(x,z).ramp)return false
    for(const [vx,vz] of spokes){
      const X=x+vx*r,Z=z+vz*r,q=region.fieldAt(X,Z)
      if(q.ramp||q.flooded||Math.abs(floor(X,Z)-y)>.85)return false
    }
    return true
  }
  function consider(x,z){
    if(!flat(x,z,55))return
    // Favour the outer shoulder of an open area. Reject narrow lanes
    // where two obstructions would sandwich the wreck.
    let edge=0,mask=0
    for(const [i,[vx,vz]] of spokes.entries()){
      const X=x+vx*112,Z=z+vz*112
      if((open&&!open({x:X,y:Z}))||!used.free(X,Z,6)){
        if(mask&(1<<((i+6)%12)))return
        mask|=1<<i
        edge++
      }
    }
    const distance=start?Math.hypot(x-start.x,z-start.y):Infinity
    candidates.push({x,z,value:rand()+.12*Math.min(4,edge)+(distance<448?2:0)})
  }
  if(start)for(const [a,b] of spokes)consider(start.x+a*395,start.y+b*395)
  for(let z=60;z<height;z+=stride)for(let x=60;x<width;x+=stride)consider(x+stride*rand(),z+stride*rand())
  candidates.sort((a,b)=>b.value-a.value)
  const groups=encounters.filter(([,lead,[other]])=>templates.has(lead)&&templates.has(other))
  if(!groups.length)return sites
  function compose(p,[encounter,lead,...others]){
    const pieces=[lead,...others.map(([id])=>id)].map(id=>{
      const item=aftermathById.get(id),size=item.span*(.92+.13*rand())
      return {id,encounter,size,radius:.51*size,seed:Math.floor(rand()*4294967296)}
    })
    const first=pieces[0],heading=tau*rand()
    if(!flat(p.x,p.z,first.radius)||!inView(p.x,p.z,first.radius))return
    const y=floor?.(p.x,p.z)??0
    let best
    for(let turn=0;turn<8;turn++){
      const yaw=heading+turn*2.4,side=turn%2?-1:1
      const batch=[{...first,x:p.x,z:p.z,y,yaw}]
      let trail
      if(lead.startsWith('W06')){
        const offset=first.size*.61
        const x=p.x-Math.sin(yaw)*offset,z=p.z-Math.cos(yaw)*offset,radius=first.size*.265
        if(!flat(x,z,radius)||Math.abs((floor?.(x,z)??0)-y)>.85)continue
        trail={x,z,radius}
      }
      for(const [i,[id,bearing,gap,facing]] of others.entries()){
        if(!templates.has(id))break
        const part=pieces[i+1],a=yaw+side*bearing
        const range=first.radius+part.radius+gap
        const x=p.x+range*Math.sin(a),z=p.z+range*Math.cos(a)
        if(!flat(x,z,part.radius)||!inView(x,z,part.radius))break
        const level=floor?.(x,z)??0
        if(Math.abs(level-y)>.85)break
        if(batch.some(q=>Math.hypot(q.x-x,q.z-z)<q.radius+part.radius+3))break
        batch.push({...part,x,z,y:level,yaw:yaw+side*facing})
      }
      if(batch.length<2)continue
      best={batch,trail}
      if(batch.length===pieces.length)break
    }
    return best
  }
  const chosen=[]
  let next=0
  for(const p of candidates){
    if(chosen.length>=quota)break
    if(chosen.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<separation**2))continue
    if(start&&chosen.length&&Math.hypot(p.x-start.x,p.z-start.y)<552)continue
    // Reject an incomplete pair without spending a site or reserving land.
    // A narrow map can still take smaller encounters if a large one fails.
    const result=compose(p,groups[next++%groups.length])
    if(!result)continue
    const {batch,trail}=result
    for(const q of batch)used.reserve(q.x,q.z,q.radius+3)
    if(trail)used.reserve(trail.x,trail.z,trail.radius)
    sites.push(...batch)
    chosen.push(p)
  }
  return sites
}
