// PLACEHOLDER_SC2. Replace only the local building-splats pack. The original
// UV1 insignia used by the model shaders stay in the same public exports.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

const path='.work/sc2-building-splats/index.json'
const script='scripts/sc2-building-splats.py'
const base='assets/placeholder-sc2/'
const tables='参考/sc2-placeholder/raw/mods/'
const inputs=[script,'scripts/sc2-rally.py','tools/sc2/build_building_splats.py','参考/tools/m3_to_glb.py',
  '参考/tools/m3lib/structures.xml','参考/sc2-placeholder/data/casc_all_files.txt',
  tables+'liberty.sc2mod/base.sc2data/gamedata/modeldata.xml',
  tables+'liberty.sc2mod/base.sc2data/gamedata/actordata.xml',
  tables+'core.sc2mod/base.sc2data/gamedata/actordata.xml']
const fresh=(f,t)=>existsSync(f) && statSync(f).mtimeMs>t

async function projections() {
  const cache=existsSync(path)?JSON.parse(await readFile(path,'utf8')):null
  const last=cache?statSync(path).mtimeMs:0
  const meshes=Object.values(cache?.entries??{}).flatMap(entry=>entry.model?
    [base+(entry.model.startsWith('scx_')?'crosscraft/':'terran/models/')+entry.model+'.glb']:[])
  if(existsSync('参考/sc2-casc/SC2Data') && inputs.every(existsSync) &&
    (!cache || inputs.some(f=>fresh(f,last)) || meshes.some(f=>fresh(f,last)))){
    execFileSync('python3',['-B',script],{stdio:'inherit'})
    return JSON.parse(await readFile(path,'utf8'))
  }
  return cache
}

export async function appendSc2BuildingSplats(output){
  const key='presentation/sc2/packs/building-splats.js'
  const data=await projections()
  if(!data)return
  assert(output.has(key),'星际建筑地贴包缺失')
  assert(data.pages.every(p=>p.startsWith('data:image/png;base64,')) && data.entries.pylon.additive,
    '星际建筑原始地贴或水晶塔发光环缺失')
  const previous=await readFile('src/presentation/sc2/packs/building-splats.ts','utf8')
  for(const [,kind] of previous.matchAll(/"(sc2_\w+)":\s*\{tex:/g)){
    assert(data.kinds[kind],'星际建筑地贴缺失 '+kind)
  }
  const hull={}
  for(const race of ['terran','protoss']){
    const png=await readFile(base+'terran/splats/decal_'+race+'.png')
    hull[race]='data:image/png;base64,'+png.toString('base64')
  }
  // Store every page exactly once, including the three burrow variants
  // shared between spine and spore crawlers.
  output.set(key,`document.currentScript.factory=module=>{
const {entries,pages,kinds}=${JSON.stringify(data)}
const SC2_HULL_DECALS=${JSON.stringify(hull)}
const SC2_BUILDING_SPLATS={}
for(const e of Object.values(entries))e.tex=pages[e.page]
for(const [kind,id] of Object.entries(kinds)){
  if(typeof id==='string')SC2_BUILDING_SPLATS[kind]=entries[id]
  else {
    const variants=id.variants.map(k=>{
      const entry=entries[k]
      const span=id.span*entry.w/entries[id.variants[0]].w
      return {...entry,w:span,d:span}
    })
    SC2_BUILDING_SPLATS[kind]={...variants[0],variants}
  }
}
module.exports={SC2_HULL_DECALS,SC2_BUILDING_SPLATS,default:SC2_BUILDING_SPLATS}
}\n`)
  console.log('星际建筑接地 · PLACEHOLDER_SC2 · '+Object.keys(data.kinds).length+' 个形态 · '+data.pages.length+' 张共享图集')
}
