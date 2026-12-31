import {D, isFactionBase, trainingCost, trainingGas, viewerTeamOf, type Entity, type Kind} from '../domain/shared.ts'
import {isSc2WorkerKind, sc2BuildList, sc2RaceForKind} from '../units/sc2-terran.ts'
import type {Control, InputPort, MatchPort} from './contracts.ts'
import {controls} from './actions.ts'
import {allocateUniqueKey, SC2_GRID_POS_KEYS} from './hotkeys.ts'

type DispatchPort = MatchPort & {
  plan(value: {enabled: boolean, targets: Partial<Record<Kind, number>>, priority: Kind[], reserve: number}): void
}

const hasQueue = (site: Entity) => (site.queue?.length ?? 0) > 0

// The desk lists all products at once, even if a smaller battle card
// puts some of them on the next page. The same traversal can stop on
// the worker page which owns a requested placement.
function visitPages(read: () => readonly Control[], advance: (id: string) => void,
                    visit: (page: readonly Control[]) => boolean) {
  const seen = new Set<string>()
  for (;;) {
    const page = read()
    if (visit(page)) return true
    const next = page.find(a => a.id.startsWith('menu:hero:'))?.id
    if (!next || next.split(':')[2] === '0' || seen.has(next)) return false
    seen.add(next)
    advance(next)
  }
}

/** The production desk targets owned sites independently of the field selection. */
export class ProductionOrders {
  private port: InputPort
  private match: DispatchPort
  constructor(port: InputPort, match: DispatchPort) {
    this.port = port
    this.match = match
  }
  configure(value: Parameters<DispatchPort['plan']>[0]): void {
    if (!this.port.ready || this.port.modal) return
    this.match.plan(value)
    if (value.enabled) this.port.use('start')
  }
  private sites(tab: Kind): Entity[] {
    const selfTeam = viewerTeamOf(this.port.frame)
    return this.port.frame.entities.filter(e => e.team === selfTeam && !e.flying && (e.build ?? 1) >= 1 && (
      tab.startsWith('wc3_') && isFactionBase(tab) ? isFactionBase(e.kind) : tab === 'sc2_command_center'
        ? (e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress')
        : tab === 'sc2_hatchery'
          ? (e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive')
          : tab === 'sc2_gateway'
            ? (e.kind === 'sc2_gateway' || e.kind === 'sc2_warpgate')
            : e.kind === tab
    ))
  }
  actions(tab: Kind): Control[] {
    const f = this.port.frame
    const ownedSites = this.sites(tab)
    const roster = f.rosterMode ?? this.port.rosterMode
    const card = (sites: Entity[], mode = '') =>
      controls(sites, this.port.scenario, roster, mode, f.entities, f.upgrades ?? [], this.port.hotkeyPreset,
        undefined, f.cheats, f.campaign?.enabledTech, viewerTeamOf(f), f.rules)
    const siteCard = card(ownedSites)
    const brood = this.port.scenario === 'sc2' && tab === 'sc2_hatchery' && ownedSites.length > 0
    // The combined hatchery tab borrows the larva layout even between spawns.
    // Only the extra queen command needs a different slot on the grid.
    const producers: Entity[] = brood ? [{...ownedSites[0], kind: 'sc2_larva'}] : ownedSites
    let trainCard = brood ? card(producers) : siteCard
    const actions: Control[] = []
    const used = new Set(['X'])
    visitPages(() => trainCard, mode => { trainCard = card(producers, mode) }, page => {
      for (const action of page) {
        if (!action.id.startsWith('train:')) continue
        const key = allocateUniqueKey(action.key, used, SC2_GRID_POS_KEYS)
        actions.push(key === action.key ? action : {...action, key})
      }
      return false
    })
    if (brood) {
      const queen = siteCard.find(a => a.id === 'train:sc2_queen')
      if (queen) {
        const key = allocateUniqueKey(this.port.hotkeyPreset === 'standard' ? 'Q' : 'V', used, ['C', 'N', 'J'])
        actions.push({...queen, key, slot: 12})
      }
    }
    const cancel = siteCard.find(a => a.id === 'cancel')
    if (cancel && ownedSites.some(hasQueue)) actions.push(cancel)
    const selfTeam = viewerTeamOf(f)
    if (this.port.scenario === 'sc2' && D[tab].building) {
      const worker = f.entities.find(e => e.team === selfTeam && isSc2WorkerKind(e.kind))
      if (worker) {
        const spec = D[tab]
        const buildCost = trainingCost(tab, f.rules), buildGas = trainingGas(tab, f.rules)
        const cur = f.rules === 'warcraft' ? ['黄金', '木材'] : ['晶矿', '瓦斯']
        const buildKey = allocateUniqueKey(actions.length ? 'B' : 'Q', used, ['G', 'N', 'V', 'Q'])
        actions.push({
          id: 'build:' + tab,
          key: buildKey,
          kind: tab,
          label: '建造' + spec.name,
          tip: `${buildCost} ${cur[0]}${buildGas ? ' · ' + buildGas + ' ' + cur[1] : ''} · 调遣工人前往建造`,
        })
      }
    } else {
      const worker = f.entities.find(e => e.team === selfTeam && e.kind === 'worker')
      const build = worker && card([worker]).find(a => a.kind === tab)
      // The worker shortcut can coincide with a product key at a completed factory.
      if (build) actions.push({...build, key: actions.length ? 'G' : build.key, label: '建造' + D[tab].name})
    }
    return actions.map(a => ({...a, id: 'production:' + a.id}))
  }
  dispatch(tab: Kind, id: string): void {
    if (this.port.modal || !this.port.ready) return
    const a = this.actions(tab).find(item => item.id === id)
    if (!a) return
    if (id.startsWith('production:build:')) {
      const rules = this.port.frame.rules
      const gasOk = (this.port.frame.gas ?? 0) >= trainingGas(tab, rules)
      const build = 'build:' + tab
      if (this.port.frame.money < trainingCost(tab, rules) || !gasOk) return this.port.use(build)
      this.port.use('workers')
      if (this.port.scenario !== 'sc2') return this.port.use(build)
      // Session accepts placement only from the worker's active build page.
      const basic = sc2BuildList('basic', sc2RaceForKind(tab), this.port.frame.rules).some(item => item.kind === tab)
      const menu = basic ? 'menu:basic' : 'menu:advanced'
      this.port.use(menu)
      const available = visitPages(() => this.port.view(null).actions, next => this.port.use(next),
        page => page.some(action => action.id === build))
      if (available) this.port.use(build)
      if (this.port.mode.startsWith('menu:')) this.port.use('clear')
      return
    }
    const cancel = id === 'production:cancel'
    const sites = this.sites(tab)
    const ids = (cancel ? sites.filter(hasQueue).slice(0, 1) : sites).map(e => e.id)
    if (!ids.length) return
    this.port.use('start')
    this.match.command(cancel ? {action: 'cancel', ids} : {action: 'train', kind: a.kind, ids})
  }
}
