import type {LocalData} from '../domain/field-layout.ts'
import {FieldSurvey} from '../domain/field-survey.ts'
import {D,fieldBiome} from '../domain/shared.ts'
import type {Pos} from '../domain/shared.ts'
import {dimensions,blendBanks,parseScenario} from './scenario.ts'
import {readScenario} from './mpq.ts'
import {isPackedWarcraftBlob, isWarcraftArchiveBlob, parsePackedWarcraftBlob, readWarcraftLayout} from './wc3-map.ts'
import {inflateBounded} from './unpack-sector.ts'
import {jsonArt} from './field-art.ts'

// A selected file supplies layout data only. No scripts, models or URLs.
type RecordValue=Record<string,unknown>
function record(v:unknown):RecordValue{
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('地图缺少必要的数据层')
  return v as RecordValue
}
function cells(input:unknown,cols:number,rows:number,max:number,label:string,step=8){
  const {width,height,cellSize,data}=record(input)
  if(width!==cols||height!==rows||cellSize!==step||!Array.isArray(data)||data.length!==cols*rows)
    throw Error(label+'需要 '+cols+' × '+rows+' 个格子')
  const layer=new Uint8Array(cols*rows)
  for(let i=0;i<layer.length;i++){
    const value=data[i]
    if(!Number.isInteger(value)||value<0||value>max)throw Error(label+'含无效的格子值')
    layer[i]=value
  }
  return layer
}
export function parseFieldJSON(text:string):LocalData{
  let input:unknown
  try{input=JSON.parse(text)}catch{throw Error('地图 JSON 无法解析')}
  const file=record(input)
  if(file.tileSize!==32)throw Error('布局文件需要 32 像素的地图格')
  const {columns,rows}=dimensions(file.width,file.height)
  function positions(input:unknown,max:number):Pos[]{
    if(!Array.isArray(input)||input.length>max)throw Error('出生点或资源点数量异常')
    return input.map(item=>{
      const {x,y}=record(item)
      if(typeof x!=='number'||typeof y!=='number'||!(x>=0&&x<columns*8&&y>=0&&y<rows*8))throw Error('地图坐标越界')
      return {x:x*2,y:y*2}
    })
  }
  const starts=positions(file.starts,8),minerals=positions(file.minerals,1024),vents=positions(file.geysers??[],256)
  if(starts.length<2||!minerals.length)throw Error('需要至少两个出生点和矿点的对战地图')
  const read=(v:unknown,label:string,max=1)=>cells(v,columns,rows,max,label)
  const walk=read(file.walk,'通行层'),elevation=read(file.elevation,'高度层',2),ramps=read(file.ramps,'坡道层')
  const water=file.water?read(file.water,'水域层'):new Uint8Array(walk.length)
  let terrain:Uint8Array|undefined,labels:string[]|undefined
  const hasTerrainGrid=typeof file.terrain==='object'&&Array.isArray((file.terrain as RecordValue|null)?.data)
  if(file.terrain&&(!file.water||hasTerrainGrid)){
    terrain=cells(file.terrain,columns/4,rows/4,255,'地貌层',32)
    const legend=record(record(file.terrain).legend??{})
    labels=Array.from({length:256},(_,key)=>String(legend[key]??''))
  }
  if(!file.water&&terrain&&labels){
    const kind=labels.map(text=>{
      const label=text.toLowerCase()
      if(/^(water|river|sea|lake|水域)$/.test(label))return 1
      return /water|shore|岸/.test(label)?2:0
    })
    for(let i=0;i<water.length;i++){
      if(!walk[i])water[i]=kind[terrain[(Math.floor(i/columns)>>2)*(columns/4)+((i%columns)>>2)]]
    }
    blendBanks(water,walk,columns,rows)
  }
  for(let i=0;i<water.length;i++)if(water[i]&&walk[i])throw Error('水域层与可通行区域重叠')
  const build=file.build?read(file.build,'建造层'):undefined
  const blocksView=file.blocksView?read(file.blocksView,'遮视层'):undefined
  const art=jsonArt(file,columns/4,rows/4,walk,water,terrain,labels)
  return {columns,rows,walk,elevation,ramps,water,build,blocksView,starts,minerals,vents,biome:fieldBiome(art),art:art&&{...art,elevation}}
}

// build-map-packs uses raw DEFLATE with a variable output size. The
// terrain property table, in contrast, is a fixed-size zlib stream.
async function unpackLayout(bytes:Uint8Array){
  const stream=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader=stream.getReader(),parts:Uint8Array[]=[]
  let total=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    total+=value.byteLength
    if(total>16*1024*1024){
      await reader.cancel()
      throw Error('地图布局解压后超过 16 MiB')
    }
    parts.push(value)
  }
  const result=new Uint8Array(total)
  let offset=0
  for(const part of parts){result.set(part,offset);offset+=part.byteLength}
  return result
}

let lookup:Uint8Array|undefined
// Indoor RPG markers can be closer than two full production bases. Preserve
// both primary starts, all resources and the source layout. Fit only an
// overlapping same-team auxiliary base within half a tile on its own floor.
// Ordinary validation still runs for the resulting layout on both threads.
function seatIndoorBases(data:LocalData):LocalData{
  if(data.art?.era!==2||data.starts.length<4)return data
  const starts=data.starts.slice(),r=D.hq.r
  let survey:FieldSurvey|undefined
  for(let i=2;i<starts.length;i++){
    const p=starts[i]
    const distance=(q:Pos)=>Math.hypot(p.x-q.x,p.y-q.y)
    const other=starts.find((q,j)=>j<i&&i%2===j%2&&distance(q)<2*r+12)
    if(!other||distance(other)<2*r+12-32)continue
    survey??=new FieldSurvey(data)
    const direction=Math.atan2(p.y-other.y,p.x-other.x)
    const floor=survey.heightAt(p.x,p.y)
    for(let d=Math.ceil(2*r+12-distance(other));d<=32;d++){
      const q={x:Math.round(p.x+d*Math.cos(direction)),y:Math.round(p.y+d*Math.sin(direction))}
      if(Math.hypot(q.x-p.x,q.y-p.y)>32||!survey.buildable(q,r)||Math.abs(survey.heightAt(q.x,q.y)-floor)>1)continue
      if(starts.some((s,j)=>i!==j&&Math.hypot(q.x-s.x,q.y-s.y)<2*r+12))continue
      if(data.minerals.some(s=>Math.hypot(q.x-s.x,q.y-s.y)<r+D.ore.r+12))continue
      if(data.vents.some(s=>Math.hypot(q.x-s.x,q.y-s.y)<r+48+12))continue
      starts[i]=q
      break
    }
  }
  return {...data,starts}
}
export async function readPackedScenarioMap(deflatedChk:Uint8Array,index:Uint8Array):Promise<LocalData>{
  const scenario=await unpackLayout(deflatedChk)
  if(isPackedWarcraftBlob(scenario))return parsePackedWarcraftBlob(scenario)
  if(isWarcraftArchiveBlob(scenario))return readWarcraftLayout(scenario)
  lookup??=await inflateBounded(index,8*32768*16)
  return seatIndoorBases(parseScenario(scenario,lookup))
}
export async function readLocalMap(file:File,index:Uint8Array):Promise<LocalData>{
  if(!file?.size||file.size>64*1024*1024)throw Error('请选择 64 MB 以内的本地地图')
  const suffix=file.name.split('.').pop()?.toLowerCase()
  if(suffix==='json')return seatIndoorBases(parseFieldJSON(await file.text()))
  if(suffix==='w3x'||suffix==='w3m')return readWarcraftLayout(new Uint8Array(await file.arrayBuffer()))
  if(suffix!=='scm'&&suffix!=='scx')throw Error('请选择 SCM、SCX、W3M、W3X 或地图 JSON')
  const scenario=await readScenario(new Uint8Array(await file.arrayBuffer()))
  lookup??=await inflateBounded(index,8*32768*16)
  return seatIndoorBases(parseScenario(scenario,lookup))
}
