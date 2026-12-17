import type {LocalData} from '../domain/field-layout.ts'
import type {Pos} from '../domain/shared.ts'
import {dimensions,blendBanks,parseScenario} from './scenario.ts'
import {readScenario} from './mpq.ts'
import {inflateBounded} from './unpack-sector.ts'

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
  if(!file.water&&file.terrain){
    const terrain=cells(file.terrain,columns/4,rows/4,255,'地貌层',32)
    const legend=record(record(file.terrain).legend??{})
    const kind=Array.from({length:256},(_,key)=>{
      const label=String(legend[key]??'').toLowerCase()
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
  return {columns,rows,walk,elevation,ramps,water,build,blocksView,starts,minerals,vents}
}

let lookup:Uint8Array|undefined
export async function readLocalMap(file:File,index:Uint8Array):Promise<LocalData>{
  if(!file?.size||file.size>64*1024*1024)throw Error('请选择 64 MB 以内的本地地图')
  const suffix=file.name.split('.').pop()?.toLowerCase()
  if(suffix==='json')return parseFieldJSON(await file.text())
  if(suffix!=='scm'&&suffix!=='scx')throw Error('请选择 SCM、SCX 或地图 JSON')
  const scenario=await readScenario(new Uint8Array(await file.arrayBuffer()))
  lookup??=await inflateBounded(index,8*32768*16)
  return parseScenario(scenario,lookup)
}
