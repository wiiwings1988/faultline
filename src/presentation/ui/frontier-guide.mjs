// Read-only onboarding & tactical guide for the full Frontier Defense loop
// (economy -> energy/metal -> military/fortification -> squad exploration -> wave).

const PLAN = [
  {
    kind: 'mine',
    label: '岩矿采掘站',
    title: '启动基础岩矿采掘',
    description: '在西侧岩矿区建设采掘站。货车会自动将岩矿运至加工厂。',
    preferred: frame => frame.terrain.rock,
  },
  {
    kind: 'factory',
    label: '建材加工厂',
    title: '自产结构建材',
    description: '在岩矿区与中枢之间部署建材加工厂，形成持续自产建材闭环。',
    preferred: () => ({x: 730, y: 1040}),
  },
  {
    kind: 'armory',
    label: '军工坊',
    title: '建立军备制造线',
    description: '部署军工坊持续制造步兵装具与重型部件，支撑守备募兵与火力平台。',
    preferred: () => ({x: 1180, y: 980}),
  },
  {
    kind: 'barracks',
    label: '整备兵营',
    title: '自动招募防线守军',
    description: '建设兵营将闲置居民与步兵装具自动编为东北防线与北峡守军。',
    preferred: () => ({x: 1180, y: 840}),
  },
  {
    kind: 'turret',
    label: '东北火力平台',
    title: '部署前线火力平台',
    description: '在东北峡谷口部署火力平台，配装甲墙与闸门封锁主攻通道。',
    preferred: () => ({x: 1410, y: 760}),
  },
  {
    kind: 'habitat',
    label: '扩建居住舱',
    title: '扩张人口与环控',
    description: '扩建居住舱并视需补取水站/环控站/风电，承接接驳新居民与重工业。',
    preferred: () => ({x: 780, y: 1240}),
  },
]

const SEARCH_OFFSETS = []
for (let dx = -240; dx <= 240; dx += 24) {
  for (let dy = -240; dy <= 240; dy += 24) {
    SEARCH_OFFSETS.push({x: dx, y: dy})
  }
}
SEARCH_OFFSETS.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))

function canAfford(frame, def) {
  return (frame.stock.material ?? 0) >= (def.cost ?? 0) &&
    (frame.stock.alloy ?? 0) >= (def.alloyCost ?? 0) &&
    (frame.stock.heavy ?? 0) >= (def.heavyCost ?? 0)
}

function recommend(frame, item, defs, previewPlacement) {
  const def = defs[item.kind]
  if (!def || !canAfford(frame, def)) return null
  const target = item.preferred(frame)
  if (!target) return null
  for (const offset of SEARCH_OFFSETS) {
    const x = Math.round(target.x + offset.x)
    const y = Math.round(target.y + offset.y)
    if (previewPlacement(frame, item.kind, x, y).ok) return {x, y}
  }
  return null
}

export function frontierGuide(frame, defs, previewPlacement) {
  const steps = PLAN.map(({kind, label}) => ({
    kind,
    label,
    done: Boolean(frame?.buildings?.some(b => b.kind === kind && b.state !== 'ruined')),
  }))
  const actual = frame?.milestones ?? {}
  const milestones = [
    {label: '自产建材入库', done: (actual.materialDelivered ?? 0) > 0, detail: `已入库 ${actual.materialDelivered ?? 0}`},
    {label: '军工产出装具', done: (actual.gearProduced ?? 0) > 0, detail: `已制造 ${actual.gearProduced ?? 0}`},
    {label: '完成外围探索点', done: (actual.poisResolved ?? 0) > 0, detail: `${actual.poisResolved ?? 0} / 3`},
    {label: '击退虫潮波次', done: (actual.wavesCleared ?? 0) > 0, detail: `已击退 ${actual.wavesCleared ?? 0} 波`},
  ]
  const total = PLAN.length + 1
  if (!frame) {
    return {
      index: 1, total, title: '等待殖民地初始化',
      description: '殖民地就绪后即可开始建造、探索与布防。',
      kind: null, point: null, steps, milestones,
    }
  }
  const next = steps.findIndex(s => !s.done)
  if (next < 0) {
    const explored = (actual.poisResolved ?? 0) > 0
    const cleared = (actual.wavesCleared ?? 0) > 0
    return {
      index: total,
      total,
      title: cleared ? '防线闭环已跑通' : explored ? '准备迎接虫潮来袭' : '派出英雄小队外出探索',
      description: cleared
        ? '可批量抢修防线、扩建金属冶炼/风电储能与医务社区，推进下一章或无尽波次。'
        : explored
          ? '已在东北防线筑墙部署守军后，点击上方「启动防线预警」主动迎战第 1 波虫潮！'
          : '按 F1 选中英雄小队，右键北峡「废弃工程站」或东北「高地侦察站」清剿并回收关键加成。',
      kind: null,
      point: null,
      steps,
      milestones,
    }
  }
  const item = PLAN[next]
  const point = recommend(frame, item, defs, previewPlacement)
  let description = item.description
  if (!point) {
    const d = defs[item.kind]
    if (!canAfford(frame, d)) {
      description += ` 当前物料不足（需 ${d.cost}建材${d.alloyCost ? `+${d.alloyCost}合金` : ''}${d.heavyCost ? `+${d.heavyCost}重件` : ''}）。`
    } else {
      description += ' 推荐地块暂不可用，可点击「手动放置」自行选址。'
    }
  }
  return {index: next + 1, total, title: item.title, description, kind: item.kind, point, steps, milestones}
}
