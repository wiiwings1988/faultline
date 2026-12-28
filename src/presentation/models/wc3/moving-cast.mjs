import {AnimationClip, MathUtils, PropertyBinding, Quaternion} from 'three'
import {isFormSpell, selectWc3Clip, stanceSpells} from './animation.mjs'

// Instant spells can finish while their caster is already in pursuit.
// Isolate the authored rider/torso channels. The main mixer retains the
// gait, the mount, all visibility keys and the motion of the root joint.
const upper = new WeakMap(), mouth = new WeakMap()
export function upperBodyClip(clip,mountHead=false) {
  if (!clip) return
  const cache=mountHead ? mouth : upper
  if (cache.has(clip)) return cache.get(clip)
  const tracks=clip.tracks.filter(track=>{
    const binding=track.name.split('.')
    const bone=binding[0]
    // Reforged calls its actual shoulder-to-wrist chain L_upr_arm,
    // L_lwr_arm and R_* (including the forearm twist joints).
    // The old mask skipped those, leaving detached moving hands.
    if (mountHead) return /^mount_(?:neck_|bone_head|head_)/i.test(bone) && binding.at(-1)!=='scale'
    if (/mount_|_geo_|foreleg|hindleg|bear_|leg_|foot_|hoof|wing|tail|skirt/i.test(bone)) return false
    if (binding.at(-1)==='scale') return false
    return /^(?:goblin_)?(?:[LR]_)?(?:bone_(?:hand|chest|head)|spine_|neck_|shoulder_|(?:upr_|lwr_|fore)?arm_|elbow_|wrist_|hand_|weapon_|hand(?:left|right)_ref)/i.test(bone)
  })
  const out=tracks.length ? new AnimationClip('Cast '+clip.name,clip.duration,tracks) : null
  cache.set(clip,out)
  return out
}

export class MovingCast {
  constructor(rig) {
    this.rig=rig
    this.bindings=[]
  }

  prepare(spec,clips,action,e) {
    const id=action.startsWith('walk') && e.spell?.startsWith('Spell:') && !e.heroView?.polymorph ? e.spell : null
    const skill=id?.slice(6)
    const base=id && !isFormSpell(skill) && !stanceSpells.has(skill) ? selectWc3Clip(clips,spec,'spell',e) : undefined
    // Forms and stance toggles keep their own geometry/gait. Never layer a
    // morph (or an idle stand-in) over the moving actor.
    const eligible=base && (!/^(?:stand(?!.*channel)|morph|death|birth)/i.test(base.name) ||
      /^morph spell$/i.test(base.name))
    const clip=eligible ? upperBodyClip(base,spec.rawcode==='okod' && skill==='Adev') : null
    if (id===this.id && clip===this.clip) return
    this.restore()
    for (const channel of this.bindings) channel.property.unbind()
    this.id=id
    this.clip=clip
    this.bindings=clip ? clip.tracks.map(track=>({
      property:PropertyBinding.create(this.rig,track.name),
      values:new Float32Array(track.getValueSize()),
      blend:new Float32Array(track.getValueSize()),
      quaternion:track.ValueTypeName==='quaternion',
      interpolant:track.createInterpolant()
    })) : []
  }

  // A second AnimationMixer would restore its own old bind pose when
  // stopped, which can undo the main mixer's gait on the exit frame.
  // Save only the properties overwritten this frame and put them back
  // before the main mixer samples again.
  restore() {
    if (!this.applied) return
    for (const channel of this.bindings) channel.property.setValue(channel.values,0)
    this.applied=false
  }

  sample(clock,point) {
    if (!this.clip) return
    this.restore()
    const time=clock.position(point,this.clip.duration)
    const weight=clock.elapsed==null ? 1 : MathUtils.clamp((.7-clock.elapsed)/.14,0,1)
    for (const channel of this.bindings) {
      channel.property.getValue(channel.values,0)
      const cast=channel.interpolant.evaluate(time)
      // Ease back to this frame's already sampled walk over the last
      // part of the confirmed release window. Quaternion interpolation
      // keeps limb orientations normalized on the transition.
      if (weight===1) channel.property.setValue(cast,0)
      else {
        if (channel.quaternion) Quaternion.slerpFlat(channel.blend,0,channel.values,0,cast,0,weight)
        else for (let i=0;i<cast.length;i++) channel.blend[i]=MathUtils.lerp(channel.values[i],cast[i],weight)
        channel.property.setValue(channel.blend,0)
      }
    }
    this.applied=true
  }

  dispose() {
    this.restore()
    for (const channel of this.bindings) channel.property.unbind()
    this.bindings=[]
    this.clip=null
  }
}
