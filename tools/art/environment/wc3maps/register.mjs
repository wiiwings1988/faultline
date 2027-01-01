// Compile only data bindings. Identity is pinned to the catalog digest,
// brush order and the geometry package's own survey key, not filenames.
import {readFileSync,writeFileSync,readdirSync,existsSync,openSync,readSync,closeSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {CLASSIC_MAP_ROWS} from '../../../../src/presentation/maps/catalog.generated.ts'
import {SC2_SCENES} from '../../../../src/presentation/maps/sc2-scenes.generated.mjs'

const here=fileURLToPath(new URL('.',import.meta.url))
const root=join(here,'../../../..')
const folder=join(root,'src/presentation/maps')
const readJson=file=>JSON.parse(readFileSync(file,'utf8'))
const audit=readJson(join(root,'.work/wc3/scenery/audit.json')).summary
const names=new Set(['local','training','lab','storm','coastal','ashes',...SC2_SCENES.map(s=>s.id)])
// The original profile predates the profiles directory.
const paths=[join(here,'glacial.json')]
const directory=join(here,'profiles')
if(existsSync(directory))for(const file of readdirSync(directory).sort())if(file.endsWith('.json'))paths.push(join(directory,file))

function readHeader(file){
  const fd=openSync(file,'r')
  function read(n){
    const buf=Buffer.alloc(n)
    if(readSync(fd,buf,0,n,null)!==n)throw Error('Truncated WC3 terrain')
    return buf
  }
  try{return JSON.parse(read(read(4).readUInt32LE()).toString())}finally{closeSync(fd)}
}
const results=[]
for(const file of paths){
  const {id,map,revision,views,title,tileset}=readJson(file)
  if(!map||!id)throw Error('Incomplete WC3 profile '+file)
  if(!/^[a-z][a-z0-9-]+$/.test(id)||names.has(id)||!/^[0-9]+$/.test(revision))throw Error('Invalid or duplicate terrain profile '+id)
  names.add(id)
  const input='assets/environment/wc3-maps/'+id+'/'+revision+'/terrain.bin'
  const digest=createHash('sha256').update(readFileSync(join(root,'map/wc3',map))).digest('hex')
  const found=CLASSIC_MAP_ROWS.filter(r=>r[0].startsWith('wc3_')&&r[16]===digest.slice(0,12))
  const record=found.find(r=>r[2]===map.split('/').pop())??(found.length===1?found[0]:null)
  const row=audit.find(r=>r.file===map)
  if(!record||!row)throw Error('Unknown catalog or survey binding '+id)
  const [,,,,,,catalog,blob,w,h,seats]=record
  if(!Array.isArray(views)||!views.some(v=>v[0]==='base')||views.some(([key,label,x,y])=>
    !key||!label||key!=='base'&&!(x>=0&&x<w&&y>=0&&y<h)))throw Error('Invalid WC3 cameras '+id)
  if(existsSync(join(root,input))){
    const t=readHeader(join(root,input))
    if(t.w!==w||t.h!==h||t.key!==row.key||t.tiles.join()!==row.palette.join())throw Error('WC3 surface mismatch '+id)
  }
  const pack='presentation/maps/packs/wc-ground-'+id+'.js'
  results.push({id,title:title??record[1],family:'WC3',aliases:{},w,h,seats,key:row.key,pack,input,catalog,blob,views,tileset})
}
for(const p of results){
  const module=join(root,'src',p.pack.replace(/\.js$/,'.mjs'))
  const code="// PLACEHOLDER_WC3. Generated local data binding.\nimport terrain from '../../../../"+p.input+"'\nexport default terrain\n"
  if(!existsSync(module)||readFileSync(module,'utf8')!==code)writeFileSync(module,code)
}
const registry=join(folder,'wc-scenes.generated.mjs')
const source='// PLACEHOLDER_WC3. Generated from WC3 terrain profiles.\nexport const WC_SCENES = '+JSON.stringify(results,null,2)+'\n'
if(!existsSync(registry)||readFileSync(registry,'utf8')!==source)writeFileSync(registry,source)
console.log(results.map(({id,w,h,seats})=>({id,w,h,seats})))
