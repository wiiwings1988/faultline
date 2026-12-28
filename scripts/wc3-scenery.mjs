// Local visual sidecars for user-supplied melee layouts. Do not change the
// catalog, importer, room payload, simulation or script execution policy.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {readLayoutMember as member} from '../src/platform/mpq.ts'
import {parseWarcraftSections,readWarcraftCustomTrees} from '../src/platform/wc3-map.ts'
import {sceneryKey} from '../src/presentation/stage/environment/warcraft-scenery-key.mjs'

const dir=resolve(fileURLToPath(new URL('..',import.meta.url)))
const out=join(dir,'.work/wc3/scenery')
const maps=join(dir,'map/wc3')
const bytes=a=>Buffer.from(a).toString('base64')
const round=n=>Math.round(n*10000)/10000

export async function readScenery(raw){
  const [land,path,doo,units,custom]=await Promise.all(['W3E','WPM','DOO','UNITS.DOO','W3B'].map((id,i)=>{
    const p=member(raw,i===3?'WAR3MAPUNITS.DOO':'WAR3MAP.'+id)
    return (i===4?p.catch(()=>null):p).then(v=>v&&Buffer.from(v))
  }))
  const {crosscraft,columns,rows}=parseWarcraftSections(land,path,doo,units,custom??undefined)
  const key=sceneryKey(crosscraft,columns,rows)
  const trees=readWarcraftCustomTrees(custom??undefined)
  const stride=land.readUInt32LE(4)===12?8:7
  // Local terrainart/water.slk, <tileset>Sha.height in WC tiles.
  const tileset=String.fromCharCode(land[8])
  const level=128*({A:-.6,G:-.6,D:-.75,O:-1.5}[tileset]??-.7)
  const n=land.readUInt32LE(13)
  const palette=Array.from({length:n},(_,i)=>land.toString('latin1',17+i*4,21+i*4))
  let off=17+n*4
  off+=4+land.readUInt32LE(off)*4
  const w=land.readUInt32LE(off),h=land.readUInt32LE(off+4)
  const ox=land.readFloatLE(off+8),oy=land.readFloatLE(off+12)
  off+=16
  const ground=new Uint8Array(w*h),water=new Uint8Array(columns*rows)
  const cliffs=new Uint8Array(w*h)
  const depths=new Float32Array(w*h)
  for(let i=0;i<w*h;i++){
    const p=off+i*stride
    ground[i]=land[p+4]&(stride===8?63:15)
    cliffs[i]=land[p+stride-1]>>>4
    const flags=stride===8?land.readUInt16LE(p+4):land[p+4]
    const height=(land.readUInt16LE(p)-8192)/4 + ((land[p+stride-1]&15)-2)*128
    const waterZ=((land.readUInt16LE(p+2)&16383)-8192)/4+level
    depths[i]=flags&(stride===8?256:64)?waterZ-height:-1
  }
  let shallow=0,flooded=0
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    const row=Math.floor((rows-y-.5)*4/3)
    const flags=path[16+row*(w-1)*4+Math.floor((x+.5)*4/3)]
    const depth=depths[Math.round((rows-y-.5)/3)*w+Math.round((x+.5)/3)]
    if(depth<=0)continue
    const shoal=!(flags&66) && (flags&8) && depth<=55
    water[y*columns+x]=shoal?2:1
    flooded++
    if(shoal)shallow++
  }
  const version=doo.readUInt32LE(4),sub=doo.readUInt32LE(8),count=doo.readUInt32LE(12)
  const planted=[],props=[]
  let pos=16
  for(let i=0;i<count;i++){
    const code=doo.toString('latin1',pos,pos+4),variant=doo.readUInt32LE(pos+4)
    const x=Math.round((doo.readFloatLE(pos+8)-ox)*.375)
    const y=Math.round(rows*16-(doo.readFloatLE(pos+12)-oy)*.375)
    const transform=[20,24,28,32].map(d=>round(doo.readFloatLE(pos+d)))
    pos+=36
    if(sub>=11||/^[0-z]{4}$/.test(doo.toString('latin1',pos,pos+4)))pos+=4
    const flags=doo[pos++],life=doo[pos++]
    if(version>=8){
      pos+=4
      let drops=doo.readUInt32LE(pos);pos+=4
      while(drops--){const length=doo.readUInt32LE(pos);pos+=4+8*length}
    }
    pos+=4
    if(!flags||!life||x<0||x>=columns*16||y<0||y>=rows*16||!transform.every(Number.isFinite))continue
    if(trees.has(code))planted.push([code,variant,x,y,...transform])
    else if(!/^YT(p.|f.)$/.test(code))props.push([code,variant,x,y,...transform])
  }
  if(planted.length!==crosscraft.trees.length)throw Error('tree layout differs')
  const depth=bytes(Uint8Array.from(depths,d=>d>0?Math.max(1,Math.min(255,Math.round(d))):0))
  return {key,shallow,flooded,scene:{tileset,columns,rows,palette,cliffs:bytes(cliffs),ground:bytes(ground),water:bytes(water),depth,planted,props}}
}

async function main(){
  await mkdir(out,{recursive:true})
  const files=[]
  for(const fold of (await readdir(maps)).sort()){
    if(!/^0[123]-/.test(fold))continue
    for(const f of (await readdir(join(maps,fold))).sort())if(/\.w3[xm]$/i.test(f))files.push(join(fold,f))
  }
  const index={},summary=[],failures=[]
  for(const file of files){
    try{
      const {key,shallow,flooded,scene}=await readScenery(await readFile(join(maps,file)))
      const data=gzipSync(Buffer.from(JSON.stringify(scene)))
      if(!index[key]){
        await writeFile(join(out,key+'.gz'),data)
        index[key]='presentation/stage/environment/wc3-scenes/'+key+'.js'
      }
      const record={file,key,shallow,flooded,palette:scene.palette,trees:scene.planted.length,props:scene.props.length}
      summary.push(record)
      if(/echoisles|twistedmeadows|banditridge/i.test(file))console.log(record)
    }catch(e){failures.push([file,e.message])}
  }
  if(!summary.length)throw Error('WC3 scenery catalogue empty')
  await writeFile(join(out,'audit.json'),JSON.stringify({version:3,summary,failures},null,1))
  await writeFile(join(out,'index.json'),JSON.stringify(index))
  console.log('WC scenery',summary.length,'maps',Object.keys(index).length,'unique',failures.length,'unavailable')
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main()
