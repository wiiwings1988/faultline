import {createHash} from 'node:crypto'
import {readFile,stat} from 'node:fs/promises'
import {resolve,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createCanvas,loadImage} from '@napi-rs/canvas'

export const root=fileURLToPath(new URL('../../../',import.meta.url))
export const output=resolve(root,'.work/model-generation')
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
const sheet='docs/units/marine/Marine-09-Study.png'

// This canvas decoder can misidentify a signed PNG containing XML in its
// ancillary chunks as SVG. Feed it only PNG raster and colour chunks. The
// original study, including its provenance, is never rewritten.
function raster(bytes){
  if(bytes.readUInt16BE(0)===0xffd8)return bytes
  const keep=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','sRGB','cHRM','iCCP'])
  const pieces=[bytes.subarray(0,8)]
  for(let i=8;i+12<=bytes.length;){
    const end=i+bytes.readUInt32BE(i)+12
    if(end>bytes.length)break
    const kind=bytes.toString('ascii',i+4,i+8)
    if(keep.has(kind))pieces.push(bytes.subarray(i,end))
    if(kind==='IEND')return Buffer.concat(pieces)
    i=end
  }
  throw Error('PNG 数据不完整')
}

// Match the window used for the hero in UnitShowcase. Never send the whole
// three-view sheet as a single-image prompt, which can produce three models.
export async function inputFile(path){
  const source=resolve(root,path||sheet)
  const st=await stat(source)
  if(!st.isFile()||!st.size||st.size>20*1024*1024)throw Error('请选取 20 MB 以内的单张 PNG 或 JPEG 图片')
  const bytes=await readFile(source)
  if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&bytes.readUInt16BE(0)!==0xffd8)
    throw Error('输入仅接受 PNG 或 JPEG')
  const image=await loadImage(raster(bytes))
  const hero=source===resolve(root,sheet)
  if(hero&&(image.width!==1672||image.height!==941))throw Error('09 方向图尺寸已变，需重新确认主视图区间')
  const width=hero?1030:image.width,height=image.height
  if(Math.min(width,height)<128||Math.max(width,height)>5000)throw Error('单边尺寸须在 128 到 5000 像素之间')
  const canvas=createCanvas(width,height)
  canvas.getContext('2d').drawImage(image,0,0,width,height,0,0,width,height)
  // PNG encoding strips EXIF, path information and metadata across providers.
  const pixels=canvas.toBuffer('image/png')
  if(pixels.length>6*1024*1024)throw Error('无元数据 PNG 超过 6 MB，需使用更小的源图')
  return {source:relative(root,source),width,height,hero,bytes:pixels,sha256:sha256(pixels)}
}
