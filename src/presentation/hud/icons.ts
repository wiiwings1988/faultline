import worker from '../../../assets/hud/19/icons/worker.png'
import striker from '../../../assets/hud/19/icons/striker.png'
import ranger from '../../../assets/hud/19/icons/ranger.png'
import firebat from '../../../assets/units/firebat/07/portrait.png'
import marine from '../../../assets/units/marine/08/portrait.png'
import scv from '../../../assets/units/sc2_scv/01/portrait.png'
import medic from '../../../assets/units/medic/01/portrait.png'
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

const images: Record<string, string> = {
  worker, striker, ranger, firebat, marine, medic, push,
  marauder_mirror_armor: mirrorArmor,
  move, stop, advance, hold, army, center, captain, cancel, clear: cancel, rally, harvest,
}

// The barracks slot is shared across rosters. A skin swap must leave the
// unit's role, name and weapon silhouette unchanged.
export function unitName(kind: Kind, roster?: RosterMode): string {
  return roster === 'custom' && kind === 'sc2_marauder' ? MISSILE_PODS.name : D[kind].name
}

export function resolveIconUrl(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string | undefined {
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
): string | undefined {
  if (skinMode === 'custom' && kind === 'sc2_scv') return scv
  if (kind === 'medic') return medic
  if (kind === 'firebat' || kind === 'sc2_firebat') {
    return skinMode === 'sc2' ? sc2Wireframes.firebat : undefined
  }
  if (kind === 'marine' || kind === 'sc2_marine') {
    if (skinMode !== 'sc2') return undefined
    if (wireframeKey && sc2Wireframes[wireframeKey]) return sc2Wireframes[wireframeKey]
    return sc2Wireframes.marine
  }
  if (wireframeKey && sc2Wireframes[wireframeKey]) {
    return sc2Wireframes[wireframeKey]
  }
  if (isSc2Kind(kind)) {
    return sc2Wireframes[SC2_TERRAN_STATS[kind].modelKey]
  }
  return undefined
}

export function icon(id: string, skinMode: SkinMode = 'custom', roster?: RosterMode): string {
  const url = resolveIconUrl(id, skinMode, roster)
  return url ? '<img class="tile-art" alt="" src="' + url + '">' : ''
}
