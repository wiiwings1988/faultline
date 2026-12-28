import {presentationRace, type NativeRace} from '../units/sc2-terran.ts'
import {
  D,
  NEUTRAL_TEAM,
  colorForTeam,
  isEnemyOfViewer,
  parseGmSceneCommand,
  parseGmTechCommand,
  parseStarCraftCheat,
  sideOfTeam,
  viewerTeamOf,
  type AiProfile,
  type Frame,
  type MatchPlayerInfo,
  type PlayerSide,
  type Sc2Race,
  type Scenario,
} from '../domain/shared.ts'
import {isSc2ProtossKind, isSc2ZergKind} from '../units/sc2-terran.ts'
import type {ChatChannelScope} from './contracts.ts'

export type PlannedAiReply = {
  readonly delaySec: number
  readonly category: string
  readonly sender: string
  readonly senderTeam: number
  readonly side: PlayerSide
  readonly color: string
  readonly scope: ChatChannelScope
  readonly targetTeam?: number
  readonly targetName?: string
  readonly text: string
}

type AiSpeaker = {
  readonly team: number
  readonly side: PlayerSide
  readonly name: string
  readonly race: Sc2Race
  readonly color: string
  readonly isAlly: boolean
}

const ENEMY_GREETINGS: Record<NativeRace, readonly string[]> = {
  terran: [
    'GL HF！战术雷达已上线，祝好运，指挥官。',
    '祝好运，指挥官。前线见真章。',
    'GL HF，别忘了按时补给站。',
  ],
  zerg: [
    '嘶……主巢意识已锁定你（GL HF）。',
    'GL HF。菌毯终将吞没整片战区。',
    '虫群回应你的问候……祝你好运，猎物。',
  ],
  protoss: [
    'En Taro Tassadar！愿荣耀与你同在（GL HF）。',
    'GL HF，年轻的指挥官，让我们堂堂正正一战。',
    '卡拉见证此战，祝你好运。',
  ],
}

const ALLY_GREETINGS: Record<NativeRace, readonly string[]> = {
  terran: [
    'GL HF！友军通讯畅通，随时协同推进。',
    '收到，指挥官！我方防线与你并肩作战。',
  ],
  zerg: [
    'GL HF。这一局，虫群是你的盟友。',
    '嘶……主巢与你共享视野，准备撕碎敌阵。',
  ],
  protoss: [
    'En Taro Adun，盟友！星灵舰队与你同在（GL HF）。',
    'GL HF，盟友。有需要协防请随时发战术信号。',
  ],
}

const CHEATED_GG_LINES: Record<NativeRace, readonly string[]> = {
  terran: [
    'GG？指挥官，我雷达上可全是你敲秘籍的读数。',
    '好家伙，带神秘代码参战是吧……GG！',
  ],
  zerg: [
    '嘶……靠禁忌秘籍压制虫群，胜之不武（GG）。',
    'GG……下一次不用秘籍，看谁吞噬谁。',
  ],
  protoss: [
    '借助秘典并非圣堂武士之道……但此战算你赢（GG）。',
    'GG。你的“虚空秘籍”确实势不可挡。',
  ],
}

const LOSING_GG_LINES: Record<NativeRace, readonly string[]> = {
  terran: [
    'GG WP！防线被彻底打穿了，指挥漂亮。',
    'GG，你这波兵力推进确实顶不住。',
  ],
  zerg: [
    'GG WP……虫群今日暂且退却，下次绝不留情。',
    '嘶……主巢重创，这一仗你赢了（GG）。',
  ],
  protoss: [
    'GG WP。你的战术精妙绝伦，星灵向你致敬。',
    '胜负已分，荣耀归于你，指挥官（GG）。',
  ],
}

const NORMAL_GG_LINES: Record<NativeRace, readonly string[]> = {
  terran: [
    'GG！打得痛快，随时奉陪下一局。',
    'GG WP，好局！',
  ],
  zerg: [
    'GG！虫群永不停歇。',
    '嘶……好一场厮杀（GG）。',
  ],
  protoss: [
    'GG WP。胜败乃兵家常事，En Taro Adun。',
    'GG，感谢赐教，指挥官。',
  ],
}

const ALLY_TACTICAL_LINES: Record<NativeRace, readonly string[]> = {
  terran: [
    '收到！友军机动部队正在集结响应。',
    '明白，指挥官，随时留意小地图战术信号。',
  ],
  zerg: [
    '嘶……虫群已收到指令，准备协同行动。',
    '主巢已感知你的意图，随时策应。',
  ],
  protoss: [
    '遵命，盟友。折跃部队随时支援。',
    '灵能链接已确认，与你协同进退。',
  ],
}

const ENEMY_BANTER_LINES: Record<NativeRace, readonly string[]> = {
  terran: [
    '通讯信号正常，指挥官。有话不妨用火力说。',
    '别分心打字了，小心你的矿区！',
  ],
  zerg: [
    '嘶……虫群不需要寒暄，只需要生物质。',
    '你的基地闻起来很美味……继续集中注意力吧。',
  ],
  protoss: [
    '保持专注，指挥官，战局瞬息万变。',
    '圣堂武士不会在战场上动摇。',
  ],
}

/**
 * Checks whether a single-player Enter-bar input matches any GM panel command,
 * environment/weather command, tech unlock command, or classic StarCraft cheat code.
 */
export function isRecognizedCheatOrGmCommand(raw: string): boolean {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed) return false
  const compact = trimmed.replace(/\s+/g, '').toLowerCase()
  if (compact === '显示gm面板' || compact === '隐藏gm面板' || compact === '重看新手引导') {
    return true
  }
  return Boolean(
    parseGmSceneCommand(trimmed) ||
    parseGmTechCommand(trimmed) ||
    parseStarCraftCheat(trimmed),
  )
}

function inferFallbackEnemyRace(frame: Frame, scenario: Scenario, aiRace: Sc2Race): Sc2Race {
  if (scenario !== 'sc2') return 'terran'
  if (frame.aiRace) return frame.aiRace
  const enemies = frame.entities.filter(e => e.team !== NEUTRAL_TEAM && isEnemyOfViewer(e.team, frame))
  if (enemies.some(e => isSc2ZergKind(e.kind))) return 'zerg'
  if (enemies.some(e => isSc2ProtossKind(e.kind))) return 'protoss'
  return aiRace
}

function collectAiSpeakers(
  frame: Frame,
  scenario: Scenario,
  aiRace: Sc2Race,
  aiProfile: AiProfile,
): AiSpeaker[] {
  const selfTeam = viewerTeamOf(frame)
  const selfSide = frame.viewerSide ?? sideOfTeam(selfTeam)
  if (frame.players?.length) {
    return frame.players
      .filter((p: MatchPlayerInfo) => p.kind === 'ai' && !p.defeated)
      .map((p: MatchPlayerInfo) => ({
        team: p.team,
        side: p.side,
        name: p.name,
        race: p.race,
        color: p.color || colorForTeam(p.team),
        isAlly: p.side === selfSide,
      }))
  }
  if (aiProfile === 'none') return []
  const enemyTeam = selfTeam === 0 ? 1 : 0
  const enemySide: PlayerSide = selfSide === 0 ? 1 : 0
  return [{
    team: enemyTeam,
    side: enemySide,
    name: '电脑 AI',
    race: inferFallbackEnemyRace(frame, scenario, aiRace),
    color: colorForTeam(enemyTeam),
    isAlly: false,
  }]
}

function pickLine(lines: readonly string[], seed: number): string {
  return lines[Math.abs(seed) % lines.length]
}

function hasAnyActiveCheat(frame: Frame): boolean {
  const c = frame.cheats
  if (!c) return false
  return Boolean(
    c.mapRevealed || c.fastBuild || c.godMode ||
    c.ignoreSupply || c.freeTech || c.freeCast || c.stayingAlive,
  )
}

function isAiHeavilyBehind(frame: Frame, aiTeam: number): boolean {
  const selfTeam = viewerTeamOf(frame)
  let selfScore = 0
  let aiScore = 0
  for (const e of frame.entities) {
    if (e.hp <= 0 || e.started === false) continue
    const weight = D[e.kind]?.building ? 3 : 1
    if (e.team === selfTeam) selfScore += weight
    else if (e.team === aiTeam) aiScore += weight
  }
  return frame.tick > 600 && selfScore >= Math.max(8, aiScore * 2.5)
}

export function planSinglePlayerAiReply(args: {
  readonly text: string
  readonly scope: ChatChannelScope
  readonly targetTeam?: number
  readonly frame: Frame
  readonly scenario: Scenario
  readonly aiRace: Sc2Race
  readonly aiProfile: AiProfile
  readonly seed: number
  readonly nowSec: number
  readonly cooldowns: ReadonlyMap<string, number>
}): PlannedAiReply | undefined {
  const {text, scope, targetTeam, frame, scenario, aiRace, aiProfile, seed, nowSec, cooldowns} = args
  if (frame.campaign || frame.winner !== null) return undefined
  const speakers = collectAiSpeakers(frame, scenario, aiRace, aiProfile)
  if (!speakers.length) return undefined

  let speaker: AiSpeaker | undefined
  let replyScope: ChatChannelScope = scope
  if (scope === 'whisper') {
    speaker = speakers.find(s => s.team === targetTeam)
    if (!speaker) return undefined
  } else if (scope === 'allies') {
    speaker = speakers.find(s => s.isAlly)
    if (!speaker) return undefined
  } else {
    speaker = speakers.find(s => !s.isAlly) ?? speakers[0]
  }

  const lower = text.trim().toLowerCase()
  const isGreeting =
    /\b(gl\s*hf|glhf|gl|hf|good\s*luck|have\s*fun|hi|hello|hey)\b/i.test(lower) ||
    /(你好|您好|嗨|哈喽|早安|晚上好|多多指教|请多指教|祝好运|开打|来战)/.test(lower)
  const isGg =
    /^(gg|gg\s*wp|ggwp|good\s*game|wp|well\s*played)[!！.。~～?？\s]*$/i.test(lower) ||
    /(承让|打得好|好局|精彩|我认输|投了|我投了)/.test(lower)
  const isAllyTactical =
    speaker.isAlly &&
    /(进攻|总攻|推进|冲|一波|支援|救命|帮我|协防|防守|看家|回防|小心|空投)/.test(lower)
  const isBanter =
    /^(\?|？)+$/.test(lower) ||
    /(在吗|人机|电脑|你是谁|什么族|什么阵营|慢点|别打|手下留情|饶命)/.test(lower)

  let category = ''
  let cooldownSec = 14
  let line = ''

  if (isGg) {
    category = 'gg'
    cooldownSec = 10
    if (!speaker.isAlly && hasAnyActiveCheat(frame)) {
      line = pickLine(CHEATED_GG_LINES[presentationRace(speaker.race)], seed)
    } else if (!speaker.isAlly && isAiHeavilyBehind(frame, speaker.team)) {
      line = pickLine(LOSING_GG_LINES[presentationRace(speaker.race)], seed)
    } else {
      line = pickLine(NORMAL_GG_LINES[presentationRace(speaker.race)], seed)
    }
  } else if (isGreeting) {
    category = 'greeting'
    cooldownSec = 18
    line = pickLine(speaker.isAlly ? ALLY_GREETINGS[presentationRace(speaker.race)] : ENEMY_GREETINGS[presentationRace(speaker.race)], seed)
  } else if (isAllyTactical) {
    category = 'tactical'
    cooldownSec = 8
    line = pickLine(ALLY_TACTICAL_LINES[presentationRace(speaker.race)], seed)
  } else if (isBanter && !speaker.isAlly) {
    category = 'banter'
    cooldownSec = 15
    line = pickLine(ENEMY_BANTER_LINES[presentationRace(speaker.race)], seed)
  } else if (scope === 'whisper') {
    category = 'whisper'
    cooldownSec = 8
    line = speaker.isAlly
      ? pickLine(ALLY_TACTICAL_LINES[presentationRace(speaker.race)], seed)
      : pickLine(ENEMY_BANTER_LINES[presentationRace(speaker.race)], seed)
  }

  if (!category || !line) return undefined
  const key = `${speaker.team}:${category}`
  const lastAt = cooldowns.get(key)
  if (lastAt !== undefined && nowSec - lastAt < cooldownSec) return undefined

  const selfTeam = viewerTeamOf(frame)
  return {
    delaySec: 0.85 + (Math.abs(seed) % 4) * 0.18,
    category: key,
    sender: speaker.name,
    senderTeam: speaker.team,
    side: speaker.side,
    color: speaker.color,
    scope: replyScope,
    ...(replyScope === 'whisper' ? {targetTeam: selfTeam, targetName: '指挥官'} : {}),
    text: line,
  }
}
