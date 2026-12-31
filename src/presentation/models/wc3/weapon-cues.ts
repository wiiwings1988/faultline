// Only act on the visible event. Never look up a hidden shooter, infer a
// hit from the start of an attack, or schedule a second "landing" sound.
import type {FX} from '../../../domain/shared.ts'
import {wc3SoundRoutes,type CombatSoundRoutes} from './assets.ts'

// One selected orb colour is frozen at release. For conditional air slots
// the orb replaces the base weapon. On the ground keep the physical swing.
const orbs={
  fire:{launch:'fireballLaunch',impact:'fireballHit'},
  frost:{launch:'frostBoltLaunch',impact:'frostHit'},
  lightning:{launch:'farseerLaunch',impact:'lightning'},
  venom:{launch:'acidLaunch',impact:'poisonHit'},
  corruption:{launch:'orbCorruptLaunch',impact:'orbCorruptHit'},
}

const anonymousShots:Readonly<Record<string,string>>={
  wc_bullet:'rifle',wc_cannon:'steamCannon',wc_rocket:'rocketLaunch',
  wc_lob:'siegeLaunch',wc_artillery:'mortarLaunch',wc_arrow:'bowArrow',
  wc_arrow_moon:'bowArrow',wc_arrow_grove:'bowArrow',wc_web:'cryptFiendLaunch',
  wc_frost:'frostBoltLaunch',wc_spear:'spearThrow',wc_flask:'batFireLaunch',
  wc_axe:'axe',wc_water:'waterBolt',wc_chaos:'demonChaosLaunch',
  wc_orb:'arcaneBolt',wc_orb_ray:'arcaneBolt',wc_shriek:'bansheeLaunch',
  wc_blight:'necroLaunch',wc_bolt_decay:'necroLaunch',wc_flame:'fireballLaunch',
  wc_bolt:'arcaneBolt',wc_bolt_ember:'wardBolt',wc_grove_stone:'boulderLaunch',
  wc_plague_lob:'siegeLaunch',wc_plague_stone:'siegeLaunch',
}

export function warcraftCastCue(f:FX,routes=wc3SoundRoutes):string|undefined {
  // Only committed casts sound at the origin. A forced channel end must
  // never play a success cue. The call site locates pulses at the endpoint.
  if(f.type!=='spell'||f.spellArt||!f.spellId||!routes)return
  const row=routes.spells[f.spellId]
  if(f.phase==='cast' || f.phase==null)return row?.cast
  if(f.phase==='land' && f.supported)return row?.hit
  if(f.phase==='end' && !f.interrupted && ['Adef','AEim','ANms','ANef','Aps2'].includes(f.spellId))
    return row?.end
  // A passive has no separate cast. Use its own event (e.g. evade, bash
  // or the onset of a disease cloud), never the target's damage sound.
  if(f.phase==='hit' && (!row?.cast || ['AOhw','Aspl','AHdr','ANlm','ANsy','Amfl','AUim'].includes(f.spellId)))
    return row?.hit
}

export function warcraftShotCue(f:FX,clip?:string,routes:CombatSoundRoutes|undefined=wc3SoundRoutes):string|undefined {
  if (f.type!=='shot') return
  const skill=f.attackSpellId && routes?.spells[f.attackSpellId]
  if(skill && skill.cast)return skill.cast
  if(f.sourceKind?.startsWith('wc3_') && f.weaponSlot){
    if(f.sourceKind==='wc3_Edem' && f.weaponSlot===1)return clip==='Attack 2'?'blade2':'blade1'
    if(routes && f.orb && f.weaponSlot===2)return orbs[f.orb].launch
    const route=routes?.weapons[f.sourceKind.slice(4)+':'+f.weaponSlot]
    if(route?.launch)return route.launch
  }
  if(routes && !f.sourceKind && f.style && Object.hasOwn(anonymousShots,f.style))return anonymousShots[f.style]
  if(f.style==='wc_claw')return 'claw'
  if(f.style==='wc_cleave')return 'axe'
  if(f.style==='wc_slash'||f.style==='wc_slash_soul')return 'blade1'
  if(f.style==='wc_glaive'||f.style==='wc_glaive_lob')return 'glaive'
  if(f.style==='wc_cannon'||f.style==='wc_artillery')return 'drop'
  if(f.style==='wc_grove_stone'||f.style==='wc_plague_lob'||f.style==='wc_plague_stone')return 'axe'
  if(f.style==='wc_locust')return 'claw'
  if(f.style==='wc_arc')return 'lightning'
  if(f.style==='wc_bounce')return 'glaive'
  if(f.style==='wc_pierce')return 'pierce'
  if(f.style==='wc_bomb')return 'drop'
  if(f.style==='wc_acid')return 'acidLaunch'
  switch(f.sourceKind){
    case 'wc3_Edem':
      if(f.weaponSlot!==2)return clip==='Attack 2'?'blade2':'blade1'
      break
    case 'wc3_Obla':case 'wc3_hfoo':case 'wc3_Ewar':
      if(f.style==='melee')return 'blade1'
      break
    case 'wc3_ogru':case 'wc3_otau':case 'wc3_uabo':case 'wc3_Otch':case 'wc3_orai':
      if(f.style==='melee')return 'axe'
      break
    case 'wc3_ugho':case 'wc3_edcm':case 'wc3_etol':case 'wc3_etrp':
    case 'wc3_etoa':case 'wc3_etoe':case 'wc3_eaoe':case 'wc3_eaom':case 'wc3_eaow':
    case 'wc3_eden':case 'wc3_ugar':case 'wc3_ehip':case 'wc3_efon':
    case 'wc3_ucs1':case 'wc3_ucs2':case 'wc3_ucs3':case 'wc3_osw1':case 'wc3_osw2':case 'wc3_osw3':
      if(f.style==='melee')return 'claw'
      break
    case 'wc3_hmtt':case 'wc3_hrtt':if(f.weaponSlot===1)return 'drop';break
    case 'wc3_hgyr':if(f.weaponSlot===2)return 'drop';break
    case 'wc3_echm':return f.weaponSlot===1?'acidLaunch':'lightning'
    case 'wc3_esen':case 'wc3_ebal':return 'glaive'
    case 'wc3_hgry':return 'pierce'
  }
}


// Return a material effect only after the simulation has resolved a hit.
export function landingCues(events:readonly FX[],routes=wc3SoundRoutes):Map<number,string> {
  const out=new Map<number,string>(), damaged=new Set<number>()
  for(const f of events){
    if(f.type!=='hit'||!f.subject||!f.hitDamage||f.hitDamage<=0)continue
    damaged.add(f.subject.id)
    const ref=f.wcContact
    const skill=ref?.attackSpellId && routes?.spells[ref.attackSpellId]
    const sound=skill && skill.hit ? skill.hit :
      f.style==='wc_impact_bomb'?'bomb':f.style==='wc_impact_acid'?'acid':
      ref?.orb && routes?orbs[ref.orb].impact:
      ref?.weapon?routes?.weapons[ref.weapon]?.impact:ref?.spell?routes?.spells[ref.spell]?.hit:undefined
    // A projectile's base kind cannot certify a resource drain or the
    // poison upgrade. The dedicated passive event below owns those accents.
    if(sound && !(ref?.weapon==='owyv:1' && sound==='poisonHit') &&
      !(ref?.weapon==='edry:1' && sound==='poisonHit') && sound!=='feedbackHit')out.set(f.subject.id,sound)
  }
  if(routes)for(const f of events){
    if(f.type!=='spell'||f.phase!=='hit'||f.targetId==null||!damaged.has(f.targetId))continue
    if(f.spellId==='Aven'||f.spellId==='Aspo')out.set(f.targetId,'poisonHit')
    if(f.spellId==='Afbt'||f.spellId==='Afbk')out.set(f.targetId,'feedbackHit')
  }
  return out
}
