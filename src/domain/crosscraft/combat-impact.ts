import {detAtan2} from '../../units/det-math.ts'
import {spellDamage, weaponAllowed} from './battle.ts'
import type {Actor} from '../actor.ts'
import {defaultDeathTypeForCause, type DamageKind, type DeathType, type FX, type Pos} from '../shared.ts'
import type {Sc2WorldHost} from '../sc2-data/state.ts'

type Host = Sc2WorldHost<Actor>
export type HitElement = 'frost'|'poison'|'death'|'holy'
type Origin = Pos & {team:number,id?:number,kind?:string}
type Impact = {cause:DamageKind, deathType:DeathType, element?:HitElement}

const spellKinds=new Map<string,Impact>()
function spells(ids:string,cause:DamageKind,deathType:DeathType,element?:HitElement){
  for(const id of ids.split(' ')) spellKinds.set(id,{cause,deathType,element})
}
spells('AHbz AUfn AUfu ANfa Afrc Afra Afr2','impact','normal','frost')
spells('Aspo Aven ANab AEsh Acri Aap1 Aap2 Bapl acid spores','impact','normal','poison')
spells('AUdc AUcs AUls AUdd AUdp AUdr ANba ANdr Auhf Acan Acn2 Afak leech','impact','normal','death')
spells('AHhb AEsf AHre','impact','normal','holy')
spells('AHfs AEim ANbf ANrf ACrf ANia ANso ANdo AHfa Abof Aliq fireline flashover cleanBurn','fire','fire')
spells('AOcl ANfl ACls Alsh Apg2 ACpu Amfl AEmb AHtb arc phaseLance blackout tempest','impact','electrocute')
spells('Asds Auco Aroc Agyb ANcs ANst ANvc AUin AOeq AOsh AHtc barrage shockRound','explosive','blast')
spells('AOws Awar Awrs ACtc seismic stampede crush','impact','squish')
spells('AOcr AOww ANca ANdb AUim AEfk quills lunge sunblade','impact','eviscerate')
spells('ANtm Adtn Advm Adis Adcn collapse nullWave','explosive','disintegrate')
spells('railShot scx_shade_q','impact','silentkill')

spells('scx_bastion_q scx_bastion_oq scx_shade_r scx_cinder_w scx_thorn_r scx_oracle_r','explosive','blast')
spells('scx_mind_w scx_mind_q','impact','normal','poison')
spells('scx_vow_q scx_oracle_q scx_oracle_e scx_thorn_w scx_weaver_dq scx_weaver_dw','impact','electrocute')
spells('scx_flicker_w scx_weaver_w scx_thorn_q','impact','eviscerate')
// Only actual cast damage enters the spell column. Critical strikes,
// reflection, transferred damage and the equipment payloads are not recast.
const castDamage=new Set([
  'AHbz','AHfs','AHtc','AHtb','AHhb','AEmb','AEim','AEer','AEsf','AEfk','AEsh',
  'AOcl','AOeq','AOsh','AOws','AUim','AUls','AUdc','AUcs','AUin','AUfn','AUdd',
  'ANab','ANdr','ANst','ANia','ANso','ANvc','ANfl','ANfa','ANto','ANbf','ANrf','ANdo','ANcs',
  'ACtb','ACtc','ACpu','ACls','Awrs','ACrf','Amls','Alsh','Apg2','Amfl',
  'blackout','flashover','acid','spores','leech','sunblade','phaseLance','collapse','arc','tempest',
])

/** Called after barrier, shield spells, evasion and redirects. Never expose
 * an origin point to the view. World owns filtering the direction cue. */
export function recordImpact(w:Host, source:Origin, target:Actor, before:number, cause:DamageKind,
  deathType:DeathType = defaultDeathTypeForCause(cause), element?:HitElement, emit:boolean|'wc_impact'|'wc_impact_bomb'|'wc_impact_acid' = true,
  contact?:FX['wcContact']):boolean {
  const vitals=target.hp+target.shields
  if (target.hp<=0 || before>=vitals || target.damage<=before) return false
  if (w.rules) {
    const dx=source.x-target.x, dy=source.y-target.y
    target.lastHitDamage=Math.min(target.damage,vitals)-before
    target.lastHitAngle=dx||dy ? Math.round(detAtan2(dy,dx)*4/Math.PI)*Math.PI/4 : undefined
    target.lastHitSourceId=source.id
    target.lastHitTeam=source.team
    target.lastHitTick=w.tick
    target.lastHitType=deathType
    target.hitElement=element
    if (target.damage>=vitals && w.isAlly(source.team,target.team)) target.noKillCredit=true
  }
  // Only tag a confirmed weapon contact. The receiver gets no extra
  // position, team, weapon identity or reference to a hidden attacker.
  if (emit) w.emit('hit',target,undefined,cause,typeof emit==='string' ? emit : undefined,
    undefined,undefined,undefined,undefined,undefined,contact)
  return true
}

export function spellImpact(w:Host, source:Actor, target:Actor, amount:number, id:string, fire=false):boolean {
  if (amount<=0 || target.hp<=0 || target.damage>=target.hp+target.shields) return false
  if (w.rules && (castDamage.has(id)||id.startsWith('scx_'))) {
    if (!weaponAllowed(target,'spells',w.heroes)) return false
    amount=spellDamage(target,amount,w.rules)
  }
  const profile=spellKinds.get(id)
  const cause=profile?.cause ?? (fire?'fire':'impact')
  const death=profile?.deathType ?? defaultDeathTypeForCause(cause)
  const before=target.damage
  target.accumulateDamage(amount,cause,death)
  return recordImpact(w,source,target,before,cause,death,profile?.element,true,id?{spell:id}:undefined)
}

export function wcImpact(source:Actor, weapon:{weaponType:string,attackType:string}):Impact {
  const raw=source.kind.slice(4)
  if (['ufro','Ulic','uzg2','unp1','unp2'].includes(raw)) return {cause:'impact',deathType:'normal',element:'frost'}
  if (['Hamg','Hblm','hphx','otbr','nfsh','nfsp','nrdk','Nfir','nlv1','nlv2','nlv3'].includes(raw)) return {cause:'fire',deathType:'fire'}
  if (['Ofar','oshm','hgry','echm','uobs'].includes(raw) && weapon.attackType==='magic') return {cause:'impact',deathType:'electrocute'}
  if (['Udea','Udre','unec','uskm','ubsp','uzg1','uban'].includes(raw)) return {cause:'impact',deathType:'normal',element:'death'}
  if (raw==='edry' || (raw==='echm' && weapon.attackType==='siege')) return {cause:'impact',deathType:'normal',element:'poison'}
  if (['hctw','hmtm','hmtt','hrtt','ocat','umtw','hgyr'].includes(raw) &&
      (weapon.attackType==='siege' || raw==='hrtt')) return {cause:'explosive',deathType:'blast'}
  if (raw==='emtg' || raw==='otau' || raw==='etrp' || raw==='nggr') return {cause:'impact',deathType:'squish'}
  if (['ebal','esen','ugho','uabo','Obla','Edem','Ewar'].includes(raw)) return {cause:'impact',deathType:'eviscerate'}
  return {cause:'impact',deathType:'normal'}
}

const SC_DIRECT_SPELLS = new Set([
  'sc2_high_templar', 'psi_storm', 'sc2_infestor', 'sc2_ghost', 'sc2_battlecruiser',
  'sc2_widow_mine', 'sc2_reaper', 'sc2_raven', 'corrosive_bile', 'purification_nova',
])

/** Ability and hazard calls keep the original damage operation and legacy FX.
 * A lingering area reports only its owner, never a fabricated caster position. */
export function directImpact(w:Host, source:Origin, target:Actor, amount:number, cause:DamageKind,
  deathType:DeathType, legacyHit=false, element?:HitElement) {
  const before=target.damage
  if (w.rules) {
    const spell=Boolean(source.kind && SC_DIRECT_SPELLS.has(source.kind))
    if (target.hp<=0 || before>=target.hp+target.shields ||
        !weaponAllowed(target,spell?'spells':'normal',w.heroes)) return
    if (spell) {
      amount=w.heroes?.absorbSpell?.(target,amount) ?? amount
      if (amount<=0) return
      amount=spellDamage(target,amount,w.rules)
      if (w.heroes?.ethereal?.(target)) amount*=1.66
    }
  }
  target.accumulateDamage(amount,cause,deathType)
  if (w.rules) {
    if (!recordImpact(w,source,target,before,cause,deathType,element)) return
    const caster=w.findAny(source.id)
    if (caster && w.isEnemy(caster.team,target.team) && w.heroes && 'creditHit' in w.heroes &&
        typeof w.heroes.creditHit==='function') w.heroes.creditHit(caster,target)
  } else if (legacyHit) w.emit('hit',target,undefined,cause)
}
