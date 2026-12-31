import {D,HZ,matchesAbilityProfile,type Pos} from '../shared.ts'
import {distance} from '../path.ts'
import {isSc2Kind,SC2_TERRAN_STATS,SC2_SCALE} from '../../units/sc2-terran.ts'
import type {Actor} from '../actor.ts'
import type {Sc2Engine} from '../sc2-economy.ts'
import type {World} from '../world.ts'
import {heroAbilities,talent,type Talent} from './abilities.ts'
import {isScHeroKind,type HeroAction} from '../../units/sc-hero-catalog.ts'
import {campaignLearnRank,campaignPriority,campaignTarget} from './opponent-heroes.ts'
import {deathPactTarget,undeadSupport} from './opponent-undead.ts'

// Choose among actions which are already legal for this level. An opening
// summon provides a front line even when the remaining army is still small.
// A passive first in the table or an unimplemented targeting plan must not
// consume the first point ahead of a usable command.
export function learnChoice(unit:Actor,actions:HeroAction[]){
  const roster=heroAbilities(unit.kind)
  const rank=(a:HeroAction)=>{
    const id=a.id.slice('hero:learn:'.length)
    if(isScHeroKind(unit.kind))return campaignLearnRank(unit.kind,id,a.level??1)
    const t=talent(id,a.level)
    // Coil first. A healthy knight gets the recovery aura at level two
    // and Pact at four. An injured knight can take the rescue spell earlier.
    if(id==='AUdc' && a.level===1)return 7.5
    if(id==='AUdp' && a.level===1)return unit.hp<=unit.maxHp*.45?7:3
    if(id==='AUau' && a.level===1)return 3.5
    if(!t || ['sacrifice','teleport','suicide','blink','reveal'].includes(t.effect))return 0
    if(id===roster[3])return 8
    if(t.effect==='summon' && t.aim==='self' || t.effect==='echo')return 6
    if(t.effect==='passive')return 2
    if(t.effect==='dispel' || t.effect==='siphon')return 1
    return 4
  }
  return actions.filter(a=>a.id.startsWith('hero:learn:') && !a.disabled).sort((a,b)=>rank(b)-rank(a))[0]
}

export function spellPriority(unit:Actor,a:HeroAction){
  const id=a.id.slice('hero:cast:'.length)
  if(id.startsWith('scx_'))return campaignPriority(unit,id)
  const t=talent(id,a.level)
  if(!t)return 0
  if(id==='AUdp')return unit.hp<=unit.maxHp*.38?10:0
  if(unit.hp<unit.maxHp*.45 && ['invulnerable','cloak','shield','heal'].includes(t.effect))return 9
  if(heroAbilities(unit.kind)[3]===id)return 8
  if(['holy','coil','renew','heal'].includes(t.effect))return 7
  if(['summon','echo','stun','snare'].includes(t.effect))return 6
  return 4
}

// Use a wounded *legal* patient before considering the offensive branch of
// Holy Light / Death Coil. Never issue a unit spell against an unseen actor.
export function heroTarget(w:World,a:Actor,id:string,t:Talent,friends:Actor[],enemies:Actor[],
  eligibleDonors:readonly Actor[]=friends){
  if(id.startsWith('scx_'))return campaignTarget(w,a,id,t,friends,enemies)
  if(id==='AUdp')return deathPactTarget(w,a,t,eligibleDonors,enemies)
  if(t.effect==='sacrifice')return
  const healing=['heal','holy','coil','renew','recover'].includes(t.effect)
  const reach=t.range || t.radius || 220
  if(t.effect==='raise' || t.effect==='recover'){
    const dead=w.heroes.corpsesFor(a.team).filter(b=>distance(a,b)<(t.radius||220) &&
      (t.effect==='raise' || !b.artificial && w.isAlly(a.team,b.team)))
    return dead.length>=2?a:undefined
  }
  if(t.aim==='ally' || t.aim==='either' && healing || t.aim==='point' && healing){
    const allies=friends.filter(b=>b.mobile && !D[b.kind].building && distance(a,b)<=reach &&
      (!healing || b.hp<b.maxHp*.8) && matchesAbilityProfile(a,b,id,true,t.record?.level))
    allies.sort((b,c)=>b.hp/b.maxHp-c.hp/c.maxHp)
    if(allies.length && (healing || enemies.some(e=>distance(a,e)<320)))return allies[0]
    if(t.aim!=='either')return
  }
  const onCaster=t.aim==='self'
  if(onCaster && healing)return friends.some(b=>b.mobile && b.hp<b.maxHp*.75 && distance(a,b)<reach)?a:undefined
  // For summons the area is the spawn spread, not the distance to a
  // threat. A ranged caster may never walk inside that small circle.
  const callHelp=t.effect==='summon' || t.effect==='echo'
  if(t.effect==='echo' && friends.some(b=>b!==a && b.kind===a.kind && b.timedLifeTicks>3*HZ))return
  const trigger=callHelp?Math.max(280,D[a.kind].range+64):(t.radius||260)+32
  const candidates=enemies.filter(b=>distance(a,b)<=(onCaster?trigger:reach) &&
    (id!=='AEmb' && t.effect!=='siphon' || b.energy>0) &&
    (onCaster || t.aim==='point' || matchesAbilityProfile(a,b,id,false,t.record?.level) && w.heroes.magicAllowed(b)))
  if(!candidates.length)return
  if(t.effect==='jump' && (a.hp<a.maxHp*.45 ||
     enemies.filter(e=>distance(a,e)<345).length>friends.filter(f=>f.mobile && distance(a,f)<270).length+1))return
  if(t.effect==='dispel' && !candidates.some(b=>isSc2Kind(b.kind) &&
    SC2_TERRAN_STATS[b.kind].attributes.includes('Summoned')) &&
    !friends.some(b=>distance(a,b)<reach && b.slowTicks>0))return
  if(onCaster){
    if(t.effect==='cloak' && a.concealed)return
    if(id==='ANms' && w.heroes.snapshot(a,a.team)?.manaShield)return
    if(t.effect==='invulnerable' && a.hp>.55*a.maxHp)return
    if(id==='AEim' && w.heroes.snapshot(a,a.team)?.immolation)return
    return a
  }
  if(t.aim==='point' && t.radius){
    // Prefer clusters over the nearest fringe unit and do not channel
    // friendly-fire barrages onto the centre of our own melee line.
    const friendlyFire=['AHbz','AHfs','ANrf'].includes(id)
    let best:Actor|undefined,score=0
    for(const b of candidates){
      const hits=enemies.filter(e=>distance(e,b)<t.radius).length
      const danger=friendlyFire ? friends.filter(f=>distance(f,b)<t.radius).length : 0
      if(hits-danger>score){score=hits-danger;best=b}
    }
    return best
  }
  return candidates.sort((b,c)=>Number(!!c.hero)-Number(!!b.hero) || distance(a,b)-distance(a,c))[0]
}

// These are ordinary ability requests, not changes to cooldowns, armour,
// morph state or targets. Worker AI, boarding and channels retain their orders.
export function combatOrders(w:World,engine:Sc2Engine,team:number,army:Actor[],enemies:Actor[],ready:Actor[]){
  undeadSupport(w,engine,team,army,enemies,ready)
  for(const a of army){
    if(a.morphTarget || a.castAbility || a.attackWindup || a.order?.action==='load' || w.heroes.casting(a))continue
    const cast=(ability:string,target?:Actor)=>{
      if(!a.abilityCds.has(ability))engine.issue({ids:[a.id],action:'ability',ability,target:target?.id},team)
    }
    const castAt=(ability:string,pt:Pos)=>{
      if(!a.abilityCds.has(ability))engine.issue({ids:[a.id],action:'ability',ability,x:pt.x,y:pt.y},team)
    }
    const nearby=(range:number,air?:boolean)=>enemies.find(b=>(air===undefined || b.flying===air) &&
      distance(a,b)<=range+D[a.kind].r+D[b.kind].r)
    switch(a.kind){
      case 'sc2_viking_fighter':
        if(!nearby(10*SC2_SCALE,true) && nearby(6*SC2_SCALE,false))cast('assault_mode')
        break
      case 'sc2_viking_assault':
        if(nearby(8*SC2_SCALE,true) || !nearby(10*SC2_SCALE,false))cast('fighter_mode')
        break
      case 'sc2_siege_tank':
        if(nearby(12*SC2_SCALE,false) && !nearby(3*SC2_SCALE,false))cast('siege_mode')
        break
      case 'sc2_siege_tank_sieged':
        if(!nearby(13*SC2_SCALE,false) || nearby(1.8*SC2_SCALE,false) && a.outOfCombatTicks>2*HZ)cast('tank_mode')
        break
      case 'sc2_marine':
      case 'sc2_marauder':
        if(!a.stimTicks && a.hp>a.maxHp*.68 && w.upgrades[team].has('stimpack') &&
           nearby((a.kind==='sc2_marauder'?6:5)*SC2_SCALE))cast('stimpack')
        break
      case 'sc2_ghost': {
        if(a.energy>=75){
          let bestPt:Actor|undefined,bestDrain=139
          for(const b of enemies){
            if(distance(a,b)>10*SC2_SCALE)continue
            const drain=enemies.reduce((s,e)=>distance(e,b)<=56?s+e.shields+e.energy:s,0)
            if(drain>bestDrain){bestDrain=drain;bestPt=b}
          }
          if(bestPt){castAt('emp_round',bestPt);break}
        }
        if(a.energy>=50){
          const minHp=w.rules==='warcraft'?210:85
          const bio=enemies.filter(b=>distance(a,b)<=10*SC2_SCALE && isSc2Kind(b.kind) &&
            SC2_TERRAN_STATS[b.kind].attributes.includes('Biological') && (b.hero || b.hp>=minHp))
            .sort((b,c)=>Number(!!c.hero)-Number(!!b.hero) || c.hp-b.hp)[0]
          if(bio)cast('snipe',bio)
        }
        break
      }
      case 'sc2_sentry': {
        if(!a.guardianShieldTicks && a.energy>=75 &&
            enemies.some(b=>D[b.kind].damage>0 && D[b.kind].range>=95 && distance(a,b)<=9.5*SC2_SCALE) &&
            army.filter(f=>distance(a,f)<=4.5*SC2_SCALE).length>=2){
          cast('guardian_shield')
        }
        break
      }
      case 'sc2_stalker': {
        if(w.upgrades[team].has('blink_tech') && !a.abilityCds.has('blink') &&
            a.shields<=8 && a.hp<a.maxHp*.52){
          const threat=nearby(7*SC2_SCALE)
          if(threat){
            const span=Math.max(1,distance(a,threat))
            const dest={
              x:Math.round(a.x+(a.x-threat.x)/span*165),
              y:Math.round(a.y+(a.y-threat.y)/span*165),
            }
            if(w.nav.clear(dest,dest))castAt('blink',dest)
          }
        }
        break
      }
      case 'sc2_high_templar': {
        if(w.upgrades[team].has('psi_storm_tech') && a.energy>=75){
          let bestPt:Actor|undefined,bestScore=2
          for(const b of enemies){
            if(distance(a,b)>9*SC2_SCALE)continue
            if(engine.hazardZones.some(z=>z.kind==='psi_storm' && distance(z,b)<=z.r*.85))continue
            const hits=enemies.filter(e=>distance(e,b)<=56).length
            const friendly=ready.filter(f=>f.mobile && distance(f,b)<=56).length
            if(hits-friendly*1.5>bestScore){bestScore=hits-friendly*1.5;bestPt=b}
          }
          if(bestPt){castAt('psi_storm',bestPt);break}
        }
        if(a.energy>=50){
          const manaFloor=w.rules==='warcraft'?75:55
          const caster=enemies.filter(b=>distance(a,b)<=10*SC2_SCALE && b.maxEnergy>0 &&
            b.energy>=manaFloor && w.heroes.magicAllowed(b))
            .sort((b,c)=>c.energy-b.energy)[0]
          if(caster)cast('feedback',caster)
        }
        break
      }
      case 'sc2_infestor': {
        if(a.energy>=75){
          let bestPt:Actor|undefined,bestHits=1
          for(const b of enemies){
            if(b.flying || b.slowTicks>HZ || distance(a,b)>10*SC2_SCALE)continue
            const hits=enemies.filter(e=>!e.flying && distance(e,b)<=72).length
            if(hits>bestHits){bestHits=hits;bestPt=b}
          }
          if(bestPt)castAt('fungal_growth',bestPt)
        }
        break
      }
      case 'sc2_ravager': {
        if(!a.abilityCds.has('corrosive_bile')){
          const target=enemies.filter(b=>distance(a,b)<=9*SC2_SCALE &&
            !engine.hazardZones.some(z=>z.kind==='corrosive_bile' && distance(z,b)<=28) &&
            (b.kind==='sc2_siege_tank_sieged' || b.kind==='sc2_liberator_ag' ||
             D[b.kind].building && D[b.kind].damage>0 ||
             !b.moving && enemies.filter(e=>distance(e,b)<=42).length>=2))[0]
          if(target)castAt('corrosive_bile',target)
        }
        break
      }
      case 'sc2_void_ray': {
        const target=nearby(6*SC2_SCALE)
        if(target && isSc2Kind(target.kind) && SC2_TERRAN_STATS[target.kind].attributes.includes('Armored'))cast('prismatic_alignment')
        break
      }
      case 'sc2_banshee':
        if(w.upgrades[team].has('cloaking_field') &&
            (!a.cloaked && a.energy>=45 && nearby(8*SC2_SCALE) ||
             a.cloaked && !nearby(10*SC2_SCALE) && a.outOfCombatTicks>5*HZ))cast('cloak_toggle')
        break
      case 'wc3_hfoo': {
        if(!w.upgrades[team].has('Rhde'))break
        const incoming=enemies.some(b=>distance(a,b)<305 && D[b.kind].damage>0 && D[b.kind].range>=95)
        if(incoming!==!!w.heroes.snapshot(a,team)?.defending)cast('hero:cast:Adef')
        break
      }
      case 'wc3_edoc': case 'wc3_edcm': {
        if(!nearby(265) || ready.filter(b=>b.mobile && distance(b,a)<180).length<3)break
        const roar=w.heroes.snapshot(a,team)?.actions.find(s=>!s.disabled && (s.id==='hero:cast:Aroa'||s.id==='hero:cast:Ara2'))
        if(roar)cast(roar.id)
        break
      }
    }
  }
}
