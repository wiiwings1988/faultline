import {FACTIONS} from '../../../../units/sc2-terran.ts'
import type {RoomSetupSeat, RoomStateSnapshot} from '../../../../application/contracts.ts'
import {teamIdForSlot, colorForTeam, type AiProfile, type MatchSeatSpec, type RosterMode} from '../../../../domain/shared.ts'
import type {RaceId, UISharedState} from '../../types.ts'
import {ROSTER_TITLE} from '../../../roster.ts'

export {ROSTER_TITLE}
// Medallions and number keys share this order. The seat editor groups it by
// game, and the launch pool remains independent of either display order.
export const RACE_CHOICES = {
  wc_nightelf: FACTIONS.wc_nightelf,
  terran: FACTIONS.terran,
  wc_orc: FACTIONS.wc_orc,
  zerg: FACTIONS.zerg,
  wc_undead: FACTIONS.wc_undead,
  protoss: FACTIONS.protoss,
  wc_human: FACTIONS.wc_human,
} satisfies Record<RaceId,string>
export const RACES = Object.keys(RACE_CHOICES) as RaceId[]
export const RACE_TITLE = {...RACE_CHOICES, random: '随机'}
const launchRaces = Object.keys(FACTIONS) as RaceId[]
export const ROSTER_HINT = {sc2: '劫掠者 · 震撼弹', custom: '啄木鸟 · 医疗兵'}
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
  fixedCpu?: boolean
  pending?: boolean
  playerId?: string
  ready?: boolean
  connected?: boolean
  isHost?: boolean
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

/** Number active computers across both sides, independently of camp IDs. */
export function occupantNames(seats: readonly Seat[]) {
  const names = new Map<Seat,string>()
  let cpu = 0
  for (const seat of seats) {
    if (seat.role === 'self' || seat.role === 'player') names.set(seat,seat.name.trim() || '指挥官')
    else if (seat.pending) names.set(seat,'匹配占位')
    else if (seat.role === 'cpu') names.set(seat,`电脑 ${++cpu}`)
    else names.set(seat,seat.role === 'open' ? '空位' : '关闭')
  }
  return names
}

export function canInviteSeat(s:Seat) {
  return !s.pending && (s.role==='open' || s.role==='cpu'&&!s.fixedCpu)
}

/** Map size controls the visible slots. Never write shared room data into the local draft. */
export class Lineup {
  private slots = 2
  private readonly matching:boolean
  private readonly records: [Seat[], Seat[]] = [[], []]
  private roomSeats?: [Seat[], Seat[]]

  constructor(otherSlots:'cpu'|'open'='cpu') {
    this.matching=otherSlots==='open'
    const defaults = [['terran','protoss','random','zerg'], ['terran','terran','protoss','random']] as const
    for (const team of [0, 1] as const) {
      defaults[team].forEach((race,i) => {
        this.records[team].push({
          team, index:i+1, race, role:team === 0 && i === 0 ? 'self' : otherSlots,
          name:'', profile:'full', rosterMode:'custom',
        })
      })
    }
  }

  get capacity() { return this.roomSeats ? this.roomSeats[0].length + this.roomSeats[1].length : this.slots }
  get size() { return Math.ceil(this.capacity/2) as 1|2|3|4 }
  get self() { return this.roomSeats?.flat().find(s=>s.role==='self') ?? this.records[0][0] }
  get opponent() { return this.group(this.self.team===0 ? 1 : 0)[0] }
  get canPlay() {
    const active = this.current
    if (this.roomSeats || active.some(s => s.role === 'player')) return false
    const s0 = this.group(0).some(s => s.role === 'self' || s.role === 'cpu')
    const s1 = this.group(1).some(s => s.role === 'cpu')
    return s0 && s1
  }
  toOfflineSeats(rules?:MatchSeatSpec['rules']): MatchSeatSpec[] | undefined {
    if (!this.canPlay || (!rules && this.capacity===2 && this.self.rosterMode===this.opponent.rosterMode)) return undefined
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
  group(team: Side) {
    if (this.roomSeats) return this.roomSeats[team]
    return this.records[team].slice(0, team===0 ? Math.ceil(this.slots/2) : Math.floor(this.slots/2))
  }
  get current() { return [...this.group(0), ...this.group(1)] }
  // Use the complete roster in map order. Closing a slot or changing the
  // viewing player must not renumber the remaining flags.
  campNumber(s:Seat) { return s.index + (s.team===0 ? 0 : this.group(0).length) }
  campLabel(s:Seat) { return '阵营 '+this.campNumber(s) }
  sideLabel(side:Side) {
    const group=this.group(side)
    if(!group.length)return '暂无席位'
    const first=this.campLabel(group[0])
    return group.length===1 ? first : first+'–'+this.campNumber(group[group.length-1])
  }
  setupSeats():RoomSetupSeat[] {
    const seats:RoomSetupSeat[]=[]
    for(const s of this.current){
      if(s.role==='self'||s.role==='player')continue
      seats.push({
        team:teamIdForSlot(s.team,s.index), role:s.role, race:s.race, rosterMode:s.rosterMode,
        aiProfile:s.profile, fixedCpu:s.role==='cpu'&&!!s.fixedCpu,
      })
    }
    return seats
  }
  get config() { return this.previewConfig() }
  previewConfig(rules?:MatchSeatSpec['rules']) {
    // Crosscraft drafts in slot order, while training drafts in surviving seat order.
    // Keep the visible number tied to the original seat even after a slot is closed.
    const seats=([0,1] as const).flatMap(side=>this.group(side)
      .filter(s=>s.role!=='empty' && (s.role!=='open' || (this.matching && !this.roomSeats)))
      .map((s,i)=>({...s, pick:rules ? s.index : i+1,
        camp:this.campNumber(s), color:colorForTeam(teamIdForSlot(s.team,s.index))})))
    return {mode:this.size, capacity:this.capacity, seats}
  }

  setCapacity(starts:number) {
    this.roomSeats=undefined
    this.slots=Number.isFinite(starts) ? Math.max(2, Math.min(8, Math.floor(starts))) : 2
  }

  loadRoom(room:RoomStateSnapshot, playerId:string) {
    const sides:[Seat[],Seat[]]=[[],[]]
    for (const s of room.seats) {
      sides[s.side].push({
        team:s.side, index:s.slotIndex, race:s.race, rosterMode:s.rosterMode ?? room.rosterMode,
        role:s.role==='human' ? s.playerId===playerId ? 'self' : 'player' : s.role,
        profile:s.aiProfile, name:s.name, playerId:s.playerId,
        fixedCpu:s.role==='cpu' && !!s.fixedCpu, pending:room.pendingTeams?.includes(s.team),
        ready:s.ready, connected:s.connected, isHost:s.playerId===room.hostPlayerId,
      })
    }
    for (const group of sides) group.sort((a,b)=>a.index-b.index)
    this.roomSeats=sides
  }

  sync(state: Readonly<UISharedState>, playerName = '') {
    if (this.roomSeats) return
    this.self.name = playerName
    this.self.race = state.playerRace
    this.self.rosterMode = state.rosterMode
    if (this.opponent.role === 'cpu') this.opponent.race = state.aiRace
  }

  /** Queue size is selected independently of the placeholder map shown while matching. */
  resize(n: number) {
    if (n===1 || n===2 || n===3 || n===4) this.setCapacity(n*2)
  }

  candidate(team: Side): Seat | undefined {
    const current = this.group(team).filter(canInviteSeat)
    return current.find(s=>s.role==='open') ?? current.find(s=>s.role==='cpu')
  }

  save(draft: Seat) {
    if (this.roomSeats || draft.index<1 || draft.index>this.group(draft.team).length) return
    Object.assign(this.records[draft.team][draft.index-1],draft)
  }

  checkName(draft: Seat): string {
    if (draft.role !== 'player') return ''
    const name = draft.name.trim()
    if (!name) return '请输入玩家名称'
    if (['自己','预留','电脑','空位','关闭'].includes(name)) return '请换一个便于区分的名称'
    const taken = this.records.flat().some(s => s.role === 'player' &&
      (s.team !== draft.team || s.index !== draft.index) && s.name.toLowerCase() === name.toLowerCase())
    return taken ? '这个名称已经在席位中使用' : ''
  }
}
