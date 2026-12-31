import {heroDetails, wcPortrait} from './warcraft.ts'
import {isWc3Kind,WC3_UNIT_SPECS} from '../../units/wc3-catalog.ts'
import {skinForRoster} from '../roster.ts'
import {D, HZ, MEDIC, isBlighted, blightRadius, REAPER_AIR_RANGE, isGasExtractorKind, military, type Entity, type Kind, type RosterMode, type SkinMode} from '../../domain/shared.ts'
import {ANVIL} from '../../units/anvil.ts'
import {GHOST} from '../../units/ghost.ts'
import {MISSILE_PODS} from '../../units/missile-pods.ts'
import {sc2DataUnitForKind} from '../../units/sc2-gamedata.generated.ts'
import {SC2_SCALE, SC2_TERRAN_STATS, SC2_UPGRADES, isSc2Kind, isSc2ProtossKind, isSc2WorkerKind, isSc2ZergKind} from '../../units/sc2-terran.ts'
import type {HudView} from '../../application/contracts.ts'
import firebatReel from '../../../assets/units/firebat/07/portrait.webp'
import {MarinePortrait} from './marine-portrait.ts'
import {glyph} from './glyphs.ts'
import {icon, resolveIconUrl, resolveWireframeUrl, statusWireframe, unitName} from './icons.ts'
import {anvilPortrait} from './anvil-icon.ts'
import {podPortrait, type PodPose} from './pod-portrait.ts'
import {wire} from './scanner.mjs'
import {healthColor} from '../health.ts'
import {heatBar, heatPercent, isRedHot} from '../firebat-heat.ts'

const descriptions: Record<string, string> = {
  hq: '生产采掘车，接收辉晶', bay: '生产作战单位', turret: '自动拦截进入射程的敌军',
  relay: '增加人口上限，解锁游隼战车', ore: '选中采掘车后右键采集',
  worker: '采集辉晶或建造设施', ranger: '后排远程支援', striker: '前排近战拦截',
  firebat: '普攻移动即停，平推可移动',
  marine: '已装备战斗护盾，机枪远程射击',
}
const orders: Record<string, string> = {
  harvest: '采集', return_cargo: '送回资源', build: '施工', hold: '坚守', advance: '推进', attack: '交战', move: '移动',
  patrol: '巡逻', repair: '维修', load: '装载', morph: '变形/升级', research: '研发',
}
const bands = {
  idle: [0, 24], basic: [24, 8], push: [32, 12], vent: [44, 24],
} as const
const percent = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 100) + '%'
const podTitle = `${MISSILE_PODS.name} 04A · 原生二代`
const podTip = `${MISSILE_PODS.weapon} · 对地 ${MISSILE_PODS.range} 格。每轮左右各一枚，间隔 ${MISSILE_PODS.interval} 秒。每枚基础伤害 ${MISSILE_PODS.damage}，对重甲 +${MISSILE_PODS.armoredBonus}。展开用时 ${MISSILE_PODS.open} 秒，完全展开后脱离目标可保持 ${MISSILE_PODS.hold} 秒。`
const podDetails = podTip + MISSILE_PODS.erosionTip

// Coverage arrives as whole thousandths. Keep the tenths digit so 399
// never reads as 40%. Only the simulation can confirm a live armour loss.
function erosionReading(units: readonly Entity[]) {
  let affected = 0, broken = 0, peak = 0
  for (const u of units) {
    if (!u.mirrorCoverage) continue
    affected++
    if (u.mirrorBroken) broken++
    peak = Math.max(peak, u.mirrorCoverage)
  }
  if (!affected) return
  const level = `${peak / 10}%`
  if (units.length > 1) {
    return {
      broken,
      label: `侵蚀 ${affected} · 破甲 ${broken}`,
      tip: `镜面侵蚀 ${affected}/${units.length}，最高 ${level}。${broken ? `其中 ${broken} 个目标护甲降低 1 点。` : '尚无目标因侵蚀破甲。'}`,
    }
  }
  const u = units[0]
  const threshold = MISSILE_PODS.erosion.threshold
  const effect = broken ? '破甲生效，护甲降低 1 点。'
    : peak >= threshold ? '已有更强的减甲效果，侵蚀不额外减甲。'
    : `达到 ${threshold / 10}% 时降低 1 点护甲，不叠加。`
  const armor = u.armor === undefined ? '' : `当前护甲 ${u.armor}。`
  return {
    broken,
    label: broken ? `侵蚀 ${level} · 护甲−1` : `侵蚀 ${level}`,
    tip: `镜面侵蚀 ${level}。${effect}${armor}${u.maxShields ? '护盾护甲不变。' : ''}`,
  }
}

// This marker sits above the life / shields / heat bars on every skin.
// Update it independently of HP so receding pools clear during repairs.
function markErosion(button: HTMLButtonElement, units: readonly Entity[]): string {
  const reading = erosionReading(units)
  const state = reading ? (reading.broken ? 'broken' : 'wet') : undefined
  if (button.dataset.erosion !== state) {
    if (state) button.dataset.erosion = state
    else delete button.dataset.erosion
  }
  return reading?.tip ?? ''
}

// The target ID is omitted if visibility is lost. The view never acquires a
// target or advances its own timers while the match is paused.
function podStatus(e: Entity): string {
  const open = e.podOpen ?? 0
  if (e.podTargetId != null) return open >= 1 ? '引导中' : '展开中'
  if (open >= 1) return '保持展开'
  return open > 0 ? '回收中' : '收拢'
}

function podPose(e?: Entity): PodPose | undefined {
  if (e?.podOpen == null) return
  if (e.podOpen < .5) return 'folded'
  return e.podOpen >= 1 && e.podTargetId != null ? 'aim' : 'ready'
}

const status = (e: Entity, frame?: HudView['frame']) => {
  const selfTeam = frame?.viewerTeam ?? 0
  if (e.team !== selfTeam) {
    if (e.team === 2) return '中立'
    const seat = frame?.players?.find(p => p.team === e.team)
    const isAlly = Boolean(frame?.allyTeams?.includes(e.team))
    if (seat) return `${isAlly ? '友军' : '敌方'} · ${seat.name}`
    return isAlly ? '友军' : '敌方'
  }
  if ((e.build ?? 1) < 1) {
    if (e.started === false) return '待建'
    if (e.halted) return '暂停'
    return isSc2ProtossKind(e.kind) ? '折跃' : isSc2ZergKind(e.kind) ? '变异' : '施工'
  }
  if (e.boundSlot !== undefined && e.kind === 'wc3_uaco') return '驻矿'
  if (e.boundSlot !== undefined && e.kind === 'wc3_ewsp') {
    const target = frame?.entities.find(a=>a.id === e.target)
    return target?.kind === 'wc3_egol' ? '驻矿' : target?.resource?.appearance === 'tree' ? '附着树木' : '附着晶矿'
  }
  if (e.powered === false) return '断电'
  if (e.militiaSeconds) return '民兵 ' + e.militiaSeconds + ' 秒'
  if (e.factionJob) return e.factionJob
  if (e.order === 'morph') return '改造'
  if (e.research) return '研发'
  if (e.kind === 'sc2_reaper' && e.flying) {
    if (e.aimAir) return '浮游炮对空'
    if (e.firing) return '双枪俯射'
    return e.moving ? '飞行' : '悬停'
  }
  if (e.queue?.length) return '生产'
  if (e.ghost) {
    if (e.ghost.phase === 'pack') return '收架中'
    if (e.ghost.phase === 'deploy') return '部署中'
    if (e.ghost.focus > 0) return '瞄准中'
    return e.cloaked ? '隐蔽警戒' : '卧姿警戒'
  }
  if (e.cloaked) return '隐形'
  if (e.burrowed) return '潜地'
  if (e.podOpen != null) return podStatus(e)
  if (e.stimmed) return '兴奋剂'
  if (e.anvilSwing) return e.anvilSwing.phase === 'windup' ? '蓄力' : '收拳'
  if (e.firebat?.mode === 'vent') return '散热'
  if (e.firebat?.mode === 'push') return '平推'
  if (e.firebat?.mode === 'basic') return '连喷'
  if (e.kind === 'medic') {
    if (e.healingTarget !== undefined) return '治疗中'
    if (e.medicTarget !== undefined) return e.moving ? '接近目标' : (e.energy ?? 0) < 1 ? '等待回能' : '优先治疗'
  }
  return orders[e.order ?? ''] ?? '就绪'
}

function medicAssignment(e: Entity, frame: HudView['frame']): string {
  const id = e.healingTarget ?? e.medicTarget
  const target = id !== undefined && frame.entities.find(u => u.id === id && u.team === e.team)
  if (target) {
    const label = e.healingTarget !== undefined ? '治疗' : '优先'
    return `${label} · ${target.anvil ? ANVIL.name : unitName(target.kind, target.rosterMode ?? frame.rosterMode)}　${Math.ceil(target.hp)}/${target.maxHp ?? D[target.kind].hp}`
  }
  return `自动治疗 · 范围 ${MEDIC.range} · 每秒 ${MEDIC.healingPerSecond}`
}

/** The status panel and the radio must follow the same active subgroup. */
export function selectedHudEntity({selection, activeSubgroup, scenario}: HudView): Entity | undefined {
  return (activeSubgroup ? selection.find(s => s.kind === activeSubgroup) : undefined)
    ?? (scenario === 'sc2' ? undefined : selection.find(s => s.kind === 'firebat' || s.kind === 'sc2_firebat'))
    ?? selection[0]
}

export function selectedName(e: Entity, roster?: RosterMode): string {
  if (e.customName) return e.customName
  return e.anvil ? ANVIL.name : unitName(e.kind, e.rosterMode ?? roster)
}

const wireImage = '<img class="tile-art sc2-wireframe" alt="">'

/** Keep each card mounted when its equipment, skin or health changes. */
class SelectionWireframe {
  private readonly image: HTMLImageElement
  private url?: string
  private color = ''

  constructor(private readonly host: HTMLElement) {
    this.image = host.querySelector('img.sc2-wireframe')!
  }

  render(e: Entity, skin: SkinMode, roster: RosterMode, health: number): void {
    // Both kits share the Marauder kind. Keep the full unit visible throughout
    // deployment; the status and armour readouts report the live equipment state.
    const id = e.podOpen != null ? 'missile-pods' : e.anvil ? 'anvil' : e.kind
    const url = statusWireframe(id, skin, e.wireframeKey, roster, e) ?? resolveIconUrl(id, skin, roster)
    if (this.url !== url) {
      this.url = url
      if (url) this.image.src = url
      else this.image.removeAttribute('src')
    }
    const color = healthColor(health)
    if (this.color === color) return
    this.color = color
    this.host.style.setProperty('--life', color)
    this.host.style.setProperty('--wire-hue', health <= 1/3 ? '-42deg' : health <= 2/3 ? '9deg' : '68deg')
  }
}

/** The original training console still hosts the Marine and Firebat reels. */
class TrainingPortrait {
  private readonly firebatImg = new Image()
  private readonly marine: MarinePortrait
  private screen: HTMLElement
  private canvas: HTMLCanvasElement
  private mode = ''
  private born = 0
  private index = -1
  private identity = ''

  constructor(screen: HTMLElement) {
    this.screen = screen
    this.canvas = screen.querySelector('canvas')!
    this.marine = new MarinePortrait(this.canvas.getContext('2d')!)
    this.firebatImg.onload = () => this.paint()
    this.firebatImg.src = firebatReel
  }
  private paint(): void {
    const n = this.index
    if (!this.mode || n < 0 || !this.firebatImg.complete || !this.firebatImg.naturalWidth) return
    const ctx = this.canvas.getContext('2d')!
    ctx.clearRect(0, 0, 128, 128)
    ctx.drawImage(this.firebatImg, n % 16 * 128, Math.floor(n / 16) * 128, 128, 128, 0, 0, 128, 128)
  }
  render(e: Entity | undefined, frame: HudView['frame'], skinMode: SkinMode): void {
    const {tick} = frame
    const comms = this.marine.render(e, frame, skinMode === 'custom')
    const useCustomFirebatAtlas = !comms && (e?.kind === 'firebat' || e?.kind === 'sc2_firebat') && skinMode === 'custom'
    const pose = podPose(e)
    let wfUrl: string | undefined
    if (!comms && e) {
      if (pose) wfUrl = podPortrait(e.team, pose)
      else if (e.anvil) wfUrl = anvilPortrait(e.team, e.mirrorArmor)
      else wfUrl = resolveWireframeUrl(e.kind, skinMode, e.wireframeKey, frame.rosterMode, e)
    }
    const identity = comms && !e
      ? `signal-loss:${skinMode}`
      : [e?.id, e?.kind, e?.team, skinMode, frame.rosterMode, comms ? 'comms' : e?.wireframeKey, pose, e?.anvil && e.mirrorArmor, e?.anvil].join(':')
    if (identity !== this.identity) {
      this.identity = identity
      this.screen.dataset.team = String(e?.team ?? 0)
      this.canvas.hidden = !comms && !useCustomFirebatAtlas && e?.kind !== 'striker'
      const slot = this.screen.querySelector('i')!
      if (this.canvas.hidden) {
        if (wfUrl) {
          slot.innerHTML = `<img class="tile-art sc2-wireframe" alt="" src="${wfUrl}">`
        } else {
          slot.innerHTML = (e?.team === (frame.viewerTeam ?? 0) && icon(e.kind, skinMode, frame.rosterMode)) || glyph(e?.kind ?? 'logo')
        }
      } else {
        slot.innerHTML = ''
      }
      this.index = -1
      this.mode = ''
    }
    if (this.canvas.hidden) {
      if (e && wfUrl) {
        const wfImg = this.screen.querySelector<HTMLElement>('.sc2-wireframe')
        if (wfImg) {
          const full = e.maxHp ?? D[e.kind].hp
          wfImg.style.filter = `drop-shadow(0 0 4px ${healthColor(e.hp / Math.max(1, full))})`
        }
      }
      return
    }
    if (comms) return
    if (e?.kind === 'striker') {
      if (this.index !== tick) {
        wire(this.canvas.getContext('2d'), 0, 0, 128, 128, e.hp / D[e.kind].hp, tick / HZ)
        this.index = tick
      }
      return
    }
    const mode = e?.firebat?.mode ?? (e?.firing ? 'basic' : 'idle')
    if (mode !== this.mode || this.born > tick) {
      this.mode = mode
      this.born = tick
    }
    const [start, count] = bands[mode]
    const step = Math.floor((tick - this.born) * 12 / HZ)
    const firebatPose = mode === 'basic' ? [0, 1, 2, 1][step % 4] : mode === 'vent' ? Math.min(count - 1, step) : step % count
    const selfTeam = frame.viewerTeam ?? 0
    const isFoe = e ? (e.team !== 2 && e.team !== selfTeam && !frame.allyTeams?.includes(e.team)) : false
    const index = (isFoe ? 68 : 0) + start + firebatPose
    if (this.index === index) return
    this.index = index
    this.paint()
  }
}

function unitDescription(e: Entity): string {
  if (e.podOpen != null) {
    return [`对地 ${MISSILE_PODS.range} 格`, '生物重甲', `护甲 ${e.armor ?? SC2_TERRAN_STATS.sc2_marauder.armor}`, e.stimmed && '兴奋剂'].filter(Boolean).join(' · ')
  }
  if (e.kind === 'sc2_reaper' && e.flying) return '飞羽系统 · 轻甲 · 生物 · 护甲 ' + (e.armor ?? 0)
  if (e.anvil && e.mirrorArmor) return '镜面装甲 · 重甲 · 生物 · 护甲 ' + (e.armor ?? 0)
  if (e.anvil) return '近战对地 · 重甲 · 生物 · 护甲 ' + (e.armor ?? 0)
  if (descriptions[e.kind]) return descriptions[e.kind]
  if (e.resource?.appearance === 'tree') {
    const label = e.resource.treeStyle === 'xeno' ? '异星林木' : '自然林木'
    return e.armor !== undefined ? `${label}　护甲 ${e.armor}` : label
  }
  if (!isSc2Kind(e.kind)) return ''
  const spec = SC2_TERRAN_STATS[e.kind]
  const tags: string[] = []
  if (isWc3Kind(e.kind)) {
    const unit=WC3_UNIT_SPECS[e.kind]
    tags.push(unit.hero ? '英雄' : unit.ancient ? '古树' : unit.building ? '建筑' : unit.worker ? '工人' : e.flying ? '空中单位' : '地面单位')
    if (unit.undead) tags.push('亡灵')
    if (unit.detector) tags.push('侦测')
  } else if (spec.attributes.length) tags.push(spec.attributes.join(' · '))
  if (e.maxShields) tags.push(`护盾 ${e.shields ?? 0}/${e.maxShields}`)
  if (e.armor !== undefined && (!isWc3Kind(e.kind) || !D[e.kind].damage)) tags.push('护甲 ' + e.armor)
  if (e.maxEnergy) tags.push((e.kind.startsWith('wc3_') ? '法力 ' : '能量 ') + (e.energy ?? 0) + '/' + e.maxEnergy)
  if (e.cargoCap) tags.push(`载员 ${e.cargoCount ?? 0}/${e.cargoCap}`)
  return tags.join('　')
}

function readout(e: Entity): string {
  const d = D[e.kind]
  if (e.kind === 'wc3_etrp') {
    const weapon = SC2_TERRAN_STATS[e.kind].weapons[e.uprooted ? 0 : 1]
    return (e.uprooted ? '近战对地' : '远程对空、对地') + '　射程 ' + weapon.range
  }
  if (e.podOpen != null) return `导弹 ${MISSILE_PODS.damage} × 2　重甲 +${MISSILE_PODS.armoredBonus}/枚`
  if (e.anvil) return `${ANVIL.weapon}　基础 ${ANVIL.damage}　对重甲 +${ANVIL.armoredBonus}`
  if (e.kind === 'sc2_reaper' && e.flying) {
    return '对地 ' + d.range / SC2_SCALE + ' 格　对空 ' + REAPER_AIR_RANGE / SC2_SCALE + ' 格'
  }
  if (e.kind === 'medic') return `能量 ${Math.floor(e.energy ?? 0)} / ${e.maxEnergy ?? MEDIC.energyMax}`
  if (e.firebat) {
    const timer = e.firebat.mode === 'vent' ? ' · ' + e.firebat.timer.toFixed(1) + 's' : ''
    if (heatBar(e.firebat) === 1) return '满热 100%' + timer
    const label = isRedHot(e.firebat.heat) ? '红温 ' : '热量 '
    return label + heatPercent(e.firebat.heat) + '%' + timer
  }
  if (e.boundSlot !== undefined && (e.kind === 'wc3_ewsp' || e.kind === 'wc3_uaco')) return '持续采集 · 直接入账'
  if (e.kind === 'wc3_ugho' && (e.cargo || e.gasCargo)) {
    return e.gasCargo ? (e.rules === 'warcraft' ? '携木 ' : '载气 ') + e.gasCargo
      : (e.rules === 'warcraft' ? '携金 ' : '载矿 ') + e.cargo
  }
  if (e.kind === 'worker' || isSc2WorkerKind(e.kind) || e.kind === 'sc2_mule') {
    if (e.gasCargo) return (e.rules === 'warcraft' ? '携木 ' : '载气 ') + e.gasCargo
    return (e.rules === 'warcraft' ? '携金 ' : '载矿 ') + (e.cargo ?? 0)
  }
  if (e.resource || (e.rules && isGasExtractorKind(e.kind))) {
    if (e.resource?.role === 'none') return '地形林木 · 遮挡地面视野'
    const deposit = e.resource?.shape === 'deposit' || isGasExtractorKind(e.kind)
    const currency = e.rules === 'warcraft' ? (deposit ? '黄金' : '木材') : (deposit ? '瓦斯' : '晶矿')
    return '剩余' + currency + ' ' + (deposit ? e.reserve : e.hp)
  }
  if (e.kind === 'sc2_mineral' || e.kind === 'ore') return '剩余晶矿 ' + e.hp
  if (e.kind === 'sc2_geyser') return `高能瓦斯泉 · 剩余瓦斯 ${e.reserve ?? 2250}`
  if (isGasExtractorKind(e.kind)) return `剩余高能瓦斯 ${e.reserve ?? 2250}`
  if (d.damage) return '伤害 ' + d.damage + '　射程 ' + d.range + (e.armor !== undefined ? '　护甲 ' + e.armor : '')
  if (e.maxEnergy) return (isWc3Kind(e.kind) ? '法力 ' : '能量 ') + (e.energy ?? 0) + ' / ' + e.maxEnergy
  if (d.cap) return (e.rules === 'warcraft' ? '食物上限 +' : '补给上限 +') + d.cap
  if (e.cargoCap) return `驻军/载员 ${e.cargoCount ?? 0} / ${e.cargoCap}`
  if (d.building) {
    if (e.kind.startsWith('wc3_')) return '阵营建筑'
    return isSc2ProtossKind(e.kind) ? '星际 II 星灵设施' : isSc2ZergKind(e.kind) ? '星际 II 异虫建筑' : '星际 II 人族设施'
  }
  return '战术待命'
}

function detail(e: Entity, skinMode: SkinMode, frame: HudView['frame'], actions: HudView['actions']): string {
  if ((e.kind === 'wc3_egol' || e.kind === 'wc3_ugol') && (e.build ?? 1) >= 1 && e.workers !== undefined) {
    const resource = e.rules === 'warcraft' ? '黄金' : '瓦斯'
    return '<strong>' + (e.kind==='wc3_egol'?'小精灵 ':'侍僧 ') + e.workers + ' / ' + e.workersMax + '</strong><small>剩余' + resource + ' ' + e.reserve + '</small>'
  }
  if (e.boundSlot !== undefined && (e.kind === 'wc3_ewsp' || e.kind === 'wc3_uaco')) {
    return '<strong>' + status(e,frame) + '</strong><small>持续采集 · 收益直接入账</small>'
  }
  const pct = e.build ?? 1
  const queue = e.queue ?? []
  const selfTeam = frame.viewerTeam ?? 0
  if (e.ghost && e.team === selfTeam) {
    const {phase,progress,focus,shots} = e.ghost
    const range = `${GHOST.minRange / SC2_SCALE}–${GHOST.range / SC2_SCALE} 格`
    const warning = shots >= 3 ? '敌方已获范围提示' : `本阵位已开 ${shots} 枪`
    if (phase === 'prone' && !focus) {
      return `<strong>狙击 ${GHOST.damage}　${range}</strong><small>${warning}</small>`
    }
    const value = percent(phase === 'prone' ? focus : progress)
    return `<strong>${status(e, frame)}　${value}</strong><div class="meter energy"><i style="width:${value}"></i></div><small>${warning}</small>`
  }
  if (e.ghostKit && e.team === selfTeam) {
    const deploy = actions.find(a => a.id === 'ability:ghost_deploy')
    return `<strong>站姿　能量 ${e.energy ?? 0}/${e.maxEnergy}</strong><small>${deploy ? deploy.key + ' 定向部署' : '切换到幽灵子组'} · 站姿可用 EMP</small>`
  }
  const roster = e.rosterMode ?? frame.rosterMode
  const rackCard = (picHtml: string, heading: string, pctText: string, barsHtml: string, subHtml = '', slotTag = '') =>
    '<div class="queue-rack">' +
      '<div class="queue-active">' + picHtml + (slotTag ? '<b>' + slotTag + '</b>' : '') + '</div>' +
      '<div class="queue-main">' +
        '<div class="queue-head"><strong>' + heading + '</strong><em>' + pctText + '</em></div>' +
        barsHtml + subHtml +
      '</div>' +
    '</div>'
  if (pct < 1) {
    const heading = e.started === false
      ? '等待工人就位'
      : e.halted
        ? '施工已暂停'
        : (isSc2ProtossKind(e.kind) ? '正在折跃 · ' : isSc2ZergKind(e.kind) ? '正在变异 · ' : '正在施工 · ') + selectedName(e, roster)
    const sub = e.halted
      ? '<small>' + (e.kind.startsWith('wc3_') ? '派工人右键继续施工' : '派 SCV 右键继续施工') + '</small>'
      : ''
    const pic = icon(e.kind, skinMode, roster) || glyph(e.kind)
    return rackCard(pic, heading, percent(pct), '<div class="meter heat"><i style="width:' + percent(pct) + '"></i></div>', sub)
  }
  if (e.factionJob) {
    const val = e.progress ?? 0
    const pic = icon(e.morphTarget ?? e.kind, skinMode, roster) || glyph(e.kind)
    return rackCard(pic, e.factionJob, percent(val), '<div class="meter heat"><i style="width:' + percent(val) + '"></i></div>')
  }
  if (e.order === 'morph' && (e.progress ?? 0) > 0) {
    const val = e.progress ?? 0
    const targetName = e.morphTarget ? unitName(e.morphTarget, roster) : '变形改造中'
    const pic = icon(e.morphTarget ?? e.kind, skinMode, roster) || glyph(e.kind)
    return rackCard(pic, (e.morphTarget ? '升级 · ' : '') + targetName, percent(val), '<div class="meter heat"><i style="width:' + percent(val) + '"></i></div>')
  }
  if (e.research) {
    const val = e.progress ?? 0
    const up = SC2_UPGRADES[e.research]
    const upName = up?.name ?? e.research
    const pic = icon(up?.icon ?? e.research, skinMode, roster) || glyph(e.kind)
    return rackCard(pic, '研发 · ' + upName, percent(val), '<div class="meter heat"><i style="width:' + percent(val) + '"></i></div>')
  }
  if (queue.length) {
    const value = e.progress ?? 0
    const first = unitName(queue[0], roster)
    const firstPic = icon(queue[0], skinMode, roster) || glyph(queue[0])
    const totalSlots = Math.max(5, Math.min(8, queue.length + (e.reactorJob ? 1 : 0)))
    if (e.reactorJob) {
      const rVal = e.reactorProgress ?? 0
      const secondName = unitName(e.reactorJob, roster)
      const heading = first === secondName ? `双槽训练 · ${first}` : `${first} / ${secondName}`
      const waiting = Array.from({length: totalSlots - 1}, (_, idx) => {
        const slotNum = idx + 2
        const kind = idx === 0 ? e.reactorJob! : queue[idx]
        if (kind) {
          return '<span class="q-slot filled" aria-label="队列 ' + slotNum + '">' +
            (icon(kind, skinMode, roster) || glyph(kind)) + '<i>' + slotNum + '</i></span>'
        }
        return '<span class="q-slot" aria-hidden="true"><i>' + slotNum + '</i></span>'
      }).join('')
      const bars = '<div class="reactor-dual"><div class="meter heat"><i style="width:' + percent(value) + '"></i></div>' +
        '<div class="meter heat"><i style="width:' + percent(rVal) + '"></i></div></div>'
      return rackCard(firstPic, heading, `${percent(value)} · ${percent(rVal)}`, bars, '<div class="queue-slots">' + waiting + '</div>', '1')
    }
    const waiting = Array.from({length: totalSlots - 1}, (_, idx) => {
      const slotNum = idx + 2
      const kind = queue[idx + 1]
      if (kind) {
        return '<span class="q-slot filled" aria-label="队列 ' + slotNum + '">' +
          (icon(kind, skinMode, roster) || glyph(kind)) + '<i>' + slotNum + '</i></span>'
      }
      return '<span class="q-slot" aria-hidden="true"><i>' + slotNum + '</i></span>'
    }).join('')
    const verb = isSc2ZergKind(e.kind) ? '孵化 · ' : isSc2ProtossKind(e.kind) ? '折跃 · ' : '训练 · '
    return rackCard(firstPic, verb + first, percent(value), '<div class="meter heat"><i style="width:' + percent(value) + '"></i></div>', '<div class="queue-slots">' + waiting + '</div>', '1')
  }
  if (e.passengers?.length) {
    const pIcons = e.passengers.map(k => icon(k, skinMode, e.rosterMode ?? frame.rosterMode)).join('')
    return '<strong>' + readout(e) + '</strong><div class="passenger-strip">' + pIcons + '</div>'
  }
  if (e.kind === 'medic') {
    const energy = percent((e.energy ?? 0) / (e.maxEnergy ?? MEDIC.energyMax))
    return '<strong>' + readout(e) + '</strong><div class="meter energy"><i style="width:' + energy +
      '"></i></div><small>' + medicAssignment(e, frame) + '</small>'
  }
  if (e.firebat) {
    const hot = isRedHot(e.firebat.heat) ? 'red-hot' : ''
    return '<strong class="' + hot + '">' + readout(e) + '</strong>' +
      '<div class="meter heat ' + hot + '"><i style="width:' + heatPercent(heatBar(e.firebat)) + '%"></i></div>'
  }
  const tooltip = e.podOpen != null ? ` data-tip="${podDetails}"` : e.anvil
    ? ` data-tip="${ANVIL.fullName} · 近战对地 · 基础伤害 ${ANVIL.damage} · 对重甲 +${ANVIL.armoredBonus} · 触及 ${ANVIL.range} 格 · 每 ${ANVIL.period} 秒一拳 · 基础移速 ${ANVIL.speed}"`
    : ''
  return '<strong' + tooltip + '>' + readout(e) + '</strong><small>' + unitDescription(e) + '</small>'
}

function stableKindRank(kind: Kind): number {
  if (kind === 'sc2_camp_raynor') return 120
  const dataUnit = sc2DataUnitForKind(kind)
  if (dataUnit) return dataUnit.subgroupPriority
  if (kind === 'firebat') return 82
  if (kind === 'medic') return 78
  if (kind === 'sc2_ghost' || kind === 'sc2_raven') return 89
  if (military({kind})) return 60
  if (!D[kind].building) return 12
  return 5
}

function unitButton(e: Entity, i: number, detailed: boolean, art: string, roster?: RosterMode, subgroupActive = false): string {
  const name = selectedName(e, roster) + ' ' + (i + 1)
  const text = detailed ? '<span>0' + (i + 1) + '</span><b></b><small></small>' : ''
  const cls = [e.kind === 'medic' ? 'medic' : '', subgroupActive ? 'subgroup-active' : ''].filter(Boolean).join(' ')
  return '<button data-action="focus:' + e.id + '" aria-label="' + name + '"' + (cls ? ' class="' + cls + '"' : '') + '>' +
    art + text + '<i class="shield" hidden></i><i class="life"></i><i class="temp"></i></button>'
}

function stackButton(members: readonly Entity[], roster: RosterMode, subgroupActive: boolean, art: string): string {
  const {kind} = members[0]
  const name = selectedName(members[0], roster)
  const count = members.length
  const cls = ['stack-card', kind === 'medic' ? 'medic' : '', subgroupActive ? 'subgroup-active' : ''].filter(Boolean).join(' ')
  return `<button data-action="stack:${kind}" aria-label="${name} × ${count}" class="${cls}">` +
    art +
    `<em class="stack-count">×${count}</em><i class="shield" hidden></i><i class="life"></i><i class="temp" hidden></i></button>`
}

const STACK_THRESHOLD = 24

export class Inspector {
  private readonly host: HTMLElement
  private screen: HTMLElement
  private portrait?: TrainingPortrait
  private unitWire?: SelectionWireframe
  private cardWires: SelectionWireframe[] = []
  private portraitName: HTMLElement
  private title: HTMLElement
  private state: HTMLElement
  private erosion: HTMLElement
  private stats: HTMLElement
  private lastSelection = ''
  private lastDetail = ''
  private lastInspectMode = ''
  private lastRenderFrame?: HudView['frame']
  private lastRenderSeq = -1
  private lastRenderSubgroup?: Kind
  private lastRenderSkin?: HudView['skinMode']
  private lastRenderScenario?: HudView['scenario']
  private lastRenderWcPortraits = false
  private lastExternalBag = false
  private lastRenderRoster?: HudView['rosterMode']
  private lastRenderCount = -1
  private lastShieldW = ''
  private lastHealthW = ''
  private lastHealthColor = ''
  private buttons: HTMLButtonElement[] = []
  private stackKinds: Kind[] = []
  private bars: HTMLElement
  private health: HTMLElement
  private shieldMeter: HTMLElement
  private shieldFill: HTMLElement
  private healthFill: HTMLElement

  constructor(host: HTMLElement) {
    this.host = host
    host.innerHTML = '<div class="portrait-name"></div><div class="console-screen glass"><canvas width="128" height="128"></canvas><i></i></div>' +
      '<section><div class="hud-title"><b></b><em class="erosion" hidden></em><span></span></div><div class="totals"><label></label>' +
      '<div class="meter shield-meter" hidden><i></i></div><div class="meter hull-meter"><i></i></div></div><div class="inspector-body"></div></section>'
    this.screen = host.querySelector('.console-screen')!
    this.portraitName = host.querySelector('.portrait-name')!
    this.title = host.querySelector('b')!
    this.state = host.querySelector('span')!
    this.erosion = host.querySelector('.erosion')!
    this.stats = host.querySelector('.inspector-body')!
    this.bars = host.querySelector('.totals')!
    this.health = this.bars.querySelector('label')!
    this.shieldMeter = this.bars.querySelector('.shield-meter')!
    this.shieldFill = this.bars.querySelector('.shield-meter i')!
    this.healthFill = this.bars.querySelector('.hull-meter i')!
  }

  render(view: HudView, wcPortraits = false, externalBag = false): void {
    const {selection, frame, scenario, rosterMode, activeSubgroup, subgroupCount} = view
    const e = selectedHudEntity(view)
    const viewerRoster = frame.rosterMode ?? rosterMode
    const skinMode = skinForRoster(e?.rosterMode, viewerRoster, view.skinMode)
    if (
      view.mode === this.lastInspectMode &&
      frame === this.lastRenderFrame &&
      view.selectSeq === this.lastRenderSeq &&
      activeSubgroup === this.lastRenderSubgroup &&
      skinMode === this.lastRenderSkin &&
      scenario === this.lastRenderScenario &&
      wcPortraits === this.lastRenderWcPortraits &&
      externalBag === this.lastExternalBag &&
      rosterMode === this.lastRenderRoster &&
      selection.length === this.lastRenderCount
    ) {
      return
    }
    this.lastInspectMode = view.mode
    this.lastRenderFrame = frame
    this.lastRenderSeq = view.selectSeq ?? 0
    this.lastRenderSubgroup = activeSubgroup
    this.lastRenderSkin = skinMode
    this.lastRenderScenario = scenario
    this.lastRenderWcPortraits = wcPortraits
    this.lastExternalBag = externalBag
    this.lastRenderRoster = rosterMode
    this.lastRenderCount = selection.length
    const roster = e?.rosterMode ?? viewerRoster
    const mixed = (subgroupCount ?? 0) > 1
    const stacked = scenario === 'sc2' && selection.length > STACK_THRESHOLD
    if (scenario === 'sc2') {
      if (!this.unitWire) {
        this.portrait = undefined
        this.screen.querySelector('canvas')!.hidden = true
        this.screen.querySelector('i')!.innerHTML = wireImage
        this.unitWire = new SelectionWireframe(this.screen)
      }
      if (this.screen.hidden !== !e) this.screen.hidden = !e
      if (e) {
        if (this.screen.dataset.team !== String(e.team)) this.screen.dataset.team = String(e.team)
        this.unitWire.render(e, skinMode, roster, e.hp / Math.max(1, e.maxHp ?? D[e.kind].hp))
      }
    } else {
      if (this.unitWire) {
        this.unitWire = undefined
        this.screen.hidden = false
        this.screen.style.removeProperty('--life')
        this.screen.style.removeProperty('--wire-hue')
      }
      this.portrait ??= new TrainingPortrait(this.screen)
      this.portrait.render(e, frame, skinMode)
    }

    let orderedStackKinds: Kind[] = []
    const byKind = new Map<Kind, Entity[]>()
    if (stacked) {
      for (const u of selection) {
        const arr = byKind.get(u.kind)
        if (arr) arr.push(u)
        else byKind.set(u.kind, [u])
      }
      // Keep canonical priority order so clicking a stack button highlights it in place without jumping under the cursor
      orderedStackKinds = [...byKind.keys()].sort((a, b) => stableKindRank(b) - stableKindRank(a) || a.localeCompare(b))
    }

    const sigBody = stacked
      ? 'stack:' + orderedStackKinds.map(k => `${k}:${byKind.get(k)!.length}`).join(',')
      : selection.map(s => s.id + ':' + s.kind).join(',') || '-'
    const signature = [skinMode, scenario, wcPortraits, roster, activeSubgroup ?? '-', sigBody, e?.podOpen != null].join('|')
    if (this.lastSelection !== signature) {
      this.lastSelection = signature
      this.lastDetail = ''
      const squad = selection.length > 1
      const detailed = !stacked && squad && selection.length <= 3 && selection.every(u => u.firebat)
      this.host.dataset.inspect = !e ? 'empty' : (squad && !detailed ? 'squad' : 'single')
      this.stats.classList.toggle('squad', squad)
      this.stats.classList.toggle('wc-cards', squad && wcPortraits)
      this.stats.classList.toggle('stacked', stacked)
      this.stats.classList.toggle('dense-stacks', stacked && orderedStackKinds.length > 18)
      this.stats.classList.toggle('fireteam', detailed)
      const cardArt = (kind: Kind) => {
        if (wcPortraits) return wcPortrait(kind, skinMode, roster)
        return scenario === 'sc2' ? wireImage : icon(kind, skinMode, roster) || glyph(kind)
      }
      const highlighted = wcPortraits ? e?.kind : activeSubgroup
      this.stats.innerHTML = !squad
        ? ''
        : stacked
          ? orderedStackKinds.map(k => stackButton(byKind.get(k)!, roster, k === highlighted, cardArt(k))).join('')
          : selection.map((u, i) => unitButton(u, i, detailed, cardArt(u.kind), roster,
            (wcPortraits || mixed) && u.kind === highlighted)).join('')
      this.buttons = Array.from(this.stats.querySelectorAll('button'))
      this.cardWires = scenario === 'sc2' && !wcPortraits ? this.buttons.map(button => new SelectionWireframe(button)) : []
      this.stackKinds = stacked ? orderedStackKinds : []
      this.bars.hidden = !e
      const isMixed = e && selection.some(s => s.kind !== e.kind)
      const unitTitle = !e ? '战区待命' : (e.kind === 'firebat' && skinMode === 'sc2' ? '火蝠（原版外观）' : selectedName(e, roster))
      this.portraitName.textContent = e ? unitTitle : ''
      this.portraitName.dataset.tip = e?.podOpen != null ? podDetails : e?.anvil ? ANVIL.fullName : unitTitle
      this.title.textContent = isMixed ? `混合编队 × ${selection.length} · ${unitTitle}`
        : squad ? `${unitTitle} × ${selection.length}`
        : e?.podOpen != null ? podTitle : e?.anvil ? ANVIL.fullName : unitTitle
    }
    const next = !e ? '' : mixed && scenario === 'sc2' ? 'Tab 切兵种' : selection.length > 1 && selection.some(s => status(s, frame) !== status(e, frame)) ? '编队' : status(e, frame)
    const corrupted = e && selection.length===1 && frame.blight && isBlighted(e,frame.blight) &&
      isSc2Kind(e.kind) && SC2_TERRAN_STATS[e.kind].race==='wc_undead'
    const label = corrupted ? next+' · 腐地' : next
    if (this.state.textContent !== label) this.state.textContent = label
    if (corrupted) this.state.dataset.tip = blightRadius(e)>0 ?
      '维持周围腐地，可供亡灵召唤建筑、恢复生命。' : '位于腐地，具有腐地恢复能力的单位会持续回血。'
    else delete this.state.dataset.tip
    // Keep this outside detail(): construction, queues, medic assignments
    // and transport passengers all have dedicated readouts.
    const reading = erosionReading(selection)
    if (reading) {
      if (this.erosion.hidden) this.erosion.hidden = false
      const tip = reading.tip + '　' + next
      if (this.erosion.textContent !== reading.label) this.erosion.textContent = reading.label
      if (this.erosion.dataset.tip !== tip) this.erosion.dataset.tip = tip
      this.erosion.classList.toggle('broken', !!reading.broken)
    } else if (!this.erosion.hidden) {
      this.erosion.hidden = true
      this.erosion.textContent = ''
      delete this.erosion.dataset.tip
    }
    if (e) {
      const hp = selection.reduce((sum, u) => sum + Math.ceil(u.hp), 0)
      const full = selection.reduce((sum, u) => sum + (u.maxHp ?? D[u.kind].hp), 0)
      const sh = selection.reduce((sum, u) => sum + Math.ceil(u.shields ?? 0), 0)
      const fullSh = selection.reduce((sum, u) => sum + (u.maxShields ?? 0), 0)
      if (fullSh > 0) {
        const html = `<em class="sh-readout">${sh}</em><i>/</i><span>${hp}</span>`
        if (this.health.innerHTML !== html) this.health.innerHTML = html
        if (this.shieldMeter.hidden) this.shieldMeter.hidden = false
        const sw = percent(sh / Math.max(1, fullSh))
        if (this.lastShieldW !== sw) { this.shieldFill.style.width = sw; this.lastShieldW = sw }
        const shieldText = sh + '/' + fullSh
        const hullText = hp + '/' + full
        if (this.bars.dataset.shield !== shieldText || this.bars.dataset.hull !== hullText) {
          this.bars.dataset.shield = shieldText
          this.bars.dataset.hull = hullText
          this.bars.dataset.tip = '护盾 ' + shieldText + '　生命 ' + hullText
        }
      } else {
        const label = `${hp} / ${full}`
        if (this.health.textContent !== label) this.health.textContent = label
        if (!this.shieldMeter.hidden) this.shieldMeter.hidden = true
        if (this.bars.dataset.shield) {
          delete this.bars.dataset.shield
          delete this.bars.dataset.hull
          delete this.bars.dataset.tip
        }
      }
      const hw = percent(hp / Math.max(1, full))
      const hc = healthColor(hp / Math.max(1, full))
      if (this.lastHealthW !== hw) { this.healthFill.style.width = hw; this.lastHealthW = hw }
      if (this.lastHealthColor !== hc) { this.healthFill.style.backgroundColor = hc; this.lastHealthColor = hc }
    }
    if (this.buttons.length && this.stackKinds.length) {
      this.buttons.forEach((button, i) => {
        const k = this.stackKinds[i]
        const members = byKind.get(k) ?? []
        if (!members.length) return
        const tip = [`${selectedName(members[0], roster)} × ${members.length}`, markErosion(button, members),
          members[0].podOpen != null ? MISSILE_PODS.erosionTip : '',
          '单击切换该兵种技能卡 · 双击或 Ctrl+单击单独选中 · Shift+单击剔除此兵种'].filter(Boolean).join('　')
        if (button.dataset.tip !== tip) button.dataset.tip = tip
        const hpSum = members.reduce((s, u) => s + Math.ceil(u.hp), 0)
        const maxSum = members.reduce((s, u) => s + (u.maxHp ?? D[u.kind].hp), 0)
        const shSum = members.reduce((s, u) => s + Math.ceil(u.shields ?? 0), 0)
        const maxShSum = members.reduce((s, u) => s + (u.maxShields ?? 0), 0)
        const hpRatio = hpSum / Math.max(1, maxSum)
        this.cardWires[i]?.render(members[0], skinForRoster(members[0].rosterMode, viewerRoster, view.skinMode), members[0].rosterMode ?? roster, hpRatio)
        const hpPct = percent(hpRatio)
        const shPct = maxShSum > 0 ? percent(shSum / maxShSum) : '0%'
        const hasHeat = members.some(u => u.firebat)
        const hasEnergy = !hasHeat && members.some(u => (u.maxEnergy ?? 0) > 0)
        const meter = hasHeat
          ? heatPercent(Math.max(...members.map(u => u.firebat ? heatBar(u.firebat) : 0))) + '%'
          : hasEnergy
            ? percent(members.reduce((s, u) => s + (u.energy ?? 0), 0) / Math.max(1, members.reduce((s, u) => s + (u.maxEnergy ?? 0), 0)))
            : '0%'
        const redHot = hasHeat && members.some(u => u.firebat && isRedHot(u.firebat.heat))
        const tag = `${members.length}:${hpSum}/${maxSum}:${shSum}/${maxShSum}:${meter}:${redHot ? 1 : 0}`
        if (button.dataset.reading !== tag) {
          button.dataset.reading = tag
          button.style.setProperty('--hp', hpPct)
          if (wcPortraits) button.style.setProperty('--life', healthColor(hpRatio))
          const shBar = button.querySelector<HTMLElement>('.shield')
          if (shBar) {
            shBar.hidden = maxShSum <= 0
            if (maxShSum > 0) button.style.setProperty('--sh', shPct)
          }
          const tempBar = button.querySelector<HTMLElement>('.temp')
          if (tempBar) tempBar.hidden = !hasHeat && !hasEnergy
          button.classList.toggle('red-hot', redHot)
          button.classList.toggle('caster', hasEnergy && k !== 'medic')
          button.style.setProperty('--heat', meter)
        }
      })
      // Keep the stack cards mounted when the active subgroup changes.
      return
    } else if (this.buttons.length) {
      this.buttons.forEach((button, i) => {
        const u = selection[i]
        const maxU = u.maxHp ?? D[u.kind].hp
        const hpRatio = u.hp / Math.max(1, maxU)
        const hp = percent(hpRatio)
        this.cardWires[i]?.render(u, skinForRoster(u.rosterMode, viewerRoster, view.skinMode), u.rosterMode ?? roster, hpRatio)
        const maxShU = u.maxShields ?? 0
        const shPct = maxShU > 0 ? percent((u.shields ?? 0) / maxShU) : '0%'
        const meter = u.firebat ? heatPercent(heatBar(u.firebat)) + '%'
          : u.kind === 'medic' ? percent((u.energy ?? 0) / (u.maxEnergy ?? MEDIC.energyMax)) : '0%'
        const tag = Math.ceil(u.hp) + '/' + maxU + '/' + Math.ceil(u.shields ?? 0) + '/' + maxShU + '/' + meter
        if (button.dataset.reading !== tag) {
          button.dataset.reading = tag
          button.style.setProperty('--hp', hp)
          if (scenario !== 'sc2' || wcPortraits) button.style.setProperty('--life', healthColor(hpRatio))
          const shBar = button.querySelector<HTMLElement>('.shield')
          if (shBar) {
            shBar.hidden = maxShU <= 0
            if (maxShU > 0) button.style.setProperty('--sh', shPct)
          }
          button.querySelector<HTMLElement>('.temp')!.hidden = !u.firebat && u.kind !== 'medic'
          button.classList.toggle('red-hot', !!u.firebat && isRedHot(u.firebat.heat))
          button.style.setProperty('--heat', meter)
          const value = button.querySelector('b')
          if (value) value.textContent = String(Math.ceil(u.hp))
        }
        const temp = button.querySelector('small')
        if (temp && u.firebat) {
          const energy = u.firebat.mode === 'vent' && meter !== '100%' ? u.firebat.timer.toFixed(1) + 's' : meter
          if (temp.textContent !== energy) temp.textContent = energy
        }
        const shTip = maxShU > 0 ? `护盾 ${Math.ceil(u.shields ?? 0)}/${maxShU}` : ''
        const tip = [selectedName(u, roster), status(u), shTip, Math.ceil(u.hp) + ' / ' + maxU,
          markErosion(button, [u]),
          u.podOpen != null ? MISSILE_PODS.erosionTip : '',
          u.anvil && u.mirrorArmor ? '镜面装甲' : '',
          u.podOpen != null || u.anvil || u.firebat || u.kind === 'medic' ? readout(u) : '',
          u.kind === 'medic' ? medicAssignment(u, frame) : ''].filter(Boolean).join('　')
        if (button.dataset.tip !== tip) button.dataset.tip = tip
      })
      return
    }
    const emptyHint = scenario === 'sc2'
      ? '<strong>左键点选或框选部队</strong><small>F12 查看指挥手册 · F10 快捷键设置</small>'
      : '<strong>左键点选或框选部队</strong><small>H　查看指挥手册</small>'
    const profile = e?.heroView ? heroDetails(e,frame,skinMode,view.mode,readout(e),externalBag) : undefined
    const info = profile ?? (e ? detail(e, skinMode, frame, view.actions) : emptyHint)
    if (info !== this.lastDetail) {
      this.lastDetail = info
      this.stats.innerHTML = info
    }
  }
}
