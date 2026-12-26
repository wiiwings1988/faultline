import {
  HZ,
  colorForTeam,
  sideOfTeam,
  viewerTeamOf,
  type Frame,
  type MatchPlayerInfo,
  type Sc2Race,
} from '../../domain/shared.ts'
import type {ChatChannelScope, RoomChatEntry} from '../../application/contracts.ts'
import type {ConsoleView as HudView} from '../console.ts'
import {raceTitle} from '../roster.ts'
import {key} from './controls.ts'

export type ChatRecipientOption = {
  readonly key: string
  readonly scope: ChatChannelScope
  readonly targetTeam?: number
  readonly targetName?: string
  readonly badge: string
  readonly placeholder: string
  readonly tone: 'all' | 'allies' | 'whisper'
}

export type ChatLogFilter = 'all' | 'chat' | 'tactical'

const HOLD_MS = 8500
const FADE_MS = 1600
const TOTAL_VISIBLE_MS = HOLD_MS + FADE_MS
const MAX_FLOATING_CLOSED = 6
const MAX_FLOATING_OPEN = 9

export const QUICK_TACTICAL_PHRASES: readonly {readonly label: string; readonly text: string}[] = [
  {label: 'GL HF', text: 'GL HF!'},
  {label: 'GG', text: 'GG'},
  {label: '请求支援', text: '请求友军支援！'},
  {label: '准备总攻', text: '主力已成型，准备协同推进！'},
  {label: '小心绕后/空投', text: '注意防空与侧翼绕后！'},
  {label: '开分矿', text: '正在扩张分基地，请协助掩护。'},
]

export function escapeChatHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

export function formatMatchClock(tick = 0): string {
  const seconds = Math.max(0, Math.floor(tick / HZ))
  return [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2, '0')).join(':')
}

export function buildChatRecipients(v: HudView): ChatRecipientOption[] {
  const f = v.frame
  const selfTeam = viewerTeamOf(f)
  const options: ChatRecipientOption[] = [
    {
      key: 'all',
      scope: 'all',
      badge: '[所有人]',
      placeholder: v.isRemote
        ? '发送给所有人（按 / 呼出指令菜单）…'
        : '输入消息或秘籍，按 / 呼出指令菜单…',
      tone: 'all',
    },
    {
      key: 'allies',
      scope: 'allies',
      badge: '[盟友]',
      placeholder: '发送给同阵营盟友（按 / 呼出指令菜单）…',
      tone: 'allies',
    },
  ]

  if (f.players?.length) {
    for (const p of f.players) {
      if (p.team === selfTeam) continue
      options.push({
        key: `whisper:${p.team}`,
        scope: 'whisper',
        targetTeam: p.team,
        targetName: p.name,
        badge: `[致 ${p.name}]`,
        placeholder: `私聊给 ${p.name}（按 / 呼出指令菜单）…`,
        tone: 'whisper',
      })
    }
  } else if (!v.isRemote && !f.campaign && v.aiProfile !== 'none') {
    const aiTeam = selfTeam === 0 ? 1 : 0
    options.push({
      key: `whisper:${aiTeam}`,
      scope: 'whisper',
      targetTeam: aiTeam,
      targetName: '电脑 AI',
      badge: '[致 电脑 AI]',
      placeholder: '私聊给电脑 AI（按 / 呼出指令菜单）…',
      tone: 'whisper',
    })
  }
  return options
}

export function defaultRecipientKeyForMatch(frame: Frame): string {
  const selfTeam = viewerTeamOf(frame)
  const selfSide = frame.viewerSide ?? sideOfTeam(selfTeam)
  const hasTeammate = Boolean(
    frame.players?.some((p: MatchPlayerInfo) => p.team !== selfTeam && p.side === selfSide),
  )
  return hasTeammate ? 'allies' : 'all'
}

export function formatEntryBadge(entry: RoomChatEntry, viewerTeam: number): {label: string; cls: string} {
  if (entry.system) return {label: '[系统]', cls: 'sys'}
  if (entry.ping) {
    const pCls = entry.ping.kind === 'attack' ? 'ping-atk' : entry.ping.kind === 'defend' ? 'ping-def' : 'ping'
    return {label: '[信号]', cls: pCls}
  }
  if (entry.scope === 'whisper') {
    if (entry.senderTeam === viewerTeam && entry.targetName) {
      return {label: `[致 ${entry.targetName}]`, cls: 'whisper'}
    }
    return {label: '[私聊]', cls: 'whisper'}
  }
  if (entry.scope === 'allies') return {label: '[盟友]', cls: 'allies'}
  return {label: '[所有人]', cls: 'all'}
}

export function resolveSenderColor(entry: RoomChatEntry): string {
  if (entry.system) return '#ebc586'
  if (entry.color) return entry.color
  if (entry.senderTeam !== undefined) return colorForTeam(entry.senderTeam)
  if (entry.side === 1) return '#ff5f4c'
  if (entry.side === 0) return '#4ea4ff'
  return '#e6e1d3'
}

/**
 * StarCraft-style lower-left click-through floating message feed.
 * New lines hold for 8.5s and fade over 1.6s; opening the Enter chat bar temporarily reveals recent history.
 */
export class BattleChatFeed {
  private readonly host: HTMLElement
  private readonly seenAtMs = new Map<number, number>()
  private readonly rowNodes = new Map<number, HTMLElement>()
  private lastOpen = false
  private lastIdsSig = ''
  private lastMatchResetTick = -1

  constructor(host: HTMLElement) {
    this.host = host
  }

  reset(): void {
    this.seenAtMs.clear()
    this.rowNodes.clear()
    this.lastIdsSig = ''
    this.host.replaceChildren()
  }

  render(v: HudView, chatBarOpen: boolean, nowMs = performance.now()): void {
    const entries = v.chatEntries ?? []
    if (v.frame.tick < this.lastMatchResetTick || (entries.length === 0 && this.seenAtMs.size > 0)) {
      this.reset()
    }
    this.lastMatchResetTick = v.frame.tick

    if (!entries.length) {
      if (this.lastIdsSig) {
        this.lastIdsSig = ''
        this.rowNodes.clear()
        this.host.replaceChildren()
      }
      this.host.hidden = true
      return
    }

    for (let i = 0; i < entries.length; i++) {
      const id = entries[i].id
      if (!this.seenAtMs.has(id)) {
        this.seenAtMs.set(id, nowMs)
      }
    }
    if (this.seenAtMs.size > 160) {
      const keep = new Set(entries.map(e => e.id))
      for (const k of this.seenAtMs.keys()) {
        if (!keep.has(k)) this.seenAtMs.delete(k)
      }
    }

    const viewerTeam = viewerTeamOf(v.frame)
    let visible: RoomChatEntry[]
    if (chatBarOpen) {
      visible = entries.slice(-MAX_FLOATING_OPEN)
    } else {
      const fresh: RoomChatEntry[] = []
      for (let i = Math.max(0, entries.length - 14); i < entries.length; i++) {
        const entry = entries[i]
        const age = nowMs - (this.seenAtMs.get(entry.id) ?? nowMs)
        if (age < TOTAL_VISIBLE_MS) fresh.push(entry)
      }
      visible = fresh.slice(-MAX_FLOATING_CLOSED)
    }

    if (!visible.length) {
      if (this.lastIdsSig) {
        this.lastIdsSig = ''
        this.rowNodes.clear()
        this.host.replaceChildren()
      }
      this.host.hidden = true
      return
    }

    this.host.hidden = false
    const idsSig = `${viewerTeam}|${visible.map(e => e.id).join(',')}`
    if (idsSig !== this.lastIdsSig || chatBarOpen !== this.lastOpen) {
      this.lastIdsSig = idsSig
      this.lastOpen = chatBarOpen
      this.rowNodes.clear()
      const frag = document.createDocumentFragment()
      for (const entry of visible) {
        const row = document.createElement('div')
        const badge = formatEntryBadge(entry, viewerTeam)
        row.className = `hud-chat-line ${badge.cls}`
        const clock = formatMatchClock(entry.matchTick ?? v.frame.tick)
        const color = escapeChatHtml(resolveSenderColor(entry))
        if (entry.system) {
          row.innerHTML =
            `<time class="chat-line-time">${clock}</time>` +
            `<span class="chat-line-tag ${badge.cls}">${escapeChatHtml(badge.label)}</span>` +
            `<span class="chat-line-text sys">${escapeChatHtml(entry.text)}</span>`
        } else {
          row.innerHTML =
            `<time class="chat-line-time">${clock}</time>` +
            `<span class="chat-line-tag ${badge.cls}">${escapeChatHtml(badge.label)}</span>` +
            `<b class="chat-line-sender" style="color:${color}">${escapeChatHtml(entry.sender)}:</b>` +
            `<span class="chat-line-text">${escapeChatHtml(entry.text)}</span>`
        }
        this.rowNodes.set(entry.id, row)
        frag.append(row)
      }
      this.host.replaceChildren(frag)
    }

    for (const entry of visible) {
      const node = this.rowNodes.get(entry.id)
      if (!node) continue
      if (chatBarOpen) {
        if (node.style.opacity !== '1') node.style.opacity = '1'
        continue
      }
      const age = Math.max(0, nowMs - (this.seenAtMs.get(entry.id) ?? nowMs))
      const alpha = age <= HOLD_MS ? 1 : Math.max(0, 1 - (age - HOLD_MS) / FADE_MS)
      const quantized = alpha >= 0.995 ? '1' : alpha.toFixed(2)
      if (node.style.opacity !== quantized) node.style.opacity = quantized
    }
  }
}

function buildMuteParticipants(v: HudView): Array<{
  readonly team: number
  readonly name: string
  readonly raceLabel: string
  readonly sideLabel: string
  readonly color: string
  readonly isSelf: boolean
  readonly muted: boolean
}> {
  const f = v.frame
  const selfTeam = viewerTeamOf(f)
  const selfSide = f.viewerSide ?? sideOfTeam(selfTeam)
  const muted = v.mutedTeams ?? new Set<number>()
  if (f.players?.length) {
    return f.players.map(p => ({
      team: p.team,
      name: p.name,
      raceLabel: raceTitle(p.race, p.rosterMode),
      sideLabel: p.team === selfTeam ? '你' : p.side === selfSide ? '盟友' : '敌方',
      color: p.color || colorForTeam(p.team),
      isSelf: p.team === selfTeam,
      muted: muted.has(p.team),
    }))
  }
  if (f.campaign) return []
  const selfRace = v.scenario === 'sc2' ? (f.playerRace ?? v.playerRace ?? 'terran') : 'terran'
  const foeRace = v.scenario === 'sc2' ? (f.aiRace ?? v.aiRace ?? 'terran') : 'terran'
  const list = [{
    team: selfTeam,
    name: '指挥官',
    raceLabel: raceTitle(selfRace, f.rosterMode ?? v.rosterMode),
    sideLabel: '你',
    color: colorForTeam(selfTeam),
    isSelf: true,
    muted: false,
  }]
  if (v.aiProfile !== 'none' || !v.isRemote) {
    const enemyTeam = selfTeam === 0 ? 1 : 0
    list.push({
      team: enemyTeam,
      name: '电脑 AI',
      raceLabel: raceTitle(foeRace, f.aiRosterMode ?? f.rosterMode ?? v.rosterMode),
      sideLabel: '敌方',
      color: colorForTeam(enemyTeam),
      isSelf: false,
      muted: muted.has(enemyTeam),
    })
  }
  return list
}

function renderChatLogRowsHtml(v: HudView, filter: ChatLogFilter): string {
  const viewerTeam = viewerTeamOf(v.frame)
  const all = v.chatEntries ?? []
  const filtered = all.filter(entry => {
    if (filter === 'chat') return !entry.system && !entry.ping
    if (filter === 'tactical') return Boolean(entry.system || entry.ping)
    return true
  })
  if (!filtered.length) {
    return `<div class="chat-log-empty">暂无相关记录。局内按 <kbd>Enter</kbd> 发送消息（<kbd>Shift+Enter</kbd> 所有人 · <kbd>Ctrl+Enter</kbd> 盟友 · <kbd>Tab</kbd> 切换频道），按 <kbd>Alt</kbd> + 点击地面或小地图发送战术信号。</div>`
  }
  return filtered.map(entry => {
    const clock = formatMatchClock(entry.matchTick ?? 0)
    const badge = formatEntryBadge(entry, viewerTeam)
    const color = escapeChatHtml(resolveSenderColor(entry))
    const jumpBtn = entry.ping
      ? key(
          `chat-jump:${Math.round(entry.ping.x)},${Math.round(entry.ping.y)}`,
          '定位信号位置',
          '移动镜头到该战术信号位置并返回战场',
          '定位',
          'chat-log-jump',
        )
      : ''
    if (entry.system) {
      return `<div class="chat-log-row sys">
        <time class="chat-log-time">${clock}</time>
        <span class="chat-line-tag ${badge.cls}">${escapeChatHtml(badge.label)}</span>
        <span class="chat-log-body sys">${escapeChatHtml(entry.text)}</span>
        ${jumpBtn}
      </div>`
    }
    return `<div class="chat-log-row ${badge.cls}">
      <time class="chat-log-time">${clock}</time>
      <span class="chat-line-tag ${badge.cls}">${escapeChatHtml(badge.label)}</span>
      <b class="chat-log-sender" style="color:${color}">${escapeChatHtml(entry.sender)}:</b>
      <span class="chat-log-body">${escapeChatHtml(entry.text)}</span>
      ${jumpBtn}
    </div>`
  }).join('')
}

function renderMuteStripHtml(v: HudView): string {
  const players = buildMuteParticipants(v)
  if (players.length <= 1) return ''
  const chips = players.map(p => {
    const dot = `<i class="chat-seat-dot" style="background:${escapeChatHtml(p.color)}"></i>`
    const meta = `<b>${escapeChatHtml(p.name)}</b><small>${escapeChatHtml(p.sideLabel)} · ${escapeChatHtml(p.raceLabel)}</small>`
    if (p.isSelf) {
      return `<span class="chat-seat-chip self">${dot}${meta}</span>`
    }
    const toggleBtn = key(
      `chat-mute:${p.team}`,
      p.muted ? `取消屏蔽 ${p.name}` : `屏蔽 ${p.name}`,
      p.muted ? '恢复接收该玩家的聊天与战术信号' : '屏蔽该玩家的局内文字与战术信号（Squelch）',
      p.muted ? '已屏蔽' : '屏蔽',
      'chat-mute-btn' + (p.muted ? ' muted' : ''),
    )
    return `<span class="chat-seat-chip${p.muted ? ' is-muted' : ''}">${dot}${meta}${toggleBtn}</span>`
  }).join('')
  return `<div class="chat-mute-strip" aria-label="参战玩家通讯与屏蔽">${chips}</div>`
}

export function renderChatLogModal(
  root: HTMLElement,
  v: HudView,
  activeRace: Sc2Race,
  filter: ChatLogFilter,
  onSubmitInline: (text: string, scope: ChatChannelScope, targetTeam?: number) => void,
): void {
  const title = activeRace === 'zerg'
    ? '主巢灵能回响 · 消息记录'
    : activeRace === 'protoss'
      ? '卡拉通讯矩阵 · 消息记录'
      : '战区通讯终端 · 消息记录'
  const recipients = buildChatRecipients(v)
  const optionsHtml = recipients.map(r =>
    `<option value="${escapeChatHtml(r.key)}">${escapeChatHtml(r.badge)}</option>`,
  ).join('')
  const tabBtn = (id: ChatLogFilter, label: string, tip: string) =>
    key(
      `chat-log-tab:${id}`,
      label,
      tip,
      `<span>${label}</span>`,
      'v19-btn pause-tab-btn' + (filter === id ? ' active amber' : ''),
    )

  const existing = root.querySelector<HTMLElement>('.chat-log-dialog')
  if (existing && existing.dataset.race === activeRace) {
    const tabsHost = existing.querySelector<HTMLElement>('.chat-log-tabs')
    if (tabsHost) {
      tabsHost.innerHTML =
        tabBtn('all', '全部记录', '显示玩家对话、战术信号与系统通知') +
        tabBtn('chat', '玩家对话', '仅显示玩家与电脑的文字对话') +
        tabBtn('tactical', '战术信号与系统', '仅显示盟友战术 Ping 与战区系统通知')
    }
    const muteHost = existing.querySelector<HTMLElement>('.chat-mute-host')
    if (muteHost) muteHost.innerHTML = renderMuteStripHtml(v)
    const listEl = existing.querySelector<HTMLElement>('.chat-log-list')
    if (listEl) {
      const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 36
      listEl.innerHTML = renderChatLogRowsHtml(v, filter)
      if (nearBottom) listEl.scrollTop = listEl.scrollHeight
    }
    const selectEl = existing.querySelector<HTMLSelectElement>('.chat-log-scope')
    if (selectEl && selectEl.options.length !== recipients.length) {
      const prev = selectEl.value
      selectEl.innerHTML = optionsHtml
      if (recipients.some(r => r.key === prev)) selectEl.value = prev
    }
    return
  }

  root.innerHTML = `<section role="dialog" aria-modal="true" class="pause-dialog chat-log-dialog v19-boiler-hazard" data-race="${activeRace}" aria-label="消息记录">
    <div class="v19-modal-titleplate v19-plate-box"><h2>${title}</h2></div>
    <nav class="pause-tabs chat-log-tabs" aria-label="消息记录筛选">
      ${tabBtn('all', '全部记录', '显示玩家对话、战术信号与系统通知')}
      ${tabBtn('chat', '玩家对话', '仅显示玩家与电脑的文字对话')}
      ${tabBtn('tactical', '战术信号与系统', '仅显示盟友战术 Ping 与战区系统通知')}
    </nav>
    <div class="pause-crt chat-log-crt v19-crt">
      <div class="chat-mute-host">${renderMuteStripHtml(v)}</div>
      <div class="chat-log-list">${renderChatLogRowsHtml(v, filter)}</div>
      <form class="chat-log-compose" autocomplete="off">
        <select class="chat-log-scope" aria-label="发送频道">${optionsHtml}</select>
        <input class="chat-log-input" type="text" maxlength="200" autocomplete="off" spellcheck="false"
          placeholder="在此直接发送消息（Enter 发送）…" aria-label="消息记录内快捷发言">
        <button type="submit" class="v19-btn amber chat-log-send">发送</button>
      </form>
    </div>
    <div class="pause-grid">
      <div class="v19-hazard-collar">
        ${key('close', '返回战场', 'Esc / F11　关闭消息记录返回战场', '返回战场 · F11', 'v19-btn amber pause-primary')}
      </div>
      ${key('battle-menu', '对局菜单', '切换至暂停与设置终端（F10）', '对局菜单 · F10', 'pause-util-btn')}
    </div>
  </section>`

  const listEl = root.querySelector<HTMLElement>('.chat-log-list')
  if (listEl) listEl.scrollTop = listEl.scrollHeight

  const form = root.querySelector<HTMLFormElement>('.chat-log-compose')
  const selectEl = root.querySelector<HTMLSelectElement>('.chat-log-scope')
  const inputEl = root.querySelector<HTMLInputElement>('.chat-log-input')
  if (selectEl) {
    const defKey = defaultRecipientKeyForMatch(v.frame)
    if (recipients.some(r => r.key === defKey)) selectEl.value = defKey
  }
  form?.addEventListener('keydown', e => {
    e.stopPropagation()
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault()
      inputEl?.blur()
    }
  })
  form?.addEventListener('submit', e => {
    e.preventDefault()
    const txt = inputEl?.value.trim() ?? ''
    if (!txt) return
    const selKey = selectEl?.value ?? 'all'
    if (selKey.startsWith('whisper:')) {
      const targetTeam = Number(selKey.slice(8))
      onSubmitInline(txt, 'whisper', Number.isFinite(targetTeam) ? targetTeam : undefined)
    } else {
      onSubmitInline(txt, selKey === 'allies' ? 'allies' : 'all')
    }
    if (inputEl) inputEl.value = ''
  })
}
