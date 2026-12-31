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
// below are derived from the two standard table labels and the selected map member name.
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
  throw Error('未找到有效的 MPQ 地图包')
}

type LayoutMember = 'STAREDIT\\SCENARIO.CHK' | 'WAR3MAP.W3E' | 'WAR3MAP.WPM' | 'WAR3MAP.DOO' | 'WAR3MAPUNITS.DOO' | 'WAR3MAP.W3B'

type MpqDirectory = {
  archive: Uint8Array
  header: DataView
  version: number
  shift: number
  headerSize: number
  hashes: DataView
  blocks: DataView
}

function openMpqDirectory(input: Uint8Array): MpqDirectory {
  const start=archiveStart(input)
  const header=view(input.subarray(start))
  const version=header.getUint16(12,true),shift=header.getUint16(14,true)
  if(version>1||shift>15)throw Error('暂不支持此地图包版本或扇区大小')
  const minHeaderSize=version===1?44:32
  if(input.length-start<minHeaderSize)throw Error('地图包头长度异常')
  // Vexorian WC3MapOptimizer / Spazzler stamps 'VxOP' (0x504f7856) or 0 into headerSize/archiveSize;
  // Storm.dll uses the canonical v0/v1 header length and remaining file span.
  const archive=range(input,start,input.length-start)
  if(version===1&&(header.getUint32(36,true)||header.getUint32(40,true)))
    throw Error('地图包的扩展偏移量超出文件范围')
  function directory(name:'HASH'|'BLOCK',pos:number){
    const offset=header.getUint32(pos,true),count=header.getUint32(pos+8,true)
    if(offset<minHeaderSize||offset>=archive.length||!count||count>maxEntries)throw Error('地图包目录异常')
    const wanted=count*16
    const avail=Math.min(wanted,archive.length-offset)
    if(avail<16)throw Error('地图包目录异常')
    const decrypted=decode(range(archive,offset,avail&~3),nameHash('('+name+' TABLE)',3))
    if(decrypted.byteLength===wanted)return view(decrypted)
    const padded=new Uint8Array(Math.floor(avail/16)*16)
    padded.set(decrypted.subarray(0,padded.byteLength))
    return view(padded)
  }
  return {
    archive,
    header,
    version,
    shift,
    headerSize: minHeaderSize,
    hashes: directory('HASH',16),
    blocks: directory('BLOCK',20),
  }
}

export function normalizeMpqPath(rawPath: string): string {
  return rawPath.trim().replace(/\//g, '\\').replace(/^\\+/, '').toUpperCase()
}

function findBlockInDirectory(dir: MpqDirectory, normalizedUpperPath: string, limitBytes = maxScenario) {
  const {archive, header, version, shift, headerSize, hashes, blocks} = dir
  const a=nameHash(normalizedUpperPath,1),b=nameHash(normalizedUpperPath,2)
  let index=-1
  for(let pos=0;pos<hashes.byteLength;pos+=16){
    if(hashes.getUint32(pos,true)!==a||hashes.getUint32(pos+4,true)!==b)continue
    const candidate=hashes.getUint32(pos+12,true)
    if(candidate>=blocks.byteLength/16)continue
    index=candidate
    if(hashes.getUint16(pos+8,true)===0)break
  }
  if(index<0)return undefined
  const high=version===1?header.getUint32(32,true):0
  if(high&&view(range(archive,high+index*2,2)).getUint16(0,true))return undefined
  const pos=index*16,offset=blocks.getUint32(pos,true),stored=blocks.getUint32(pos+4,true)
  const length=blocks.getUint32(pos+8,true),flags=blocks.getUint32(pos+12,true)
  if(!(flags&exists)||(flags&(deleted|patch)))return undefined
  if(!length||length>limitBytes||!stored||offset<headerSize||offset+stored>archive.length)return undefined
  const baseName=normalizedUpperPath.substring(normalizedUpperPath.lastIndexOf('\\')+1)
  const key=nameHash(baseName,3)
  return {bytes:range(archive,offset,stored),length,flags,sector:512*2**shift,
    fileKey:flags&adjustKey?((key+offset)^length)>>>0:key}
}

async function unpackBlock(block: NonNullable<ReturnType<typeof findBlockInDirectory>>): Promise<Uint8Array> {
  const {bytes,length,flags,sector,fileKey}=block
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
    const chunk=raw.length===expected?raw:await unpackSector(raw,expected,flags)
    if(chunk.length!==expected)throw Error('地图场景解压后长度不符')
    result.set(chunk,destination)
  }
  return result
}

/** Read only the conventional map scenario. No listfile enumeration, script
 * execution, file-system access or archive-specific fallback to stored maps. */
export async function readScenario(input:Uint8Array):Promise<Uint8Array>{
  return readLayoutMember(input,'STAREDIT\\SCENARIO.CHK')
}

export async function readLayoutMember(input:Uint8Array,path:LayoutMember):Promise<Uint8Array>{
  const dir=openMpqDirectory(input)
  const found=findBlockInDirectory(dir,path)
  if(!found)throw Error('地图包缺少 '+path.substring(path.lastIndexOf('\\')+1).toLowerCase())
  return unpackBlock(found)
}

/**
 * Reusable MPQ reader session for probing multiple internal members in O(1)
 * via (HashA, HashB) even when map optimizers stripped `(listfile)`.
 */
export class MpqArchiveReader {
  private readonly dir: MpqDirectory

  constructor(input: Uint8Array) {
    this.dir = openMpqDirectory(input)
  }

  has(rawPath: string, limitBytes = maxScenario): boolean {
    const norm = normalizeMpqPath(rawPath)
    return Boolean(norm && findBlockInDirectory(this.dir, norm, limitBytes))
  }

  async tryRead(rawPath: string, limitBytes = maxScenario): Promise<Uint8Array | undefined> {
    const norm = normalizeMpqPath(rawPath)
    if (!norm) return undefined
    const block = findBlockInDirectory(this.dir, norm, limitBytes)
    if (!block) return undefined
    try {
      return await unpackBlock(block)
    } catch {
      return undefined
    }
  }
}
