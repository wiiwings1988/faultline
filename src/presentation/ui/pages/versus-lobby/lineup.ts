import {FACTIONS} from '../../../../units/sc2-terran.ts'
import {teamIdForSlot, colorForTeam, type AiProfile, type MatchSeatSpec, type RosterMode} from '../../../../domain/shared.ts'
import type {RaceId, UISharedState} from '../../types.ts'
import {ROSTER_TITLE} from '../../../roster.ts'

export {ROSTER_TITLE}
// All race pickers share the same order. Keep the launch pool independent
// so a UI reorder does not change which race a random draw resolves to.
export const RACE_CHOICES = {
  wc_human: FACTIONS.wc_human,
  terran: FACTIONS.terran,
  wc_orc: FACTIONS.wc_orc,
  zerg: FACTIONS.zerg,
  wc_undead: FACTIONS.wc_undead,
  protoss: FACTIONS.protoss,
  wc_nightelf: FACTIONS.wc_nightelf,
} satisfies Record<RaceId,string>
export const RACES = Object.keys(RACE_CHOICES) as RaceId[]
export const RACE_TITLE = {...RACE_CHOICES, random: '随机'}
const launchRaces = Object.keys(FACTIONS) as RaceId[]
export const ROSTER_HINT = {sc2: '劫掠者 · 震撼弹', custom: '啄木鸟 · 医疗兵'}
export const LEVELS = {simple: '简单', normal: '普通', hard: '困难', expert: '精英'}
export const BRAINS = {full: '均衡', aggressive: '强攻', macro: '运营', tactical: '战术'}
export type Side = 0 | 1
export type Seat = {
  readonly team: Side
  readonly index: number
  role: 'self' | 'cpu' | 'player' | 'open' | 'empty'
  race: RaceId | 'random'
  rosterMode: RosterMode
  name: string
  profile: Exclude<AiProfile, 'none'>
  level: keyof typeof LEVELS
}

export function raceLabel(race: Seat['race'], rosterMode: RosterMode, short = false): string {
  if (race === 'random' && !short) return `随机（抽到${RACE_TITLE.terran}时使用${ROSTER_TITLE[rosterMode]}）`
  if (race !== 'terran') return RACE_TITLE[race]
  if (short) return rosterMode === 'sc2' ? '经典人族' : '新人类'
  return ROSTER_TITLE[rosterMode]
}

export function raceForLaunch(seat: Seat, rules?:MatchSeatSpec['rules']): RaceId {
  const pool = rules ? launchRaces : ['terran','zerg','protoss'] as const
  return seat.race === 'random' ? pool[Math.floor(Math.random() * pool.length)] : seat.race
}

export function occupant(seat: Seat): string {
  if (seat.role === 'player') return seat.name
  return {self: '自己', cpu: '电脑', open: '预留', empty: '空位'}[seat.role]
}

/** Keep each slot's Terran preference when changing race or team size. */
export class Lineup {
  private count: 1|2|3|4 = 1
  private readonly records: [Seat[], Seat[]] = [[], []]

  constructor(otherSlots:'cpu'|'open'='cpu') {
    const defaults = [['terran','protoss','random','zerg'], ['terran','terran','protoss','random']] as const
    for (const team of [0, 1] as const) {
      defaults[team].forEach((race,i) => {
        this.records[team].push({
          team, index:i+1, race, role:team === 0 && i === 0 ? 'self' : otherSlots,
          name:'', profile:'full', level:'normal', rosterMode:'custom',
        })
      })
    }
  }

  get size() { return this.count }
  get self() { return this.records[0][0] }
  get opponent() { return this.records[1][0] }
  get canPlay() {
    const active = this.current
    if (active.some(s => s.role === 'player')) return false
    const s0 = this.group(0).some(s => s.role === 'self' || s.role === 'cpu')
    const s1 = this.group(1).some(s => s.role === 'cpu')
    return s0 && s1
  }
  toOfflineSeats(rules?:MatchSeatSpec['rules']): MatchSeatSpec[] | undefined {
    if (!rules && this.count === 1 && this.self.rosterMode === this.opponent.rosterMode) return undefined
    const out: MatchSeatSpec[] = []
    for (const s of this.current) {
      if (s.role !== 'self' && s.role !== 'cpu') continue
      const team = teamIdForSlot(s.team, s.index)
      out.push({
        team,
        side: s.team,
        slotIndex: s.index,
        kind: s.role === 'self' ? 'human' : 'ai',
        name: s.role === 'self' ? '自己' : `电脑 ${s.team === 0 ? '友' : '敌'}${s.index}`,
        race: raceForLaunch(s,rules),
        ...(rules ? {rules} : {}),
        rosterMode: s.rosterMode,
        aiProfile: s.role === 'self' ? 'none' : s.profile,
        color: colorForTeam(team),
      })
    }
    return out.length >= 2 ? out : undefined
  }
  group(team: Side) { return this.records[team].slice(0, this.count) }
  get current() { return [...this.group(0), ...this.group(1)] }
  get config() {
    return {mode:this.count, seats:this.current.filter(s => s.role !== 'empty')}
  }

  sync(state: Readonly<UISharedState>) {
    this.self.race = state.playerRace
    this.self.rosterMode = state.rosterMode
    if (this.opponent.role === 'cpu') this.opponent.race = state.aiRace
  }

  resize(n: number) {
    if (n===1 || n===2 || n===3 || n===4) this.count = n
  }

  /** Prefer a free socket, then the next pair, then an explicitly identified
   * computer at the limit. Nothing is mutated until the editor confirms. */
  candidate(team: Side): Seat | undefined {
    const current = this.group(team)
    const free = (s: Seat) => s.role === 'empty' || s.role === 'open'
    const other = this.records[team].slice(this.count).find(s => s.role !== 'player')
    return current.find(free) ?? other ?? current.reverse().find(s => s.role === 'cpu')
  }

  save(draft: Seat) {
    if (draft.index > this.count) this.resize(draft.index)
    Object.assign(this.records[draft.team][draft.index-1],draft)
  }

  checkName(draft: Seat): string {
    if (draft.role !== 'player') return ''
    const name = draft.name.trim()
    if (!name) return '请输入玩家名称'
    if (['自己','预留','电脑','空位'].includes(name)) return '请换一个便于区分的名称'
    const taken = this.records.flat().some(s => s.role === 'player' &&
      (s.team !== draft.team || s.index !== draft.index) && s.name.toLowerCase() === name.toLowerCase())
    return taken ? '这个名称已经在席位中使用' : ''
  }
}
