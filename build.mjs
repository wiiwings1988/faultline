import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {readdir,readFile} from 'node:fs/promises'
import {join,relative,resolve,sep} from 'node:path'
import ts from 'typescript'
import {publish} from './scripts/publish-build.mjs'
import {checkVoiceDelivery, printVoiceReport} from './scripts/check-voices.mjs'
import {voiceReport} from './scripts/voice-report.mjs'
import {checkVoiceOutput} from './scripts/voice-pack.mjs'
import {appendWc3Packs, localWc3Media, prepareWc3Packs} from './scripts/wc3-packs.mjs'
import {appendSc2RallyPacks} from './scripts/sc2-rally-packs.mjs'
import {appendOrderWaypoints} from './scripts/order-waypoint-packs.mjs'
import {appendOrderClicks} from './scripts/order-click-packs.mjs'
import {appendSc2WorkerEffects} from './scripts/sc2-worker-effects.mjs'
import {appendSc2BuildingSplats} from './scripts/sc2-building-splats.mjs'
import {appendSc2AbilityArt} from './scripts/sc2-ability-art.mjs'
import {appendLocalWc3Scores} from './scripts/wc3-match-music.mjs'
import {localRecords} from './src/platform/tavern-records.mjs'

const WEB_BINARY = process.env.FAULTLINE_WEB_BINARY === '1'
const LOCAL_MEDIA = process.env.FAULTLINE_LOCAL_MEDIA === '1' || (!WEB_BINARY && !process.env.FAULTLINE_OUT_DIR)
const common={bundle:true,preserveSymlinks:true,write:false,minify:true,charset:'utf8',target:'es2022',metafile:true}
const loader={'.glb':'binary','.bin':'binary','.webp':'dataurl','.png':'dataurl','.jpg':'dataurl',
  '.wav':'dataurl','.mp3':'dataurl','.ogg':'dataurl'}
const read=path=>readFile(path,'utf8')

const isAlwaysLazy=file=>
  file === 'presentation/models/human-enamel-hd.js' ||
  file.startsWith('presentation/models/packs/') ||
  file.startsWith('presentation/effects/packs/') ||
  file.startsWith('presentation/sc2/packs/') ||
  file.startsWith('presentation/sc2/campaign-packs/') ||
  file.startsWith('presentation/maps/packs/') ||
  file.startsWith('presentation/ui/pages/') ||
  (file.startsWith('presentation/ui/') && file.endsWith('.css'))

function modulePath(file){
  const local=file.replace(/^(?:\.\.\/)*node_modules\//,'vendor/')
  if(!/^(src|vendor)\//.test(local))throw Error('Module outside project: '+file)
  return local.replace(/^src\//,'').replace(/\.(ts|mjs|js)$/,'.js')
}

async function listDirFiles(dir, match){
  const entries=await readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const found=[]
  for(const entry of entries){
    const full=join(dir,entry.name).split(sep).join('/')
    if(entry.isDirectory())found.push(...await listDirFiles(full,match))
    else if(match(full,entry.name))found.push(full)
  }
  return found.sort()
}

async function discoverPacks(){
  const modelPacks=await listDirFiles('src/presentation/models/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  const vfxPacks=await listDirFiles('src/presentation/effects/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  const sc2Packs=await listDirFiles('src/presentation/sc2/packs',(full,name)=>/\.(ts|mjs|js)$/.test(name)&&!full.includes('/ui/'))
  const scenePacks=await listDirFiles('src/presentation/ui/pages/main-menu/scene/packs',(_full,name)=>/\.(ts|mjs|js)$/.test(name))
  // PLACEHOLDER_SC2. The private study is optional, and only belongs to this local build.
  const belShir=!WEB_BINARY&&!process.env.FAULTLINE_OUT_DIR&&existsSync('assets/environment/belshir/01/scene.bin')
  const mapPacks=await listDirFiles('src/presentation/maps/packs',(_full,name)=>
    /\.(ts|mjs|js)$/.test(name)&&(name!=='belshir-01.mjs'||belShir))
  const extraPacks=['src/presentation/models/human-enamel-hd.ts']
  return [...modelPacks,...vfxPacks,...sc2Packs,...scenePacks,...mapPacks,...extraPacks]
}

async function discoverUiPages(){
  const entries=await readdir('src/presentation/ui/pages',{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const pages=[]
  for(const entry of entries){
    if(!entry.isDirectory())continue
    for(const ext of ['ts','mjs','js']){
      const candidate=`src/presentation/ui/pages/${entry.name}/index.${ext}`
      const ok=await readFile(candidate).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e})
      if(ok){pages.push(candidate);break}
    }
  }
  return pages.sort()
}

async function discoverUiStyles(){
  return listDirFiles('src/presentation/ui',(_full,name)=>name.endsWith('.css'))
}

// Replace the 3 shared 5.73 MiB PNGs in authored Low GLBs with 128px Micro-WebP (~35 KiB total)
// in memory during bundling, leaving assets/units/**/*.glb untouched on disk for check-soldier.mjs.
function injectAuthoredMicroMips(glbBuf, microByIdx){
  if(glbBuf.readUInt32LE(0)!==0x46546c67||glbBuf.readUInt32LE(4)!==2)return glbBuf
  const jlen=glbBuf.readUInt32LE(12)
  const gltf=JSON.parse(glbBuf.toString('utf8',20,20+jlen))
  const boff=20+jlen
  const blen=glbBuf.readUInt32LE(boff)
  const binChunk=glbBuf.subarray(boff+8,boff+8+blen)
  const images=gltf.images??[]
  if(images.length!==3)return glbBuf

  const oldBvs=gltf.bufferViews??[]
  const imgBvToIdx=new Map()
  images.forEach((im,idx)=>{if(im.bufferView!==undefined)imgBvToIdx.set(im.bufferView,idx)})

  const newBvs=[]
  const chunks=[]
  let bytePos=0
  const oldToNew=new Map()

  const appendChunk=buf=>{
    const pad=(4-(bytePos%4))%4
    if(pad){chunks.push(Buffer.alloc(pad));bytePos+=pad}
    const start=bytePos
    chunks.push(buf)
    bytePos+=buf.length
    return start
  }

  oldBvs.forEach((bv,oldIdx)=>{
    if(imgBvToIdx.has(oldIdx))return
    const off=bv.byteOffset??0
    const slice=binChunk.subarray(off,off+bv.byteLength)
    const start=appendChunk(slice)
    oldToNew.set(oldIdx,newBvs.length)
    newBvs.push({...bv,buffer:0,byteOffset:start,byteLength:slice.length})
  })

  for(const acc of gltf.accessors??[]){
    if(acc.bufferView!==undefined)acc.bufferView=oldToNew.get(acc.bufferView)
  }

  const newImages=images.map((im,idx)=>{
    const micro=microByIdx[idx]
    const start=appendChunk(micro)
    const bvIdx=newBvs.length
    newBvs.push({buffer:0,byteOffset:start,byteLength:micro.length})
    const out={bufferView:bvIdx,mimeType:'image/webp'}
    if(im.name)out.name=im.name
    return out
  })

  const padEnd=(4-(bytePos%4))%4
  if(padEnd){chunks.push(Buffer.alloc(padEnd));bytePos+=padEnd}
  const newBin=Buffer.concat(chunks,bytePos)

  gltf.bufferViews=newBvs
  gltf.images=newImages
  if(gltf.buffers?.[0])gltf.buffers[0].byteLength=newBin.length

  let jsonBuf=Buffer.from(JSON.stringify(gltf),'utf8')
  const jpad=(4-(jsonBuf.length%4))%4
  if(jpad)jsonBuf=Buffer.concat([jsonBuf,Buffer.alloc(jpad,0x20)])

  const total=12+8+jsonBuf.length+8+newBin.length
  const hdr=Buffer.alloc(20)
  hdr.write('glTF',0,'ascii')
  hdr.writeUInt32LE(2,4)
  hdr.writeUInt32LE(total,8)
  hdr.writeUInt32LE(jsonBuf.length,12)
  hdr.writeUInt32LE(0x4e4f534a,16)
  const bhdr=Buffer.alloc(8)
  bhdr.writeUInt32LE(newBin.length,0)
  bhdr.writeUInt32LE(0x004e4942,4)
  return Buffer.concat([hdr,jsonBuf,bhdr,newBin],total)
}

function unwrapTsExpr(node){
  while(node&&(ts.isAsExpression(node)||ts.isSatisfiesExpression(node)||ts.isParenthesizedExpression(node))){
    node=node.expression
  }
  return node
}

function astToPlainJson(node){
  const n=unwrapTsExpr(node)
  if(!n)return undefined
  if(ts.isStringLiteralLike(n))return n.text
  if(ts.isNumericLiteral(n))return Number(n.text)
  if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(n.operand)){
    return -Number(n.operand.text)
  }
  if(n.kind===ts.SyntaxKind.TrueKeyword)return true
  if(n.kind===ts.SyntaxKind.FalseKeyword)return false
  if(n.kind===ts.SyntaxKind.NullKeyword)return null
  if(ts.isArrayLiteralExpression(n))return n.elements.map(el=>astToPlainJson(el))
  if(ts.isObjectLiteralExpression(n)){
    const out={}
    for(const prop of n.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const k=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:null
      if(k!==null)out[k]=astToPlainJson(prop.initializer)
    }
    return out
  }
  return undefined
}

function mimeForExt(absFile){
  if(absFile.endsWith('.webp'))return 'image/webp'
  if(absFile.endsWith('.jpg')||absFile.endsWith('.jpeg'))return 'image/jpeg'
  if(absFile.endsWith('.png'))return 'image/png'
  if(absFile.endsWith('.mp3'))return 'audio/mpeg'
  if(absFile.endsWith('.ogg'))return 'audio/ogg'
  if(absFile.endsWith('.wav'))return 'audio/wav'
  return 'application/octet-stream'
}

function packHeaderAndBlobs(headerObj, blobs, totalBlobBytes){
  const headerJson=Buffer.from(JSON.stringify(headerObj),'utf8')
  const lenBuf=Buffer.alloc(4)
  lenBuf.writeUInt32LE(headerJson.length,0)
  return Buffer.concat([lenBuf,headerJson,...blobs],4+headerJson.length+totalBlobBytes)
}

// Parse pure binary/texture/flipbook/VFX/audio pack .ts files into compact binary containers for HTTPS Worker decode
async function tryBuildBinaryPack(tsPath, microMips){
  const src=await read(tsPath)
  // Case 1: Pure single-GLB binary pack (export default bytes)
  const glbMatch=src.match(/^\/\/[^\n]*\nimport\s+bytes\s+from\s+'([^']+\.glb)'\s*\nexport\s+default\s+bytes\s*$/)
  if(glbMatch){
    const glbFile=resolve(join(tsPath,'..',glbMatch[1]))
    let raw=await readFile(glbFile)
    if(microMips&&/(?:SCV-01-Low|Reaper-01M-Field|Medic-01C-Low|Firebat-07-Low)\.glb$/.test(glbFile)){
      raw=injectAuthoredMicroMips(raw,microMips)
    }
    return {kind:'glb',ext:'.glb.bin',buffer:raw}
  }
  // Case 2: Texture dictionary pack (shared-tex-*.ts, human-enamel-hd.ts, or terrain-atlas-surfaces.mjs)
  if(tsPath.includes('/shared-tex-')||tsPath.endsWith('/human-enamel-hd.ts')||tsPath.endsWith('/terrain-atlas-surfaces.mjs')){
    const importMap=new Map()
    for(const m of src.matchAll(/^import\s+(\w+)\s+from\s+'([^']+\.(?:webp|png|jpg))'\s*$/gm)){
      importMap.set(m[1],resolve(join(tsPath,'..',m[2])))
    }
    if(!importMap.size)return null
    const entries=[]
    for(const m of src.matchAll(/['"]?([^'":,\s]+)['"]?\s*:\s*(\w+)/g)){
      const key=m[1],ident=m[2]
      if(importMap.has(ident))entries.push([key,importMap.get(ident)])
    }
    if(!entries.length){
      const shorthand=src.match(/export\s+default\s*\{([^}]+)\}/)
      if(shorthand){
        for(const raw of shorthand[1].split(',')){
          const ident=raw.trim()
          if(ident&&importMap.has(ident))entries.push([ident,importMap.get(ident)])
        }
      }
    }
    if(!entries.length)return null
    const meta=[]
    const blobs=[]
    let offset=0
    for(const [key,absFile] of entries){
      const buf=await readFile(absFile)
      meta.push([key,offset,buf.length,mimeForExt(absFile)])
      blobs.push(buf)
      offset+=buf.length
    }
    return {kind:'tex',ext:'.tex.bin',buffer:packHeaderAndBlobs(meta,blobs,offset)}
  }

  const isFlipbook=/\/flipbooks-[^/]+\.ts$/.test(tsPath)
  const isVfx=/\/vfx-(?:terran|menu-battle)\.ts$/.test(tsPath)
  const isAudio=/\/(?:sfx-|music-|advisor-|bgm-|voice-(?:zh|en)-)[^/]+\.ts$/.test(tsPath)
  if(!isFlipbook&&!isVfx&&!isAudio)return null

  const sf=ts.createSourceFile(tsPath,src,ts.ScriptTarget.Latest,false)
  const imports=new Map()
  let exportName=''
  let rootObj=null
  for(const st of sf.statements){
    if(ts.isImportDeclaration(st)&&st.importClause?.name&&ts.isStringLiteralLike(st.moduleSpecifier)){
      imports.set(st.importClause.name.text,resolve(join(tsPath,'..',st.moduleSpecifier.text)))
    }else if(ts.isVariableStatement(st)&&st.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)){
      for(const decl of st.declarationList.declarations){
        const init=unwrapTsExpr(decl.initializer)
        if(ts.isIdentifier(decl.name)&&init&&ts.isObjectLiteralExpression(init)){
          exportName=decl.name.text
          rootObj=init
        }
      }
    }else if(ts.isExportAssignment(st)&&!st.isExportEquals){
      const expr=unwrapTsExpr(st.expression)
      if(expr&&ts.isObjectLiteralExpression(expr)&&!rootObj)rootObj=expr
    }
  }
  if(!rootObj)return null

  const fileSlices=new Map()
  const blobs=[]
  let offset=0
  const addFileSlice=async absFile=>{
    const hit=fileSlices.get(absFile)
    if(hit)return hit
    const buf=await readFile(absFile)
    const rec=[offset,buf.length,mimeForExt(absFile)]
    fileSlices.set(absFile,rec)
    blobs.push(buf)
    offset+=buf.length
    return rec
  }

  // Case 3: HD Flipbook atlas packs (flipbooks-*.flip.bin)
  if(isFlipbook){
    let version='01',group='',texObj=null
    for(const prop of rootObj.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const k=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:''
      const val=unwrapTsExpr(prop.initializer)
      if(k==='version'&&val&&ts.isStringLiteralLike(val))version=val.text
      else if(k==='group'&&val&&ts.isStringLiteralLike(val))group=val.text
      else if(k==='textures'&&val&&ts.isObjectLiteralExpression(val))texObj=val
    }
    if(!texObj)return null
    const entries=[]
    for(const prop of texObj.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const key=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:''
      const val=unwrapTsExpr(prop.initializer)
      if(!key||!val||!ts.isObjectLiteralExpression(val))continue
      let ident='',cols=1,rows=1,prewarm=false
      for(const sub of val.properties){
        if(!ts.isPropertyAssignment(sub))continue
        const sk=ts.isIdentifier(sub.name)||ts.isStringLiteralLike(sub.name)?sub.name.text:''
        const sv=unwrapTsExpr(sub.initializer)
        if(sk==='url'&&sv&&ts.isIdentifier(sv))ident=sv.text
        else if(sk==='cols'&&sv&&ts.isNumericLiteral(sv))cols=Number(sv.text)
        else if(sk==='rows'&&sv&&ts.isNumericLiteral(sv))rows=Number(sv.text)
        else if(sk==='prewarm'&&sv)prewarm=sv.kind===ts.SyntaxKind.TrueKeyword
      }
      const absFile=imports.get(ident)
      if(!absFile)return null
      const [off,len,mime]=await addFileSlice(absFile)
      entries.push([key,off,len,mime,cols,rows,prewarm?1:0])
    }
    return {
      kind:'flip',
      ext:'.flip.bin',
      buffer:packHeaderAndBlobs({exportName,version,group,entries},blobs,offset),
    }
  }

  // Case 4: CASC VFX sprite atlas + emitter pack (vfx-terran.vfx.bin)
  if(isVfx){
    let texObj=null,emitters=null
    for(const prop of rootObj.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const k=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:''
      const val=unwrapTsExpr(prop.initializer)
      if(k==='textures'&&val&&ts.isObjectLiteralExpression(val))texObj=val
      else if(k==='emitters'&&val)emitters=astToPlainJson(val)
    }
    if(!texObj||!emitters)return null
    const entries=[]
    for(const prop of texObj.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const key=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:''
      const val=unwrapTsExpr(prop.initializer)
      if(!key||!val||!ts.isIdentifier(val))return null
      const absFile=imports.get(val.text)
      if(!absFile)return null
      const [off,len,mime]=await addFileSlice(absFile)
      entries.push([key,off,len,mime])
    }
    return {
      kind:'vfx',
      ext:'.vfx.bin',
      buffer:packHeaderAndBlobs({entries,emitters},blobs,offset),
    }
  }

  // Case 5: Multi-clip Audio packs (sfx-*, music-*, advisor-*, bgm-* -> .aud.bin)
  if(isAudio){
    const cues={}
    for(const prop of rootObj.properties){
      if(!ts.isPropertyAssignment(prop))continue
      const key=ts.isIdentifier(prop.name)||ts.isStringLiteralLike(prop.name)?prop.name.text:''
      const val=unwrapTsExpr(prop.initializer)
      if(!key||!val||!ts.isArrayLiteralExpression(val))return null
      const list=[]
      for(const el of val.elements){
        const item=unwrapTsExpr(el)
        if(!item||!ts.isIdentifier(item))return null
        const absFile=imports.get(item.text)
        if(!absFile)return null
        const [off,len]=await addFileSlice(absFile)
        list.push([off,len])
      }
      cues[key]=list
    }
    return {
      kind:'aud',
      ext:'.aud.bin',
      buffer:packHeaderAndBlobs({cues},blobs,offset),
    }
  }
  return null
}

function collectBootModules(inputs, entry='src/main.ts'){
  const visited=new Set()
  const queue=[entry]
  while(queue.length){
    const cur=queue.shift()
    if(visited.has(cur)||cur.startsWith('assets/'))continue
    const info=inputs[cur]
    if(!info)continue
    visited.add(cur)
    for(const edge of info.imports??[]){
      if(edge.kind==='dynamic-import')continue
      if(edge.path&&!edge.path.startsWith('assets/')&&!visited.has(edge.path)){
        queue.push(edge.path)
      }
    }
  }
  const boot=new Set([...visited].map(modulePath))
  boot.add('presentation/hud/style.css')
  return boot
}

async function compile(){
  prepareWc3Packs()
  const wc3Media=localWc3Media()
  const voices=checkVoiceDelivery(wc3Media)
  const [packs,uiPages,uiStyles,micro0,micro1,micro2]=await Promise.all([
    discoverPacks(),
    discoverUiPages(),
    discoverUiStyles(),
    readFile('assets/units/human-enamel-hd/micro-0.webp'),
    readFile('assets/units/human-enamel-hd/micro-1.webp'),
    readFile('assets/units/human-enamel-hd/micro-2.webp'),
  ])
  const [worker,client]=await Promise.all([
    build({...common,entryPoints:['src/platform/worker.ts'],format:'iife'}),
    build({...common,entryPoints:['src/main.ts'],loader,format:'iife'})
  ])
  const inputs=client.metafile.inputs, files=Object.keys(inputs)
  if(files.some(f=>/src\/domain\/sim\.ts|(?:^|\/)archive\//.test(f)))throw Error('Unexpected client dependency')
  const high=files.filter(f=>/-High\.glb$/.test(f))
  if(high.length)throw Error('Unexpected high model set: '+high)
  const {runtime}=JSON.parse(await read('src/units/marine.spec.json'))
  const expectedMarine=[runtime.geometry,...(runtime.geometryLow?[runtime.geometryLow]:[])].sort()
  const marineMeshes=files.filter(f=>f.startsWith('assets/units/marine/')&&f.endsWith('.glb')).sort()
  if(marineMeshes.length!==expectedMarine.length||marineMeshes.some((m,i)=>m!==expectedMarine[i]))
    throw Error('Expected only '+expectedMarine.join(', ')+' in the authored marine graph, got '+marineMeshes)
  if(!files.includes(runtime.motion))throw Error('Missing native marine tracks: '+runtime.motion)
  const motion=JSON.parse(await read(runtime.motion))
  const clips=[...motion.live.clips,...motion.fall.clips]
  if(motion.motionSource!==runtime.motionSource||clips.length!==runtime.clips.length||
     !runtime.clips.every(name=>clips.some(c=>c.name===name&&c.tracks.length)))
    throw Error('Incomplete marine animation set: '+runtime.motion)
  const medic=JSON.parse(await read('src/units/medic.spec.json'))
  const medicMeshes=files.filter(f=>f.startsWith('assets/units/medic/')&&f.endsWith('.glb'))
  if(medicMeshes.length!==1||medicMeshes[0]!==medic.model.lods.Low.path||
     medicMeshes[0]!==medic.runtime.geometry||!files.includes(medic.runtime.deathData))
    throw Error('Expected the registered medic field asset and casualty tracks')
  if(!files.some(f=>f.endsWith('Firebat-07-Low.glb')))throw Error('Missing shipping asset: Firebat-07')
  console.log('Marine '+runtime.variant+' · '+motion.motionSource+' · '+runtime.clips.join(' / '))

  const bootSet=collectBootModules(inputs,'src/main.ts')
  const microMips=[micro0,micro1,micro2]

  // PLACEHOLDER_SC2: the producer selected the one-pulse 01 audition for
  // local play. The reference library is excluded from source exports.
  const localWeatherAlert={name:'local-weather-alert',setup(api){
    if(!LOCAL_MEDIA)return
    api.onLoad({filter:/weather-alert[\\/]01[\\/]radar\.wav$/},async ({path})=>{
      if(path!==resolve('assets/environment/weather-alert/01/radar.wav'))return
      try{
        const contents=await readFile('参考/天气提示音试听/01-SC2-ReminderPing.wav')
        console.log('天气提示音 · PLACEHOLDER_SC2 · 01 单响版')
        return {contents,loader:'dataurl'}
      }catch(error){
        if(error.code!=='ENOENT')throw error
        console.log('本地未提供天气提示音 01，使用随包提示音 A')
      }
    })
  }}

  // The offline atlas packs contain up to 10 MiB each. Decode the same
  // bytes with the browser's native decoder rather than a JS bit loop on
  // the render thread. Web binary delivery bypasses the offline wrapper.
  const atlasBinary={name:'offline-atlas-bytes',setup(api){
    if(WEB_BINARY)return
    api.onLoad({filter:/[\\/]assets[\\/]environment[\\/]atlas[\\/]01[\\/](?:edges|nature|structures)\.glb$/},async ({path})=>{
      const raw=await readFile(path)
      return {loader:'js',contents:`
        const encoded=${JSON.stringify(raw.toString('base64'))}
        function decode(text){
          if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(text)
          const binary=atob(text)
          const bytes=new Uint8Array(binary.length)
          for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
          return bytes
        }
        export default decode(encoded)
      `}
    })
  }}

  const authoredMicroPlugin={name:'authored-micro-mips',setup(api){
    api.onLoad({filter:/(?:SCV-01-Low|Reaper-01M-Field|Medic-01C-Low|Firebat-07-Low)\.glb$/},async args=>{
      const raw=await readFile(args.path)
      return {contents:injectAuthoredMicroMips(raw,microMips),loader:'binary'}
    })
  }}

  const separate={name:'local-modules',setup(api){
    api.onResolve({filter:/.*/},args=>{
      if(args.kind==='entry-point')return
      const key=relative('.',args.importer).split(sep).join('/')
      const edge=inputs[key]?.imports.find(i=>i.original===args.path)
      if(!edge||!inputs[edge.path])throw Error('Unresolved dependency '+key+' -> '+args.path)
      if(edge.path.startsWith('assets/'))return
      const target=modulePath(edge.path)
      if(args.kind==='dynamic-import')return {path:'__dyn__:'+target,external:true}
      return {path:target,external:true}
    })
  }}

  const coreModuleSet=new Set(files.filter(f=>!f.startsWith('assets/')))
  const externalShared={name:'external-shared-modules',setup(api){
    api.onResolve({filter:/^\./},args=>{
      if(args.kind==='entry-point')return
      const resolved=relative('.',resolve(args.resolveDir,args.path)).split(sep).join('/')
      for(const candidate of [resolved,resolved+'.ts',resolved+'.mjs',resolved+'.js']){
        if(coreModuleSet.has(candidate)){
          const target=modulePath(candidate)
          if(args.kind==='dynamic-import')return {path:'__dyn__:'+target,external:true}
          return {path:target,external:true}
        }
      }
    })
  }}

  const outdir=resolve('runtime')
  const [compiled,compiledPages]=await Promise.all([
    build({...common,loader,outdir,format:'cjs',plugins:[authoredMicroPlugin,separate],
      entryPoints:files.filter(f=>!f.startsWith('assets/')).map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}),
    uiPages.length ? build({...common,loader,outdir,format:'cjs',plugins:[externalShared],
      entryPoints:uiPages.map(input=>({in:input,out:modulePath(input).slice(0,-3)}))}) : Promise.resolve({outputFiles:[],metafile:{outputs:{}}}),
  ])

  const depGraph=new Map()
  const addDep=(from,to)=>{
    if(!from||!to||from===to)return
    let s=depGraph.get(from)
    if(!s){s=new Set();depGraph.set(from,s)}
    s.add(to)
  }
  const collectMetaDeps=meta=>{
    for(const [outKey,info] of Object.entries(meta?.outputs??{})){
      const rel=relative('runtime',resolve(outKey)).split(sep).join('/')
      for(const imp of info.imports??[]){
        if(imp.external&&imp.path&&!imp.path.startsWith('__dyn__:')){
          addDep(rel,imp.path)
        }
      }
    }
  }
  collectMetaDeps(compiled.metafile)
  collectMetaDeps(compiledPages.metafile)
  addDep('platform/match.js','platform/worker.js')
  addDep('platform/lockstep-match.js','platform/worker.js')
  // Marine LOD pack (`marine-12-b2-glb.js` vs `marine-12-b2-low-glb.js`) is selected dynamically by active quality tier.
  addDep('presentation/models/medic/index.js','presentation/models/packs/medic-01c-low-glb.js')
  addDep('presentation/models/firebat/index.js','presentation/models/packs/firebat-07-low-glb.js')
  addDep('presentation/models/scv/index.js','presentation/models/packs/scv-01-low-glb.js')

  const output=new Map()
  const binaryMeta=new Map() // logicalJsPath -> { kind: 'glb' | 'tex', binFile: string }

  const collectOutputs=outFiles=>{
    for(const file of outFiles){
      const path=relative(outdir,file.path).split(sep).join('/')
      const rewritten=file.text.replace(/import\("__dyn__:([^"]+)"\)/g,'LOAD_CHUNK("$1")')
      output.set(path,'document.currentScript.factory=function(module,exports,require,WORKER_CODE,LOAD_CHUNK){\n'+rewritten+'\n}\n')
    }
  }
  collectOutputs(compiled.outputFiles)
  collectOutputs(compiledPages.outputFiles)

  const jsPacks=[]
  if(WEB_BINARY){
    for(const packSrc of packs){
      const binRes=await tryBuildBinaryPack(packSrc,microMips)
      if(binRes){
        const logicalId=modulePath(packSrc)
        const binFile=logicalId.slice(0,-3)+binRes.ext
        output.delete(logicalId)
        output.set(binFile,binRes.buffer)
        binaryMeta.set(logicalId,{kind:binRes.kind,binFile})
      }else if(!output.has(modulePath(packSrc))){
        jsPacks.push(packSrc)
      }
    }
  }else{
    for(const packSrc of packs){
      if(!output.has(modulePath(packSrc)))jsPacks.push(packSrc)
    }
  }

  for(let i=0;i<jsPacks.length;i+=48){
    const batch=jsPacks.slice(i,i+48)
    const res=await build({...common,loader,outdir,format:'cjs',plugins:[authoredMicroPlugin,localWeatherAlert,atlasBinary],
      entryPoints:batch.map(input=>({in:input,out:modulePath(input).slice(0,-3)}))})
    collectOutputs(res.outputFiles)
  }

  output.set('platform/worker.js','document.currentScript.factory=module=>{module.exports='+JSON.stringify(worker.outputFiles[0].text)+'}\n')
  output.set('presentation/hud/style.css',await read('src/presentation/hud/style.css'))
  for(const cssFile of uiStyles){
    output.set(relative('src',cssFile).split(sep).join('/'),await read(cssFile))
  }

  await appendWc3Packs(output, voices, wc3Media)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendSc2RallyPacks(output)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendOrderWaypoints(output)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendOrderClicks(output)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendSc2WorkerEffects(output)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendSc2BuildingSplats(output)
  if(LOCAL_MEDIA && !WEB_BINARY)await appendSc2AbilityArt(output)
  if(wc3Media)await appendLocalWc3Scores(output)
  // PLACEHOLDER_SC2 / PLACEHOLDER_WC3: independent local jukebox recordings.
  // Source exports and web builds retain the weather track in the hall.
  if(LOCAL_MEDIA){
    async function appendRecord(file,packId,format){
      let track
      try{track=await readFile(file)}
      catch(error){if(error.code==='ENOENT')return false;throw error}
      const bgm=['data:audio/'+format+';base64,'+track.toString('base64')]
      output.set(packId,'document.currentScript.factory=module=>{module.exports={default:'+JSON.stringify({bgm})+'}}\n')
      return true
    }
    const house=await appendRecord('参考/酒馆配乐试听/A-Jems-Tune-Tavern.flac','presentation/sc2/packs/bgm-tavern.js','flac')
    let extra=0
    if(!WEB_BINARY)for(const [id,record] of Object.entries(localRecords)){
      const file=record.format==='ogg'?'jukebox_'+id+'.ogg':id+'.flac'
      if(await appendRecord(join('.work/tavern-records',file),record.packId,record.format))extra++
    }
    console.log('酒馆配乐 · '+(house?'Jem’s Tune':'默认天气曲')+' · 另有 '+extra+' 张本地唱片')
  }
  const bytesOf=val=>Buffer.isBuffer(val)?val:Buffer.from(val,'utf8')
  const hashOf=file=>createHash('sha256').update(bytesOf(output.get(file))).digest('hex').slice(0,16)
  const sizeOf=file=>bytesOf(output.get(file)).byteLength

  // Logical module keys (excluding raw .bin storage keys which are referenced via binaryMeta)
  const binStorageSet=new Set([...binaryMeta.values()].map(v=>v.binFile))
  const allLogicalKeys=[...output.keys(),...binaryMeta.keys()].filter(k=>!binStorageSet.has(k)).sort()
  const uniqueLogicalKeys=[...new Set(allLogicalKeys)]
  const isBoot=file=>bootSet.has(file)&&!isAlwaysLazy(file)&&!binaryMeta.has(file)

  const modules=uniqueLogicalKeys.filter(isBoot).map(file=>[file,hashOf(file),sizeOf(file)])
  const lazy=Object.fromEntries(uniqueLogicalKeys.filter(f=>!isBoot(f)).map(file=>{
    const deps=[...(depGraph.get(file)??[])].filter(d=>(output.has(d)||binaryMeta.has(d))&&!isBoot(d)).sort()
    const bm=binaryMeta.get(file)
    if(bm){
      return [file,[hashOf(bm.binFile),sizeOf(bm.binFile),deps,bm.kind,bm.binFile]]
    }
    return [file,[hashOf(file),sizeOf(file),deps]]
  }))

  checkVoiceOutput(voices,output,lazy)
  printVoiceReport(voices)
  output.set('start.js',(await read('scripts/offline-loader.js'))
    .replace('/* MODULES */[]',()=>JSON.stringify(modules))
    .replace('/* LAZY */{}',()=>JSON.stringify(lazy)))
  output.set('vendor/THREE-LICENSE.txt',await read('assets/THREE-LICENSE.txt'))
  return {html:await read('src/index.html'),output,voiceReport:voiceReport(voices)}
}

await publish(process.env.FAULTLINE_OUT_DIR||'out',compile)
