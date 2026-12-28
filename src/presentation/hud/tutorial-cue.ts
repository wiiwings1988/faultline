import type {Control, HudView} from '../../application/contracts.ts'
import {D, trainingCost, mapLayout, military, siteAllowed, type Entity, type Kind, type Pos} from '../../domain/shared.ts'
import {reason} from './controls.ts'

type Lesson = NonNullable<HudView['tutorial']>
type Cue = {
  title: string, instruction: string, hint: string
  action?: string, resource?: 'money' | 'gas' | 'pop', receipt?: number
  target?: Entity, label?: string, mouse?: 'left' | 'right', radar?: Pos
}

const alive = (e: Entity) => e.team === 0 && e.hp > 0
const ready = (e: Entity) => alive(e) && e.started !== false && (e.build ?? 1) >= 1 && !e.flying
const soldier = (e: Entity) => alive(e) && military(e) && (e.build ?? 1) >= 1
const distance = (a: Pos, b: Pos) => Math.hypot(a.x - b.x, a.y - b.y)

function nearest(v: HudView, at: Pos, matches: (e: Entity) => boolean): Entity | undefined {
  let best: Entity | undefined
  for (const e of v.frame.entities) {
    if ((!best || distance(at, e) < distance(at, best)) && matches(e)) best = e
  }
  return best
}

function home(v: HudView, t: Lesson): Entity | undefined {
  const at = {x: v.view.x + v.view.w / 2, y: v.view.y + v.view.h / 2}
  return v.frame.entities.find(e => e.id === t.homeId && ready(e) && t.bases.includes(e.kind))
    ?? nearest(v, at, e => ready(e) && t.bases.includes(e.kind))
}

function baseCue(v: HudView, t: Lesson, title: string, hint: string): Cue {
  const target = home(v, t)
  const key = v.scenario === 'sc2' ? 'Backspace' : '空格'
  if (!target) return {title, instruction: '需要一座落地的基地来接收资源和生产工人。', hint}
  return {
    title, hint, instruction: `[左键] 点击${D[target.kind].name}，或按 [${key}] 选中基地。`,
    target, label: '你的基地', mouse: 'left', action: 'hq',
  }
}

function workerCue(v: HudView, t: Lesson, title: string, hint: string): Cue {
  const base = home(v, t)
  const target = v.frame.entities.find(e => alive(e) && e.kind === t.worker && e.order !== 'build' &&
    (!base || distance(e, base) < 600)) ?? v.frame.entities.find(e => alive(e) && e.kind === t.worker && e.order !== 'build')
  if (!target) return {title, hint, instruction: '工人都在忙或已阵亡。先回基地补充工人。', action: 'hq'}
  return {
    title, hint, instruction: `[左键] 选中一名${D[t.worker].name}，或按 [F3]。`,
    target, label: '工人', mouse: 'left', action: t.worker === 'worker' ? 'workers' : undefined,
  }
}

function productCue(v: HudView, card: Control, title: string, hint: string): Cue {
  const lock = reason(card, v.frame, v.selection)
  if (lock) return {
    title, instruction: lock.includes('晶') ? `${lock}。等工人送回资源，或派闲置工人去采矿。` : lock + '。', hint,
  }
  return {title, instruction: `[左键] 点击「${card.label}」或按 [${card.key}]。`, hint, action: card.id}
}

function cancelCue(title: string, hint: string): Cue {
  return {title, instruction: '按 [Esc] 取消当前指令，再继续练习。', hint, action: 'clear'}
}

function miningCue(v: HudView, t: Lesson): Cue {
  const ore = t.mineral === 'ore' ? '辉晶' : '晶矿'
  const mining = v.frame.entities.find(e => e.id === t.miner)
  if (mining) {
    const base = nearest(v, mining, e => ready(e) && t.bases.includes(e.kind))
    if (mining.cargo) return {
      title: `工人正运回 ${mining.cargo} ${ore}`, instruction: '看右上角。工人把矿送到基地后，储量才会增加。',
      hint: t.returningOldLoad ? '这是上一趟的矿。交完这趟，它就会去你指定的矿点。' : '工人会自动往返，不用每趟都下令。',
      target: base, label: '交回资源',
    }
    return {
      title: '跟着工人看一趟', instruction: `它会采下${ore}，再送回基地。先等它跑完这一趟。`,
      hint: '其他工人也在采矿，所以右上角的数字会一起涨。', target: mining, label: '正在采矿',
    }
  }
  const title = '经济从哪里来？'
  const hint = `工人把${ore}运回基地，你就有了收入。右上角的${ore}可以用来训练士兵、建造设施。`
  if (v.mode && v.mode !== 'harvest') return cancelCue(title, hint)
  const worker = v.selection.find(e => alive(e) && e.kind === t.worker && e.order !== 'build')
  if (!worker) return workerCue(v, t, title, hint)
  // Keep the assigned patch highlighted on both legs of a mining trip.
  const assigned = worker.order === 'harvest' && v.frame.entities.find(e =>
    e.id === worker.target && e.kind === t.mineral && e.hp > 0)
  const target = assigned || nearest(v, worker, e => e.kind === t.mineral && e.hp > 0)
  if (!target) return {title, instruction: '矿石已采空。可收起引导，下一局再练习。', hint}
  const left = v.mode === 'harvest'
  return {
    title: '让工人采矿', instruction: `用 [${left ? '左键' : '右键'}] 点击矿石，把这名工人派到矿上。`,
    hint: '左键选人，右键下令。开局工人已经在采矿，你可以重新指定矿点。',
    target, label: D[target.kind].name, mouse: left ? 'left' : 'right',
  }
}

function buildCue(v: HudView, t: Lesson, kind: Kind, title: string, hint: string, location?: Entity): Cue {
  const gas = kind === t.rig
  const reserved = v.frame.entities.find(e => alive(e) && e.kind === kind && e.started === false)
  if (reserved) return {title, instruction: '工人正前往工地。等它开始施工。', hint, target: reserved, label: '预定工地'}
  const build = 'build:' + kind
  if (v.mode === build) return {
    title, instruction: gas ? '[左键] 点击标出的瓦斯泉，在泉上建造。' : '移到基地旁的平地，预览变绿后按 [左键] 建造。',
    hint: gas && t.worker === 'sc2_drone' ? '这只工蜂会变成萃取场。之后可以再孵一只工蜂。' : hint,
    target: location, label: gas ? '瓦斯泉' : '需要供能', mouse: gas ? 'left' : undefined,
  }
  if (v.mode && v.mode !== 'menu:basic') return cancelCue(title, hint)
  const builder = v.selection.find(e => alive(e) && e.kind === t.worker && e.order !== 'build')
  if (!builder) return workerCue(v, t, title, hint)
  const card = v.actions.find(a => a.id === build)
  if (card) return productCue(v, card, title, hint)
  const menu = v.actions.find(a => a.id === 'menu:basic')
  if (menu) return {title, instruction: `[左键] 点击「${menu.label}」或按 [${menu.key}]。`, hint, action: menu.id}
  return workerCue(v, t, title, hint)
}

function trainCue(v: HudView, t: Lesson, kind: Kind, title: string, hint: string): Cue {
  const larva = t.producer === 'sc2_larva'
  const atBase = kind === t.worker && !larva
  const sites = v.frame.entities.filter(e => ready(e) && (atBase ? t.bases.includes(e.kind) :
    e.kind === t.producer || (t.producer === 'sc2_gateway' && e.kind === 'sc2_warpgate')))
  if (!sites.length) return {
    title, instruction: larva ? '幼虫用完了，等主巢孵出新幼虫。' : `需要一座已完工的${D[atBase ? t.bases[0] : t.producer].name}。`, hint,
  }
  const powered = sites.filter(e => e.powered !== false)
  if (!powered.length) {
    const pylon = v.frame.entities.find(e => alive(e) && e.kind === 'sc2_pylon' && e.started !== false && (e.build ?? 1) < 1)
    if (pylon) return {title: '等待供能', instruction: '水晶塔正在建造，完工后检查传送门的供能。', hint, target: pylon}
    return buildCue(v, t, t.supply, '恢复供能', '在传送门旁建一座水晶塔，为它供能。', sites[0])
  }
  const available = (e: Entity) => !e.cooldowns?.warpgate_cd || v.frame.cheats?.freeCast
  const target = powered.find(available)
  if (!target) return {title, instruction: '折跃门正在冷却，稍等片刻。', hint}
  if (v.mode) return cancelCue(title, hint)
  const card = v.actions.find(a => a.id === 'train:' + kind)
  if (card && v.selection.some(e => e.powered !== false && available(e))) return productCue(v, card, title, hint)
  if (atBase) return baseCue(v, t, title, hint)
  const select = v.actions.find(a => a.id === 'select_larva')
  if (larva && select) return {title, instruction: `[左键] 点击「选中幼虫」或按 [${select.key}]。`, hint, action: select.id}
  return {
    title, instruction: `[左键] 选中${D[target.kind].name}，或按 [F4]。`, hint,
    target, mouse: 'left', action: t.producer === 'bay' ? 'bay' : undefined,
  }
}

function gasCue(v: HudView, t: Lesson, kind: Kind): Cue {
  const name = D[kind].name
  const rig = v.frame.entities.find(e => alive(e) && e.kind === kind && e.reserve !== 0 && ready(e))
    ?? v.frame.entities.find(e => alive(e) && e.kind === kind && e.reserve !== 0)
  if (!rig || rig.started === false) {
    const base = home(v, t)
    const at = base ?? v.selection[0] ?? v.view
    const well = nearest(v, at, e => e.kind === 'sc2_geyser' && e.reserve !== 0 &&
      siteAllowed(kind, e, v.frame.entities, 0, v.frame.map, v.frame.creep, !!v.frame.cheats?.mapRevealed, v.frame.lingeringSight))
    const hint = `进阶兵种和科技还要花瓦斯。先用 ${D[kind].cost} 晶矿在瓦斯泉上建${name}。`
    if (!well && !rig) return {title: '寻找瓦斯泉', instruction: '附近没有可用的瓦斯泉。先派部队探路，寻找新的气源。', hint}
    return buildCue(v, t, kind, '第二种资源 · 瓦斯', hint, well)
  }
  if (!ready(rig)) return {
    title: rig.halted ? name + '已停工' : name + '施工中',
    instruction: rig.halted ? '按 [F3] 选一名工程车，右键点击停工的建筑。' : '等设施完工。工人要进里面采气，再运回基地。',
    hint: '工人采晶矿，建造采气设施，再分出一部分工人采气。', target: rig,
    label: name + ' ' + Math.floor((rig.build ?? 0) * 100) + '%',
  }
  if (t.gasTarget !== undefined) return {
    title: '看右上角的瓦斯储量', instruction: '工人会进入设施采气，出来后把瓦斯运回基地。',
    hint: '采气的人多了，采矿的人就少了。记得给矿区留人。', target: rig, label: '采气中',
  }
  const title = '派工人采气'
  const hint = `${name}已完工，已分配 ${rig.workers ?? 0} 名工人。把采矿工人调来采气，晶矿收入就会减少。`
  if (v.mode && v.mode !== 'harvest') return cancelCue(title, hint)
  if (!v.selection.some(e => alive(e) && e.kind === t.worker && e.order !== 'build')) return workerCue(v, t, title, hint)
  const left = v.mode === 'harvest'
  return {
    title, hint, instruction: `[${left ? '左键' : '右键'}] 点击${name}，派这名工人采气。`,
    target: rig, mouse: left ? 'left' : 'right',
  }
}

function supplyCue(v: HudView, t: Lesson): Cue {
  const {pop, cap} = v.frame
  const supply = D[t.supply]
  const hint = `${pop}/${cap} 表示已用 ${pop}、上限 ${cap}。人口满了就不能再出兵。`
  if (v.scenario === 'sc2' && cap >= 200) return {title: '人口已达上限', instruction: '人口上限最高为 200。可收起引导，下一局再练习。', hint}
  if (t.current !== 'supply') {
    const pending = v.frame.entities.find(e => alive(e) && ((e.kind === t.supply && e.started !== false && (e.build ?? 1) < 1) || e.morphTarget === t.supply))
    if (pending) return {
      title: '等待人口上限提高', hint, target: pending,
      instruction: pending.halted ? '按 [F3] 选中工程车，右键点击停工的建筑。' : `${supply.name}完成后会增加 ${supply.cap} 点人口上限。`,
    }
  }
  const title = `${supply.name}能增加 ${supply.cap} 人口`
  return t.supply === 'sc2_overlord' ? trainCue(v, t, t.supply, title, hint) : buildCue(v, t, t.supply, title, hint)
}

function armyCue(v: HudView, t: Lesson, target: Entity): Cue {
  const {current, squad} = t
  const sc2 = v.scenario === 'sc2'
  if (current === 'select' || !v.selection.some(soldier)) {
    const group = squad && v.groups.get(squad)
    if (current !== 'select' && group && v.frame.entities.some(e => soldier(e) && group.includes(e.id))) {
      return {
        title: '重新选中部队', instruction: `按 [${squad}] 选回刚才的部队，或按 [F2] 选全军。`,
        hint: '连按两次编队数字，视角会跟到部队。', action: 'group:' + squad,
      }
    }
    const hint = '工人负责收入，士兵负责守家和进攻。拖框能一次选中多名士兵。'
    if (v.mode) return cancelCue('选中作战部队', hint)
    return {title: '选中作战部队', instruction: '按住 [左键] 拖框选兵，或按 [F2] 选全军。', hint, target, mouse: 'left', action: sc2 ? undefined : 'army'}
  }
  if (current === 'move') {
    const hint = '先在基地附近集合。普通移动适合赶路和撤退。'
    if (v.mode && v.mode !== 'move') return cancelCue('移动部队', hint)
    return {title: '移动部队', instruction: `用 [${v.mode === 'move' ? '左键' : '右键'}] 点击附近的空地。`, hint}
  }
  if (current === 'group') {
    const digit = Array.from('1234567890').find(n => !v.groups.get(n)?.length)
    if (!digit) return {title: '保存编队', instruction: '所有编队都已使用。按住 [Shift] 再按数字，把部队加入已有编队。', hint: 'Ctrl 加数字会覆盖原编队。'}
    return {
      title: '给部队编个号', instruction: `按住 [Ctrl] 再按 [${digit}]，保存这支部队。`,
      hint: `回基地忙生产时，按 [${digit}] 就能选回他们。`, action: sc2 ? undefined : 'save:' + digit,
    }
  }
  const title = '向敌方基地推进'
  const hint = '攻击移动时，部队会沿途迎敌。黑暗区域需要派兵侦察。'
  if (v.mode === 'advance') return {
    title, instruction: '[左键] 点击左下小地图标出的敌方起点，或点击前方空地。', hint,
    radar: mapLayout(v.frame.map).homes[1], label: '敌方起点', mouse: 'left', action: 'advance',
  }
  if (v.mode) return cancelCue(title, hint)
  const attack = v.actions.find(a => a.id === 'advance')
  if (!attack) return {title, instruction: '按 [F2] 重新选中作战部队。', hint}
  return {title, instruction: `按 [${attack.key}] 或点击右下角的「${attack.label}」。`, hint, action: attack.id}
}

/** Read each shortcut from the active command card, including nested menus. */
export function tutorialCue(v: HudView, t: Lesson): Cue {
  const {current, unit, worker} = t
  const sc2 = v.scenario === 'sc2'
  const ore = sc2 ? '晶矿' : '辉晶'
  const goal = sc2 ? '摧毁敌方全部建筑就能获胜。自己的建筑全被摧毁就会失败。' : '守住自己的指挥中枢，摧毁敌方所有指挥中枢就能获胜。'
  if (!current) {
    const count = t.steps.filter(s => t.status[s] === 'done').length
    return {
      title: count === t.steps.length ? '你已经学会开局' : `已练习 ${count} 项操作`,
      instruction: goal, hint: `按 [${sc2 ? 'Backspace' : '空格'}] 回基地。别停下采矿和补兵，前线还需要增援。`,
    }
  }
  if (current === 'home') {
    const cue = baseCue(v, t, '这局怎么赢？', goal + ' 先采矿，再用资源组建部队。')
    return v.mode ? cancelCue(cue.title, cue.hint) : cue
  }
  if (current === 'mine') return {...miningCue(v, t), resource: 'money'}
  if ((current === 'gasRig' || current === 'gas') && t.rig) return {...gasCue(v, t, t.rig), resource: 'gas'}
  const target = v.frame.entities.find(soldier)
  const product = current === 'workers' ? worker : unit
  const needsRoom = !v.frame.cheats?.ignoreSupply && v.frame.pop + Math.ceil(D[product].pop) > v.frame.cap
  if (current === 'supply' || ((current === 'workers' || current === 'train' || !target) && needsRoom)) {
    return {...supplyCue(v, t), resource: 'pop'}
  }
  if (current === 'workers') {
    const title = t.delivered ? `工人送回了 ${t.delivered} ${ore}` : '让更多工人采矿'
    const hint = `花 ${trainingCost(worker,v.frame.rules)} ${ore}再造一名工人。矿区还有空位时，多一个工人就能多一份收入。`
    return {...trainCue(v, t, worker, title, hint), resource: 'money', receipt: t.delivered}
  }
  if (current === 'train' || !target) {
    const title = unit === 'sc2_zergling' ? '孵化一对跳虫' : '训练' + D[unit].name
    const hint = `用 ${trainingCost(unit,v.frame.rules)} ${ore}补充兵力。开始训练就会占用 ${Math.ceil(D[unit].pop)} 人口，不用等新兵出来。`
    return {...trainCue(v, t, unit, title, hint), resource: 'money'}
  }
  return armyCue(v, t, target)
}
