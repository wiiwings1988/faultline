import type {AiProfile} from '../../../../domain/shared.ts'
import type {RaceId, UISharedState} from '../../types.ts'

export const RACES = ['terran', 'zerg', 'protoss'] as const
export const RACE_TITLE = {terran: '人类', zerg: '异虫', protoss: '星灵', random: '随机'}
export const LEVELS = {simple: '简单', normal: '普通', hard: '困难', expert: '精英'}
export const BRAINS = {full: '均衡', aggressive: '强攻', macro: '运营', tactical: '战术'}
export type Side = 0 | 1
export type Seat = {
  readonly team: Side
  readonly index: number
  role: 'self' | 'cpu' | 'player' | 'open' | 'empty'
  race: RaceId | 'random'
  name: string
  profile: Exclude<AiProfile, 'none'>
  level: keyof typeof LEVELS
}

export function raceForLaunch(seat: Seat): RaceId {
  return seat.race === 'random' ? RACES[Math.floor(Math.random() * RACES.length)] : seat.race
}

export function occupant(seat: Seat): string {
  if (seat.role === 'player') return seat.name
  return {self: '自己', cpu: '电脑', open: '预留', empty: '空位'}[seat.role]
}

/** Slots are local to this cached UI page. Only the first two combatants
 * have a representation in the current simulation. */
export class Lineup {
  private count = 1
  private readonly records: [Seat[], Seat[]] = [[], []]

  constructor() {
    const defaults = [['terran','protoss','random','zerg'], ['terran','terran','protoss','random']] as const
    for (const team of [0, 1] as const) {
      defaults[team].forEach((race,i) => {
        this.records[team].push({
          team, index:i+1, race, role:team === 0 && i === 0 ? 'self' : 'cpu',
          name:'', profile:'full', level:'normal',
        })
      })
    }
  }

  get size() { return this.count }
  get self() { return this.records[0][0] }
  get opponent() { return this.records[1][0] }
  get canPlay() { return this.count === 1 && this.opponent.role === 'cpu' }
  group(team: Side) { return this.records[team].slice(0, this.count) }
  get current() { return [...this.group(0), ...this.group(1)] }
  get config() {
    return {mode:this.count, race:this.self.race, seats:this.current.filter(s => s.role !== 'empty')}
  }

  sync(state: Readonly<UISharedState>) {
    this.self.race = state.playerRace
    if (this.opponent.role === 'cpu') this.opponent.race = state.aiRace
  }

  resize(n: number) {
    if (Number.isInteger(n) && n >= 1 && n <= 4) this.count = n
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
