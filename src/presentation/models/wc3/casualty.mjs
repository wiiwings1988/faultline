import {MathUtils, Vector3} from 'three'
import {D, HZ} from '../../../domain/shared.ts'
import {isWc3Kind} from '../../../units/wc3-catalog.ts'
import {selectWc3Clip} from './animation.mjs'
import {SpiritTrail} from './channel.mjs'
import {BuildingDebris} from './building-site.mjs'
import {groundOpacity} from './foundations.mjs'
import {siteProfile} from './construction.mjs'
import {DeathAccent, deathArtPose, deathArtProfile, wcDeathMaterial} from './death-art.mjs'

const colors = {
  impact:[.83,.36,.13], explosive:[1.2,.47,.11], fire:[1.35,.19,.03],
  frost:[.18,.68,1.1], poison:[.38,.92,.08], death:[.6,.19,1], holy:[1,.86,.39],
  electrocute:[.23,.61,1.26], disintegrate:[.4,.91,.05],
}

// Reforged miscdata.txt. A structure's scorched footprint is purely
// visual, while a harvestable corpse belongs to the simulation.
const structureSeconds = 30, dissipateSeconds = 3

export function contactColor(event) {
  return colors[event.hitElement] ?? colors[event.deathType] ?? colors[event.cause] ?? colors.impact
}

export function wcImpactStyle(spec,event) {
  if (event.cause === 'fire' || event.deathType === 'fire') return 'singe'
  if (spec.building) return 'sparks'
  const material=wcDeathMaterial(spec)
  if (material==='blood' || material==='ichor') return material
  return 'sparks'
}

export function wcDeathStyle(spec,event) {
  const cause = event.deathType
  if (cause === 'fire') return 'char'
  if (cause === 'blast' || cause === 'under_construction' ||
      (cause === 'normal' && (spec.building || spec.attributes.includes('Mechanical')))) return 'explode'
  return 'collapse'
}

// Shell response, contact motion and native hit-track duration are all
// driven by a confirmed hit event. A hidden attack direction stays hidden.
export function newContact(event,spec,at) {
  const damage = event.hitDamage ?? spec.hp*.05
  if (damage <= 0) return
  const power=MathUtils.clamp(.24+Math.sqrt(damage/Math.max(1,spec.hp)),.25,1)
  const metal=spec.attributes.includes('Mechanical')
  const blast=event.cause==='explosive' || event.deathType==='blast'
  const elemental=!!event.hitElement || event.deathType==='electrocute' || event.deathType==='disintegrate'
  const mass=MathUtils.clamp(14/Math.max(8,spec.r),.3,1)
  return {at, angle:event.hitAngle, color:contactColor(event), strength:power,
    duration:blast ? .34 : elemental ? .28 : .24,
    impulse:(metal ? .11 : blast ? .34 : elemental ? .19 : .28)*mass,
    elemental,blast}
}

export function applyContact(body,time,native=false) {
  const reaction=body.reaction
  if (!reaction || time<reaction.at) return
  const age=time-reaction.at
  const t=Math.min(1,age/reaction.duration)
  const strength=reaction.strength
  // Magical gradients stay on the surface through a slower fade; physical
  // contact is a sharp flash, especially on armor.
  body.flash.fromArray(reaction.color).multiplyScalar(strength*(1-t)**(reaction.elemental ? 1.7 : 3))
  if (!body.spec.building && !body.entity.burrowed && !body.entity.heroView?.polymorph && body.action!=='spin') {
    const wave=Math.sin(t*Math.PI)*(1-t)
    const hit=wave*strength*reaction.impulse*(native ? .38 : 1)
    const bearing=reaction.angle == null ? Math.PI/2 : reaction.angle+body.root.rotation.y
    const x=-Math.sin(bearing)*hit, z=Math.cos(bearing)*hit
    if (body.poseOffsets) {
      const airborne=body.entity.flying && body.spec.flying
      // Grounded troops flinch through the upper body; aircraft, beasts
      // without chest joints and mechanical chassis bank as a whole.
      const joint=airborne || body.spec.attributes.includes('Mechanical') ? body.rig :
        body.sockets.contactJoint(body) ?? body.rig
      body.poseOffsets.bend(body,joint,x,z)
    } else {
      body.rig.rotation.x=x
      body.rig.rotation.z=z
    }
  }
  if (t===1) body.reaction=undefined
}

function sequence(clips,label,alternate) {
  const alt = alternate ? ' alternate' : ''
  return clips.get(label+alt) ?? clips.get(label+alt+' 1')
}

export function deathTracks(clips,spec,e) {
  const death = selectWc3Clip(clips,spec,'death',e)
  const alt = /alternate/i.test(death?.name ?? '')
  const flesh = sequence(clips,'decay flesh',alt) ?? sequence(clips,'decay flesh',false)
  const bones = sequence(clips,'decay bone',alt) ?? sequence(clips,'decay',alt) ?? sequence(clips,'decay bone',false)
  const spirit = spec.hero && (sequence(clips,'dissipate',alt) ?? sequence(clips,'decay',alt))
  const debris = !spec.hero && spec.deathFlags===2 &&
    (clips.get(death?.name.toLowerCase().replace(/^death/,'decay')) ?? sequence(clips,'decay',alt))
  return {death,flesh,bones,spirit,debris}
}

/** Snapshot time is authoritative, including a reloaded wagon or a newly revealed body. */
export function corpsePhase(record,time,fallTime=0) {
  const age = Math.max(0,time-record.created/HZ-fallTime)
  // miscdata.txt gives two seconds of flesh, then bones to expiry.
  if (age < 2) return {name:'flesh',position:age/2}
  const span = Math.max(.001,(record.until-record.created)/HZ-fallTime-2)
  // Some skeletons hide their last frame. Remains owns the final visual fade.
  return {name:'bones',position:Math.min(1,(age-2)/span)*.94}
}

/** Only the observer knows whether a body is visible, has been raised or
 * is travelling inside a wagon. Never infer its state from nearby casters. */
export function syncVisibleCorpses(frame,fallen,restore,discard) {
  if (!frame?.rules) return
  const visible = new Set()
  for (const record of frame.corpses ?? []) {
    if (!isWc3Kind(record.kind) || record.until <= frame.tick) continue
    visible.add(record.id)
    let loss = fallen.get(record.id)
    if (loss && (loss.event.x !== record.x || loss.event.y !== record.y || loss.actor.body.kind !== record.kind)) {
      discard(record.id,loss)
      loss = null
    }
    if (!loss) loss = restore(record)
    if (!loss?.motion?.bindCorpse) continue
    loss.motion.bindCorpse(record)
    loss.life = loss.motion.duration
  }
  for (const [id,loss] of fallen) {
    if ((loss.motion?.corpse || loss.event.corpseUntil && loss.motion?.bindCorpse) && !visible.has(id)) discard(id,loss)
    else if (loss.motion?.ruin && frame.entities.some(e=>e.started!==false && !e.uprooted && !e.flying && D[e.kind]?.building &&
      loss.actor.body.spec.r > Math.hypot(e.x-loss.event.x,e.y-loss.event.y))) {
      discard(id,loss)
    }
  }
}

const quick = new Set(['timeout','salvage','eat','remove'])
const acceleration = {squish:2.5,eviscerate:1.5,disintegrate:1.6,blast:1.18}

/** The stage owns the existing live clone. Its native Death can transition
 * directly to Dissipate or Decay, without ever returning to a live idle. */
export class Wc3Loss {
  fullSequence = true
  keepLighting = true
  duration = 3
  effectDuration = 3

  constructor(body,event,start) {
    this.body = body
    this.event = event
    this.start = start
    this.reason = event.deathType ?? 'normal'
    this.restored = !!event.restored
    this.color = contactColor(event)
    this.noRupture = this.restored || quick.has(this.reason) || this.reason==='silentkill'
    this.air = !!(event.subject.flying ?? body.entity.flying)
    this.lift = this.air ? body.root.position.y : 0
    this.speed = acceleration[this.reason] ?? 1
    this.scale = MathUtils.clamp((body.bounds?.maxY || body.spec.r*2)/3,6,32)
    if (this.air) this.origin = new Vector3(0,this.lift/this.scale + .8,0)
    this.deferred = !body.rig && body.kind !== 'wc3_uplg'
    if (!this.deferred) this.attach()
  }

  attach() {
    const b = this.body
    this.deferred = false
    this.skin = b.rig ?? b.root
    // A completed building omits `build` from the blast event entirely.
    this.build = MathUtils.clamp(this.event.subject.build ?? 1,0,1)
    const view = {...b.entity,...this.event.subject,build:this.build}
    this.tracks = deathTracks(b.clips,b.spec,view)
    // Expiry and consumption already finish below one second. A later
    // Dissipate track must not bring back a vanished hero or copy.
    if (quick.has(this.reason)) this.tracks.spirit = undefined
    const {death,spirit,debris}=this.tracks
    this.artProfile=deathArtProfile(b.spec,this.reason,this.air,!!death)
    const unfinished = this.build<1 || this.reason==='under_construction'
    this.evolving = !unfinished && !!view.morphTarget
    this.working = b.spec.building && (unfinished || this.evolving)
    this.progress = this.evolving ? MathUtils.clamp(view.morphProgress ?? 0,0,1) : this.build
    this.collapse = b.spec.building && (this.working || !death || quick.has(this.reason) || b.needsSection(death))
    this.lastPose = -Infinity
    const keepWreck = !unfinished && !quick.has(this.reason) && this.reason!=='disintegrate'
    this.ruin = keepWreck && this.collapse && b.spec.deathFlags===2
    this.decay = keepWreck && !this.collapse && debris && !b.needsSection(debris) ? debris : null
    if (this.ruin || this.decay) this.keepLighting = false
    if (b.contact) {
      // Preserve the last grounded state. A dying, uprooted ancient must
      // never stamp a new foundation. Materials are shared across sites.
      this.contactOpacity = Math.min(b.contact.wcFade ?? 1,groundOpacity(b.contact.wcForm,this.build,b.spec.time))
      b.contact.wcFade=this.contactOpacity
      this.contactDecay = b.contact.wcForm?.decay ?? .9
      b.contact.visible = !this.air && view.started!==false && this.contactOpacity>0
      if (view.uprooted) b.contact.wcRooted=0
    }
    this.buildingProfile = siteProfile(b.spec.race)
    if (this.collapse) {
      // Preserve even a newly revealed site's exact construction progress.
      // Replacing a usable Birth with a complete Stand would make a partial
      // structure grow to full size for the very frame it is destroyed.
      if (this.working) b.holdConstruction(view,this.progress)
      else {
        b.clearSection()
        b.pose(selectWc3Clip(b.clips,b.spec,'stand',view),false)
        b.sample(0)
        b.constructionPose(b.spec,view,1,true)
      }
      // Root-anchored pieces survive the short collapse and land on the same
      // terrain sample as the live site's contact. They are purely visual.
      const bounds = b.section?.bounds ?? b.bounds
      this.buildingDebris = new BuildingDebris(b,b.spec,bounds,
        this.evolving ? MathUtils.lerp(.62,1,this.progress) : this.progress,
        this.event.subject.id,quick.has(this.reason))
    }
    this.fallTime = this.collapse ? (quick.has(this.reason) ? .72 : this.buildingProfile.fall) : (death?.duration ?? .86)/this.speed
    if (!b.spec.building && quick.has(this.reason)) this.fallTime=this.reason==='eat'?.58:1
    if (this.air && !quick.has(this.reason) && this.reason!=='disintegrate') {
      this.fallTime=Math.max(this.fallTime,Math.sqrt(this.lift/85))
    }
    const tail = spirit ? dissipateSeconds : this.ruin || this.decay ? (b.spec.building ? structureSeconds : 2) : 0
    this.effectDuration = this.fallTime + tail + .9
    if (quick.has(this.reason)) this.effectDuration = this.reason==='eat' ? .58 : 1.08
    if (!this.corpse) this.duration = this.effectDuration
    this.endPoseTime = Math.min(this.duration*.58, Math.max(.15,this.fallTime*.66))
    if (b.rig) {
      b.rig.rotation.x = b.rig.rotation.z = 0
      if (b.action==='spin') b.rig.rotation.y=0
      this.baseLift = b.rig.position.y
      this.baseScaleY = b.rig.scale.y
      this.baseScale = b.rig.scale.clone()
    }
    if (!this.restored && this.artProfile.accent) {
      const origin=this.anchor(new Vector3(),2)
      this.art=new DeathAccent(b,this.event,this.artProfile,origin,this.lift)
    }
    b.flash.set(0,0,0)
  }

  bindCorpse(record) {
    this.corpse = record
    this.duration = record.until/HZ-this.start
  }

  // Casualty passes this function by reference to the shared death rigs.
  // Fall back to a descending centre when an attachment is unavailable.
  anchor=(out,index)=>{
    const b=this.body
    const joint=b.sockets?.remains(b,out,index)
    if (joint) return joint
    const settled=MathUtils.smoothstep(this.age ?? 0,0,Math.max(.15,this.fallTime ?? 1))
    return out.set(0,MathUtils.lerp(this.scale*1.5,3,settled),0)
  }

  play(clip,seconds) {
    if (!clip) return
    const b=this.body
    const action=b.pose(clip,true)
    action.time=MathUtils.clamp(seconds,0,Math.max(0,clip.duration-.001))
    b.sample(0)
  }

  resetDeathPose() {
    const {body:b}=this
    if (!b.rig || !this.baseScale || b.spec.building) return
    b.rig.position.y=this.baseLift
    b.rig.rotation.x=b.rig.rotation.z=0
    b.rig.scale.copy(this.baseScale)
  }

  update(age) {
    if (this.deferred) return
    this.age=age
    const b=this.body
    const {death,spirit}=this.tracks
    const residue = this.corpse && (this.restored || age>=this.fallTime)
    if (residue) {
      b.root.position.y=0
      this.art?.update(age)
      this.resetDeathPose()
      this.coverage=1
      if (b.rig) b.rig.visible=true
      // Decay sequences last a full minute. Do not reevaluate every joint
      // on every frame after the body has come to rest.
      if (age-this.lastPose < .33) return
      this.lastPose=age
      const {name,position}=corpsePhase(this.corpse,this.start+age,this.corpse.artificial ? 0 : this.fallTime)
      const clip=this.tracks[name] ?? this.tracks.flesh
      if (clip) this.play(clip,position*clip.duration)
      else this.play(death,this.fallTime*this.speed)
      b.flash.set(0,0,0)
      b.root.position.y=0
      return
    }
    b.mine?.loosen(age)
    const flash = this.noRupture || this.reason==='fire' ? 0 :
      this.reason==='electrocute' ? Math.abs(Math.sin(age*53))*.8*(1-MathUtils.smoothstep(age,.1,.88)) :
      .68 * (1-MathUtils.smoothstep(age,0,this.event.hitElement ? .72 : .25))
    b.flash.fromArray(this.color).multiplyScalar(flash)
    if (this.collapse && b.rig) {
      const t=MathUtils.smoothstep(age,.04,this.fallTime)
      const height=Math.max(4,(b.section?.bounds ?? b.bounds).maxY)
      const tilt = this.buildingProfile.tilt
      // A low tilted broken shell stays after a full structure falls.
      // For usable Birth tracks, shrink the partial shell toward its own
      // foundation instead of substituting its idle geometry or new tier.
      b.rig.rotation.z=t*tilt*(this.event.subject.id%2 ? 1 : -1)
      if (b.section) {
        b.rig.position.y=this.baseLift-t*height*(this.ruin ? .035 : .08)
        b.section.collapse(this.progress,this.evolving,t,this.ruin)
      } else {
        b.orcSite?.collapse(this.progress,this.evolving,t)
        b.rig.position.y=MathUtils.lerp(this.baseLift,0,t)
        b.rig.scale.y=this.baseScaleY*Math.max(.001,1-t)
      }
      this.buildingDebris?.update(age,this.fallTime,this.duration,this.ruin)
      if (t===1 && b.birth?.code) {
        b.birth.clear()
        b.rig.visible=false
      }
      if (!this.ruin && t===1) b.rig.visible=false
    } else if (spirit && age>=this.fallTime) {
      this.resetDeathPose()
      const t = Math.min(1,(age-this.fallTime)/dissipateSeconds)
      this.play(spirit,t*spirit.duration)
      this.trail ??= new SpiritTrail(b.root,b.spec.undead)
      this.trail.update(t)
      // Some sequences discard the torso before its cloak. Fade the entire
      // rig at the same time so isolated gear cannot hover above the field.
      this.coverage = this.reason==='disintegrate' ? 0 : 1-MathUtils.smoothstep(t,.15,.53)
      b.flash.set(.23,.69,.98).multiplyScalar(Math.sin(t*Math.PI))
    } else if (this.decay && age>=this.fallTime) {
      this.resetDeathPose()
      this.coverage=1
      this.art?.update(age)
      if (age-this.lastPose < .33) return
      this.lastPose=age
      this.play(this.decay,this.decay.duration*(age-this.fallTime)/(b.spec.building ? structureSeconds : 2))
    } else if (!quick.has(this.reason)) {
      this.play(death,age*this.speed)
    }
    if (b.contact) {
      const end=Math.min(this.duration,this.contactDecay)
      const remaining=this.collapse && !this.ruin ? 1-MathUtils.smoothstep(age,.04,this.fallTime) : 1
      b.contact.wcFade=this.contactOpacity*remaining*(1-MathUtils.smoothstep(age,0,end))
      if (b.contact.wcFade<=0) b.contact.visible=false
    }
    if (b.spec.building) {
      if (this.air) b.root.position.y=Math.max(0,this.lift-85*age*age)
      return
    }
    if (!(spirit && age>=this.fallTime) && !(this.decay && age>=this.fallTime)) {
      const pose=deathArtPose(this.reason,this.artProfile,age,this.fallTime,this.air,this.lift,
        !!death,this.event.subject.id%2 ? 1 : -1)
      b.root.position.y=pose.altitude
      this.coverage=pose.coverage
      if (b.rig) {
        b.rig.rotation.x=pose.x
        b.rig.rotation.z=pose.z
        b.rig.position.y=this.baseLift-pose.drop*b.spec.r
        b.rig.scale.set(this.baseScale.x*pose.sx,this.baseScale.y*pose.sy,this.baseScale.z*pose.sz)
      }
    } else if (this.air && this.reason!=='disintegrate') b.root.position.y=0
    this.art?.update(age)
  }

  dispose() {
    this.art?.dispose()
    this.trail?.dispose()
    this.buildingDebris?.dispose()
  }
}
