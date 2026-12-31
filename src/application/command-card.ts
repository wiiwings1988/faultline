import type {Entity, HotkeyPreset, MatchRules} from '../domain/shared.ts'
import {isWc3Kind} from '../units/wc3-catalog.ts'
import type {Control} from './contracts.ts'
import {allocateUniqueKey, SC2_GRID_POS_KEYS} from './hotkeys.ts'

export const WC_GRID_POS_KEYS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'C', 'V', 'B'] as const
export const commandColumns = (rules?: MatchRules): 4 | 5 => rules === 'warcraft' ? 4 : 5

const movement = ['move', 'stop', 'hold', 'patrol', 'advance']
const workerSlots: Record<number, Record<string, number>> = {
  4: {harvest:7, return_cargo:10, 'ability:repair_target':5, 'ability:auto_repair':6, 'menu:basic':8, 'menu:advanced':9, halt_build:11},
  5: {harvest:5, return_cargo:6, 'ability:repair_target':12, 'ability:auto_repair':13, 'menu:basic':10, 'menu:advanced':11, halt_build:14},
}
const standardKeys: Record<string, string> = {'menu:skill':'O', 'ability:repair_target':'R', 'ability:auto_repair':'T'}

// When a submenu overflows, the page token remembers its parent. Rebuild
// the same menu before selecting a slice, including after a snapshot update.
export function cardMenu(mode:string):string {
  const m=/^menu:hero:\d+:(basic|advanced|skill)$/.exec(mode)
  return m ? 'menu:'+m[1] : mode
}

// Both action generation and HUD rendering consume this *one* allocation.
// Unit data describes the native source card, the match determines the
// destination card. Keep row/column intent, then place overflow separately.
export function commandPage(
  actions: readonly Control[], actor: Entity, mode: string, preset: HotkeyPreset,
  passivePositions?:readonly number[],
): Control[] {
  const cols = commandColumns(actor.rules)
  const native = isWc3Kind(actor.kind) ? 4 : 5
  const keys: readonly string[] = cols === 4 ? WC_GRID_POS_KEYS : SC2_GRID_POS_KEYS
  const last = keys.length - 1
  const worker = actions.some(a => a.id === 'menu:basic')
  const mobile = actions.some(a => a.id === 'patrol')
  const orders = cols === 4 ? ['move', 'stop', 'hold', 'advance', 'patrol'] : movement
  const ugc = !!actor.ugcRawcode

  const preferred = (a: Control): number | undefined => {
    if (a.id === 'clear' || a.id === 'cancel' || a.id === 'ability:ancient_root') return last
    if (a.id === 'rally' || a.id === 'menu:skill') return 2*cols - 1
    if (a.id.startsWith('menu:hero:')) return mobile ? 2*cols - 2 : last - 1
    if (mobile && !ugc && orders.includes(a.id)) return orders.indexOf(a.id)
    if (worker && workerSlots[cols][a.id] !== undefined) return workerSlots[cols][a.id]
    if (!mobile && native !== cols && a.id === 'advance') return cols - 1
    if (a.slot === undefined) return undefined
    const column = a.slot % native
    return column < cols ? Math.floor(a.slot / native)*cols + column : undefined
  }

  // Root card, targeting and every overflow page have the same capacity.
  // Keep cancellation reachable via X/Esc and avoid stealing its key for a
  // queue operation while the player is choosing a target.
  const explicit = actions.find(a => a.id === 'clear')
  const onPage = mode.startsWith('menu:hero:')
  const clear = explicit ?? (onPage
    ? {id:'clear',key:'X',label:'返回',tip:'返回第一页',iconKey:'cancel'}
    : mode && mode !== 'tactical_ping'
    ? {id:'clear', key:preset === 'standard' ? 'Esc' : 'X', label:'取消指令', tip:'取消当前瞄准或放置', iconKey:'cancel'}
    : undefined)
  const commands = actions.filter(a => a !== explicit)
  // Keep learned passives on the first page when a nearby shop adds
  // actions. Reserve the same page size until the player returns.
  const parent = cardMenu(mode)
  const submenu = parent === 'menu:basic' || parent === 'menu:advanced' || parent === 'menu:skill'
  const passives = (!mode || (onPage && !submenu)) && !ugc ? passivePositions ?? [] : []
  const reserved = Math.max(Number(!!clear),Math.min(4,passives.length))
  const shown: Control[] = []
  if (commands.length + reserved > keys.length) {
    const fixed = commands.filter(a => movement.includes(a.id) || a.id === 'rally' || a.id === 'cancel')
    const extras = commands.filter(a => !fixed.includes(a))
    const perPage = Math.max(1,last - fixed.length - Math.max(1,reserved))
    const count = Math.ceil(extras.length / perPage)
    const index = onPage ? (Number(mode.split(':')[2]) || 0) % count : 0
    const start = index * perPage
    shown.push(...extras.slice(start,start + perPage), ...fixed)
    shown.push({id:'menu:hero:' + ((index+1) % count) + (submenu ? parent.slice(4) : ''), key:'', iconKey:'wc_action:pages',
      label:'更多 ' + (index+1) + '/' + count, tip:'翻页查看其他指令'})
  } else {
    shown.push(...commands)
  }
  if (clear) shown.push(clear)

  const occupied = new Set<number>()
  const assigned = new Map<Control,number>()
  const place = (a:Control,slot=preferred(a)) => {
    if (slot === undefined || slot < 0 || slot > last || occupied.has(slot) || assigned.has(a)) return
    occupied.add(slot)
    assigned.set(a,slot)
  }
  // Pin the available corner and the dedicated right-edge controls first.
  for (const name of ['clear','cancel','ability:ancient_root','menu:skill','rally']) {
    const a = shown.find(c => c.id === name)
    if (a) place(a)
  }
  const next = shown.find(c=>c.id.startsWith('menu:hero:'))
  if (next) place(next)
  for (const a of shown) place(a)
  const passiveSlots = new Set(passives)
  const available = keys.map((_,i)=>i).filter(i=>!occupied.has(i))
    .sort((a,b)=>Number(passiveSlots.has(a))-Number(passiveSlots.has(b)))
  for (const a of shown) {
    if (assigned.has(a)) continue
    const slot = available.shift()
    if (slot === undefined) throw Error('Command card capacity exceeded')
    place(a,slot)
  }
  const used = new Set(['X','Esc'])
  return shown.map(a => {
    const slot = assigned.get(a)!
    if (a.id === 'clear' || (a.id === 'cancel' && !mode)) return {...a,slot}
    const suggested = preset === 'grid'
      ? (a.key.startsWith('Shift+') ? a.key : keys[slot])
      : standardKeys[a.id] ?? (a.key && a.key!=='X' ? a.key : keys[slot])
    const key = allocateUniqueKey(suggested,used,keys)
    return {...a,key,slot}
  })
}
