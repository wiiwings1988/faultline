import {unpackSector} from './unpack-sector.ts'

// Classic MPQ headers (format versions 0 and 1).
// https://www.zezula.net/en/mpq/mpqformat.html
const signature=0x1a51504d, userHeader=0x1b51504d
const packed=0x300, encrypted=0x10000, adjustKey=0x20000
const patch=0x100000, single=0x1000000, deleted=0x2000000, checksums=0x4000000, exists=0x80000000
const maxScenario=16*1024*1024, maxEntries=262144
const view=(a:Uint8Array)=>new DataView(a.buffer,a.byteOffset,a.byteLength)

function range(bytes:Uint8Array,start:number,size:number){
  if(start<0||size<0||start>bytes.length-size)throw Error('地图包有缺失或越界的数据')
  return bytes.subarray(start,start+size)
}

// The five MPQ lookup pages are fixed by the archive format. All keys used
// below are derived from the two standard table labels and the scenario name.
function makePages(){
  const pages=new Uint32Array(1280)
  let seed=0x100001
  const next=()=>{seed=(seed*125+3)%0x2aaaab;return seed&65535}
  for(let i=0;i<256;i++)for(let j=i;j<pages.length;j+=256)pages[j]=next()*65536+next()
  return pages
}
const pages=makePages()
function nameHash(upper:string,page:1|2|3){
  let a=0x7fed7fed,b=0xeeeeeeee
  for(let i=0;i<upper.length;i++){
    const ch=upper.charCodeAt(i)
    a=(pages[256*page+ch]^(a+b))>>>0
    b=(33*b+a+ch+3)>>>0
  }
  return a
}
function decode(bytes:Uint8Array,key:number){
  // Work on a copy, including when the caller passes a Node Buffer view.
  // A partial word at the end of an encrypted sector is stored literally.
  const result=new Uint8Array(bytes),data=view(result)
  let state=0xeeeeeeee
  for(let p=0;p+4<=result.length;p+=4){
    state=(state+pages[1024+(key&255)])>>>0
    const plain=(data.getUint32(p,true)^(key+state))>>>0
    data.setUint32(p,plain,true)
    key=(((~key<<21)+0x11111111)|(key>>>11))>>>0
    state=(33*state+plain+3)>>>0
  }
  return result
}

function archiveStart(input:Uint8Array){
  const file=view(input)
  for(let p=0;p<=input.length-32;p+=512){
    const id=file.getUint32(p,true)
    if(id===signature)return p
    if(id===userHeader){
      const offset=p+file.getUint32(p+8,true)
      if(offset>=p+16&&offset<=input.length-32&&file.getUint32(offset,true)===signature)return offset
    }
  }
  throw Error('未找到有效的 SCM / SCX 地图包')
}

function scenarioBlock(input:Uint8Array){
  const start=archiveStart(input)
  const header=view(input.subarray(start))
  const version=header.getUint16(12,true),shift=header.getUint16(14,true)
  const headerSize=header.getUint32(4,true),size=header.getUint32(8,true)
  if(version>1||shift>15)throw Error('暂不支持此地图包版本或扇区大小')
  if(headerSize<(version===1?44:32)||size<headerSize)throw Error('地图包头长度异常')
  const archive=range(input,start,size)
  // Browser imports are limited to archives smaller than 4 GiB. A v1
  // extended block table, if present, must use a zero high word for the CHK.
  if(version===1&&(header.getUint32(36,true)||header.getUint32(40,true)))
    throw Error('地图包的扩展偏移量超出文件范围')
  function directory(name:'HASH'|'BLOCK',pos:number){
    const offset=header.getUint32(pos,true),count=header.getUint32(pos+8,true)
    if(offset<headerSize||!count||count>maxEntries)throw Error('地图包目录异常')
    return view(decode(range(archive,offset,count*16),nameHash('('+name+' TABLE)',3)))
  }
  const hashes=directory('HASH',16),blocks=directory('BLOCK',20)
  const path='STAREDIT\\SCENARIO.CHK'
  const a=nameHash(path,1),b=nameHash(path,2)
  let index=-1
  for(let pos=0;pos<hashes.byteLength;pos+=16){
    if(hashes.getUint32(pos,true)!==a||hashes.getUint32(pos+4,true)!==b)continue
    const candidate=hashes.getUint32(pos+12,true)
    if(candidate>=blocks.byteLength/16)continue
    index=candidate
    if(hashes.getUint16(pos+8,true)===0)break
  }
  if(index<0)throw Error('地图包缺少 scenario.chk')
  const high=version===1?header.getUint32(32,true):0
  if(high&&view(range(archive,high+index*2,2)).getUint16(0,true))throw Error('场景偏移量超出文件范围')
  const pos=index*16,offset=blocks.getUint32(pos,true),stored=blocks.getUint32(pos+4,true)
  const length=blocks.getUint32(pos+8,true),flags=blocks.getUint32(pos+12,true)
  if(!(flags&exists)||(flags&(deleted|patch)))throw Error('地图包没有完整的场景数据')
  if(!length||length>maxScenario||!stored||offset<headerSize)throw Error('地图场景为空或超过 16 MB 限制')
  const key=nameHash('SCENARIO.CHK',3)
  return {bytes:range(archive,offset,stored),length,flags,sector:512*2**shift,
    fileKey:flags&adjustKey?((key+offset)^length)>>>0:key}
}

/** Read only the conventional map scenario. No listfile enumeration, script
 * execution, file-system access or archive-specific fallback to stored maps. */
export async function readScenario(input:Uint8Array):Promise<Uint8Array>{
  const {bytes,length,flags,sector,fileKey}=scenarioBlock(input)
  const units=flags&single?1:Math.ceil(length/sector)
  const hasTable=!(flags&single)&&!!(flags&packed)
  let offsets:DataView|undefined
  if(hasTable){
    const tableSize=4*(units+1+(flags&checksums?1:0))
    const table=range(bytes,0,tableSize)
    offsets=view(flags&encrypted?decode(table,fileKey-1):table)
    if(offsets.getUint32(0,true)<tableSize)throw Error('地图场景扇区目录异常')
  }else if(!(flags&packed)&&bytes.length!==length)throw Error('地图场景长度不一致')

  const result=new Uint8Array(length)
  for(let i=0;i<units;i++){
    const destination=i*sector
    const expected=flags&single?length:Math.min(sector,length-destination)
    const begin=offsets?offsets.getUint32(i*4,true):destination
    const end=offsets?offsets.getUint32((i+1)*4,true):flags&single?bytes.length:begin+expected
    if(end<=begin||end-begin>expected)throw Error('地图场景扇区长度异常')
    const data=range(bytes,begin,end-begin)
    const raw=flags&encrypted?decode(data,(fileKey+i)>>>0):data
    const block=raw.length===expected?raw:await unpackSector(raw,expected,flags)
    if(block.length!==expected)throw Error('地图场景解压后长度不符')
    result.set(block,destination)
  }
  return result
}
