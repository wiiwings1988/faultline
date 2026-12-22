import type {FieldArt} from '../domain/shared.ts'

type Placement=FieldArt['doodads'][number]
type Json=Record<string,unknown>
const spriteFlag=0x1000
// Bound object expansion even for a malformed file with many repeated sections.
const maxPerLayer=65536

// DD2 stores editor anchors in source pixels. THG2 may contain unit records
// as well as environment sprites. Only the latter enter the scenery lookup.
// https://www.starcraftai.com/map-making/chk-format
export function decorations(width:number,height:number,dd2:Uint8Array[],thg2:Uint8Array[]){
  const out:Placement[]=[]
  function add(parts:Uint8Array[],sprite:boolean){
    const size=sprite?10:8
    let remaining=maxPerLayer
    for(const bytes of parts){
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
      for(let i=0;i+size<=bytes.byteLength;i+=size){
        if(sprite&&!(view.getUint16(i+8,true)&spriteFlag))continue
        const code=view.getUint16(i,true)
        const x=view.getUint16(i+2,true),y=view.getUint16(i+4,true)
        if(x>=width*32||y>=height*32)continue
        out.push({code,x:x*2,z:y*2,sprite})
        if(--remaining===0)return
      }
    }
  }
  add(dd2,false)
  add(thg2,true)
  return out
}

// Index order follows the low three bits of the ERA section.
const families=[
  ['badlands','荒原','荒地'],['platform','spaceplatform','orbital','太空平台','空间平台'],
  ['install','installation','facility','室内设施','室内','设施'],
  ['ashworld','ash','volcanic','熔岩','灰烬','火山'],
  ['jungle','丛林','雨林'],['desert','沙漠'],['ice','arctic','glacier','冰原','冰雪'],
  ['twilight','暮光','黄昏'],
]
function eraOf(value:unknown){
  if(typeof value==='number')return Number.isInteger(value)&&value>=0&&value<8?value:undefined
  if(typeof value!=='string')return
  const token=value.trim().toLowerCase().replace(/[ _-]/g,'')
  if(/^[0-7]$/.test(token))return Number(token)
  const n=families.findIndex(names=>names.includes(token))
  return n<0?undefined:n
}

function jsonPlacements(width:number,height:number,file:Json){
  const out:Placement[]=[]
  function add(items:unknown,sprites:boolean){
    if(!Array.isArray(items))return
    for(let i=0;i<Math.min(items.length,maxPerLayer);i++){
      const entry=items[i]
      if(!entry||typeof entry!=='object'||Array.isArray(entry))continue
      const {x,y,id,code,typeId,flags}=entry as Json
      const sprite=sprites||entry.sprite===true
      if(sprite&&flags!==undefined&&(typeof flags!=='number'||!(flags&spriteFlag)))continue
      if(typeof x!=='number'||typeof y!=='number'||!(x>=0&&x<width*32&&y>=0&&y<height*32))continue
      if(typeof id==='string'&&/^D\d{2}-\d{2}$/.test(id)){
        out.push({id,code:-1,x:x*2,z:y*2})
        continue
      }
      const key=code??typeId??id
      if(typeof key==='number'&&Number.isInteger(key)&&key>=0&&key<=65535)
        out.push({code:key,x:x*2,z:y*2,sprite})
    }
  }
  add(file.doodads,false)
  add(file.sprites,true)
  return out
}

export function jsonArt(file:Json,width:number,height:number,walk:Uint8Array,water:Uint8Array,
  cells?:Uint8Array,labels?:string[]):FieldArt|undefined{
  const era=eraOf(file.era)??eraOf(file.tileset)
  const doodads=jsonPlacements(width,height,file)
  // Older project exports can have both the original 16-bit tile numbers
  // and a coarser 8-bit terrain legend. Keep both for the visual layer.
  const raw=file.tiles
  const tiles=Array.isArray(raw)&&raw.length===width*height&&raw.every(n=>Number.isInteger(n)&&n>=0&&n<=65535)
    ?Uint16Array.from(raw):undefined
  if(era===undefined&&!cells&&!tiles&&!doodads.length)return
  return {era,width,height,walk,water,cells,labels,tiles,doodads}
}
