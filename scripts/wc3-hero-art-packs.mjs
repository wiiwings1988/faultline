// PLACEHOLDER_WC3. Only local desktop builds have the source library.
// Keep the per-spell key lists tiny, and all texture/model bytes lazy.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {WC3_ROSTERS,WC3_DEPENDENCIES,WC3_ABILITIES} from '../src/units/wc3-catalog.ts'

const root=fileURLToPath(new URL('../',import.meta.url))
const base=resolve(root,'.work/wc3')
const source=resolve(base,'hero-art/sources.json')
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const payload=data=>'document.currentScript.factory=module=>{module.exports={default:'+JSON.stringify(data)+'}}\n'
const pack=key=>'presentation/models/wc3/packs/hero-art-'+key+'.js'

export function prepareHeroArt() {
  if (!existsSync(resolve(root,'参考/wc3-casc/Data'))) return
  function convert(name,out,extra,incomplete) {
    const script=name==='projectiles'?'scripts/wc3-projectile-art.py':'scripts/wc3-hero-'+name+'.py'
    const path=resolve(base,out)
    const sources=[script,'scripts/wc3-models.py','参考/tools/mdx_to_glb.py',...extra]
    if (!existsSync(path) || sources.some(s=>statSync(resolve(root,s)).mtimeMs>statSync(path).mtimeMs) ||
        incomplete?.(read(path)))execFileSync('python3',['-B',script],{cwd:root,stdio:'inherit'})
  }
  const units='参考/wc3-placeholder/raw/war3.w3mod:units/'
  convert('art','hero-art/sources.json',['scripts/wc3-catalog.py',units+'abilityskin.txt',units+'abilitydata.slk',
    '参考/wc3-placeholder/data/catalog.json','参考/wc3-placeholder/data/casc_all_files.txt'])
  convert('beams','hero-art/beams.json',[source,'参考/wc3-placeholder/raw/war3.w3mod:splats/lightningdata.slk'])
  convert('meshes','hero-meshes/index.json',[source,resolve(root,'.work/wc3-vfx/models.json')],
    info=>Object.values(info.meshes).some(e=>!existsSync(resolve(base,'hero-meshes',e.file))))
  convert('particles','hero-particles/index.json',[source],
    info=>Object.keys(info.packs).some(k=>!existsSync(resolve(base,'hero-particles',k+'.json'))))
  convert('projectiles','hero-particles/projectiles.json',[source,'scripts/wc3-hero-particles.py',
    'scripts/wc3-birth-fx.py','scripts/wc3-catalog.py',units+'unitweaponsskin.txt'])
}

// The local converter owns the private catalogue. Unbound tracks stay
// addressable for inspection, never imported by the boot module graph.
async function appendPkb(output) {
  if(process.env.FAULTLINE_WEB_BINARY==='1')return
  const dir=resolve(root,'.work/pkfx-all/packed')
  if(!existsSync(resolve(dir,'index.json')))return
  const data=read(resolve(dir,'index.json'))
  assert(data.version===1 && data.stats.total===833 && data.stats.packed===Object.keys(data.tracks).length)
  for(let i=0;i<data.stats.atlasCount;i++){
    const bytes=await readFile(resolve(dir,'a'+i+'.png'))
    output.set(pack('pkb-a'+i),Buffer.from(payload('data:image/png;base64,'+bytes.toString('base64'))))
  }
  const chunks=new Map()
  for(const [id,track] of Object.entries(data.tracks)){
    assert(/^\d+$/.test(id) && track.renderers.length && track.frames.length)
    const bytes=await readFile(resolve(dir,'t'+id+'.gz'))
    assert(bytes.length===track.bytes && bytes.readUInt16LE(0)===0x8b1f,'PKB 轨迹不完整 '+id)
    const digest=createHash('sha256').update(bytes).digest('hex')
    // Share identical motion bytes while keeping each source's own
    // renderer list and event identity (including regional variants).
    if(chunks.has(digest)){track.parts=chunks.get(digest);continue}
    track.parts=[]
    chunks.set(digest,track.parts)
    for(let start=0;start<bytes.length;start+=393216){
      const path=pack('pkb-t'+id+'-'+track.parts.length)
      output.set(path,Buffer.from(payload(bytes.subarray(start,start+393216).toString('base64'))))
      track.parts.push(path)
    }
  }
  data.atlases=Array.from({length:data.stats.atlasCount},(_,i)=>pack('pkb-a'+i))
  const manifest=pack('pkb-index')
  output.set(manifest,payload(data))
  console.log('魔兽 PKB · PLACEHOLDER_WC3 ·',data.stats.packed,'项有轨迹，',data.stats.linked,'项有来源绑定')
  const wc3PkbButton=read(resolve(dir,'button.json'))
  return {wc3PkbIndex:manifest,wc3PkbButton}
}

export async function appendHeroArt(output,existing) {
  if(!existsSync(source))return {}
  const {spells,sources,ordinary}=read(source)
  const {meshes,reuse}=read(resolve(base,'hero-meshes/index.json'))
  const {packs}=read(resolve(base,'hero-particles/index.json'))
  const wc3HeroMeshPacks={},wc3HeroParticlePacks={},wc3HeroArt={}
  const wc3HeroBeams=pack('beams')
  const beams=read(resolve(base,'hero-art/beams.json'))
  output.set(wc3HeroBeams,payload(beams))
  for (const [key,m] of Object.entries(meshes)) {
    assert(sources[key] && /^[a-z0-9_-]+\.glb\.gz$/.test(m.file),'技能模型引用无效 '+key)
    const bytes=await readFile(resolve(base,'hero-meshes',m.file))
    assert(bytes.length===m.bytes && bytes.readUInt16LE(0)===0x8b1f,'技能模型缺失 '+key)
    wc3HeroMeshPacks[key]=pack('mesh-'+key)
    output.set(wc3HeroMeshPacks[key],payload(bytes.toString('base64')))
  }
  for (const key of Object.values(reuse)) assert(existing[key],'原有弹道模型缺失 '+key)
  for (const [name,keys] of Object.entries(packs)) {
    assert(/^[a-z0-9_-]+$/i.test(name),'错误的英雄特效分包名')
    const file=pack('particles-'+name)
    const data=read(resolve(base,'hero-particles',name+'.json'))
    assert(data.atlas?.url && data.atlas.rects,'英雄特效图集缺失 '+name)
    for(const key of keys){
      assert(sources[key] && !wc3HeroParticlePacks[key] && data.models[key]?.length,'粒子绑定重复或无法解析 '+key)
      wc3HeroParticlePacks[key]=file
    }
    output.set(file,payload(data))
  }
  for (const [key,ref] of Object.entries(sources)) {
    const dedicated=key==='impalehittarget'||key==='impalemisstarget'
    assert((ref.hd || ref.sd) && (wc3HeroMeshPacks[key] || wc3HeroParticlePacks[key] || reuse[key] ||
      dedicated && output.has('presentation/models/wc3/packs/impale.js')),'技能特效未装入 '+key)
  }
  const roster=[...Object.values(WC3_ROSTERS).flatMap(r=>r.heroes),...WC3_DEPENDENCIES.wc3_ntav.sellUnits]
  let levels=0
  for (const kind of roster) for(const id of WC3_DEPENDENCIES[kind].heroAbilities) {
    const binding=spells[id]
    assert(binding?.hero===kind.slice(4) && binding.levels===WC3_ABILITIES[id]?.levelStats.length,'英雄技能等级不匹配 '+id)
    for (const key of binding.lightning ?? [])assert(beams.roles[key],'闪电纹理角色缺失 '+id)
    wc3HeroArt[id]=[...new Set(Object.values(binding.art).flat())]
    levels+=binding.levels
  }
  for(const [id,binding] of Object.entries(ordinary)) {
    if (binding.dedicated)continue
    const keys=[...new Set(Object.values(binding.art).flat())]
    if (keys.length || binding.lightning?.length)wc3HeroArt[id]=keys
    for (const key of binding.lightning ?? [])assert(beams.roles[key],'单位光束缺失 '+id)
  }
  console.log('魔兽单位、召唤、建筑和中立 · PLACEHOLDER_WC3 ·',Object.keys(ordinary).length,'条常规技能与状态引用')
  console.log('英雄技能 · PLACEHOLDER_WC3 ·',roster.length,'位，',Object.keys(spells).length,'项，',levels,
    '级')
  console.log('魔兽技能共享包 · PLACEHOLDER_WC3 ·',Object.keys(meshes).length,'组独立网格，',Object.keys(wc3HeroParticlePacks).length,'项粒子绑定')
  const missiles=resolve(base,'hero-particles/projectiles.json')
  const wc3ProjectileArt={},wc3SpellAnchors={}
  if(existsSync(missiles)){
    const {bindings,models,atlas,anchors}=read(missiles)
    Object.assign(wc3SpellAnchors,anchors)
    const file=pack('projectiles')
    for(const [id,key] of Object.entries(bindings)){
      assert(models[key]?.length && models[key].every(row=>atlas.rects[row.image]),'弹道缺失 '+id)
      wc3ProjectileArt[id]=key
      wc3HeroParticlePacks[key]=file
    }
    output.set(file,payload({models,atlas}))
    console.log('魔兽弹道 · PLACEHOLDER_WC3 ·',Object.keys(models).length,'种原始发射器，',Object.keys(bindings).length,'条武器和技能绑定')
  }
  const particles=await appendPkb(output)
  return {wc3HeroMeshPacks,wc3HeroParticlePacks,wc3HeroArt,wc3HeroBeams,wc3ProjectileArt,wc3SpellAnchors,...particles}
}
