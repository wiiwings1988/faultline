import type {LocalData} from '../domain/field-layout.ts'
import {fieldBiome,type FieldArt,type Pos} from '../domain/shared.ts'
import {decorations} from './field-art.ts'

// Classic SCM and expansion SCX carry the same terrain and start records.
// https://wiki.staredit.net/wiki/Scenario.chk
const numeric=(bytes:Uint8Array)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
const layers=new Set(['DIM ','ERA ','MTXM','UNIT','DD2 ','THG2'])
function sections(bytes:Uint8Array) {
  const result=new Map<string,Uint8Array[]>(),v=numeric(bytes)
  let p=0,n=0
  while(p<bytes.length){
    if(++n>65536||bytes.length-p<8)throw Error('地图场景分段异常')
    const name=String.fromCharCode(bytes[p],bytes[p+1],bytes[p+2],bytes[p+3])
    const length=v.getInt32(p+4,true)
    p+=8
    if(length<0||length>bytes.length-p)throw Error('地图场景分段越界或使用了不支持的跳转')
    if(layers.has(name)){
      const list=result.get(name)??[]
      list.push(bytes.subarray(p,p+length))
      result.set(name,list)
    }
    p+=length
  }
  function read(name:string,size:number){
    const last=result.get(name)?.at(-1)
    if(!last||last.length<size)throw Error('地图缺少有效的 '+name+' 数据')
    return numeric(last)
  }
  return {width:read('DIM ',4).getUint16(0,true),height:read('DIM ',4).getUint16(2,true),
    era:read('ERA ',2).getUint16(0,true)&7,tiles:result.get('MTXM')??[],objects:result.get('UNIT')??[],
    doodads:result.get('DD2 ')??[],sprites:result.get('THG2')??[]}
}

export function dimensions(width:unknown,height:unknown){
  if(typeof width!=='number'||typeof height!=='number'||![width,height].every(n=>Number.isInteger(n)&&n>=64&&n<=256))
    throw Error('地图宽和高需分别在 64 至 256 格之间')
  return {columns:width*4,rows:height*4}
}

// Infer the visual shoreline only inside blocked cells. The pathfinding
// mask stays bit-for-bit independent of our choice of shoreline material.
export function blendBanks(water:Uint8Array,walk:Uint8Array,columns:number,rows:number){
  const source=water.slice()
  for(let i=0;i<water.length;i++){
    if(walk[i]){water[i]=0;continue}
    if(source[i]!==2)continue
    const x=i%columns,z=Math.floor(i/columns)
    let wet=Infinity,dry=Infinity
    for(let j=Math.max(0,z-5);j<=Math.min(rows-1,z+5);j++){
      for(let k=Math.max(0,x-5);k<=Math.min(columns-1,x+5);k++){
        const d=(j-z)**2+(k-x)**2,index=j*columns+k
        if(walk[index])dry=Math.min(dry,d)
        if(source[index]===1)wet=Math.min(wet,d)
      }
    }
    water[i]=Number(wet<dry)
  }
}

export function parseScenario(bytes:Uint8Array,lookup:Uint8Array):LocalData{
  const {width,height,tiles,objects,era,doodads,sprites}=sections(bytes)
  const {columns,rows}=dimensions(width,height)
  if(lookup.length!==8*32768*16)throw Error('地形属性表不完整')
  const grid=new Uint8Array(width*height*2)
  // A shorter subsequent MTXM overlays its prefix on the previous section.
  if(!tiles.some(t=>t.length>=grid.length))throw Error('地图的地面格子不完整')
  for(const layer of tiles)grid.set(layer.subarray(0,grid.length))
  const starts:Pos[]=[],minerals:Pos[]=[],vents:Pos[]=[]
  for(const entries of objects){
    if(entries.length%36!==0)throw Error('地图中的单位记录不完整')
    const units=numeric(entries)
    for(let p=0;p<entries.length;p+=36){
      const type=units.getUint16(p+8,true)
      const list=type===214?starts:type===188?vents:type>=176&&type<=178?minerals:null
      if(!list)continue
      const x=units.getUint16(p+4,true)*2,y=units.getUint16(p+6,true)*2
      if(x>=columns*16||y>=rows*16)throw Error('出生点或资源点超出地图')
      list.push({x,y})
      if(starts.length>8||minerals.length>1024||vents.length>256)throw Error('出生点或资源点过多')
    }
  }
  if(starts.length<2||!minerals.length)throw Error('需要至少两个出生点和矿点的对战地图')
  const count=columns*rows,tileIds=numeric(grid)
  const sourceTiles=new Uint16Array(width*height)
  const walk=new Uint8Array(count),ramps=new Uint8Array(count),water=new Uint8Array(count)
  const elevation=new Uint8Array(count),blocksView=new Uint8Array(count)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const tile=y*width+x
    sourceTiles[tile]=tileIds.getUint16(2*tile,true)
    const key=sourceTiles[tile]&0x7fff
    const row=(era*32768+key)*16,origin=y*4*columns+x*4
    for(let j=0;j<16;j++){
      const bits=lookup[row+j],i=origin+(j>>2)*columns+(j&3)
      if(bits===255)throw Error('地形属性表无对应图块，编号 '+key)
      walk[i]=bits&1
      elevation[i]=(bits>>1)&3
      blocksView[i]=(bits>>3)&1
      ramps[i]=(bits>>4)&1
      water[i]=bits&32?1:bits&64?2:0
    }
  }
  blendBanks(water,walk,columns,rows)
  const art:FieldArt={era,width,height,walk,water,elevation,tiles:sourceTiles,
    doodads:decorations(width,height,doodads,sprites)}
  return {columns,rows,walk,elevation,ramps,water,blocksView,starts,minerals,vents,biome:fieldBiome(art),art}
}
