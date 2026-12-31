import {WC3_ABILITIES,WC3_UNIT_SPECS} from '../../../units/wc3-catalog.ts'

// Stand and Work already use the display clock. Birth, upgrade and ancient
// rooting clips seek to a fraction instead, including on stationary buildings.
// Keep discrete state changes on their real tick and interpolate only the pose.
export function buildingPose(prev,e,t) {
  if (t>=1 || !prev || e.kind!==prev.kind || e.ugcModel || prev.ugcModel ||
      e.started===false || prev.started===false || e.morphTarget!==prev.morphTarget ||
      e.uprooted!==prev.uprooted || !WC3_UNIT_SPECS[e.kind]?.building) return e
  if (e.morphProgress!=null && prev.morphProgress!=null && e.morphProgress>prev.morphProgress &&
      e.morphProgress<1 && (e.morphTarget || e.spell===prev.spell)) {
    return {...e,morphProgress:prev.morphProgress+(e.morphProgress-prev.morphProgress)*t}
  }
  if (e.build<1 && prev.build!=null && e.build>prev.build) {
    return {...e,build:prev.build+(e.build-prev.build)*t}
  }
  return e
}

// Shared by the battle and the status-art baker. These units are switched
// by abilities, with no Animprops in the original unit function table.
const alternate = new Set(['ugrm','ucrm','hpxe','ucsB','ucsC','Nrob'])
const transitions = new Set(['Abrf','Arav','AEme','Abur','Astn','Aave','ANrg','Acpf','ANcr','Abu2','Abu3'])
const slots = ['','first','second','third','fourth','fifth']
// Where Animnames is empty but the local model contains more than one
// applicable original sequence, retain the specific action vocabulary.
// These choices are presentational adaptations of the available clips.
const spellVariants = {
  odoc:{Ahwd:'spell 2',Asta:'spell 1',Aeye:'spell 1'},
  oshm:{Ablo:'spell 2',Alsh:'spell 1',Apg2:'spell 1'},
  Ucrl:{AUcb:'spell throw 1',AUls:'spell channel 1',AUim:'spell 1'},
}

// The rules already committed these switches. Preserve the resulting stance
// and allow locomotion; its short local pulse is handled by the field layer.
export const stanceSpells = new Set(['Adef','Ashm','AEim','ANms','Afzy','Apsh','Absk','AHav'])
export const isFormSpell = id => transitions.has(id)

function animationForm(spec, entity) {
  const tags = spec.animationTags
  const tier = tags[0] === 'upgrade' ? tags[1] : ''
  const alt = spec.ancient ? !entity.uprooted : (spec.rawcode === 'Nalc' && !!entity.heroView?.chemicalRage) ||
    (spec.rawcode === 'Hmkg' && !!entity.heroView?.avatar) || alternate.has(spec.rawcode) ||
    tags.includes('alternate') || tags.includes('alternateex')
  return {tier,alt}
}

function formClip(clips, action, tier, alt) {
  const suffix = (tier ? ' upgrade' : '') + (alt ? ' alternate' : '') + (tier ? ' ' + tier : '')
  const exact = clips.get(action + suffix) ?? clips.get(action + suffix + ' 1')
  if (exact) return exact
  // Some actors carry combined sequences (Stand Upgrade Third Attack Ready,
  // Attack Spell Alternate). Never borrow a mesh set from the wrong town tier.
  let chosen, best = Infinity
  for (const [name,clip] of clips) {
    if (name.includes('alternate') !== alt || name.includes('upgrade') !== !!tier) continue
    if (tier && !name.includes(tier)) continue
    if (/cinematic|decay|death|birth|morph/.test(name) && !name.startsWith(action + ' ')) continue
    if (/\bhit\b/.test(name) && !action.includes('hit')) continue
    const primary = name.startsWith(action + ' ')
    if (!primary && (!(action === 'spell' || action === 'attack') || !name.includes(' ' + action))) continue
    const score = name.length + (primary ? 0 : 50)
    if (score < best) {
      best = score
      chosen = clip
    }
  }
  return chosen
}

function namedSpell(clips, id, tier, alt, channel) {
  // Animnames is a set of tags. The exporter preserves artist token order,
  // e.g. Attack,two,Spell becomes "Attack Spell Alternate Two".
  const tags = WC3_ABILITIES[id]?.animationNames
  const looping = tags?.includes('looping')
  if (!tags?.length && !channel) return
  let best = Infinity, chosen
  for (const [name,clip] of clips) {
    if (name.includes('alternate') !== alt || name.includes('upgrade') !== !!tier) continue
    if (tier && !name.includes(tier)) continue
    if (/cinematic|decay|death|birth|morph/.test(name)) continue
    const words = name.split(' ')
    const match = tags?.length && tags.every(tag=>tag === 'looping' || words.includes(tag))
    const sustain = (channel || looping || tags?.includes('channel')) && words.includes('channel')
    if (!match && !sustain) continue
    // Do not accidentally use a running/channeling geoset hide or a hit
    // variant in place of the actual stationary cast.
    if (words.includes('hit') || words.includes('walk')) continue
    const score = name.length - (sustain ? 80 : 0) - (match ? 30 : 0)
    if (score < best) {
      best = score
      chosen = clip
    }
  }
  return chosen
}

function fasterGait(spec, entity) {
  return spec.runSpeed > spec.walkSpeed && (entity.moveRate ?? 1)*spec.speed > (spec.walkSpeed+spec.runSpeed)/2
}

export function clipRate(spec, entity, action, clipName) {
  if (action === 'attack') return entity.attackRate ?? 1
  if (!action.startsWith('walk')) return 1
  // Movement and walk/run data use the same world units. A defended
  // footman's shorter stride is only recorded on the MDX sequence.
  const authored = /defend/i.test(clipName) ? 80*.375
    : /fast/i.test(clipName) ? spec.runSpeed : spec.walkSpeed
  const ratio = authored > 0 && spec.speed > 0 ? spec.speed / authored : 1
  return Math.min(3, (entity.moveRate ?? 1) * ratio)
}

export function selectWc3Clip(clips, spec, action, entity, cycle = 0) {
  const key = spec.rawcode, view = entity.heroView
  const {tier,alt} = animationForm(spec,entity)
  // Lumber variants include the actual bundle mesh. Keep the looping chop
  // action but use the unladen swing until the first timber is collected.
  if (action==='attack lumber' && !entity.cargo && !entity.gasCargo && clips.has('attack 1')) {
    return clips.get('attack 1')
  }
  if (action === 'morph') {
    // MDX names the form the actor leaves. Only the ancient still has
    // its old form in the snapshot while its timed transition is running.
    const transition = formClip(clips,'morph',tier,spec.ancient ? alt : !alt)
    if (transition) return transition
    if (key === 'ospm' || key === 'ospw') return clips.get('morph spell')
  }
  if (view?.defending && key === 'hfoo' && action !== 'death') {
    const stance = action === 'attack' ? 'attack' : action === 'walk' ? 'walk' : 'stand'
    const defend = clips.get(stance+' defend 1')
    if (defend) return defend
  }
  if (action === 'spin') return clips.get('attack walk stand spin 1')
  if (action === 'spell' || action === 'channel') {
    const id = entity.spell?.split(':')[1]
    // Morph Spell tracks actually change geosets. Hold the old form
    // through a cancellable preparation, until the rule commits the change.
    if (entity.castWindup>0 && transitions.has(id)) return formClip(clips,'stand',tier,alt)
    if (stanceSpells.has(id)) return formClip(clips,'stand',tier,alt)
    // A loaded Kodo's slam moves the beast's head, not the drummer's arms.
    if (key === 'okod' && id === 'Adev') return clips.get('spell slam 1')
    // There is no harmless live Death Spell. Suicide units retain their
    // living stance until the confirmed loss takes ownership of the rig.
    if (key === 'otbr' && id === 'Auco') return formClip(clips,'stand',tier,alt)
    const specific = namedSpell(clips,id,tier,alt,action === 'channel')
    if (specific) return specific
    const variant=spellVariants[key]?.[id]
    if (variant && !tier && !alt && clips.has(variant)) return clips.get(variant)
    if (id === 'AUcs' && clips.has('spell slam 1')) return clips.get('spell slam 1')
    if (key === 'Obla') return clips.get('attack slam 1')
    if (key === 'ospm' || key === 'ospw') return clips.get('morph spell')
    if (spec.ancient && !entity.uprooted) return formClip(clips,'stand work',tier,true) ?? formClip(clips,'stand',tier,true)
    action = 'spell'
  }
  if (view?.wieldingTree && key === 'emtg') {
    const club = clips.get(action+' upgrade 1')
    if (club) return club
  }
  if (action === 'walk' && fasterGait(spec,entity) && clips.has('walk fast 1')) return clips.get('walk fast 1')
  if (action === 'attack') {
    // Gyrocopters mount their anti-air weapon in slot 1, Siege Engines in slot 2.
    let part
    const slot=entity.attackSlot
    if (key === 'hgyr') part = clips.get((slot ? slot===1 : entity.aimAir) ? 'attack one' : 'attack two')
    if (key === 'hrtt') part = clips.get((slot ? slot===2 : entity.aimAir) ? 'attack alternate two' : 'attack alternate one')
    if (key === 'Nalc' && (slot ? slot===2 : entity.aimAir)) part = clips.get(alt ? 'attack spell alternate two' : 'attack spell two')
    if ((key==='ngst' || key==='nggr') && (slot ? slot===2 : entity.aimAir)) part=clips.get('attack spell 1')
    if (key==='echm' && slot===1) part=clips.get('attack spell 1')
    if (part) return part
    if (!tier && cycle > 0) {
      const prefix = alt ? 'attack alternate ' : 'attack '
      const count = clips.has(prefix+'3') ? 3 : 2
      const variant = clips.get(prefix + ((cycle % count)+1))
      if (variant) return variant
    }
  }
  if (key === 'egol' && action === 'stand work') {
    const amount = Math.min(5,entity.activeWorkers ?? entity.workers ?? 0)
    if (amount) return clips.get('stand work ' + slots[amount]) ?? clips.get('stand 1')
    return clips.get('stand 1')
  }
  const form = formClip(clips, action, tier, alt)
  if (form) return form
  if (action === 'birth' && spec.ancient && !tier && clips.has('birth')) return clips.get('birth')
  if (action === 'spell') {
    const cast = formClip(clips,'attack',tier,alt)
    if (cast) return cast
  }
  if (action === 'death') return formClip(clips,'death','',false)
  if (action.startsWith('walk ')) return formClip(clips,'walk',tier,alt)
  if (action === 'stand work' && key === 'uaco') return clips.get('stand work gold 1')
  return formClip(clips,'stand',tier,alt) ?? clips.get('stand 1') ?? clips.get('stand') ?? clips.values().next().value
}


// Only use genuine hit clips from the current mesh form. Their authored
// lengths vary (the archer's idle hit is unusually long); field samples
// the reaction by elapsed contact time rather than looping it.
export function selectWc3HitClip(clips,spec,entity) {
  const {tier,alt}=animationForm(spec,entity)
  if (entity.heroView?.defending || entity.heroView?.polymorph || entity.burrowed) return
  return formClip(clips,'stand hit',tier,alt) ?? formClip(clips,'hit',tier,alt)
}

export function isChannelLoop(clip,id) {
  return /\bchannel\b/i.test(clip?.name ?? '') || !!WC3_ABILITIES[id]?.animationNames?.includes('looping')
}

// The weapon point is expressed in clip seconds. Convert the simulation's
// remaining wind-up time back to that clock, then retain it through release.
export function attackWeapon(spec,air=false,slot,uprooted=false) {
  if (!spec) return
  if (!slot && spec.rawcode==='etrp') slot=uprooted ? 1 : 2
  const target=air?'air':'ground'
  return spec.weaponSlots.find(w=>w.slot===slot) ??
    spec.weaponSlots.find(w=>w.enabled && (w.target===target || w.target==='both')) ??
    spec.weaponSlots.find(w=>w.target===target) ?? spec.weapons[0]
}

export function attackPoint(spec,air=false,slot,uprooted=false) {
  return attackWeapon(spec,air,slot,uprooted)?.damagePoint ?? 0
}

export function swingPoseTime(point,rate,seconds,duration) {
  return Math.min(Math.max(0,duration-.001),Math.max(0,point+seconds*rate))
}

// Smooth between two confirmed countdown values without predicting a
// release. Never integrate through a pause, a cancelled order or a new cast.
export function poseRemaining(remaining,previous,dt) {
  if (!previous || !remaining || remaining>=previous || previous-remaining>.051) return remaining
  return Math.max(remaining,previous-Math.max(0,dt))
}

export function castProgress(point,remaining) {
  return remaining>0 ? Math.max(0,1-remaining/Math.max(.001,point)) : 1
}

// One clock for stationary casting and a moving rider's upper-body layer.
// A short stand-in clip may finish before the authored cast point. Stretch
// its wind-up, then hold its last frame until the follow-through expires.
export class CastPose {
  commit(id,time,missile) {
    const spell='Spell:'+id
    if (spell!==this.spell) this.prepared=false
    this.spell=spell
    this.prepared ||= missile
    this.release=time
    this.committed={spell,time,missile}
  }

  update(e,time) {
    const spell=e.spell?.startsWith('Spell:') && !e.heroView?.polymorph ? e.spell : undefined
    if (!spell) {
      this.spell=undefined
      this.remaining=0
      if (this.committed && time>=this.committed.time+.15) this.committed=undefined
      return
    }
    const same=spell===this.spell
    if (!same || e.castWindup>0) {
      this.spell=spell
      this.prepared=e.castWindup>0
      this.release=undefined
    }
    const cue=this.committed
    // A render step may still be interpolating the old prep snapshot
    // even after receipt of the next simulation tick's release event.
    if (cue && (cue.spell!==spell || (e.castWindup>0 && time>cue.time+.051) ||
        time>cue.time+.7)) this.committed=undefined
    this.remaining=poseRemaining(e.castWindup ?? 0,same && this.remaining,time-this.lastTime)
    this.lastTime=time
    if (!this.remaining) {
      if (this.committed?.spell===spell) {
        this.release=this.committed.time
        this.prepared ||= this.committed.missile
      }
      this.release ??= time
    }
    this.elapsed=this.remaining || this.release==null ? 0 : Math.max(0,time-this.release)
  }

  position(point,duration) {
    const last=Math.max(0,duration-.001)
    const lead=this.prepared ? Math.min(last,point)*castProgress(point,this.remaining) : 0
    // The visible release snapshot persists for fourteen simulation steps.
    // Compress just the remaining long follow-through into that interval.
    // Preparation and the actual release pose retain their authored clocks.
    const releasePose=this.prepared ? Math.min(last,point) : 0
    const speed=Math.max(1,(last-releasePose)/.65)
    return Math.min(last,lead+this.elapsed*speed)
  }
}

export function fieldAction(spec, entity, firing, gatheringTree) {
  if ((entity.build ?? 1) < 1 || (entity.morphTarget && spec.building)) return 'birth'
  if (spec.ancient && (entity.spell === 'Morph' || entity.spell === 'Morph Alternate')) return 'morph'
  if (entity.heroView?.polymorph) return entity.moving ? 'walk' : 'stand'
  if (entity.heroView?.spinning && spec.rawcode === 'Obla') return 'spin'
  if (entity.spell?.startsWith('Channel:')) return 'channel'
  if (entity.castWindup>0 && entity.spell?.startsWith('Spell:')) return 'spell'
  const id = entity.spell?.split(':')[1]
  if (transitions.has(id)) return 'morph'
  if (entity.attackWindup>0 && !entity.moving) return 'attack'
  // ActorLayer keeps the shot flash alive after an attack. Do not let it
  // lock a moving unit in an attack pose while the simulation walks away.
  const worker=spec.worker || spec.rawcode === 'ugho' || spec.rawcode==='hmil'
  if (worker) {
    const carries=spec.rawcode==='hpea' || spec.rawcode==='opeo' || spec.rawcode==='ugho'
    const loaded=carries && (entity.cargo || entity.gasCargo)
    const lumber=entity.rules === 'warcraft' ? entity.gasCargo : entity.cargo
    const cargo=loaded ? (lumber ? ' lumber' : ' gold') : ''
    if (entity.moving) return 'walk'+cargo
    // Field snapshots include a visible endpoint only during active work.
    // Pose previews without a world or entity identity may specify an order.
    const work=entity.work?.target!=null ? entity.work.action :
      !entity.rules && entity.id==null ? entity.order : undefined
    if (work==='build' || work==='repair') return 'stand work'+cargo
    if (work==='harvest') {
      const tree=gatheringTree || entity.work?.resource==='lumber'
      if (spec.rawcode === 'ewsp') return tree ? 'stand lumber' : 'stand work'
      if (spec.rawcode === 'uaco') return 'stand work gold'
      return tree || spec.rawcode === 'ugho' ? 'attack lumber' : 'stand work'+cargo
    }
    // The work sound can finish after the order, including on a fully
    // restored structure. It must never replay a spell or a hammer stroke.
    if (!firing && (!entity.spell || entity.spell==='Work')) return 'stand'+cargo
  }
  if (entity.moving) return 'walk'
  if (entity.spell && !(worker && entity.spell==='Work') && !stanceSpells.has(id)) return 'spell'
  if (firing) return 'attack'
  if (entity.research || entity.queue?.length || (entity.activeWorkers ?? entity.workers) || entity.sacrificing ||
      (!worker && (entity.order === 'repair' || entity.order === 'build'))) {
    return 'stand work'
  }
  return 'stand'
}
