const PLAN = [
  {
    kind: 'mine',
    label: '部署采掘站',
    title: '开采岩矿',
    description: '在岩矿区建设采掘站。工人开采岩矿，货车会自动把矿料运走。',
    preferred: frame => frame.terrain.rock,
  },
  {
    kind: 'factory',
    label: '部署加工厂',
    title: '把岩矿加工成建材',
    description: '在矿区附近建设加工厂。岩矿会由货车运入，自产建材再送往货场。',
    preferred: () => ({x: 330, y: 320}),
  },
  {
    kind: 'habitat',
    label: '扩建居住舱',
    title: '准备更多居住名额',
    description: '一座居住舱增加8个床位，为下一班接驳船预留人口增长空间。',
    preferred: () => ({x: 300, y: 500}),
  },
  {
    kind: 'water',
    label: '部署取水站',
    title: '建立净水供应',
    description: '在水源区部署净化取水站，为环境保障设施准备持续的净水供应。货车会自动配送。',
    preferred: frame => frame.terrain.water,
  },
  {
    kind: 'circulation',
    label: '扩建环控站',
    title: '开放新增入住名额',
    description: '建设环境保障站。接收净水后，环控额外开放8个服务名额，与居住舱配合扩大人口。',
    preferred: () => ({x: 350, y: 650}),
  },
]

// Suggested positions are convenience targets only. Every candidate goes
// through the game's placement validator before being recommended.
const SEARCH_OFFSETS = []
for (let dx = -224; dx <= 224; dx += 16) {
  for (let dy = -224; dy <= 224; dy += 16) {
    SEARCH_OFFSETS.push({x: dx, y: dy})
  }
}
SEARCH_OFFSETS.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))

function recommend(frame, item, defs, previewPlacement) {
  if (frame.stock.material < defs[item.kind].cost) return null
  const target = item.preferred(frame)
  if (!target) return null
  for (const offset of SEARCH_OFFSETS) {
    const x = Math.round(target.x + offset.x), y = Math.round(target.y + offset.y)
    if (previewPlacement(frame, item.kind, x, y).ok) return {x, y}
  }
  // A larger settlement may occupy every nearby plot. Find an alternative
  // in the existing A0 bounds instead of pointing at a blocked location.
  if (item.kind !== 'mine' && item.kind !== 'water') {
    for (let y = 64; y <= 704; y += 32) {
      for (let x = 64; x <= 960; x += 32) {
        if (previewPlacement(frame, item.kind, x, y).ok) return {x, y}
      }
    }
  }
  return null
}

function observedMilestones(frame) {
  const actual = frame?.milestones ?? {}
  const buildings = frame?.buildings ?? []
  const factory = buildings.find(b => b.kind === 'factory')
  const station = buildings.find(b => b.kind === 'circulation')
  // Current inputs and resident state are conservative fallbacks for old
  // snapshots. No starting cash or support shipment counts as own production.
  const ore = actual.rockFedToFactory ?? factory?.input ?? 0
  const produced = actual.materialProduced ?? factory?.output ?? 0
  const material = actual.materialDelivered ?? 0
  const water = actual.waterDelivered ?? station?.input ?? 0
  const arrived = actual.immigrantsArrived ?? Math.max(0, (frame?.population ?? 12) - 12)
  const settled = actual.immigrantsSettled ?? Math.max(0, arrived - (frame?.jobs?.arriving ?? 0))
  return [
    {label: '岩矿运抵加工厂', done: ore > 0, detail: `${ore} 单位实际入料`},
    {label: '自产建材运抵货场', done: material > 0, detail: `加工 ${produced} · 入库 ${material}`},
    {label: '净水运抵环控站', done: water > 0, detail: `${water} 单位实际送达`},
    {label: '新居民已经入住', done: settled > 0, detail: `接驳 ${arrived} 人 · 入住 ${settled} 人`},
  ]
}

function waitDescription(frame, milestones) {
  const unfinished = frame.buildings.find(b => b.state === 'construction')
  if (unfinished) return '设施正在施工，建成后产业会自动运转。点击建筑可以查看工作进度。'
  const missingSupply = !milestones[0].done ? ['mine', 'factory'] :
    !milestones[1].done ? ['factory'] :
    !milestones[2].done ? ['water', 'circulation'] : []
  const blocked = frame.buildings.find(b => missingSupply.includes(b.kind) &&
    b.state === 'waiting' && (!b.enabled || b.workers === 0 || b.power < b.powerNeed))
  if (blocked) {
    const name = PLAN.find(item => item.kind === blocked.kind).label.replace('部署', '').replace('扩建', '')
    return !blocked.enabled ?
      `${name}已暂停，点击该建筑并恢复运行，继续观察货车配送。` :
      `${name}正在等待工人或电力。查看上方人员和电力余量，需要时暂歇其他产业。`
  }
  if (!milestones[0].done) {
    return '观察矿站的采掘、货车装载及卸货。第一批岩矿运抵加工厂后就能制造建材。'
  }
  if (!milestones[1].done) {
    return '岩矿已运抵加工厂。观察建材加工与货车回运，自产建材入库时库存会增加。'
  }
  if (!milestones[2].done) {
    return '等待货车从取水站或仓库将净水送往环控站，保障新增居住名额。'
  }
  if (!milestones[3].done) {
    if (frame.jobs.arriving) return '接驳船已经带来新居民。观察他们从接驳坪步行入住，再分配到新的工作岗位。'
    if (!frame.nextPassengers) {
      if (frame.arrivalPriority === 'materials' && frame.cargoBudget > 0) {
        return '当前接驳为物资优先。可切换到居民优先，让下一班接驳船带来新居民。'
      }
      return '下一班暂无计划入住名额。检查居住床位、环控状况和接驳优先级，或继续扩建居住舱及环控站。'
    }
    return '生产和环控链路已连通。等待下一班接驳船实际抵达，也可以继续扩建产业或居住区。'
  }
  return '岩矿、自产建材、净水和移民都已真实进入殖民地循环。可以继续扩建居住舱与环控，或者增加矿场和加工厂提升产能。'
}

/** Read-only onboarding for the five A0 facility types and the first economic cycle. */
export function frontierGuide(frame, defs, previewPlacement) {
  const steps = PLAN.map(({kind, label}) => ({
    kind, label, done: Boolean(frame?.buildings?.some(b => b.kind === kind)),
  }))
  const milestones = observedMilestones(frame)
  const total = PLAN.length + 1
  if (!frame) return {
    index: 1, total, title: '等待殖民地准备',
    description: '殖民地准备完成后，可以开始部署生产设施。',
    kind: null, point: null, steps, milestones,
  }

  const next = steps.findIndex(s => !s.done)
  if (next < 0) return {
    index: total, total,
    title: milestones.every(m => m.done) ? '第一轮经营循环已完成' : '观察第一轮经营循环',
    description: waitDescription(frame, milestones),
    kind: null, point: null, steps, milestones,
  }

  const item = PLAN[next], point = recommend(frame, item, defs, previewPlacement)
  let description = item.description
  if (!point) {
    description += frame.stock.material < defs[item.kind].cost
      ? ` 当前建材不足，需要${defs[item.kind].cost}，现有${frame.stock.material}。等待产线入库或接驳补给。`
      : ' 推荐地块暂不可用，请手动选择空地或等待车辆驶离。'
  }
  return {
    index: next + 1, total, title: item.title, description,
    kind: item.kind, point, steps, milestones,
  }
}
