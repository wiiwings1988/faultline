import type {RosterMode, Sc2Race, SkinMode} from '../domain/shared.ts'

export const ROSTER_TITLE = {sc2: 'SC2 经典人族', custom: '原创新人类'} as const

export function raceTitle(race: Sc2Race, roster?: RosterMode): string {
  if (race === 'terran') return roster ? ROSTER_TITLE[roster] : '人类'
  return race === 'zerg' ? '异虫' : '星灵'
}

/** Keep a GM appearance override for the viewer's roster without reskinning the other roster. */
export function skinForRoster(owner: RosterMode | undefined, viewer: RosterMode | undefined, skin: SkinMode): SkinMode {
  return owner && owner !== viewer ? owner : skin
}
