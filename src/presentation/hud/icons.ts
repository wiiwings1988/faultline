import worker from '../../../assets/hud/19/icons/worker.png'
import striker from '../../../assets/hud/19/icons/striker.png'
import ranger from '../../../assets/hud/19/icons/ranger.png'
import firebat from '../../../assets/units/firebat/07/Firebat-07-Icon-Full-02-76.png'
import marine from '../../../assets/units/marine/12/Marine-12-B2-Icon-Full-02-76.png'
import scv from '../../../assets/units/sc2_scv/01/SCV-01B-Icon-Full-02-76.png'
import scvWire from '../../../assets/units/sc2_scv/01/SCV-01B-Wire-96.png'
import medic from '../../../assets/units/medic/01/Medic-01C-Icon-Full-02-76.png'
import ghost from '../../../assets/units/sc2_ghost/01/Ghost-01A-Icon-Full-02-76.png'
import reaper from '../../../assets/units/sc2_reaper/01/Reaper-01M-Icon-Full-02-76.png'
import marauder from '../../../assets/units/sc2_marauder/02/Marauder-02D-Icon-Full-02-76.png'
import anvil from '../../../assets/units/sc2_marauder/03/Marauder-03-Icon-Full-02-76.png'
import woodpecker from '../../../assets/units/sc2_marauder/04/Marauder-04A-Icon-Full-02-76.png'
import marineWire from '../../../assets/units/marine/12/Marine-12-B2-Wire-96.png'
import marineShieldWire from '../../../assets/units/marine/12/Marine-12-B2-Shield-Wire-140.png'
import firebatWire from '../../../assets/units/firebat/07/Firebat-07-Wire-96.png'
import medicWire from '../../../assets/units/medic/01/Medic-01C-Wire-140.png'
import ghostWire from '../../../assets/units/sc2_ghost/01/Ghost-01A-Wire-96.png'
import reaperWire from '../../../assets/units/sc2_reaper/01/Reaper-01M-Wire-96.png'
import reaperAirWire from '../../../assets/units/sc2_reaper/01/Reaper-01M-Air-Wire-96.png'
import marauderWire from '../../../assets/units/sc2_marauder/02/Marauder-02D-Wire-96.png'
import anvilWire from '../../../assets/units/sc2_marauder/03/Marauder-03-Wire-96.png'
import woodpeckerWire from '../../../assets/units/sc2_marauder/04/Marauder-04A-Wire-96.png'
import scvStatus from '../../../assets/units/sc2_scv/01/portrait.png'
import medicStatus from '../../../assets/units/medic/01/portrait.png'
import ghostTrainingWire from '../../../assets/units/sc2_ghost/01/Ghost-01A-Wire.png'
import mirrorArmor from '../../../assets/units/sc2_marauder/01/mirror-armor.png'
import push from '../../../assets/units/firebat/07/push.png'
import move from '../../../assets/hud/19/icons/move.png'
import stop from '../../../assets/hud/19/icons/stop.png'
import advance from '../../../assets/hud/19/icons/advance.png'
import hold from '../../../assets/hud/19/icons/hold.png'
import army from '../../../assets/hud/19/icons/army.png'
import center from '../../../assets/hud/19/icons/center.png'
import captain from '../../../assets/hud/19/icons/captain.png'
import cancel from '../../../assets/hud/19/icons/cancel.png'
import rally from '../../../assets/hud/19/icons/rally.png'
import harvest from '../../../assets/hud/19/icons/harvest.png'
import {D, type Kind, type RosterMode, type SkinMode} from '../../domain/shared.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {SC2_TERRAN_STATS, isSc2Kind} from '../../units/sc2-terran.ts'
// PLACEHOLDER_SC2: SC2 Terran icon & wireframe table
import {sc2Icons, sc2Wireframes} from '../sc2/icons.ts'
import {wc3Icons, wc3Wires} from '../models/wc3/assets.ts'
import {wcWireKey,type WireState} from '../models/wc3/wire-state.ts'
import {wc3UgcAssets} from '../wc3-ugc/asset-pool.ts'

// The inner gap in the fan is deliberate: deployment has a close blind zone.
function ghostAction(pack: boolean): string {
  const emblem = pack
    ? '<path d="M18 24 32 11 46 24M18 36 32 23 46 36" fill="none" stroke="#f7d292" stroke-width="5"/><path d="M13 49H51M20 44H44" stroke="#bce8ef" stroke-width="4"/>'
    : '<path d="M9 17Q32 1 55 17L39 44Q32 39 25 44Z" fill="#19777b" stroke="#a1efff" stroke-width="2.5"/><circle cx="32" cy="26" r="9" fill="#172534" stroke="#faf1d9" stroke-width="2"/><path d="M32 11V21M32 31V41M17 26H27M37 26H47" stroke="#ffcb7c" stroke-width="3"/><path d="M25 54 32 44 39 54Z" fill="#ffcb7c"/>'
  return 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="c" x2="0" y2="1"><stop stop-color="#2e4757"/><stop offset="1" stop-color="#09131c"/></linearGradient></defs><rect width="64" height="64" fill="url(#c)"/><path d="M3 56V8L8 3H56L61 8V56L56 61H8Z" stroke="#718897" fill="none"/>' + emblem + '</svg>',
  )
}

const images: Record<string, string> = {
  worker, striker, ranger, push,
  ghost_deploy: ghostAction(false), ghost_pack: ghostAction(true),
  marauder_mirror_armor: mirrorArmor,
  move, stop, advance, hold, army, center, captain, cancel, clear: cancel, rally, harvest,
}

// Pick the visible model once for both the production icon and the health art.
type UnitArt = {icon: string, wire: string, airborne?: string, shield?: string}
const customUnits: Record<string, UnitArt> = {
  marine: {icon: marine, wire: marineWire, shield: marineShieldWire},
  firebat: {icon: firebat, wire: firebatWire},
  scv: {icon: scv, wire: scvWire},
  reaper: {icon: reaper, wire: reaperWire, airborne: reaperAirWire},
  ghost: {icon: ghost, wire: ghostWire},
  marauder: {icon: marauder, wire: marauderWire},
  medic: {icon: medic, wire: medicWire},
  anvil: {icon: anvil, wire: anvilWire},
  'missile-pods': {icon: woodpecker, wire: woodpeckerWire},
}

const CAMPAIGN_ICON_FALLBACK: Record<string, string> = {
  camp_raynor: 'marine',
  camp_logistics_hq: 'command_center',
  camp_holoboard: 'sensor_tower',
  camp_mengsk_statue: 'bunker',
  camp_mengsk_statue_alone: 'bunker',
  camp_civilian: 'scv',
  camp_civilian_female: 'scv',
  camp_colonist_transport: 'hellion',
  camp_transport_truck: 'siege_tank',
  camp_critter_cow: 'scv',
  camp_critter_dog: 'scv',
  camp_special_ops_dropship: 'medivac',
  camp_medic: 'medic',
  camp_war_pig: 'marine',
  camp_devil_dog: 'firebat',
  camp_pallet_minerals: 'mineral_field',
  camp_pallet_gas: 'vespene_geyser',
  camp_miner: 'scv',
  camp_hut: 'supply_depot',
  camp_vulture: 'hellion',
  camp_beacon: 'sensor_tower',
}

// PLACEHOLDER_SC2. Associate the mixed-rule hero skills with their field icons.
const officerSkills: Record<string,string> = {
  burst:'stimpack', rally:'rally', fieldKit:'heal', barrage:'siege_mode',
  shockRound:'concussive_shells', bunkerShield:'bunker', hull:'building_armor', seismic:'thor',
  railShot:'snipe', shroud:'cloak', recon:'scanner_sweep', blackout:'emp',
  fireline:'infernal_preigniter', cleanBurn:'deactivate_mine', thermal:'medivac', flashover:'hellbat',
  charge:'charge', carapace:'chitinous_plating', crush:'zerg_melee_3', stampede:'ultralisk',
  acid:'corrosive_bile', pin:'abduct', barbs:'grooved_spines', quills:'lurker',
  mend:'transfusion', nest:'spawn_larva', nurture:'build_creep_tumor', hatchWave:'broodling',
  spores:'fungal_growth', leech:'viper', scoutSpore:'overseer', hiveMind:'infestor',
  lunge:'charge', oath:'protoss_ground_armor_1', riposte:'protoss_ground_weapons_2', sunblade:'zealot',
  phaseStep:'blink', phaseLance:'feedback', overcharge:'guardian_shield', collapse:'purification_nova',
  arc:'archon_warp', nullWave:'disruptor', insight:'templar_archive', tempest:'psi_storm',
  prism:'guardian_shield', mirrorHost:'psionic_transfer', refraction:'protoss_shields_2', recall:'warp_prism_phasing',
}

// Command cards can supply a model key, selected entities supply a simulation kind.
function modelKey(id: string): string {
  const raw = isSc2Kind(id) ? SC2_TERRAN_STATS[id].modelKey : id
  return CAMPAIGN_ICON_FALLBACK[raw] ?? raw
}

function customUnitArt(key: string, skin: SkinMode, roster?: RosterMode): UnitArt | undefined {
  // The medic and roster-specific equipment keep their models across skin swaps.
  if (key === 'medic' || key === 'anvil' || key === 'missile-pods') return customUnits[key]
  if (roster === 'custom' && key === 'marauder') return customUnits['missile-pods']
  if (roster === 'custom' && key === 'ghost') return customUnits.ghost
  if (skin === 'custom' && Object.hasOwn(customUnits, key)) return customUnits[key]
}

// The barracks slot is shared across rosters. A skin swap must leave the
// unit's role, name and weapon silhouette unchanged.
export function unitName(kind: Kind, roster?: RosterMode): string {
  return roster === 'custom' && kind === 'sc2_marauder' ? MISSILE_PODS.name : D[kind].name
}

// Local command supplements share the WC3 icon registry. With a partial local
// package the semantic operation keeps its existing base art and HUD mark.
const wcCommandFallback: Record<string,string> = {
  'wc_action:build-human':'wc3_hbar',
  'wc_action:build-elf':'wc3_eaow',
  'wc_action:build-undead':'wc3_usep',
  'wc_action:return-cargo':'return_cargo',
  'wc_action:unload':'Amed',
  'wc_action:pages':'rally',
}

const wcBtnStemFallback: Record<string, string> = {
  btnpriest: 'hmpr',
  btnsorceress: 'hsor',
  btnfootman: 'hfoo',
  btnrifleman: 'hrif',
  btnknight: 'hkni',
  btngryphonrider: 'hgry',
  btnflyingmachine: 'hgyr',
  btnmortarteam: 'hmtm',
  btnsiegeengine: 'hmtt',
  btnpeasant: 'hpea',
  btnpaladin: 'Hpal',
  btnheromage: 'Hamg',
  btnheromountainking: 'Hmkg',
  btnherobloodelfprince: 'Hblm',
  btngrunt: 'ogru',
  btnheadhunter: 'ohun',
  btnraider: 'orai',
  btnkodo: 'okod',
  btnshaman: 'oshm',
  btnwitchdoctor: 'odoc',
  btntauren: 'otau',
  btncatapult: 'ocat',
  btnheroblademaster: 'Obla',
  btnherofarseer: 'Ofar',
  btnherotaurenchieftain: 'Otch',
  btnshadowhunter: 'Oshd',
  btnghoul: 'ugho',
  btncryptfiend: 'ucry',
  btnabomination: 'uabo',
  btnnecromancer: 'unec',
  btnbanshee: 'uban',
  btnherodeathknight: 'Udea',
  btnlichversion2: 'Ulic',
  btnherodreadlord: 'Udre',
  btnherocryptlord: 'Ucrl',
  btnarcher: 'earc',
  btnhuntress: 'esen',
  btndryad: 'edry',
  btndruidoftheclaw: 'edoc',
  btnwisp: 'ewsp',
  btnpriestessofthemoon: 'Emoo',
  btnherodemonhunter: 'Edem',
  btnherowarden: 'Ewar',
  btnkeeperofthegrove: 'Ekee',
  btnboots: 'bspd',
  btngloves: 'gcel',
  btnsobimask: 'rwiz',
  btnhealingward: 'AOhw',
  btnsentryward: 'AOws',
  btnambush: 'AEsh',
  btntornado: 'ntor',
  btnfrost: 'AUfn',
  btntranquility: 'AEtq',
  btnchainlightning: 'AOcl',
  btnearthquake: 'AOeq',
  btnstarfall: 'AEsf',
  btnmonsoon: 'ACmo',
  btnfrostbolt: 'ACcb',
  btnlocustswarm: 'AUls',
  btnorboffrost: 'ofro',
  btnorboffire: 'ofir',
  btnorboflightning: 'olig',
  btnorbofcorruption: 'ocor',
  btnorbofvenom: 'oven',
  btngolemstormbolt: 'AHtb',
  btnmanaflare: 'AEmb',
  btntimberwolf: 'osw3',
  btnselectheroon: 'ntav',
  btnstatup: 'Aamk',
}

export function resolveIconUrl(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string | undefined {
  if (id.includes('|')) {
    const [primary, fallback] = id.split('|', 2)
    return resolveIconUrl(primary, skinMode, roster) ?? (fallback ? resolveIconUrl(fallback, skinMode, roster) : undefined)
  }
  const ugcUrl = wc3UgcAssets.resolveIconUrl(id)
  if (ugcUrl) return ugcUrl
  if (id.includes('\\') || id.includes('/') || /\.(blp|tga)$/i.test(id)) {
    const stem = id.replace(/\//g, '\\').split('\\').pop()?.replace(/\.(blp|tga)$/i, '').toLowerCase() ?? ''
    const mapped = wcBtnStemFallback[stem]
    if (mapped && Object.hasOwn(wc3Icons, mapped)) return wc3Icons[mapped]
  }
  const raw = id.startsWith('wc3_') ? id.slice(4) : id
  if (Object.hasOwn(wc3Icons, raw)) return wc3Icons[raw]
  if (id.startsWith('wc_action:reverse:')) {
    return resolveIconUrl(id.slice('wc_action:reverse:'.length),skinMode,roster)
  }
  if (Object.hasOwn(wcCommandFallback,id)) {
    return resolveIconUrl(wcCommandFallback[id],skinMode,roster)
  }
  const key = modelKey(id)
  const custom = customUnitArt(key, skinMode, roster)
  if (custom) return custom.icon
  if (Object.hasOwn(images, key)) return images[key]
  if (Object.hasOwn(officerSkills, key) && !Object.hasOwn(sc2Icons, key)) return sc2Icons[officerSkills[key]]
  return Object.hasOwn(sc2Icons, key) ? sc2Icons[key] : undefined
}

export function resolveWireframeUrl(
  kind: string,
  skinMode: SkinMode = 'custom',
  wireframeKey?: string,
  roster?: RosterMode,
): string | undefined {
  // In the training console these units have a dedicated portrait or reel.
  if (kind === 'medic') return medicStatus
  if (skinMode === 'custom' && kind === 'sc2_scv') return scvStatus
  if (skinMode !== 'sc2' && ['marine', 'sc2_marine', 'firebat', 'sc2_firebat'].includes(kind)) return
  if ((skinMode === 'custom' || roster === 'custom') && kind === 'sc2_ghost') return ghostTrainingWire
  return originalWireframe(modelKey(kind), wireframeKey)
}

function originalWireframe(key: string, wireframeKey?: string): string | undefined {
  if (key.startsWith('wc3_')) return wc3Wires[key.slice(4)]
  // PLACEHOLDER_SC2. Prefer the visible upgrade or morph over the base silhouette.
  if (wireframeKey && sc2Wireframes[wireframeKey]) return sc2Wireframes[wireframeKey]
  return sc2Wireframes[key]
}

export function statusWireframe(
  kind: string, skinMode: SkinMode, wireframeKey?: string, roster?: RosterMode,
  state?: WireState,
): string | undefined {
  const wire=wcWireKey(kind,state)
  if(wire && wc3Wires[wire])return wc3Wires[wire]
  const key = modelKey(kind)
  const art = customUnitArt(key, skinMode, roster)
  if (!art) return originalWireframe(key, wireframeKey)
  if (art.airborne && state?.flying) return art.airborne
  if (art.shield && (state?.shielded || wireframeKey === 'marine_shield')) return art.shield
  return art.wire
}

export function icon(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string {
  const url = resolveIconUrl(id, skinMode, roster)
  return url ? '<img class="tile-art" alt="" src="' + url + '">' : ''
}
