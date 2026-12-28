import { detAtan2, detCos, detHypot, detSin } from '../units/det-math.ts'
import {D,fieldBiome,type MapLayout,type Pos,type Rock,type TerrainRegion,type FieldArt,type FieldBiome,type WeatherTerrain} from './shared.ts'
export type {CrosscraftMapSource} from '../units/crosscraft-map-types.ts'
import type {CrosscraftMapSource} from '../units/crosscraft-map-types.ts'
import {FieldSurvey,type FieldInput} from './field-survey.ts'

/** Only value data crosses into the worker. No artwork, executable scripts
 * or per-player state from the source file may replace the match rules. */
export type LocalData=FieldInput & {starts:Pos[],minerals:Pos[],vents:Pos[],art?:FieldArt,biome?:FieldBiome,crosscraft?:CrosscraftMapSource}

// Heights count only where units can travel. A cliff facade does not make a plateau.
export function weatherTerrain(data:LocalData):WeatherTerrain {
  const biome=data.biome??fieldBiome(data.art)??'badlands'
  let water=0,land=0,high=0
  for(let i=0;i<data.walk.length;i++){
    if(data.water[i])water++
    else if(data.walk[i]){
      land++
      if(data.elevation[i]>0)high++
    }
  }
  return Object.freeze({biome,water:water/data.walk.length,highland:high/Math.max(1,land)})
}
const distance=(a:Pos,b:Pos)=>detHypot(a.x-b.x,a.y-b.y)

// A shelf can bend around an inlet or mineral wall. Find the cells a worker
// can actually reach from any clear unloading slot instead of requiring a
// straight line between the centres of two occupied buildings.
function baseSites(home:Pos,survey:FieldSurvey,disks:readonly Rock[]){
  const step=16,reach=704,depth=reach/step,side=depth*2+1
  const startX=Math.round(home.x/step)-depth,startY=Math.round(home.y/step)-depth
  const floor=survey.heightAt(home.x,home.y)
  const nearby=disks.filter(p=>distance(p,home)<=reach+p.r+20)
  const seen=new Uint8Array(side*side),queue:number[]=[],points:Pos[]=[]
  function visit(i:number,j:number){
    if(i<0||j<0||i>=side||j>=side)return
    const k=j*side+i
    if(seen[k])return
    seen[k]=1
    const p={x:(startX+i)*step,y:(startY+j)*step}
    if(distance(home,p)>reach||Math.abs(survey.heightAt(p.x,p.y)-floor)>6||
      !survey.walkable(p,16)||survey.fieldAt(p.x,p.y).ramp)return
    if(nearby.some(q=>(p.x-q.x)**2+(p.y-q.y)**2<(q.r+18)**2))return
    queue.push(k)
    points.push(p)
  }
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24,r=D.hq.r+25
    visit(Math.round((home.x+r*detCos(a))/step)-startX,Math.round((home.y+r*detSin(a))/step)-startY)
  }
  for(let index=0;index<queue.length;index++){
    const k=queue[index],i=k%side,j=Math.floor(k/side)
    visit(i-1,j);visit(i+1,j);visit(i,j-1);visit(i,j+1)
  }
  return points
}

// A WC ramp can rise 48 units in a single 48-unit source tile. In the
// battle projection its near lip then folds back over the lane. Spread the
// rise only inside the marked ramp. Freeze all dry landings, walls and water.
// Use this one survey for picking, the worker, the mesh and unit feet.
function rampSurvey(data:LocalData):FieldInput {
  const {columns:w,rows:h,heights,ramps,walk,water}=data
  if(data.crosscraft?.source!=='warcraft'||!heights||!w||!h||!ramps.includes(1))return data
  const stride=w+1
  const floor=(i:number)=>ramps[i]&&walk[i]&&!water[i]
  const interior:number[]=[]
  for(let z=1;z<h;z++)for(let x=1;x<w;x++){
    const i=z*w+x
    if(!floor(i)||!floor(i-1)||!floor(i-w)||!floor(i-w-1))continue
    const k=z*stride+x
    if(Math.max(Math.abs(heights[k+1]-heights[k]),Math.abs(heights[k-1]-heights[k]),
      Math.abs(heights[k+stride]-heights[k]),Math.abs(heights[k-stride]-heights[k]))>24)continue
    interior.push(k)
  }
  if(!interior.length)return data
  const bed=heights.slice(),pending=new Float32Array(interior.length)
  for(let pass=0;pass<12;pass++){
    for(let j=0;j<interior.length;j++){
      const k=interior[j],v=(bed[k-1]+bed[k+1]+bed[k-stride]+bed[k+stride]+4*bed[k])/8
      pending[j]=Math.max(heights[k]-9,Math.min(heights[k]+9,v))
    }
    for(let j=0;j<interior.length;j++)bed[interior[j]]=pending[j]
  }
  return {...data,heights:bed}
}

export function makeLocalRegion(data:LocalData):TerrainRegion {
  if (data.crosscraft?.mode === 'ugc_scripted') return makeUgcScriptedRegion(data)
  if(data.starts.length<2||data.starts.length>8)throw Error('地图需要 2 至 8 个出生点')
  if(!data.minerals.length)throw Error('地图缺少可用矿点')
  const survey=new FieldSurvey(rampSurvey(data))
  const {size,columns}=survey
  const middle={x:size.width/2,y:size.height/2}
  const heightAt=(x:number,z:number)=>survey.heightAt(x,z)
  const walkable=(p:Pos,padding=0)=>survey.walkable(p,padding)
  const buildable=(p:Pos,r:number)=>survey.buildable(p,r)
  const ores=data.minerals,vents=data.vents
  const starts=data.starts.map((p,i)=>({...p,id:'site-'+i,team:i%2}))
  const rocks=vents.map(p=>({...p,r:48}))
  const reserved:Rock[]=[...rocks,...ores.map(p=>({...p,r:D.ore.r}))]
  const free=(p:Pos,r:number)=>reserved.every(q=>distance(p,q)>=r+q.r+12)
  for(const [i,p] of starts.entries()){
    if(!walkable(p,D.hq.r)||!free(p,D.hq.r))throw Error('出生点 '+(i+1)+' 周围没有足够空间容纳指挥中枢')
    reserved.push({...p,r:D.hq.r})
  }
  // Prefer working room along both sides of a bay. A tighter legitimate
  // plot can still be used on a small island. No source object is moved.
  function site(home:Pos,r:number,reach:number,candidates:readonly Pos[]){
    const bearing=detAtan2(middle.y-home.y,middle.x-home.x)
    const near=reserved.filter(q=>distance(q,home)<950)
    let found:Pos|undefined,best=Infinity
    for(const p of candidates){
      const d=distance(p,home)
      if(d<D.hq.r+r+12||d>D.hq.sight&&r!==D.bay.r)continue
      const direction=detAtan2(p.y-home.y,p.x-home.x)
      let score=Math.abs(d-reach)+46*(1-detCos(direction-bearing))
      if(score>=best)continue
      let gap=Infinity
      for(const q of near){
        gap=Math.min(gap,distance(p,q)-q.r-r)
        if(gap<12)break
      }
      if(gap<12)continue
      score+=Math.max(0,68-gap)*4
      if(score>=best||!buildable(p,r+12))continue
      if(!walkable(p,r+50))score+=125
      if(score<best){found=p;best=score}
    }
    if(found)reserved.push({...found,r})
    return found
  }
  const bays=starts.map((p,i)=>{
    const bay=site(p,D.bay.r,230,baseSites(p,survey,reserved))
    if(!bay)throw Error('出生点 '+(i+1)+' 周围缺少可用的同层铸造厂地块')
    return bay
  })
  const homes=starts.slice(0,2)
  const relaySpots:Pos[]=[]
  const plots=baseSites(homes[1],survey,reserved)
  for(let i=0;i<5;i++){
    const q=site(homes[1],D.relay.r,170,plots)
    if(!q)break
    relaySpots.push(q)
  }
  const turret=site(homes[1],D.turret.r,330,plots)??homes[1]
  const workerRally=homes.map(h=>ores.reduce((a,b)=>distance(a,h)<distance(b,h)?a:b))
  const layout:MapLayout=Object.freeze({id:'local',starts,homes,bays,ores,rocks,relaySpots,turret,
    workerRally,patrol:[survey.rampPoint??middle,middle,...starts.filter(p=>p.team===0)]})
  const flags:Pos[]=[]
  // Mark the sides of cuts and working platforms. A flag never occupies a
  // navigation cell as a new blocker.
  const flank=(c:Pos,from:number,to:number)=>{
    for(let r=from;r<=to;r+=24)for(let j=0;j<16;j++){
      const a=j*.392699+Math.PI*.25,x=c.x+r*detCos(a),y=c.y+r*detSin(a)
      if(x<28||x>size.width-28||y<28||y>size.height-28)continue
      const p={x,y},v=survey.fieldAt(x,y)
      if(v.ramp||!walkable(p,12)||!free(p,26)||flags.some(q=>distance(q,p)<330))continue
      if(from<100&&walkable(p,46))continue
      flags.push(p)
      return
    }
  }
  for(const p of starts)flank(p,285,406)
  const ramps:Pos[]=[]
  for(let i=0;i<data.ramps.length;i++){
    if(!data.ramps[i]||!data.walk[i])continue
    const p={x:(i%columns+.5)*16,y:(Math.floor(i/columns)+.5)*16}
    if(ramps.some(q=>distance(q,p)<310))continue
    ramps.push(p)
    flank(p,48,240)
    if(ramps.length>=64)break
  }
  const home=homes[0],pass=ramps.sort((a,b)=>distance(a,home)-distance(b,home))[0]??survey.rampPoint
  const ground = data.crosscraft?.ground
  const art = ground ? {
    width: columns/4, height: survey.rows/4, era: ground.era, walk: data.walk, water: data.water,
    ...(data.heights ? {} : {elevation: data.elevation}),
    labels: ground.labels, cells: Uint8Array.from(ground.cells), doodads: [],
  } : data.art
  return Object.freeze({layout,size,flags,vents,walkable,buildable,heightAt,art,weatherTerrain:weatherTerrain(data),
    ...(data.crosscraft ? {crosscraft:data.crosscraft} : {}),
    fieldAt:(x:number,z:number)=>survey.fieldAt(x,z),
    views:{base:home,pass,river:survey.riverPoint,ford:middle}})
}

/** Build a terrain region for scripted campaign missions without melee base-site pads/validation. */
export function makeCampaignRegion(data: FieldInput, focus?: Pos): TerrainRegion {
  const survey = new FieldSurvey(data)
  const {size} = survey
  const middle = {x: size.width / 2, y: size.height / 2}
  const home = focus ?? middle
  const homes = [
    {...home, id: 'campaign-0', team: 0},
    {...middle, id: 'campaign-1', team: 1},
  ]
  const layout: MapLayout = Object.freeze({
    id: 'local',
    // Campaign maps never spawn melee main-base circular landing pads or concrete hardstands.
    starts: [],
    homes,
    bays: [],
    ores: [],
    rocks: [],
    relaySpots: [],
    turret: middle,
    workerRally: [home, middle],
    patrol: [middle, home],
  })
  return Object.freeze({
    layout,
    size,
    flags: [],
    vents: [],
    walkable: (p: Pos, padding = 0) => survey.walkable(p, padding),
    buildable: (p: Pos, r: number) => survey.buildable(p, r),
    heightAt: (x: number, z: number) => survey.heightAt(x, z),
    fieldAt: (x: number, z: number) => survey.fieldAt(x, z),
    views: {base: home, pass: survey.rampPoint ?? middle, river: survey.riverPoint, ford: middle},
  })
}

function makeUgcScriptedRegion(data: LocalData): TerrainRegion {
  const survey = new FieldSurvey(data)
  const {size, columns} = survey
  const middle = {x: size.width / 2, y: size.height / 2}
  const home = data.starts[0] ?? middle
  const second = data.starts[1] ?? middle
  const homes = [
    {...home, id: 'ugc-0', team: 0},
    {...second, id: 'ugc-1', team: 1},
  ]
  const layout: MapLayout = Object.freeze({
    id: 'local',
    starts: [],
    homes,
    bays: [],
    ores: [],
    rocks: [],
    relaySpots: [],
    turret: middle,
    workerRally: [home, second],
    patrol: [middle, home],
  })
  const ground = data.crosscraft?.ground
  const art = ground ? {
    width: columns / 4,
    height: survey.rows / 4,
    era: ground.era,
    walk: data.walk,
    water: data.water,
    ...(data.heights ? {} : {elevation: data.elevation}),
    labels: ground.labels,
    cells: Uint8Array.from(ground.cells),
    doodads: [],
  } : data.art
  return Object.freeze({
    layout,
    size,
    flags: [],
    vents: [],
    walkable: (p: Pos, padding = 0) => survey.walkable(p, padding),
    buildable: (p: Pos, r: number) => survey.buildable(p, r),
    heightAt: (x: number, z: number) => survey.heightAt(x, z),
    fieldAt: (x: number, z: number) => survey.fieldAt(x, z),
    art,
    weatherTerrain: weatherTerrain(data),
    ...(data.crosscraft ? {crosscraft: data.crosscraft} : {}),
    views: {base: home, pass: survey.rampPoint ?? middle, river: survey.riverPoint, ford: middle},
  })
}
