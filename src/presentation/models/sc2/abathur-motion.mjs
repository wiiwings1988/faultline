// PLACEHOLDER_SC2. The local EvolutionMaster story rig has no walk sequence.
// Retain its breathing, mandibles and hand keys. Flex the linked spine and
// alternate the two pairs of digging limbs on the same travel phase as soil.
import {AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack} from 'three'

export const tunnelLength = .80 // model units per push
export const tunnelCycles = 4
const cache = new WeakMap()

// Local X runs down the spine. Phase lag propagates the bend and the
// counter-bend keeps the upper body from simply rocking as one rigid piece.
const waves = new Map([
  // bone, [phase, pitch, sweep] in radians
  ['Helper_Spine01', [0, .080, .068]],
  ['Helper_Spine03', [.9, .090, .082]],
  ['Helper_Spine05', [1.8, .070, .060]],
  ['Helper_Spine07', [2.7, .060, .050]],
  ['Helper_Spine09', [3.6, .045, .060]],
  ['Helper_Spine11', [4.5, .045, .044]],
  ['Bone_Leg_FL_00', [0, .075, .20]],
  ['Bone_Leg_FR_00', [Math.PI, .075, .20]],
  ['Bone_Leg_ML_00', [Math.PI+.5, .055, .15]],
  ['Bone_Leg_MR_00', [.5, .055, .15]],
])

function tunnelTrack(track, duration) {
  const suffix = '.quaternion'
  if (!track.name.endsWith(suffix)) return track
  const wave = waves.get(track.name.slice(0, -suffix.length))
  if (!wave) return track
  const [lag,pitch,sweep] = wave
  const steps = 32*tunnelCycles
  const times = new Float32Array(steps+1)
  const values = new Float32Array(4*(steps+1))
  const source = track.createInterpolant()
  const local = new Quaternion(), bend = new Quaternion(), angles = new Euler()
  for (let i=0;i<=steps;i++) {
    times[i] = duration*i/steps
    const phase = 2*Math.PI*tunnelCycles*i/steps-lag
    bend.setFromEuler(angles.set(0, pitch*Math.sin(phase), sweep*Math.cos(phase)))
    local.fromArray(source.evaluate(times[i])).multiply(bend).normalize().toArray(values,i*4)
  }
  return new QuaternionKeyframeTrack(track.name,times,values)
}

export function abathurClips(clips) {
  if (cache.has(clips)) return cache.get(clips)
  const rest = clips.find(c=>c.name==='Stand B')
  const anchor = rest?.tracks.find(t=>t.name==='Helper_Spine00.position')
  if (!anchor || !(rest.duration>0)) return clips
  // Attack B advances the entire cinematic actor by 1.89 local units.
  // Only the game may translate the base. Preserve the upper-body strike,
  // including the same action when used for a mine or a symbiote.
  const field = clips.map(c=>c.name!=='Attack B' ? c :
    new AnimationClip(c.name,c.duration,c.tracks.map(t=>t.name===anchor.name?anchor:t)))
  field.push(new AnimationClip('Tunnel',rest.duration,rest.tracks.map(t=>tunnelTrack(t,rest.duration))))
  cache.set(clips,field)
  return field
}
