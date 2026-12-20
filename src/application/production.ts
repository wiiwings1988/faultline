import {D, type Entity, type Kind} from '../domain/shared.ts'
import {isSc2WorkerKind} from '../units/sc2-terran.ts'
import type {Control, InputPort, MatchPort} from './contracts.ts'
import {controls} from './actions.ts'
import {allocateUniqueKey} from './hotkeys.ts'

type DispatchPort = MatchPort & {
  plan(value: {enabled: boolean, targets: Partial<Record<Kind, number>>, priority: Kind[], reserve: number}): void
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
    return this.port.frame.entities.filter(e => e.team === 0 && !e.flying && (e.build ?? 1) >= 1 && (
      tab === 'sc2_command_center'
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
    // In `方向甲`, field Hatcheries show `Select Larva + Queen`; the `~` Brood Drawer still aggregates
    // Queen + all Larva morphs so macro-drawer spawning continues working in one place.
    const rawControls = this.port.scenario === 'sc2' && tab === 'sc2_hatchery' && ownedSites.length
      ? [
        ...controls(ownedSites, this.port.scenario, roster, '', f.entities, f.upgrades ?? [], this.port.hotkeyPreset),
        ...controls(
          [{...ownedSites[0], kind: 'sc2_larva'}],
          this.port.scenario,
          roster,
          '',
          f.entities,
          f.upgrades ?? [],
          this.port.hotkeyPreset,
        ),
      ]
      : controls(
        ownedSites,
        this.port.scenario,
        roster,
        '',
        f.entities,
        f.upgrades ?? [],
        this.port.hotkeyPreset,
      )
    const usedTrainKeys = new Set<string>(['X'])
    const actions = rawControls
      .filter(a => a.id.startsWith('train:') || a.id === 'cancel')
      .map(a => a.id === 'cancel' ? a : {...a, key: allocateUniqueKey(a.key, usedTrainKeys, ['Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'C', 'Y', 'U'])})
    if (this.port.scenario === 'sc2' && D[tab].building) {
      const worker = f.entities.find(e => e.team === 0 && isSc2WorkerKind(e.kind))
      if (worker) {
        const spec = D[tab]
        const used = new Set(actions.map(a => a.key))
        const buildKey = allocateUniqueKey(actions.length ? 'B' : 'Q', used, ['G', 'N', 'V', 'Q'])
        actions.push({
          id: 'build:' + tab,
          key: buildKey,
          kind: tab,
          label: '建造' + spec.name,
          tip: `${spec.cost} 晶矿${spec.gas ? ' · ' + spec.gas + ' 瓦斯' : ''} · 调遣工人前往建造`,
        })
      }
    } else {
      const worker = f.entities.find(e => e.team === 0 && e.kind === 'worker')
      const build = worker && controls([worker]).find(a => a.kind === tab)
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
      const gasOk = (this.port.frame.gas ?? 0) >= (D[tab].gas ?? 0)
      if (this.port.frame.money >= D[tab].cost && gasOk) this.port.use('workers')
      this.port.use('build:' + tab)
      return
    }
    const cancel = id === 'production:cancel'
    const ids = this.sites(tab).filter(e => !cancel || e.queue?.length).map(e => e.id)
    if (!ids.length) return
    this.port.use('start')
    this.match.command(cancel ? {action: 'cancel', ids} : {action: 'train', kind: a.kind, ids})
  }
}
