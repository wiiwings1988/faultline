import worker from '../../../assets/hud/19/icons/worker.png'
import striker from '../../../assets/hud/19/icons/striker.png'
import ranger from '../../../assets/hud/19/icons/ranger.png'
import firebat from '../../../assets/units/firebat/07/portrait.png'
import marine from '../../../assets/units/marine/08/portrait.png'
import scv from '../../../assets/units/sc2_scv/01/portrait.png'
import medic from '../../../assets/units/medic/01/portrait.png'
import ghost from '../../../assets/units/sc2_ghost/01/Ghost-01A-Icon.png'
import ghostWire from '../../../assets/units/sc2_ghost/01/Ghost-01A-Wire.png'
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
import {anvilPortrait} from './anvil-icon.ts'
import {podPortrait} from './pod-portrait.ts'
import {SC2_TERRAN_STATS, isSc2Kind} from '../../units/sc2-terran.ts'
// PLACEHOLDER_SC2: SC2 Terran icon & wireframe table
import {sc2Icons, sc2Wireframes} from '../sc2/icons.ts'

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
  worker, striker, ranger, firebat, marine, medic, push,
  ghost_deploy: ghostAction(false), ghost_pack: ghostAction(true),
  marauder_mirror_armor: mirrorArmor,
  move, stop, advance, hold, army, center, captain, cancel, clear: cancel, rally, harvest,
}

// The barracks slot is shared across rosters. A skin swap must leave the
// unit's role, name and weapon silhouette unchanged.
export function unitName(kind: Kind, roster?: RosterMode): string {
  return roster === 'custom' && kind === 'sc2_marauder' ? MISSILE_PODS.name : D[kind].name
}

export function resolveIconUrl(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string | undefined {
  if ((skinMode === 'custom' || roster === 'custom') && (id === 'sc2_ghost' || id === 'ghost')) return ghost
  if (id === 'missile-pods' || (roster === 'custom' && (id === 'sc2_marauder' || id === 'marauder'))) return podPortrait()
  if (id === 'anvil') return anvilPortrait()
  // Unit cards use the simulation kind. The worker shortcut uses the model key.
  if (skinMode === 'custom' && (id === 'sc2_scv' || id === 'scv')) return scv
  if (id === 'firebat' || id === 'sc2_firebat') {
    return skinMode === 'sc2' ? (sc2Icons.firebat ?? firebat) : firebat
  }
  if (id === 'marine' || id === 'sc2_marine') {
    return skinMode === 'sc2' ? (sc2Icons.marine ?? marine) : marine
  }
  if (isSc2Kind(id)) {
    const key = SC2_TERRAN_STATS[id].modelKey
    return sc2Icons[key]
  }
  if (Object.hasOwn(images, id)) return images[id]
  if (Object.hasOwn(sc2Icons, id)) return sc2Icons[id]
  return undefined
}

export function resolveWireframeUrl(
  kind: string,
  skinMode: SkinMode = 'custom',
  wireframeKey?: string,
  roster?: RosterMode,
): string | undefined {
  // In the training console these units have a dedicated portrait or reel.
  if (kind === 'medic') return medic
  if (skinMode === 'custom' && kind === 'sc2_scv') return scv
  if (skinMode !== 'sc2' && ['marine', 'sc2_marine', 'firebat', 'sc2_firebat'].includes(kind)) return
  return statusWireframe(kind, skinMode, wireframeKey, roster)
}

export function statusWireframe(kind: string, skinMode: SkinMode, wireframeKey?: string, roster?: RosterMode): string | undefined {
  if ((skinMode === 'custom' || roster === 'custom') && kind === 'sc2_ghost') return ghostWire
  // PLACEHOLDER_SC2. Prefer the visible upgrade or morph over the base silhouette.
  if (wireframeKey && sc2Wireframes[wireframeKey]) return sc2Wireframes[wireframeKey]
  const key = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].modelKey : kind
  return sc2Wireframes[key]
}

export function icon(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string {
  const url = resolveIconUrl(id, skinMode, roster)
  return url ? '<img class="tile-art" alt="" src="' + url + '">' : ''
}
