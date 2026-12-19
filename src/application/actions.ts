import {D, type Kind, type Entity, type RosterMode, type Scenario} from '../domain/shared.ts'
import {
  SC2_TERRAN_STATS, isSc2Kind, isSc2WorkerKind, sc2BuildList, sc2RaceForKind, sc2ResearchList, sc2TrainList, sc2UnitAbilities,
  type Sc2AbilitySpec,
} from '../units/sc2-terran.ts'
import type {Control} from './contracts.ts'

const orders: Control[] = [
  {key: 'A', id: 'advance', label: '攻击移动', tip: '向目标前进，沿途迎敌'},
  {key: 'M', id: 'move', label: '移动', tip: '直接前往目的地'},
  {key: 'S', id: 'stop', label: '停止', tip: '停止移动，保留正在进行的定向平推'},
  {key: 'D', id: 'hold', label: '坚守', tip: '原地迎敌，不追击'},
]
const sc2CombatOrders: Control[] = [
  ...orders,
  {key: 'G', id: 'patrol', label: '巡逻', tip: '在起点与目标点往返巡逻，遇敌交战', iconKey: 'patrol'},
]
const cancel: Control = {key: 'X', id: 'cancel', label: '撤销', tip: '取消施工、研发或撤回队列末项', iconKey: 'cancel'}
const rally: Control = {key: 'R', id: 'rally', label: '集结点', tip: '设置新单位的集合位置', iconKey: 'rally'}

function product(key: string, kind: Kind, info: string): Control {
  const spec = D[kind]
  const gas = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : 0
  return {
    key,
    kind,
    iconKey: isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].modelKey : undefined,
    label: spec.name,
    id: (spec.building ? 'build:' : 'train:') + kind,
    tip: [
      info,
      spec.cost + ' 晶矿',
      gas ? gas + ' 瓦斯' : '',
      spec.time + ' 秒',
      spec.pop ? spec.pop + ' 人口' : '',
      spec.cap ? '+' + spec.cap + ' 补给' : '',
    ].filter(Boolean).join(' · '),
  }
}

function sc2TrainControl(key: string, kind: Kind): Control {
  const spec = D[kind]
  const gas = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : (kind === 'firebat' ? 25 : 0)
  const techHint = isSc2Kind(kind) && SC2_TERRAN_STATS[kind].needsTechLab ? '需科技实验室' : (kind === 'firebat' ? '自研 07 版 · Q 定向平推' : '')
  return {
    key,
    kind,
    iconKey: isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].modelKey : undefined,
    label: spec.name,
    id: 'train:' + kind,
    tip: [
      techHint,
      spec.cost + ' 晶矿',
      gas ? gas + ' 瓦斯' : '',
      spec.time + ' 秒',
      spec.pop ? spec.pop + ' 人口' : '',
    ].filter(Boolean).join(' · '),
  }
}

function abilityControl(ab: Sc2AbilitySpec, usedKeys: Set<string>): Control {
  let k = ab.key
  if (usedKeys.has(k)) {
    for (const alt of ['T', 'E', 'F', 'C', 'Z', 'Y', 'G', 'L']) {
      if (!usedKeys.has(alt)) { k = alt; break }
    }
  }
  usedKeys.add(k)
  return {
    key: k,
    id: 'ability:' + ab.id,
    label: ab.name,
    iconKey: ab.icon,
    tip: [
      ab.name,
      ab.energy ? ab.energy + ' 能量' : '',
      ab.cd ? '冷却 ' + ab.cd + ' 秒' : '',
      ab.targeting === 'point' ? '左键选择地点' : ab.targeting === 'unit' ? '左键选择目标单位' : '立即生效',
    ].filter(Boolean).join(' · '),
  }
}

// Both keyboard and HUD consume the same action list.
export function controls(
  selection: Entity[],
  scenario: Scenario = 'training',
  rosterMode: RosterMode = 'custom',
  mode = '',
  allEntities: readonly Entity[] = [],
  upgrades: readonly string[] = [],
): Control[] {
  const first = selection[0]
  if (!first || first.team !== 0) return []
  if ((first.build ?? 1) < 1) return [cancel]

  // Legacy Faultline scenarios remain byte-for-byte unchanged
  if (scenario !== 'sc2' && !isSc2Kind(first.kind)) {
    if (first.kind === 'bay' || first.kind === 'hq') {
      const products = first.kind === 'hq'
        ? [product('Q', 'worker', '采集和建造')]
        : [product('Q', 'striker', '近战前排'), product('W', 'ranger', '需供能塔'), product('E', 'firebat', '定向平推')]
      return [...products, rally, ...(selection.some(e => e.queue?.length) ? [cancel] : [])]
    }
    if (D[first.kind].building) return []
    if (selection.some(e => e.firebat)) {
      const active = selection.some(e => e.firebat?.mode === 'push')
      return [{
        key: 'Q', id: 'push', label: active ? '停火' : '定向平推',
        tip: active ? '提前停火，避免过热' : '左键确定方向，可空喷预热。右键移动时保持方向',
      }, ...orders]
    }
    if (first.kind === 'worker') {
      return [
        product('Q', 'relay', '增加人口上限，解锁游隼'),
        product('W', 'bay', '训练作战部队'),
        product('E', 'turret', '自动迎击来敌'),
        product('R', 'hq', '建立新基地'),
        {key: 'G', id: 'harvest', label: '采集', tip: '左键指定辉晶矿'},
        ...orders.slice(1),
      ]
    }
    return orders
  }

  // --- StarCraft II Terran Command Card ---
  const completedSet = new Set(upgrades)
  const hasLair = allEntities.some(
    a => a.team === 0 && a.hp > 0 && (a.build ?? 1) >= 1 && (a.kind === 'sc2_lair' || a.kind === 'sc2_hive'),
  )

  // Worker 2-page build submenus (Terran SCV / Zerg Drone / Protoss Probe)
  if (isSc2WorkerKind(first.kind)) {
    const race = sc2RaceForKind(first.kind)
    if (mode === 'menu:basic' || mode === 'menu:advanced') {
      const list = sc2BuildList(mode === 'menu:basic' ? 'basic' : 'advanced', race)
      const buildDesc = race === 'zerg'
        ? '工蜂变异为异虫建筑'
        : race === 'protoss'
          ? '探机折跃召唤星灵建筑（放下信标即可离开）'
          : 'SCV 前往选定地点施工焊接'
      return [
        ...list.map(item => product(item.key, item.kind, buildDesc)),
        {key: 'X', id: 'clear', label: '返回上级', tip: '退出建造子菜单', iconKey: 'cancel'},
      ]
    }
    const basicIcon = race === 'zerg' ? 'hatchery' : race === 'protoss' ? 'nexus' : 'command_center'
    const advIcon = race === 'zerg' ? 'spire' : race === 'protoss' ? 'robotics_facility' : 'factory'
    const hasCargo = selection.some(e => (e.cargo ?? 0) > 0 || (e.gasCargo ?? 0) > 0)
    const isWeldingBuild = first.kind === 'sc2_scv' && selection.some(e => e.order === 'build')
    return [
      {key: 'Q', id: 'menu:basic', label: race === 'zerg' ? '变异基础建筑' : race === 'protoss' ? '折跃基础建筑' : '建造基础建筑', tip: '展开基础经济、补给与兵营/传送门/分裂池建造页', iconKey: basicIcon},
      {key: 'W', id: 'menu:advanced', label: race === 'zerg' ? '变异高级建筑' : race === 'protoss' ? '折跃高级建筑' : '建造高级建筑', tip: '展开高阶科技与重型单位生产建筑页', iconKey: advIcon},
      ...(first.kind === 'sc2_scv'
        ? [{key: 'F', id: 'ability:repair_target', label: '维修', tip: '左键指定受损机械单位或己方建筑进行维修', iconKey: 'repair'} satisfies Control]
        : []),
      ...(isWeldingBuild
        ? [{key: 'T', id: 'halt_build', label: '暂停施工', tip: '让 SCV 脱离当前建筑脚手架，后续可派任意 SCV 右键继续建造', iconKey: 'halt_build'} satisfies Control]
        : []),
      {key: 'G', id: 'harvest', label: '采集晶矿/瓦斯', tip: '左键指定晶矿簇或已建成的瓦斯采集建筑', iconKey: 'gather'},
      ...(hasCargo
        ? [{key: 'C', id: 'return_cargo', label: '送回资源', tip: '立即将携带的晶矿或高能瓦斯送回最近主基地', iconKey: 'return_cargo'} satisfies Control]
        : []),
      ...orders.slice(1),
    ]
  }

  // Zerg Larva Morph Menu & Zerg Egg Cancel
  if (first.kind === 'sc2_larva') {
    return sc2TrainList('sc2_larva', rosterMode).map(item => sc2TrainControl(item.key, item.kind))
  }
  if (first.kind === 'sc2_egg') {
    return [cancel]
  }

  // SC2 Structures (uprooted Spine / Spore Crawlers act as mobile units!)
  if (D[first.kind].building && !first.flying && !first.uprooted) {
    const usedKeys = new Set<string>()
    const out: Control[] = []

    for (const item of sc2TrainList(first.kind, rosterMode)) {
      usedKeys.add(item.key)
      out.push(sc2TrainControl(item.key, item.kind))
    }

    const addon = first.addonId !== undefined ? allEntities.find(a => a.id === first.addonId) : undefined
    const parent = first.parentId !== undefined ? allEntities.find(a => a.id === first.parentId) : undefined

    for (const ab of sc2UnitAbilities(
      first.kind, !!first.flying, !!first.burrowed, !!addon, first.cargoCount ?? 0, completedSet,
      {tumorSpent: first.tumorSpent, generatingCreep: first.generatingCreep, uprooted: first.uprooted, hasLair},
    )) {
      out.push(abilityControl(ab, usedKeys))
    }

    // Research upgrades (either on this building or its attached Tech Lab)
    const researchHostKind = addon?.kind === 'sc2_tech_lab' ? first.kind : parent?.kind
    const researches = (first.kind === 'sc2_tech_lab' || addon?.kind === 'sc2_tech_lab' || !SC2_TERRAN_STATS[first.kind as keyof typeof SC2_TERRAN_STATS]?.canHaveAddon)
      ? sc2ResearchList(addon?.kind === 'sc2_tech_lab' ? 'sc2_tech_lab' : first.kind, researchHostKind, completedSet)
      : []
    for (const up of researches) {
      let rk = up.key
      if (usedKeys.has(rk)) {
        for (const alt of ['Z', 'C', 'V', 'G', 'T', 'Y']) {
          if (!usedKeys.has(alt)) { rk = alt; break }
        }
      }
      usedKeys.add(rk)
      out.push({
        key: rk,
        id: 'research:' + up.id,
        label: up.name,
        iconKey: up.icon,
        tip: `${up.name} · ${up.cost} 晶矿 · ${up.gas} 瓦斯 · ${up.time} 秒`,
      })
    }

    if (sc2TrainList(first.kind, rosterMode).length > 0 && !usedKeys.has('R')) {
      usedKeys.add('R')
      out.push(rally)
    }
    const hasActiveWork = selection.some(
      e => (e.queue?.length ?? 0) > 0 || !!e.research || e.order === 'morph' ||
        (addon && ((addon.build ?? 1) < 1 || !!addon.research)),
    )
    if (hasActiveWork) out.push(cancel)
    return out
  }

  // Lifted-off flying Terran building
  if (D[first.kind].building && first.flying) {
    const usedKeys = new Set<string>(['M', 'S'])
    return [
      abilityControl(
        {id: 'land_building', name: '建筑降落', icon: 'land', key: 'L', targeting: 'point'},
        usedKeys,
      ),
      {key: 'M', id: 'move', label: '飞行移动', tip: '飞往指定空域或空闲挂件旁'},
      {key: 'S', id: 'stop', label: '悬停', tip: '在当前位置悬停'},
    ]
  }

  // SC2 Combat & Support Units (including mixed custom Firebat-07 + SC2 Marines/Marauders!)
  const usedKeys = new Set<string>(['A', 'M', 'S', 'D', 'G'])
  const abilityButtons: Control[] = []

  if (selection.some(e => e.firebat)) {
    const active = selection.some(e => e.firebat?.mode === 'push')
    usedKeys.add('Q')
    abilityButtons.push({
      key: 'Q',
      id: 'push',
      label: active ? '停火' : '定向平推',
      tip: active ? '提前停火，避免过热' : '火蝠 07 自研技能：左键锁定方向推进，满热强制散热',
    })
  }

  const seenAbilities = new Set<string>()
  for (const unit of selection) {
    for (const ab of sc2UnitAbilities(
      unit.kind, !!unit.flying, !!unit.burrowed, false, unit.cargoCount ?? 0, completedSet,
      {tumorSpent: unit.tumorSpent, generatingCreep: unit.generatingCreep, uprooted: unit.uprooted, hasLair},
    )) {
      if (seenAbilities.has(ab.id)) continue
      seenAbilities.add(ab.id)
      abilityButtons.push(abilityControl(ab, usedKeys))
    }
  }

  if (selection.some(e => e.order === 'morph')) {
    return [...abilityButtons, cancel]
  }
  return [...abilityButtons, ...sc2CombatOrders]
}
