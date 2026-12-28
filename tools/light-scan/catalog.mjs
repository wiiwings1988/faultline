// Read the actual game definitions (Node 24) without starting a renderer or a simulation.
// PLACEHOLDER_SC2 / PLACEHOLDER_WC3 stay in the local asset trees.
import {existsSync,readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {SC2_TERRAN_STATS as main,sc2UnitAbilities,SC2_UPGRADES} from '../../src/units/sc2-terran.ts'
import {SC2_CAMPAIGN_KINDS} from '../../src/units/sc2-campaign-units.ts'
import {SC2_MODEL_PACKS} from '../../src/presentation/sc2/manifest.ts'
import {SC2_CAMPAIGN_MODEL_PACKS} from '../../src/presentation/sc2/campaign-manifest.ts'
import {SC2_GAMEDATA,sc2DataUnitForKind,sc2AttackActorForWeapon} from '../../src/units/sc2-gamedata.generated.ts'
import {D} from '../../src/domain/shared.ts'

const json = p => JSON.parse(readFileSync(p,'utf8'))
const campaign = new Set(SC2_CAMPAIGN_KINDS)
const resources = new Set(['sc2_mineral','sc2_geyser'])
export const races = {terran:'星际人类',zerg:'异虫',protoss:'星灵（神族）',
  wc_human:'联盟人族',wc_orc:'兽人',wc_undead:'亡灵',wc_nightelf:'暗夜精灵'}
export const extra = {neutral:'中立与酒馆',campaign:'战役',resource:'中立资源',variant:'换装与变形过程'}

function scFile(root,key) {
  const pack=SC2_MODEL_PACKS[key]?.pack ?? SC2_CAMPAIGN_MODEL_PACKS[key]?.pack
  if(!pack) return null
  if(pack.startsWith('campaign-dlc:'))return join(root,'assets/placeholder-sc2/campaign',pack.slice('campaign-dlc:'.length)+'.glb')
  const stub=join(root,'src',pack.replace(/\.js$/,'.ts'))
  if(!existsSync(stub))return null
  const source=readFileSync(stub,'utf8').match(/from\s+['"]([^'"]+\.glb)['"]/)
  return source ? resolve(dirname(stub),source[1]) : null
}

export async function catalog(root,wc) {
  const load = file => import(pathToFileURL(join(wc,'src',file)))
  const {SC2_TERRAN_STATS:merged,SC2_TERRAN_KINDS:ids}=await load('units/sc2-terran.ts')
  const {WC3_DEPENDENCIES:abilities,WC3_UNIT_SPECS:wcSpecs}=await load('units/wc3-catalog.ts')
  const {spellStyle,weaponStyle,palette}=await load('presentation/stage/wc3-effects/plans.mjs')
  const {unitAbilities,heroAbilities,talent}=await load('domain/crosscraft/abilities.ts')
  const {selectWc3Clip}=await load('presentation/models/wc3/animation.mjs')
  function mappedSpells(id) {
    return [...new Set([...unitAbilities(id),...heroAbilities(id)])].map(key=>{
      const ability=talent(key)
      if(!ability||ability.aim==='passive'||ability.effect==='passive')return null
      return {id:key,...spellStyle(key),effect:ability.effect,aim:ability.aim,seconds:ability.seconds,radius:ability.radius}
    }).filter(Boolean)
  }
  const actorSource=readFileSync(join(wc,'src/presentation/models/wc3/field.mjs'),'utf8')
  const cloudRenderer=actorSource.includes("kind === 'wc3_uplg'")&&actorSource.includes('this.glow = this.makeGlow()')
  const channel=readFileSync(join(wc,'src/presentation/models/wc3/channel.mjs'),'utf8')
  const wispCore=actorSource.includes('new WispLight(')&&channel.includes('this.core = mote(')
  const models=json(join(wc,'.work/wc3/models.json'))
  const ref=join(wc,'参考/wc3-placeholder')
  const rawIndex=join(ref,'data/catalog.json')
  const sources=new Map(existsSync(rawIndex) ? json(rawIndex).units.map(u=>[u.id,u.assets?.modelHdMdxCasc]) : [])
  const rows=[], seen=new Set()
  function append(e,scope,file,details={}) {
    if(seen.has(e.id))throw Error('Duplicate id '+e.id)
    if(!Object.hasOwn({...races,...extra},scope))throw Error('Unknown race for '+e.id)
    seen.add(e.id)
    rows.push({e,scope,file,...details})
  }
  const all=[...new Set([...ids,...Object.keys(merged),...Object.keys(main),...Object.keys(wcSpecs)])]
  const drift=[]
  const upgrades=new Set(Object.keys(SC2_UPGRADES))
  const tactical=readFileSync(join(root,'src/presentation/effects/tactical-fields.mjs'),'utf8')
  const pool=readFileSync(join(root,'src/presentation/effects/battle-lights.mjs'),'utf8')
  const absentPulse=tactical.includes('battleLights?.pulse?.(')&&!/^\s+pulse\s*\(/m.test(pool)
  for(const id of all) {
    const e=main[id]??merged[id]??wcSpecs[id]
    if(main[id]&&['modelKey','building','race','name'].some(key=>main[id][key]!==merged[id]?.[key]))drift.push(id)
    if(e.id!==id)throw Error('Inconsistent id '+id)
    if(wcSpecs[id]){
      const code=models[e.rawcode]
      const asset=sources.get(e.rawcode)
      const mdx=asset&&[join(ref,'raw',asset),join(wc,'.work/wc3/raw',asset)].find(existsSync)
      const dep=abilities[id]
      const spells=[...new Set([...(dep?.abilities??[]),...(dep?.heroAbilities??[])])]
        .map(key=>({id:key,...spellStyle(key)})).filter(v=>v.shape)
      const activeSpells=mappedSpells(id)
      append(e,e.neutral?'neutral':e.race,code?join(wc,'.work/wc3/models',code+'.glb.gz'):null,
        {source:'PLACEHOLDER_WC3',mdx,spells,activeSpells,procedural:id==='wc3_uplg',code})
    }else{
      const scope=resources.has(id)?'resource':campaign.has(id)?'campaign':e.race
      const abilityIds=main[id]?sc2UnitAbilities(id,e.flying,false,false,0,upgrades).map(a=>a.id):e.abilities??[]
      append(e,scope,scFile(root,e.modelKey),{source:'PLACEHOLDER_SC2',abilityIds,activeSpells:mappedSpells(id)})
    }
  }
  // Authored barracks choices have their own command IDs. Other suits only
  // change the presentation, so keep them out of the seven-race denominator.
  for(const key of ['firebat','medic','marine','ghost','reaper','scv','marauder']){
    const spec=json(join(root,'src/units/'+key+'.spec.json'))
    const special=['medic','firebat'].includes(key)
    const parent=special?key:'sc2_'+key
    function skin(path,variant){
      const id=variant?parent+'@'+variant:parent
      const e={...(special?D[key]:main[parent]),race:'terran',name:spec.name,id,modelKey:variant??key}
      const socketMotion=key==='marine'?join(root,spec.runtime.motion):undefined
      const flight=key==='reaper'&&variant==='custom'?spec.runtime.flight?.geometry:undefined
      append(e,variant?'variant':'terran',join(root,path),{source:'authored',parent,socketMotion,flight:flight&&join(root,flight)})
    }
    skin(spec.runtime.geometry,special?null:'custom')
    if(spec.runtime.geometryLow)skin(spec.runtime.geometryLow,'low')
    if(key==='marauder')for(const [v,f] of [['02D','02/Marauder-02D-Low.glb'],['03','03/Marauder-03-Low.glb']])skin('assets/units/sc2_marauder/'+f,v)
  }
  for(const key of Object.keys(SC2_MODEL_PACKS)){
    if(!key.endsWith('_morph')||all.some(k=>merged[k]?.modelKey===key))continue
    append({id:'transition@'+key,modelKey:key,name:key,building:false},'variant',scFile(root,key),{source:'PLACEHOLDER_SC2'})
  }
  return {rows,drift,cloudRenderer,wispCore,attackActor:sc2AttackActorForWeapon,absentPulse,selectWc3Clip,weaponStyle,palette,sc2DataUnitForKind,xmlWeapons:SC2_GAMEDATA.weapons}
}
