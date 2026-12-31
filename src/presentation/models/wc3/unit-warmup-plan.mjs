// PLACEHOLDER_WC3. Production jobs and learned skills belong to the viewer.
// An opponent can contribute only the type and display colour already on screen.
import {recruitsHeroes,tavernHeroes,tavernOffer,tavernSchedule} from '../../wc3-recruitment.ts'
export {tavernHeroes}
import {WC3_DEPENDENCIES,WC3_ROSTERS,WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'
import {learnableSpellRigs,openingSpellRigs} from '../../stage/wc3-effects/hero-spell-rigs.mjs'

export const firstTroop={wc_human:'wc3_hfoo',wc_orc:'wc3_ogru',wc_nightelf:'wc3_earc',wc_undead:'wc3_ugho'}
const ordinary=new Set()
for (const race of Object.values(WC3_ROSTERS)) {
  for (const producer of race.kinds) {
    for (const kind of WC3_DEPENDENCIES[producer]?.trains ?? []) {
      if (!WC3_UNIT_SPECS[kind]?.hero) ordinary.add(kind)
    }
  }
}

// Some models have a separate field type but share the same underlying
// GLB. Use distinct poses and instance caches for each of these types.
const forms={
  wc3_hpea:['wc3_hmil'], wc3_hmtt:['wc3_hrtt'], wc3_ohun:['wc3_otbk'],
  wc3_ospm:['wc3_ospw'], wc3_edoc:['wc3_edcm'], wc3_edot:['wc3_edtm'],
  wc3_ehip:['wc3_ehpr'], wc3_ugar:['wc3_ugrm'], wc3_ucry:['wc3_ucrm'],
  wc3_ucs2:['wc3_ucsB'], wc3_ucs3:['wc3_ucsC'], wc3_uobs:['wc3_ubsp'],
  wc3_unec:['wc3_uske'], wc3_esen:['wc3_nowl'],
  wc3_odoc:['wc3_oeye','wc3_ohwd','wc3_otot'],
}

export function usesCloak(kind) {
  return kind==='wc3_Obla' || kind==='wc3_ucrm' || kind==='wc3_ucsB' || kind==='wc3_ucsC' ||
    kind==='wc3_oeye' || kind==='wc3_otot' ||
    WC3_DEPENDENCIES[kind]?.abilities.some(id=>['Ashm','Agho','Apiv','ANwk'].includes(id))
}

// The queue is ordered by the first concrete opportunity for use, not
// the cost of the model. A new training order can pass speculative jobs.
export const NOW=0, FOLLOW=1, STOCK=2
export class UnitWarmupPlan {
  seen=new Set()
  offered=new Set()
  constructor(packs) {this.packs=packs}

  related(kind,team,request,priority=FOLLOW) {
    for (const next of forms[kind] ?? []) request(next,team,priority)
    if (kind==='wc3_hsor') {
      const victim=team===0 ? 1 : 0
      request('wc3_nshe',victim,priority)
      request('wc3_nshf',victim,priority)
    }
  }

  offer(kind,priority,request) {
    request(kind,0,priority)
    if (this.offered.has(kind)) return
    this.offered.add(kind)
    const links=openingSpellRigs(new Map([[kind,[0]]]),this.packs)
    for (const next of links.keys()) request(next,0,priority===NOW ? FOLLOW : STOCK)
  }

  observe(frame,visualTeam,request) {
    const viewer=frame.viewerTeam ?? 0
    const heroes=frame.rules!=='starcraft'
    let tavern=false,altar=false
    for (const e of frame.entities) {
      if (e.ugcModel) continue
      const own=e.team===viewer
      if (e.kind==='wc3_ntav') tavern=true
      if (own && recruitsHeroes(e.kind)) altar=true
      const spec=WC3_UNIT_SPECS[e.kind]
      if (own && spec?.building) {
        for (const kind of e.queue ?? []) {
          if (!ordinary.has(kind)) continue
          request(kind,0,NOW)
          this.related(kind,0,request)
        }
        if (e.kind==='wc3_usap') request('wc3_ushd',0,FOLLOW)
      }
      if (spec && !spec.building && !e.camp && (spec.race || tavernHeroes.includes(e.kind))) {
        const team=own ? 0 : visualTeam(e)
        const key=e.kind+':'+team
        if (!this.seen.has(key)) {
          this.seen.add(key)
          // The on-screen actor owns its own body. Prepare only its weapons
          // and predictable follow-ups, never a second live copy.
          request(e.kind,team,FOLLOW,true)
          this.related(e.kind,team,request)
        }
      }
      if (!own) continue
      if (e.kind==='wc3_unec' && frame.upgrades?.includes('Rusm')) request('wc3_uskm',0,FOLLOW)
      if (!heroes || !e.heroView) continue
      if (e.hero && spec?.hero) learnableSpellRigs(e,kind=>{
        request(kind,0,NOW)
        this.related(kind,0,request)
      })
      for (const action of e.heroView.actions ?? []) {
        const kind=tavernOffer(action.id,action.cd)
        if (kind) this.offer(kind,NOW,request)
      }
    }
    if (!heroes || !tavern || !altar) return
    // Stock starts at 135 s in the supplied melee catalogue. Spread the
    // eight instant purchases over the minute before the shop opens.
    for (const {kind,tick} of tavernSchedule) {
      if (!this.offered.has(kind) && frame.tick>=tick) {
        this.offer(kind,STOCK,request)
      }
    }
  }
}
