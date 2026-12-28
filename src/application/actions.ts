import {D, HZ, trainingCost, trainingFood, trainingGas, trainingSeconds, MEDIC, type CheatSnapshot, type Kind, type Entity, type HotkeyPreset, type RosterMode, type Scenario} from '../domain/shared.ts'
import {isWc3Kind,WC3_DEPENDENCIES,WC3_UNIT_SPECS} from '../units/wc3-catalog.ts'
import type {HeroAction} from '../units/sc-hero-catalog.ts'
import {GHOST} from '../units/ghost.ts'
import {MISSILE_PODS} from '../units/missile-pods.ts'
import {
  wcEvolutionCost, SC2_SCALE, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2WorkerKind, sc2BuildList, sc2RaceForKind, sc2ResearchList, sc2TrainList, sc2UnitAbilities,
  type Sc2AbilitySpec, type Sc2UpgradeSpec,
} from '../units/sc2-terran.ts'
import type {Control} from './contracts.ts'
import {
  allocateUniqueKey,
  buildSubmenuKey,
  buildingAbilityKey,
  combatOrdersForPreset,
  ghostStanceKey,
  medicHealKey,
  medicOrdersForPreset,
  rallyKeyForPreset,
  researchSlotKey,
  trainSlotKey,
  unitAbilityBindings,
  workerOrdersForPreset,
  workerRootKeys,
} from './hotkeys.ts'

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
const heal: Control = {
  key: 'Y', id: 'heal', label: '优先治疗',
  tip: `自动救治受伤的友方地面生物和飞行死神。左键指定优先目标，每秒恢复 ${MEDIC.healingPerSecond} 生命，每 ${MEDIC.hpPerEnergy} 生命消耗 1 能量`,
}

const FALLBACK_KEYS = ['Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'C', 'V', 'B', 'Y', 'U', 'I', 'O', 'K', 'N', 'L'] as const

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

function sc2TrainControl(key: string, kind: Kind, roster: RosterMode, preset?: HotkeyPreset): Control {
  const spec = D[kind]
  const pods = kind === 'sc2_marauder' && roster === 'custom'
  const gas = isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].gas : (kind === 'firebat' ? 25 : spec.gas)
  const medicKey = preset ? medicHealKey(preset) : 'Y'
  const techHint = kind === 'sc2_ghost' && roster === 'custom' ? `需科技实验室和幽灵军校。${ghostStanceKey(preset)} 选方向，卧倒后自动狙击`
    : isSc2Kind(kind) && SC2_TERRAN_STATS[kind].needsTechLab ? '需科技实验室'
    : kind === 'firebat' ? '自研 07 版 · Q 定向平推'
    : kind === 'medic' || kind === 'sc2_camp_medic' ? `自动治疗友方地面生物和飞行死神 · ${medicKey} 指定优先目标` : ''
  return {
    key,
    kind,
    iconKey: pods ? 'missile-pods' : isSc2Kind(kind) ? SC2_TERRAN_STATS[kind].modelKey : undefined,
    label: pods ? MISSILE_PODS.name : spec.name,
    id: 'train:' + kind,
    tip: [
      pods ? `${MISSILE_PODS.weapon} · 对地 ${MISSILE_PODS.range} 格。停步展开双舱，左右各发一枚，每枚对重甲额外造成 ${MISSILE_PODS.armoredBonus} 点伤害。${MISSILE_PODS.erosionTip}` : '',
      techHint,
      spec.cost + ' 晶矿',
      gas ? gas + ' 瓦斯' : '',
      spec.time + ' 秒',
      spec.pop ? spec.pop + ' 人口' : '',
    ].filter(Boolean).join(' · '),
  }
}

function researchControl(key: string, up: Sc2UpgradeSpec): Control {
  return {
    key, id: 'research:' + up.id, label: up.name, iconKey: up.icon,
    tip: [up.name, up.description, up.cost + ' 晶矿', up.gas + ' 瓦斯', up.time + ' 秒'].filter(Boolean).join(' · '),
  }
}

function abilityControl(
  ab: Sc2AbilitySpec,
  usedKeys: Set<string>,
  casters: readonly Entity[],
  preferredKey = ab.key,
  freeCast = false,
): Control {
  const k = allocateUniqueKey(
    preferredKey,
    usedKeys,
    ['T', 'E', 'F', 'C', 'Z', 'Y', 'G', 'L', 'U', 'I', 'O', 'K', 'N'],
  )
  // One eligible unit must satisfy both conditions. A medic's energy cannot fund a Ghost.
  const cooldown = (u: Entity) => freeCast ? 0 : (u.cooldowns?.[ab.id] ?? 0)
  const ready = casters.filter(u => cooldown(u) <= 0)
  return {
    key: k,
    id: 'ability:' + ab.id,
    label: ab.name,
    iconKey: ab.icon,
    ...(!ready.length ? {cooldownSeconds: Math.min(...casters.map(cooldown))}
      : !freeCast && ab.energy && !ready.some(u => (u.energy ?? 0) >= ab.energy!) ? {energyShortfall: true} : {}),
    tip: ab.id === 'ghost_deploy'
      ? `左键定向，${GHOST.deployTicks / HZ} 秒后隐蔽。自动狙击前方 ${Math.round(GHOST.halfAngle * 360 / Math.PI)}° 内可见的敌方生物，每枪 ${GHOST.damage}。按目标中心判定，近 ${GHOST.minRange / SC2_SCALE} 格为盲区，最远 ${GHOST.range / SC2_SCALE} 格。自身视野 ${D.sc2_ghost.sight / SC2_SCALE} 格，斜纹区需补视野。第三枪起敌方获得大致范围`
      : ab.id === 'ghost_pack' ? '收起脚架，恢复步枪和主动技能。移动或攻击指令也会收架'
      : [
        ab.name,
        ab.energy ? ab.energy + ' 能量' : '',
        ab.cd ? '冷却 ' + ab.cd + ' 秒' : '',
        ab.targeting === 'point' ? '左键选择地点' : ab.targeting === 'unit' ? '左键选择目标单位' : '立即生效',
      ].filter(Boolean).join(' · '),
  }
}

const FREE_TECH_ABILITY_UPGRADES = [
  'personal_cloaking',
  'cloaking_field',
  'warpgate_research',
  'blink_tech',
  'psi_storm_tech',
] as const

function assignBuildingAbilitySlot(abilityId: string, taken: Set<number>): number {
  const claim = (preferred: number, rowStart = 10): number => {
    if (!taken.has(preferred)) { taken.add(preferred); return preferred }
    for (let s = rowStart; s < 15; s++) {
      if (!taken.has(s)) { taken.add(s); return s }
    }
    for (let s = 0; s < 15; s++) {
      if (!taken.has(s)) { taken.add(s); return s }
    }
    return preferred
  }
  if (abilityId === 'uproot_crawler' || abilityId === 'root_crawler' ||
      abilityId === 'lower_depot' || abilityId === 'raise_depot') return claim(0, 0)
  if (abilityId === 'unload_all' || abilityId === 'extra_supplies') return claim(3, 0)
  if (abilityId === 'scanner_sweep' || abilityId === 'morph_orbital') return claim(1, 0)
  if (abilityId === 'calldown_mule' || abilityId === 'chrono_boost' || abilityId === 'morph_planetary') return claim(2, 0)
  if (abilityId === 'lift_off' || abilityId === 'land_building') return claim(14, 10)
  if (abilityId === 'build_tech_lab') return claim(10, 10)
  if (abilityId === 'build_reactor') return claim(11, 10)
  if (
    abilityId === 'morph_lair' || abilityId === 'morph_hive' || abilityId === 'morph_greater_spire' ||
    abilityId === 'morph_warpgate' || abilityId === 'morph_gateway' ||
    abilityId === 'salvage_bunker'
  ) {
    return claim(10, 10)
  }
  return claim(0, 0)
}

function controlsForPreset(
  selection: Entity[],
  rosterMode: RosterMode,
  mode: string,
  allEntities: readonly Entity[],
  upgrades: readonly string[],
  preset: HotkeyPreset,
  activeSubgroup?: Kind,
  cheats?: CheatSnapshot,
  campaignEnabledTech?: readonly string[],
  viewerTeam = 0,
): Control[] {
  const first = selection[0]
  if (!first) return []
  if (first.team !== viewerTeam) {
    const ugcActions = first.heroView?.actions.filter(a => a.id.startsWith('ugc:'))
    if (!ugcActions?.length) return []
    return ugcActions.slice(0, 15).map((a, idx) => ({
      key: '',
      id: 'ability:' + a.id,
      label: a.name,
      tip: a.description,
      iconKey: a.icon ?? a.id.split(':').at(-1),
      slot: idx,
      disabledReason: a.disabled,
    }))
  }
  if ((first.build ?? 1) < 1) return [cancel]

  if (selection.every(e => e.kind === 'medic' || e.kind === 'sc2_camp_medic')) {
    return [
      {...heal, key: medicHealKey(preset), slot: 0},
      ...medicOrdersForPreset(preset),
    ]
  }

  const freeTech = Boolean(cheats?.freeTech)
  const freeCast = Boolean(cheats?.freeCast)
  const completedSet = new Set(upgrades)
  const abilityUpgradeSet = freeTech
    ? new Set([...upgrades, ...FREE_TECH_ABILITY_UPGRADES])
    : completedSet
  const hasLair = freeTech || allEntities.some(
    a => a.team === viewerTeam && a.hp > 0 && (a.build ?? 1) >= 1 && (a.kind === 'sc2_lair' || a.kind === 'sc2_hive'),
  )

  // Worker 2-page build submenus (Terran SCV / Zerg Drone / Protoss Probe)
  if (isSc2WorkerKind(first.kind)) {
    const race = sc2RaceForKind(first.kind)
    if (mode === 'menu:basic' || mode === 'menu:advanced') {
      const list = sc2BuildList(mode === 'menu:basic' ? 'basic' : 'advanced', race, first.rules)
      const buildDesc = race === 'wc_undead' ? '侍僧召唤建筑，荒芜之地内可建造'
        : race === 'wc_nightelf' ? '小精灵进入地基后化为建筑，取消施工可返还小精灵'
        : race === 'wc_human' ? '农夫可协同施工' : race === 'wc_orc' ? '苦工进入建筑施工'
        : race === 'zerg'
        ? '工蜂变异为异虫建筑'
        : race === 'protoss'
          ? '探机折跃召唤星灵建筑（放下信标即可离开）'
          : 'SCV 前往选定地点施工焊接'
      const used = new Set<string>(['X'])
      return [
        ...list.map((item, idx) => {
          const k = allocateUniqueKey(buildSubmenuKey(item.kind, idx, preset, item.key), used, FALLBACK_KEYS)
          // Row 1 holds idx 0..3 (Q W E R in Grid), Row 2 holds idx 4..7 (A S D F in Grid)
          const slot = idx < 4 ? idx : 5 + (idx - 4)
          return {...product(k, item.kind, buildDesc), slot}
        }),
        {key: 'X', id: 'clear', label: '返回上级', tip: '退出建造子菜单（亦可按 Esc）', iconKey: 'cancel'},
      ]
    }
    const wk = workerRootKeys(preset)
    const basicIcon = race === 'zerg' ? 'hatchery' : race === 'protoss' ? 'nexus' : 'command_center'
    const advIcon = race === 'zerg' ? 'spire' : race === 'protoss' ? 'robotics_facility' : 'factory'
    const hasCargo = selection.some(e => (e.cargo ?? 0) > 0 || (e.gasCargo ?? 0) > 0)
    const isWeldingBuild = first.kind === 'sc2_scv' && selection.some(e => e.order === 'build')
    return [
      {key: wk.basic, id: 'menu:basic', slot: 0, label: race === 'zerg' ? '变异基础建筑' : race === 'protoss' ? '折跃基础建筑' : '建造基础建筑', tip: '展开基础经济、补给与兵营/传送门/分裂池建造页', iconKey: basicIcon},
      {key: wk.advanced, id: 'menu:advanced', slot: 1, label: race === 'zerg' ? '变异高级建筑' : race === 'protoss' ? '折跃高级建筑' : '建造高级建筑', tip: '展开高阶科技与重型单位生产建筑页', iconKey: advIcon},
      {key: wk.gather, id: 'harvest', slot: 2, label: '采集晶矿/瓦斯', tip: '左键指定晶矿簇或已建成的瓦斯采集建筑', iconKey: 'gather'},
      ...(first.kind === 'sc2_scv'
        ? [{key: wk.repair, id: 'ability:repair_target', slot: 3, label: '维修', tip: '左键指定受损机械单位或己方建筑进行维修', iconKey: 'repair'} satisfies Control]
        : []),
      ...(isWeldingBuild
        ? [{key: wk.halt, id: 'halt_build', slot: 4, label: '暂停施工', tip: '让 SCV 脱离当前建筑脚手架，后续可派任意 SCV 右键继续建造', iconKey: 'halt_build'} satisfies Control]
        : []),
      ...(hasCargo
        ? [{key: wk.cargo, id: 'return_cargo', slot: 5, label: '送回资源', tip: '立即将携带的晶矿或高能瓦斯送回最近主基地', iconKey: 'return_cargo'} satisfies Control]
        : []),
      ...workerOrdersForPreset(preset),
    ]
  }

  // Zerg Larva Morph Menu & Zerg Egg Cancel (prioritize remaining Larvae when rapid-morphing a group!)
  const hasLarvaInGroup = selection.some(e => e.kind === 'sc2_larva')
  if (first.kind === 'sc2_larva' || (first.kind === 'sc2_egg' && hasLarvaInGroup && activeSubgroup !== 'sc2_egg')) {
    const used = new Set<string>(['X'])
    const morphCards = sc2TrainList('sc2_larva', rosterMode).map((item, idx) => {
      const k = allocateUniqueKey(trainSlotKey('sc2_larva', item.kind, idx, preset, item.key), used, FALLBACK_KEYS)
      return {...sc2TrainControl(k, item.kind, rosterMode, preset), slot: idx}
    })
    return selection.some(e => e.kind === 'sc2_egg') ? [...morphCards, cancel] : morphCards
  }
  if (first.kind === 'sc2_egg') {
    return [cancel]
  }

  // Authentic StarCraft II Zerg Hatchery / Lair / Hive Command Card (`方向甲`: Select Larva -> Morph Units)
  if (
    (first.kind === 'sc2_hatchery' || first.kind === 'sc2_lair' || first.kind === 'sc2_hive') &&
    !first.flying
  ) {
    const usedKeys = new Set<string>(['X'])
    const out: Control[] = []
    const selectedHatches = selection.filter(
      e => e.kind === 'sc2_hatchery' || e.kind === 'sc2_lair' || e.kind === 'sc2_hive',
    )
    const nearbyLarvae = allEntities.filter(
      a => a.team === viewerTeam && a.kind === 'sc2_larva' && a.hp > 0 &&
        selectedHatches.some(h => Math.hypot(a.x - h.x, a.y - h.y) < 240),
    )
    const allLarvae = allEntities.filter(a => a.team === viewerTeam && a.kind === 'sc2_larva' && a.hp > 0)
    const larvaCount = nearbyLarvae.length || allLarvae.length
    const larvaKey = allocateUniqueKey(preset === 'standard' ? 'S' : 'Q', usedKeys, FALLBACK_KEYS)
    out.push({
      key: larvaKey,
      id: 'select_larva',
      label: '选中幼虫',
      iconKey: 'sc2_larva',
      slot: 0,
      badge: larvaCount,
      ...(larvaCount === 0 ? {disabledReason: '暂无可用幼虫'} : {}),
      tip: `选中主巢周边全部幼虫以变异虫群部队（当前可用 ${larvaCount} 只）`,
    })
    const queenKey = allocateUniqueKey(preset === 'standard' ? 'Q' : 'W', usedKeys, FALLBACK_KEYS)
    out.push({...sc2TrainControl(queenKey, 'sc2_queen', rosterMode, preset), slot: 1})

    if (!completedSet.has('pneumatized_carapace') && SC2_UPGRADES.pneumatized_carapace) {
      const ovSpeedKey = allocateUniqueKey(preset === 'standard' ? 'P' : 'A', usedKeys, FALLBACK_KEYS)
      out.push({...researchControl(ovSpeedKey, SC2_UPGRADES.pneumatized_carapace), slot: 5})
    }

    const takenSlots = new Set<number>([0, 1, 5])
    for (const ab of sc2UnitAbilities(
      first.kind, false, false, false, 0, abilityUpgradeSet, {hasLair},
    )) {
      const pref = buildingAbilityKey(ab.id, preset, ab.key)
      const slot = assignBuildingAbilitySlot(ab.id, takenSlots)
      out.push({...abilityControl(ab, usedKeys, selectedHatches, pref, freeCast), slot})
    }

    const rk = rallyKeyForPreset(preset, usedKeys)
    out.push({...rally, key: rk})
    const hasActiveWork = selection.some(e => (e.queue?.length ?? 0) > 0 || !!e.research || e.order === 'morph')
    if (hasActiveWork) out.push(cancel)
    return out
  }

  // SC2 Structures (uprooted Spine / Spore Crawlers act as mobile units!)
  const crawlerGroup = (first.kind === 'sc2_spine_crawler' || first.kind === 'sc2_spore_crawler') &&
    selection.some(e => e.kind === first.kind && e.uprooted)
  if (D[first.kind].building && !first.flying && !crawlerGroup) {
    const usedKeys = new Set<string>(['X'])
    const takenSlots = new Set<number>()
    const out: Control[] = []

    const trainItems = sc2TrainList(first.kind, rosterMode, campaignEnabledTech, completedSet)
    trainItems.forEach((item, idx) => {
      const k = allocateUniqueKey(trainSlotKey(first.kind, item.kind, idx, preset, item.key), usedKeys, FALLBACK_KEYS)
      const slot = Math.min(9, idx)
      takenSlots.add(slot)
      out.push({...sc2TrainControl(k, item.kind, rosterMode, preset), slot})
    })

    const addon = first.addonId !== undefined ? allEntities.find(a => a.id === first.addonId) : undefined
    const parent = first.parentId !== undefined ? allEntities.find(a => a.id === first.parentId) : undefined

    // Authentic StarCraft II Separation (`方向甲`): Tech Lab researches live ONLY on `sc2_tech_lab` itself,
    // never crowded onto the parent Barracks / Factory / Starport command card.
    const researches = first.kind === 'sc2_tech_lab'
      ? sc2ResearchList('sc2_tech_lab', parent?.kind, completedSet, rosterMode)
      : !SC2_TERRAN_STATS[first.kind as keyof typeof SC2_TERRAN_STATS]?.canHaveAddon
        ? sc2ResearchList(first.kind, undefined, completedSet, rosterMode)
        : []
    // The original research family determines the column, even when earlier
    // technologies have disappeared or the next level replaces the first.
    const families = researches.length
      ? sc2ResearchList(first.kind, parent?.kind, new Set<string>(), rosterMode) : []
    if (isWc3Kind(first.kind)) {
      const available = new Map(researches.map(up => [up.id.replace(/_[23]$/, ''),up]))
      const sequence = sc2ResearchList(first.kind,undefined,
        new Set(upgrades.filter(id => id.startsWith('rule:'))),rosterMode)
      // Reserve the original slot even after another research finishes.
      sequence.forEach((family,index) => {
        const slot = trainItems.length + index
        const key = allocateUniqueKey('QWERTASDFGZCVBY'[slot],usedKeys,FALLBACK_KEYS)
        const up = available.get(family.id)
        if (up) out.push({...researchControl(key,up),slot})
      })
    } else researches.forEach((up, visibleIndex) => {
      const family = up.id.replace(/_[23]$/, '_1')
      const index = families.findIndex(item => item.id === family)
      const idx = index < 0 ? visibleIndex : index
      const pref = researchSlotKey(first.kind, up.id, idx, false, preset, up.key)
      const rk = allocateUniqueKey(pref, usedKeys, FALLBACK_KEYS)
      let slot = idx
      while (takenSlots.has(slot) && slot < 10) slot++
      takenSlots.add(slot)
      out.push({...researchControl(rk, up), slot})
    })

    for (const ab of sc2UnitAbilities(
      first.kind, !!first.flying, !!first.burrowed, !!addon, first.cargoCount ?? 0, abilityUpgradeSet,
      {tumorSpent: first.tumorSpent, generatingCreep: first.generatingCreep, uprooted: first.uprooted, hasLair},
    )) {
      const pref = buildingAbilityKey(ab.id, preset, ab.key)
      const slot = assignBuildingAbilitySlot(ab.id, takenSlots)
      out.push({...abilityControl(ab, usedKeys, selection.filter(u => u.kind === first.kind && !u.flying), pref, freeCast), slot})
    }

    if (trainItems.length > 0) {
      const rk = rallyKeyForPreset(preset, usedKeys)
      out.push({...rally, key: rk})
    }
    const armedStructure = isSc2Kind(first.kind) &&
      (SC2_TERRAN_STATS[first.kind].weapons.length > 0 || (first.kind === 'sc2_bunker' && (first.cargoCount ?? 0) > 0))
    if (armedStructure) {
      const ak = allocateUniqueKey('A', usedKeys, FALLBACK_KEYS)
      // Standard planetary fortresses already train SCVs with S. Keep
      // production stable and show the related chord on the order panel.
      const sk = allocateUniqueKey('S', usedKeys, ['Shift+S', ...FALLBACK_KEYS])
      out.push(
        {key: ak, id: 'advance', label: '攻击', tip: '指定集火目标（亦可强行攻击己方单位或建筑）', iconKey: 'advance'},
        {key: sk, id: 'stop', label: '停止', tip: '停止当前指定目标，恢复自动迎敌', iconKey: 'stop'},
      )
    }
    const hasActiveWork = selection.some(
      e => (e.queue?.length ?? 0) > 0 || !!e.research || e.order === 'morph' ||
        (addon && (addon.build ?? 1) < 1),
    )
    if (hasActiveWork) out.push(cancel)
    return out
  }

  // Lifted-off flying Terran building
  if (D[first.kind].building && first.flying) {
    const moveKey = preset === 'standard' ? 'M' : 'G'
    const landKey = buildingAbilityKey('land_building', preset, 'L')
    const usedKeys = new Set<string>([moveKey, 'S'])
    return [
      {
        ...abilityControl(
          {id: 'land_building', name: '建筑降落', icon: 'land', key: landKey, targeting: 'point'},
          usedKeys,
          [first],
          landKey,
        ),
        slot: 14,
      },
      {key: moveKey, id: 'move', label: '飞行移动', tip: '飞往指定空域或空闲挂件旁'},
      {key: 'S', id: 'stop', label: '悬停', tip: '在当前位置悬停'},
    ]
  }

  // SC2 Combat & Caster Units — Active Subgroup Card (`Tab` / `Shift + Tab` cycles subgroups)
  const combatOrders = combatOrdersForPreset(preset)
  const usedKeys = new Set<string>([...combatOrders.map(o => o.key), 'X'])
  const focusKind = activeSubgroup && selection.some(e => e.kind === activeSubgroup) ? activeSubgroup : first.kind
  const focusUnits = selection.filter(e => e.kind === focusKind)
  const abilityButtons: Control[] = []

  if (focusKind === 'firebat' && focusUnits.some(e => e.firebat)) {
    const active = focusUnits.some(e => e.firebat?.mode === 'push')
    const pk = allocateUniqueKey('Q', usedKeys, FALLBACK_KEYS)
    abilityButtons.push({
      key: pk,
      id: 'push',
      slot: 0,
      label: active ? '停火' : '定向平推',
      tip: active ? '提前停火，避免过热' : '火蝠 07 自研技能：左键锁定方向推进，满热强制散热',
    })
  } else if (focusKind === 'medic' || focusKind === 'sc2_camp_medic') {
    const hk = allocateUniqueKey(medicHealKey(preset), usedKeys, FALLBACK_KEYS)
    abilityButtons.push({...heal, key: hk, slot: 0})
  } else {
    // Collect distinct abilities belonging to the active subgroup, while allowing all co-selected
    // units that share that ability (e.g. Marine + Marauder sharing Stimpack) to count as casters.
    const focusAbilitySpecs = new Map<string, Sc2AbilitySpec>()
    for (const unit of focusUnits) {
      for (const ab of sc2UnitAbilities(
        unit.kind, !!unit.flying, !!unit.burrowed, false, unit.cargoCount ?? 0, abilityUpgradeSet,
        {tumorSpent: unit.tumorSpent, generatingCreep: unit.generatingCreep, uprooted: unit.uprooted, hasLair, rosterMode, ghost: unit.ghost},
      )) {
        if (!focusAbilitySpecs.has(ab.id)) focusAbilitySpecs.set(ab.id, ab)
      }
    }
    for (const {ab, key, slot} of unitAbilityBindings(focusKind, focusAbilitySpecs, preset)) {
      const casters = selection.filter(unit =>
        sc2UnitAbilities(
          unit.kind, !!unit.flying, !!unit.burrowed, false, unit.cargoCount ?? 0, abilityUpgradeSet,
          {tumorSpent: unit.tumorSpent, generatingCreep: unit.generatingCreep, uprooted: unit.uprooted, hasLair, rosterMode, ghost: unit.ghost},
        ).some(item => item.id === ab.id),
      )
      const ctrl = abilityControl(ab, usedKeys, casters.length ? casters : focusUnits, key, freeCast)
      abilityButtons.push({...ctrl, slot})
    }
  }

  if (selection.some(e => e.order === 'morph')) {
    return [...abilityButtons, cancel]
  }
  return [...abilityButtons, ...combatOrders]
}

// Card art follows the visible form and current order; spell IDs and targeting
// remain the same snapshot actions consumed by the keyboard and command router.
const wcBuildIcons: Record<string,readonly [string,string]> = {
  wc_human:['wc_action:build-human','wc3_hcas'],
  wc_orc:['wc3_obar','wc3_obea'],
  wc_undead:['wc_action:build-undead','wc3_utod'],
  wc_nightelf:['wc_action:build-elf','wc3_eaom'],
}
// Reverse forms are depicted by the destination, using the original Unart
// whenever it is provided by the local ability record.
const wcReverse: Record<string, {kind?: Kind, label: string, forward?: string}> = {
  Abur:{kind:'wc3_ucrm',label:'钻出地面',forward:'钻入地下'},
  Abu2:{kind:'wc3_ucsB',label:'钻出地面',forward:'钻入地下'},
  Abu3:{kind:'wc3_ucsC',label:'钻出地面',forward:'钻入地下'},
  Astn:{kind:'wc3_ugrm',label:'恢复飞行',forward:'石像形态'},
  Abrf:{kind:'wc3_edcm',label:'恢复人形',forward:'巨熊形态'},
  Arav:{kind:'wc3_edtm',label:'恢复人形',forward:'风暴乌鸦形态'},
  Acpf:{kind:'wc3_ospw',label:'转为虚体',forward:'恢复实体'},
  ANrg:{kind:'wc3_Nrob',label:'解除机械地精'},
  Amil:{kind:'wc3_hmil',label:'返回工作'},
  Adef:{label:'关闭防御姿态'},
  AEim:{label:'关闭献祭'},
  ANms:{label:'关闭法力护盾'},
}

function wcHeroCardArt(actor: Entity, a: HeroAction): {iconKey: string, label: string} {
  const code = a.id.split(':').at(-1)!
  const raw = a.icon ?? code
  if (!isWc3Kind(actor.kind)) return {iconKey:raw,label:a.name}
  if (a.id.startsWith('hero:auto:') && a.name.startsWith('关闭自动')) {
    return {iconKey:'wc_action:reverse:' + code,label:a.name}
  }
  if (!a.id.startsWith('hero:cast:')) return {iconKey:raw,label:a.name}
  const form = wcReverse[code]
  const reverse = form && (form.kind ? actor.kind === form.kind : a.name.startsWith('关闭'))
  return reverse
    ? {iconKey:'wc_action:reverse:' + code,label:form.label}
    : {iconKey:raw,label:form?.forward ?? a.name}
}

function crossControls(base:Control[], actor:Entity, mode:string, selected:readonly Entity[]):Control[] {
  if (actor.factionJob) return [{...cancel,tip:'取消' + actor.factionJob}]
  base = base.map(item=>{
    if (!item.kind || (!item.id.startsWith('train:') && !item.id.startsWith('build:'))) return {...item}
    const spec = D[item.kind]
    const baseGas = isSc2Kind(item.kind) ? SC2_TERRAN_STATS[item.kind].gas : (item.kind === 'firebat' ? 25 : (spec.gas ?? 0))
    const cost = trainingCost(item.kind, actor.rules)
    const gas = trainingGas(item.kind, actor.rules)
    const duration=Number(trainingSeconds(item.kind,actor.rules).toFixed(2))
    let tip = item.tip.replace(spec.cost+' 晶矿',cost+' 晶矿')
      .replace(spec.time+' 秒',duration+' 秒')
      .replace(spec.pop+' 人口',trainingFood(item.kind)+' 人口'+(item.kind==='sc2_zergling'?' · 每批两只':''))
    if (baseGas !== gas) {
      if (baseGas > 0 && gas > 0) tip = tip.replace(baseGas+' 瓦斯', gas+' 瓦斯')
      else if (baseGas > 0 && gas === 0) tip = tip.replace(' · '+baseGas+' 瓦斯', '').replace(baseGas+' 瓦斯 · ', '')
      else if (baseGas === 0 && gas > 0) tip = tip.replace(cost+' 晶矿', cost+' 晶矿 · '+gas+' 瓦斯')
    }
    return {...item,tip}
  })
  if (actor.rules === 'warcraft') {
    for (const item of base) {
      item.tip = item.tip.replaceAll('晶矿','黄金').replaceAll('瓦斯','木材')
      if (item.kind && item.id.startsWith('train:')) {
        if (actor.unavailableHeroes?.includes(item.kind)) item.disabledReason = '英雄已招募或需升级主基地'
        if (actor.firstHeroFree) {
          const d = D[item.kind]
          item.badge = 0
          item.tip = '首位英雄免费 · ' + d.pop + ' 人口 · ' + d.time + ' 秒'
        }
      }
      if (item.id === 'harvest') {
        item.label = '采集黄金或木材'
        item.tip = '矿洞提供黄金，树木或散落的晶矿提供木材'
      }
    }
  }
  if (isWc3Kind(actor.kind) && (actor.research || actor.queue?.length)) {
    base = base.map(item => (actor.research && item.id.startsWith('train:')) ||
      (actor.queue?.length && item.id.startsWith('research:')) ? {...item,disabledReason:'建筑正忙'} : item)
  }
  if (actor.kind === 'wc3_uaco') {
    base = base.map(item=>item.id==='harvest' ? {...item,label:'驻矿采集',tip:actor.rules==='warcraft' ?
      '在闹鬼金矿采金，直接入账。木材由食尸鬼采集。' : '采集晶矿，或在闹鬼矿洞驻守采气。'} : item)
  }
  if (actor.kind === 'wc3_ewsp') {
    base = base.map(item=>item.id === 'harvest' ? {
      ...item,label:'附着采集',tip:actor.rules === 'warcraft' ? '附着在树上取得木材，进缠绕金矿采金。直接入账，无需往返。' :
        '附着树木或晶矿采集主资源，进入缠绕矿采集瓦斯。直接入账，无需往返。',
    } : item)
  }
  if (isWc3Kind(actor.kind) && WC3_UNIT_SPECS[actor.kind].worker) {
    const art = wcBuildIcons[sc2RaceForKind(actor.kind)]
    for (const item of base) {
      if (item.id === 'menu:basic' && art) item.iconKey = art[0]
      if (item.id === 'menu:advanced' && art) item.iconKey = art[1]
      if (item.id === 'harvest') {
        item.iconKey = actor.kind === 'wc3_ewsp' ? 'wc3_ewsp' : actor.kind === 'wc3_uaco' ? 'wc3_ugol' : 'Ahar'
      }
      if (item.id === 'return_cargo') item.iconKey = 'wc_action:return-cargo'
    }
  }
  if (mode === 'menu:basic' || mode === 'menu:advanced') return base
  const extra:Control[] = []
  if (isWc3Kind(actor.kind)) {
    for (const kind of WC3_DEPENDENCIES[actor.kind].upgradesTo) {
      const price = wcEvolutionCost(actor.kind,kind,actor.rules)
      if (!price || actor.uprooted || actor.morphTarget) continue
      const currency = actor.rules === 'warcraft' ? ['黄金','木材'] : ['晶矿','瓦斯']
      extra.push({key:'',id:'ability:evolve:' + kind,label:'升级' + D[kind].name,iconKey:kind,
        tip:price.cost + ' ' + currency[0] + ' · ' + price.gas + ' ' + currency[1] + ' · ' + price.time + ' 秒'})
    }
    const spec = WC3_UNIT_SPECS[actor.kind]
    if (spec.building && spec.ancient) {
      extra.push({key:'',id:'ability:ancient_root',label:actor.uprooted?'扎根':'拔根',iconKey:actor.uprooted?'Aro1':'wc_action:reverse:Aro1',tip:'扎根后恢复生产与研究'})
      if (actor.uprooted) base = [...sc2CombatOrders]
    }
    if (actor.kind === 'wc3_egol' && actor.workers) {
      extra.push({key:'',id:'ability:wisp_release',label:'撤出小精灵',iconKey:'wc_action:unload',tip:'让矿中的小精灵退出采集并原地待命'})
    }
    if (actor.kind === 'wc3_ugar') extra.push({key:'',id:'ability:prefer_air',iconKey:actor.preferAir?'wc_action:reverse:Aatp':'Aatp',
      label:actor.preferAir?'取消优先攻击':'优先攻击空军',tip:'自动接敌时优先攻击飞行单位，手动命令优先'})
    if (actor.kind === 'wc3_otrb' && (actor.build ?? 1) >= 1) {
      extra.push({key:'',id:'ability:battle_stations',label:'战斗戒备',iconKey:'Abtl',tip:'附近苦工入驻地洞投矛，最多四人',
        disabledReason:(actor.cargoCount ?? 0) >= 4 ? '地洞已满' : undefined})
      extra.push({key:'',id:'ability:burrow_exit',label:'解除戒备',iconKey:'Astd',tip:'撤出苦工并恢复采集，取消途中苦工的入驻命令'})
    }
    if (actor.heroView?.actions.some(a=>a.id === 'hero:cast:Amic')) {
      extra.push({key:'',id:'ability:back_to_work',label:'返回工作',iconKey:'Astd',tip:'召回附近民兵，解除武装并恢复采集'})
    }
    if (actor.kind === 'wc3_hpea' && actor.order === 'build' && !base.some(c=>c.id==='halt_build')) {
      extra.push({key:'',id:'halt_build',label:'暂停施工',tip:'退出施工，其他农夫可继续建造',iconKey:'halt_build'})
    }
    if (actor.kind === 'wc3_ugho') {
      extra.push({key:'',id:'harvest',label:'采集',iconKey:'Ahar',tip:'采集树木或地表晶矿，魔兽规则下可带回 20 木材'})
      if (actor.cargo || actor.gasCargo) extra.push({key:'',id:'return_cargo',label:'交付资源',iconKey:'wc_action:return-cargo',tip:'将资源送往附近的基地或坟场'})
    }
    if (spec.worker) {
      const restore = actor.kind === 'wc3_ewsp'
      extra.push({key:'',id:'ability:auto_repair',label:(actor.autoRepair ? '关闭自动' : '自动') + (restore ? '复苏' : '维修'),
        iconKey:actor.autoRepair?'wc_action:reverse:' + (restore?'Aren':'Ahrp'):(restore?'Aren':'Ahrp'),tip:'空闲或采集间隙，自动修复附近受损的友方目标，消耗对应资源'})
      extra.push({key:'',id:'ability:repair_target',label:restore?'复苏':'维修',iconKey:restore?'Aren':'Ahrp',
        tip:restore ? '修复己方或友军的古树、建筑和机械' : '维修己方或友军的机械与建筑'})
    }
  }
  const hero = actor.heroView
  if (hero) {
    for (const current of hero.actions) {
      const a = current.disabled && current.id.startsWith('hero:cast:') ?
        selected.filter(e=>e.kind===actor.kind).flatMap(e=>e.heroView?.actions??[])
          .find(option=>option.id===current.id && !option.disabled) ?? current : current
      extra.push({key:'',id:'ability:' + a.id, ...wcHeroCardArt(actor,a), tip:[a.description,a.level ? '等级 ' + a.level : '',
        a.cost ? '能量 ' + a.cost : ''].filter(Boolean).join(' · '),
        cooldownSeconds: Math.ceil(a.cd) || undefined, disabledReason:a.disabled})
    }
  }
  if (!extra.length) return base
  const used = new Set([...base.map(item=>item.key),'X','Tab'])
  const deck = base.filter(a=>!['move','advance','stop','hold','rally','patrol','cancel','clear'].includes(a.id))
  const freeSlots = 15 - deck.length
  const pages = extra.length > freeSlots ? Math.ceil(extra.length / Math.max(1,freeSlots-1)) : 1
  const current = mode.startsWith('menu:hero:') ? Number(mode.slice(10)) % pages : 0
  const count = pages > 1 ? Math.max(1,freeSlots-1) : freeSlots
  const shown = extra.slice(current*count,(current+1)*count)
  if (pages > 1) shown.push({key:'',id:'menu:hero:' + ((current+1)%pages), label:'更多 ' + (current+1) + '/' + pages,
    tip:'翻页查看技能、招募及物品', iconKey:'wc_action:pages'})
  const occupied = new Set(deck.map(item=>item.slot))
  let slot = 0
  for (const item of shown) {
    while (occupied.has(slot)) slot++
    item.slot = slot++
    item.key = allocateUniqueKey('Q',used,FALLBACK_KEYS)
  }
  return [...shown,...base]
}

// Both keyboard and HUD consume the same action list.
export function controls(
  selection: Entity[],
  scenario: Scenario = 'training',
  rosterMode: RosterMode = 'custom',
  mode = '',
  allEntities: readonly Entity[] = [],
  upgrades: readonly string[] = [],
  preset?: HotkeyPreset,
  activeSubgroup?: Kind,
  cheats?: CheatSnapshot,
  campaignEnabledTech?: readonly string[],
  viewerTeam = 0,
): Control[] {
  const first = selection[0]
  if (!first) return []
  if (first.team !== viewerTeam) {
    const ugcActions = first.heroView?.actions.filter(a => a.id.startsWith('ugc:'))
    if (!ugcActions?.length) return []
    return ugcActions.slice(0, 15).map((a, idx) => ({
      key: '',
      id: 'ability:' + a.id,
      label: a.name,
      tip: a.description,
      iconKey: a.icon ?? a.id.split(':').at(-1),
      slot: idx,
      disabledReason: a.disabled,
    }))
  }
  if ((first.build ?? 1) < 1) return [cancel]

  // Legacy Faultline scenarios remain byte-for-byte unchanged
  if (scenario !== 'sc2' && !isSc2Kind(first.kind)) {
    const support = selection.some(e => e.kind === 'medic') ? [heal] : []
    if (selection.every(e => e.kind === 'medic')) {
      return [
        heal,
        {key: 'A', id: 'advance', label: '推进', tip: '向指定地点推进，沿途停下救治伤员'},
        {key: 'M', id: 'move', label: '移动', tip: '移动到指定位置'},
        {key: 'S', id: 'stop', label: '停止', tip: '停止移动，清除优先目标，恢复自动治疗'},
        {key: 'D', id: 'hold', label: '坚守', tip: '留在原地，自动治疗范围内的友军'},
        {key: 'G', id: 'patrol', label: '巡逻', tip: '在起点与目标点之间往返救治'},
      ]
    }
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
      }, ...support, ...orders]
    }
    if (first.kind === 'worker') {
      return [
        product('Q', 'relay', '增加人口上限，解锁游隼'),
        product('W', 'bay', '训练作战部队'),
        product('E', 'turret', '自动迎击来敌'),
        product('R', 'hq', '建立新基地'),
        {key: 'G', id: 'harvest', label: '采集', tip: '左键指定辉晶矿'},
        ...support,
        ...orders.slice(1),
      ]
    }
    return [...support, ...orders]
  }

  // Modern Dual-Preset SC2 Command Card (`'grid'` = 方案 A 默认 / `'standard'` = 方案 B 星际 II 标准)
  if (first.rules || preset || (rosterMode === 'custom' && selection.every(e => e.kind === 'sc2_ghost'))) {
    const base = controlsForPreset(selection, rosterMode, mode, allEntities, upgrades, preset ?? 'grid', activeSubgroup, cheats, campaignEnabledTech, viewerTeam)
    if (!first.rules) return base
    const actor = selection.find(e => e.kind === activeSubgroup) ?? first
    return crossControls(base, actor, mode, selection)
  }

  // Headless unit-test fallback when no preset was configured on Session
  const support = selection.some(e => e.kind === 'medic' || e.kind === 'sc2_camp_medic') ? [heal] : []
  if (selection.every(e => e.kind === 'medic' || e.kind === 'sc2_camp_medic')) {
    return [
      heal,
      {key: 'A', id: 'advance', label: '推进', tip: '向指定地点推进，沿途停下救治伤员'},
      {key: 'M', id: 'move', label: '移动', tip: '移动到指定位置'},
      {key: 'S', id: 'stop', label: '停止', tip: '停止移动，清除优先目标，恢复自动治疗'},
      {key: 'D', id: 'hold', label: '坚守', tip: '留在原地，自动治疗范围内的友军'},
      {key: 'G', id: 'patrol', label: '巡逻', tip: '在起点与目标点之间往返救治'},
    ]
  }

  const completedSet = new Set(upgrades)
  const hasLair = allEntities.some(
    a => a.team === viewerTeam && a.hp > 0 && (a.build ?? 1) >= 1 && (a.kind === 'sc2_lair' || a.kind === 'sc2_hive'),
  )

  if (isSc2WorkerKind(first.kind)) {
    const race = sc2RaceForKind(first.kind)
    if (mode === 'menu:basic' || mode === 'menu:advanced') {
      const list = sc2BuildList(mode === 'menu:basic' ? 'basic' : 'advanced', race, first.rules)
      const buildDesc = race === 'wc_undead' ? '侍僧召唤建筑，荒芜之地内可建造'
        : race === 'wc_nightelf' ? '小精灵进入地基后化为建筑，取消施工可返还小精灵'
        : race === 'wc_human' ? '农夫可协同施工' : race === 'wc_orc' ? '苦工进入建筑施工'
        : race === 'zerg'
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
      ...support,
      ...orders.slice(1),
    ]
  }

  if (first.kind === 'sc2_larva') {
    return sc2TrainList('sc2_larva', rosterMode).map(item => sc2TrainControl(item.key, item.kind, rosterMode))
  }
  if (first.kind === 'sc2_egg') {
    return [cancel]
  }

  if (D[first.kind].building && !first.flying && !first.uprooted) {
    const usedKeys = new Set<string>()
    const out: Control[] = []

    for (const item of sc2TrainList(first.kind, rosterMode, campaignEnabledTech, completedSet)) {
      usedKeys.add(item.key)
      out.push(sc2TrainControl(item.key, item.kind, rosterMode))
    }

    const addon = first.addonId !== undefined ? allEntities.find(a => a.id === first.addonId) : undefined
    const parent = first.parentId !== undefined ? allEntities.find(a => a.id === first.parentId) : undefined

    for (const ab of sc2UnitAbilities(
      first.kind, !!first.flying, !!first.burrowed, !!addon, first.cargoCount ?? 0, completedSet,
      {tumorSpent: first.tumorSpent, generatingCreep: first.generatingCreep, uprooted: first.uprooted, hasLair},
    )) {
      out.push(abilityControl(ab, usedKeys, selection.filter(u => u.kind === first.kind && !u.flying)))
    }

    const researchHostKind = addon?.kind === 'sc2_tech_lab' ? first.kind : parent?.kind
    const researches = (first.kind === 'sc2_tech_lab' || addon?.kind === 'sc2_tech_lab' || !SC2_TERRAN_STATS[first.kind as keyof typeof SC2_TERRAN_STATS]?.canHaveAddon)
      ? sc2ResearchList(addon?.kind === 'sc2_tech_lab' ? 'sc2_tech_lab' : first.kind, researchHostKind, completedSet, rosterMode)
      : []
    for (const up of researches) {
      let rk = up.key
      if (usedKeys.has(rk)) {
        for (const alt of ['Z', 'C', 'G', 'T', 'Y', 'U']) {
          if (!usedKeys.has(alt)) { rk = alt; break }
        }
      }
      usedKeys.add(rk)
      out.push(researchControl(rk, up))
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

  if (D[first.kind].building && first.flying) {
    const usedKeys = new Set<string>(['M', 'S'])
    return [
      abilityControl(
        {id: 'land_building', name: '建筑降落', icon: 'land', key: 'L', targeting: 'point'},
        usedKeys, [first],
      ),
      {key: 'M', id: 'move', label: '飞行移动', tip: '飞往指定空域或空闲挂件旁'},
      {key: 'S', id: 'stop', label: '悬停', tip: '在当前位置悬停'},
    ]
  }

  const usedKeys = new Set<string>(['A', 'M', 'S', 'D', 'G', ...support.map(a => a.key)])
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

  abilityButtons.push(...support)
  const abilities = new Map<Sc2AbilitySpec, Entity[]>()
  for (const unit of selection) {
    for (const ab of sc2UnitAbilities(
      unit.kind, !!unit.flying, !!unit.burrowed, false, unit.cargoCount ?? 0, completedSet,
      {tumorSpent: unit.tumorSpent, generatingCreep: unit.generatingCreep, uprooted: unit.uprooted, hasLair, rosterMode, ghost: unit.ghost},
    )) {
      const casters = abilities.get(ab)
      if (casters) casters.push(unit)
      else abilities.set(ab, [unit])
    }
  }
  for (const [ab, casters] of abilities) abilityButtons.push(abilityControl(ab, usedKeys, casters))

  if (selection.some(e => e.order === 'morph')) {
    return [...abilityButtons, cancel]
  }
  return [...abilityButtons, ...sc2CombatOrders]
}
