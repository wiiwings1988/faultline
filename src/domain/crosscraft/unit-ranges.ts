import {WC3_ABILITIES,WC3_DEPENDENCIES,isWc3Kind} from '../../units/wc3-catalog.ts'
import {CAST_EXTENTS,type Kind} from '../shared.ts'
import type {HeroView} from '../../units/sc-hero-catalog.ts'

// Passive cards are read-only. Report the source of the measurement as
// well as its bands. Impact passives have no position until a target exists.
type Area={radius:number,rings?:number[],impact?:true,note:string}
const detectors=new Set(['Adt1','Adtg','Adts','Agyv','Atru'])
export function unitAttackAura(kind:Kind) {
  if (!isWc3Kind(kind)) return
  return WC3_DEPENDENCIES[kind].abilities.find(id=>id==='Aakb' || id==='ACac' || id==='ACat')
}
export function unitPassiveArea(id:string,level=1):Area|undefined {
  const row=WC3_ABILITIES[id]?.levelStats[level-1]
  if (!row) return
  const radius=row.area*.375,d=row.data
  if (detectors.has(id)) return {radius:row.castRange*.375,note:'侦测范围，仍需视野'}
  switch (id) {
    case 'Aakb': return {radius,note:'提升周围友军的攻击力'}
    case 'ACac': return {radius,note:'提升周围友军的近战与远程攻击力'}
    case 'ACat': return {radius,note:'提升周围友军的远程攻击力'}
    case 'Aoar': return {radius:CAST_EXTENTS.Ahwd.heal,note:'治疗周围的友军生物'}
    case 'Aap1': return {radius,note:'感染附近地面生物，亡灵免疫'}
    case 'Apxf': return {radius,note:'向范围内一名地面或空中敌人发射副弹'}
    case 'Apig': case 'ANpi': return {radius,note:'灼烧范围内敌方地面生物'}
    case 'Aroc': return {radius,note:'向范围内的额外空中目标发射火箭'}
    case 'Atdg': return {radius,rings:[Number(d.B)*.375],note:'龙卷风对建筑的两档伤害范围'}
    case 'Atsp': return {radius,note:'龙卷风卷起地面单位的范围'}
    case 'Aasl': return {radius,note:'龙卷风的减速范围'}
    case 'Asdg': case 'Asd2': case 'Asd3':
      return {radius:Number(d.C)*.375,rings:[Number(d.A)*.375],note:'阵亡时爆炸，影响地面敌人'}
    case 'Awar':
      return {radius:Number(d.D)*.375,rings:[Number(d.C)*.375],impact:true,note:'普攻命中点的粉碎范围'}
    case 'Aflk': case 'Afsh':
      return {radius:Number(d.B)*.375,rings:[radius,Number(d.A)*.375],impact:true,note:'普攻命中点的三档溅射范围'}
    case 'Abof': return {radius,impact:true,note:'炮弹落点的燃烧范围'}
    case 'Apts': return {radius:WC3_ABILITIES.Aap2.levelStats[0].area*.375,impact:true,note:'炮弹落点的疾病云范围'}
  }
}

type Passive=NonNullable<HeroView['passives']>[number]
type Entry={id:string,tech?:string}
const options=new Map<Kind,Entry[]>()

export function unitPassives(kind:Kind,upgrades:ReadonlySet<string>) {
  if (!isWc3Kind(kind)) return
  let entries=options.get(kind)
  if (!entries) {
    entries=[]
    for (const id of WC3_DEPENDENCIES[kind].abilities) {
      if (!unitPassiveArea(id)) continue
      if (id==='Afsh' && kind!=='wc3_hmtm' || id==='Aroc' && kind!=='wc3_hrtt') continue
      entries.push({id,tech:id==='Aroc' ? undefined : WC3_ABILITIES[id].requires[0]})
    }
    options.set(kind,entries)
  }
  let cards:Passive[]|undefined
  for (const {id,tech} of entries) {
    if (tech && !upgrades.has(tech)) continue
    const level=id==='Awar' && upgrades.has('Rows') ? 2 : 1
    const shape=unitPassiveArea(id,level)!
    const name=WC3_ABILITIES[id].name.split(',')[0]
    const radii=shape.rings ? [...shape.rings,shape.radius].join(' / ') : shape.radius
    const description=shape.note+'，半径 '+radii+'。'
    cards??=[]
    cards.push({id,level,name,description})
  }
  return cards
}
