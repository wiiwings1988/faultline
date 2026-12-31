// PLACEHOLDER_SC2. Keep campaign rig names out of melee weapon/tech records.
// Only the visible form changes on morph. The selection and actor id survive.
import {HERO_RIGS} from '../../sc2/hero-rigs.generated.ts'
import {sc2DataActorForKind} from '../../../units/sc2-gamedata.generated.ts'

const forms = {
  odin:'scx_odin', dragoon:'scx_dragoon', hyperion:'scx_hyperion',
  brutalisk:'scx_brutalisk', leviathan:'scx_leviathan',
}
const formKind = {
  scx_odin:'scx_hero_bastion', scx_dragoon:'scx_hero_weaver',
  scx_brutalisk:'sc2_ultralisk', scx_leviathan:'sc2_brood_lord',
  scx_broadcast:'scx_hero_cinder', scx_burrow:'scx_hero_mind',
}
export const heroFormKey = e => forms[e.heroView?.scForm]
export const heroShaderKind = key => formKind[key] ?? key

// Applied to the whole field rig so weapon sockets and death meshes use the
// same coordinates. Do not lift at rest on account of a lowered weapon blade.
// Calibrated against home troops and the four WC factions on the same 1x
// battlefield camera. Form keys replace the normal scale, never stack it.
const sizes = {
  scx_hero_marshal:2.13, scx_hero_bastion:2.10, scx_hero_shade:1.82, scx_hero_cinder:.58,
  scx_hero_ram:1.02, scx_hero_matron:1.04, scx_hero_thorn:1.65, scx_hero_mind:3.45,
  scx_hero_oracle:1.73, scx_hero_vow:1.18, scx_hero_flicker:1.72, scx_hero_weaver:1.25,
  scx_odin:1.10, scx_dragoon:1.98, scx_hyperion:1.23, scx_brutalisk:2.58, scx_leviathan:.60,
  // Temporary infantry share the melee assets, but only these kinds scale.
  scx_trooper:1.08, scx_ling:.94, scx_hunter:.82,
  scx_emitter:.56, scx_tumor:.85, scx_mine:.77, scx_pod:.88,
}
export function campaignScale(kind, tag) {
  if (tag?.startsWith('sc2:scx_')) return sizes[tag.slice(4)] ?? 1
  return tag?.startsWith('sc2:') ? sizes[kind] ?? 1 : 1
}

// The other five battlefield heroes carry embedded Death actions. Never
// substitute the host's normal Zerg death while it is an ultimate evolution.
const loss = {}
for (const key of Object.keys(HERO_RIGS)) {
  if (key.endsWith('_death')) continue
  const modelKey = key === 'scx_hero_oracle' ? 'high_templar_death'
    : HERO_RIGS[key+'_death'] ? key+'_death' : null
  loss[key] = modelKey ? {deaths:{Normal:{modelKey}}} : {}
}
const proxy = {
  scx_emitter:'sc2_sensor_tower',scx_tumor:'sc2_creep_tumor',scx_mine:'sc2_baneling',
  scx_pod:'sc2_egg',scx_trooper:'sc2_marine',scx_ling:'sc2_zergling',scx_hunter:'sc2_hydralisk',
}
export const campaignPrototype = kind => proxy[kind]
export function fieldActorData(kind, modelKey = kind) {
  return loss[modelKey] ?? sc2DataActorForKind(proxy[kind] ?? kind)
}
export const heroAttachments = {
  scx_hero_marshal:['marine_attack_launch','scx_hyperion'],
  scx_hero_bastion:['marine_attack_launch','scx_odin'],
  scx_hero_cinder:['marine_attack_launch','scx_broadcast','marine','sensor_tower','zergling','hydralisk'],
  scx_hero_matron:['egg','zergling','creep_tumor'],
  scx_hero_mind:['scx_burrow','scx_brutalisk','scx_leviathan','baneling'],
  scx_hero_weaver:['scx_dragoon'],
}
export function heroMuzzle(key) {
  return heroAttachments[key]?.includes('marine_attack_launch') ? 'marine_attack_launch' : null
}
