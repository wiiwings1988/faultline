import type {MatchmakingProposalState, RoomSeatRole, RoomSeatView, RoomStateSnapshot, SyncMode} from '../../../../application/contracts.ts'
import type {AiProfile, MatchRules, RosterMode} from '../../../../domain/shared.ts'
import {getCatalogMapById, getMapDomain, getMapTrack, type MapDomain, type MapTrack} from '../../../maps/map-library.ts'
import type {LocalMapSummary, RaceId} from '../../types.ts'
import {
  BRAINS,
  RACES, RACE_TITLE, hasCrosscraftPacks, RULES, RULE_TITLE, RULE_DESC,
  ROSTER_HINT,
  ROSTER_TITLE,
  SIDES,
  el,
  makeDefaultRoomName,
  mkBtn,
  plainMapTitle,
  raceBadge,
  resolveMapRef,
} from './helpers.ts'

export type CreateRoomDraft = {
  name: string
  teamSize: 1 | 2 | 3 | 4
  selectedMap: string
  localMap?: LocalMapSummary
  rosterMode: RosterMode
  race: RaceId
  rules: MatchRules
  syncMode: SyncMode
  fillCpu: boolean
  isPrivate: boolean
  password: string
}

export type CreateRoomCallbacks = {
  onOpenMapVault: (opts?: {domain?: MapDomain; track?: MapTrack}) => void
  onImportLocalMap: () => void
  onConfirm: (draft: CreateRoomDraft) => void
  onCancel?: () => void
}

function makeDialog(label: string, extraCls = ''): {
  dialog: HTMLDialogElement
  body: HTMLElement
  title: HTMLElement
  content: HTMLElement
  footer: HTMLElement
  close: () => void
} {
  const dialog = document.createElement('dialog')
  dialog.className = 'mp-dialog ' + extraCls
  dialog.setAttribute('aria-label', label)
  const body = el('section', 'mp-dialog-body v19-boiler-box')
  const header = el('header', 'mp-dialog-head')
  const title = el('h3', '', label)
  const closeBtn = mkBtn('×', 'v19-btn mp-dialog-close', '关闭')
  closeBtn.setAttribute('aria-label', '关闭')
  const close = () => { if (dialog.open) dialog.close() }
  closeBtn.onclick = close
  header.append(title, closeBtn)
  const content = el('div', 'mp-dialog-content')
  const footer = el('footer', 'mp-dialog-foot')
  body.append(header, content, footer)
  dialog.append(body)
  dialog.onclick = e => { if (e.target === dialog) close() }
  dialog.addEventListener('cancel', e => { e.preventDefault(); close() })
  return {dialog, body, title, content, footer, close}
}

export class CreateRoomDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly nameInput: HTMLInputElement
  private readonly pwInput: HTMLInputElement
  private readonly privToggle: HTMLInputElement
  private readonly fillToggle: HTMLInputElement
  private readonly mapNameEl: HTMLElement
  private readonly mapMetaEl: HTMLElement
  private readonly mapWarnEl: HTMLElement
  private readonly submitBtn: HTMLButtonElement
  private readonly sizeBtns = new Map<1 | 2 | 3 | 4, HTMLButtonElement>()
  private readonly rulesBtns = new Map<MatchRules, HTMLButtonElement>()
  private readonly raceBtns = new Map<RaceId, HTMLButtonElement>()
  private readonly rosterBtns = new Map<RosterMode, HTMLButtonElement>()
  private readonly syncBtns = new Map<SyncMode, HTMLButtonElement>()
  private readonly syncHintEl: HTMLElement
  private readonly rosterSec: HTMLElement

  private draft: CreateRoomDraft = {
    name: '',
    teamSize: 2,
    selectedMap: 'storm',
    rosterMode: 'custom',
    race: 'terran',
    rules: 'starcraft',
    syncMode: 'state',
    fillCpu: false,
    isPrivate: false,
    password: '',
  }

  constructor(private readonly cb: CreateRoomCallbacks) {
    const shell = makeDialog('创建多人联机房间', 'mp-create-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close

    // Room name
    const nameRow = el('label', 'mp-form-row')
    nameRow.append(el('span', 'mp-form-label', '房间名称'))
    this.nameInput = document.createElement('input')
    this.nameInput.type = 'text'
    this.nameInput.maxLength = 18
    this.nameInput.placeholder = '输入易辨识的战区名称'
    this.nameInput.oninput = () => { this.draft.name = this.nameInput.value }
    nameRow.append(this.nameInput)

    // Team size
    const sizeRow = el('div', 'mp-form-row')
    sizeRow.append(el('span', 'mp-form-label', '对战规模'))
    const sizeGrp = el('div', 'mp-btn-group')
    for (const sz of [1, 2, 3, 4] as const) {
      const b = mkBtn(`${sz}V${sz}`, 'v19-btn mp-seg-btn')
      b.onclick = () => {
        this.draft.teamSize = sz
        this.ensureMapCompatibleHint()
        this.syncUI()
      }
      this.sizeBtns.set(sz, b)
      sizeGrp.append(b)
    }
    sizeRow.append(sizeGrp)

    // Map selection card
    const mapRow = el('div', 'mp-form-row')
    mapRow.append(el('span', 'mp-form-label', '战区地图'))
    const mapBox = el('div', 'mp-draft-map-box')
    const mapInfo = el('div', 'mp-draft-map-info')
    this.mapNameEl = el('strong', '', '')
    this.mapMetaEl = el('small', '', '')
    this.mapWarnEl = el('div', 'mp-inline-warn', '')
    this.mapWarnEl.hidden = true
    mapInfo.append(this.mapNameEl, this.mapMetaEl, this.mapWarnEl)

    const mapBtns = el('div', 'mp-draft-map-btns')
    const switchBtn = mkBtn('切换地图', 'v19-btn amber mp-sm-btn', '打开战略地图档案库选择星际或魔兽地图')
    switchBtn.onclick = () => this.cb.onOpenMapVault()
    mapBtns.append(switchBtn)
    mapBox.append(mapInfo, mapBtns)
    mapRow.append(mapBox)

    // Race
    const rulesRow = el('div', 'mp-form-row')
    rulesRow.append(el('span', 'mp-form-label', '全场对战规则'))
    const rulesGroup = el('div', 'mp-btn-group')
    for (const rule of RULES) {
      const button = mkBtn(RULE_TITLE[rule] + ' · ' + RULE_DESC[rule], 'v19-btn mp-seg-btn')
      button.onclick = () => {
        this.draft.rules = rule
        this.syncUI()
      }
      this.rulesBtns.set(rule, button)
      rulesGroup.append(button)
    }
    rulesRow.append(rulesGroup)

    const raceRow = el('div', 'mp-form-row')
    raceRow.append(el('span', 'mp-form-label', '我的出战种族'))
    const raceGrp = el('div', 'mp-btn-group')
    for (const r of RACES) {
      const b = mkBtn(RACE_TITLE[r], 'v19-btn mp-seg-btn')
      b.prepend(raceBadge(r))
      b.onclick = () => {
        this.draft.race = r
        this.syncUI()
      }
      this.raceBtns.set(r, b)
      raceGrp.append(b)
    }
    raceRow.append(raceGrp)

    // Roster mode
    this.rosterSec = el('div', 'mp-form-row')
    this.rosterSec.append(el('span', 'mp-form-label', '我的人族编制'))
    const rosterGrp = el('div', 'mp-btn-group')
    for (const mode of ['sc2', 'custom'] as const) {
      const b = mkBtn(`${ROSTER_TITLE[mode]}（${ROSTER_HINT[mode]}）`, 'v19-btn mp-seg-btn')
      b.onclick = () => {
        this.draft.rosterMode = mode
        this.syncUI()
      }
      this.rosterBtns.set(mode, b)
      rosterGrp.append(b)
    }
    this.rosterSec.append(rosterGrp)

    // Sync mode (State Sync vs Lockstep Frame Sync)
    const syncRow = el('div', 'mp-form-row')
    syncRow.append(el('span', 'mp-form-label', '同步模式（局内可随时热切换）'))
    const syncGrp = el('div', 'mp-btn-group')
    const syncLabels: Record<SyncMode, string> = {
      state: '状态同步 · 权威服',
      lockstep: '帧同步 · 转发服（极省算力）',
    }
    for (const mode of ['state', 'lockstep'] as const) {
      const b = mkBtn(syncLabels[mode], 'v19-btn mp-seg-btn')
      b.onclick = () => {
        this.draft.syncMode = mode
        this.syncUI()
      }
      this.syncBtns.set(mode, b)
      syncGrp.append(b)
    }
    this.syncHintEl = el('small', 'mp-sync-hint', '')
    syncRow.append(syncGrp, this.syncHintEl)

    // Options row: Fill CPU + Private
    const optsRow = el('div', 'mp-checks-grid')
    const fillLbl = el('label', 'mp-check-card')
    this.fillToggle = document.createElement('input')
    this.fillToggle.type = 'checkbox'
    this.fillToggle.onchange = () => { this.draft.fillCpu = this.fillToggle.checked }
    const fillTxt = el('div', 'mp-check-copy')
    fillTxt.append(el('b', '', '默认填满电脑 AI'), el('small', '', '其余席位预置电脑，进房后可随时换成真人'))
    fillLbl.append(this.fillToggle, fillTxt)

    const privLbl = el('label', 'mp-check-card')
    this.privToggle = document.createElement('input')
    this.privToggle.type = 'checkbox'
    this.privToggle.onchange = () => { this.draft.isPrivate = this.privToggle.checked }
    const privTxt = el('div', 'mp-check-copy')
    privTxt.append(el('b', '', '设为私密房间'), el('small', '', '不在公开列表显示，仅靠房号或邀请链接加入'))
    privLbl.append(this.privToggle, privTxt)
    optsRow.append(fillLbl, privLbl)

    // Optional password
    const pwRow = el('label', 'mp-form-row')
    pwRow.append(el('span', 'mp-form-label', '房间密码（可选）'))
    this.pwInput = document.createElement('input')
    this.pwInput.type = 'text'
    this.pwInput.maxLength = 32
    this.pwInput.autocomplete = 'off'
    this.pwInput.placeholder = '留空表示无密码，任何人可加入'
    this.pwInput.oninput = () => { this.draft.password = this.pwInput.value }
    pwRow.append(this.pwInput)

    shell.content.append(nameRow, sizeRow, mapRow, ...(hasCrosscraftPacks ? [rulesRow] : []), raceRow, this.rosterSec, syncRow, optsRow, pwRow)

    const cancelBtn = mkBtn('取消', 'v19-btn')
    cancelBtn.onclick = () => { this.close(); this.cb.onCancel?.() }
    this.submitBtn = mkBtn('确认创建并进入房间', 'v19-btn amber')
    this.submitBtn.onclick = () => this.submit()
    shell.footer.append(cancelBtn, this.submitBtn)
  }

  get open(): boolean { return this.dialog.open }
  get currentDraft(): Readonly<CreateRoomDraft> { return this.draft }

  show(init: {
    playerName: string
    selectedMap: string
    localMap?: LocalMapSummary
    playerRace: RaceId
    rosterMode: RosterMode
  }): void {
    const startMap = init.selectedMap === 'lab' || init.selectedMap === 'training' ? 'ashes' : init.selectedMap
    const ref = resolveMapRef(startMap, init.localMap)
    const defaultSize: 1 | 2 | 3 | 4 = ref.starts >= 4 ? 2 : 1
    this.draft = {
      name: makeDefaultRoomName(init.playerName),
      teamSize: defaultSize,
      selectedMap: startMap,
      localMap: init.localMap,
      rosterMode: init.rosterMode,
      race: init.playerRace,
      rules: init.localMap?.region.crosscraft?.source === 'warcraft' && startMap === 'local' ? 'warcraft' : 'starcraft',
      syncMode: 'state',
      fillCpu: false,
      isPrivate: false,
      password: '',
    }
    this.nameInput.value = this.draft.name
    this.pwInput.value = ''
    this.privToggle.checked = false
    this.fillToggle.checked = false
    this.ensureMapCompatibleHint()
    this.syncUI()
    if (!this.dialog.open) this.dialog.showModal()
  }

  applyPickedMap(selectedMap: string, localMap?: LocalMapSummary): void {
    this.draft.selectedMap = selectedMap
    if (localMap) this.draft.localMap = localMap
    this.ensureMapCompatibleHint()
    this.syncUI()
  }

  close(): void {
    this.closeFn()
  }

  private ensureMapCompatibleHint(): void {
    // Only refresh warning state; never silently override user's picked map
    const ref = resolveMapRef(this.draft.selectedMap, this.draft.localMap)
    const needed = this.draft.teamSize * 2
    const lacking = ref.starts < needed
    this.mapWarnEl.hidden = !lacking
    if (lacking) {
      this.mapWarnEl.textContent = `出生点不足：需要至少 ${needed} 点（当前 ${ref.starts} 点），请点「切换地图」选择`
    }
  }

  private syncUI(): void {
    for (const [sz, b] of this.sizeBtns) {
      const sel = this.draft.teamSize === sz
      b.classList.toggle('amber', sel)
      b.setAttribute('aria-pressed', String(sel))
    }
    for (const [rule, button] of this.rulesBtns) {
      button.classList.toggle('amber', rule === this.draft.rules)
      button.setAttribute('aria-pressed', String(rule === this.draft.rules))
    }
    for (const [r, b] of this.raceBtns) {
      const sel = this.draft.race === r
      b.classList.toggle('amber', sel)
      b.setAttribute('aria-pressed', String(sel))
    }
    this.rosterSec.hidden = this.draft.race !== 'terran'
    for (const [mode, b] of this.rosterBtns) {
      const sel = this.draft.rosterMode === mode
      b.classList.toggle('amber', sel)
      b.setAttribute('aria-pressed', String(sel))
    }
    for (const [mode, b] of this.syncBtns) {
      const sel = this.draft.syncMode === mode
      b.classList.toggle('amber', sel)
      b.setAttribute('aria-pressed', String(sel))
    }
    this.syncHintEl.textContent = this.draft.syncMode === 'lockstep'
      ? '各端独立运行确定性模拟，服务器仅转发指令包（释放 >95% 服务器算力，局内暂停菜单可随时切回状态同步）'
      : '服务器权威运行游戏逻辑，防作弊且低端设备零负担（局内暂停菜单可随时热切至帧同步释放服务器算力）'

    const ref = resolveMapRef(this.draft.selectedMap, this.draft.localMap)
    const needed = this.draft.teamSize * 2
    const lacking = ref.starts < needed
    this.mapNameEl.textContent = plainMapTitle(ref.title)
    const cat = this.draft.selectedMap === 'local' && this.draft.localMap?.catalogId
      ? getCatalogMapById(this.draft.localMap.catalogId)
      : getCatalogMapById(this.draft.selectedMap)
    const isWcMap = cat ? getMapDomain(cat) === 'warcraft' : this.draft.localMap?.region.crosscraft?.source === 'warcraft'
    const isUgcMap = cat ? getMapTrack(cat) === 'ugc' : this.draft.selectedMap === 'local'
    this.mapMetaEl.textContent = `${ref.starts} 个出生点 · ${isWcMap ? '魔兽地图' : '星际地图'} · ${isUgcMap ? '用户 UGC' : '对战赛事'}`
    this.mapWarnEl.hidden = !lacking
    if (lacking) {
      this.mapWarnEl.textContent = `出生点不足：${this.draft.teamSize}V${this.draft.teamSize} 需要 ${needed} 点，当前仅 ${ref.starts} 点`
    }
    this.submitBtn.disabled = lacking
  }

  private submit(): void {
    const ref = resolveMapRef(this.draft.selectedMap, this.draft.localMap)
    if (ref.starts < this.draft.teamSize * 2) return
    this.close()
    this.cb.onConfirm({
      ...this.draft,
      name: this.nameInput.value.trim(),
      password: this.pwInput.value.trim(),
    })
  }
}

export class RoomSettingsDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly nameInput: HTMLInputElement
  private readonly syncRow: HTMLElement
  private readonly syncBtns = new Map<SyncMode, HTMLButtonElement>()
  private readonly privRow: HTMLElement
  private readonly privToggle: HTMLInputElement
  private readonly pwRow: HTMLElement
  private readonly pwInput: HTMLInputElement
  private readonly clearPwToggle: HTMLInputElement
  private readonly clearPwRow: HTMLElement
  private draftSyncMode: SyncMode = 'state'
  private isP2p = false
  private onSave?: (patch: {name: string; isPrivate?: boolean; password?: string | null; syncMode?: SyncMode}) => void

  constructor() {
    const shell = makeDialog('房间设置', 'mp-settings-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close

    const nameRow = el('label', 'mp-form-row')
    nameRow.append(el('span', 'mp-form-label', '房间名称'))
    this.nameInput = document.createElement('input')
    this.nameInput.type = 'text'
    this.nameInput.maxLength = 18
    nameRow.append(this.nameInput)

    this.syncRow = el('div', 'mp-form-row')
    this.syncRow.append(el('span', 'mp-form-label', '同步模式'))
    const syncGrp = el('div', 'mp-btn-group')
    const syncLabels: Record<SyncMode, string> = {
      state: '状态同步 · 权威服',
      lockstep: '帧同步 · 转发服（极省算力）',
    }
    for (const mode of ['state', 'lockstep'] as const) {
      const b = mkBtn(syncLabels[mode], 'v19-btn mp-seg-btn')
      b.onclick = () => {
        this.draftSyncMode = mode
        this.syncSyncBtns()
      }
      this.syncBtns.set(mode, b)
      syncGrp.append(b)
    }
    this.syncRow.append(syncGrp)

    const privLbl = this.privRow = el('label', 'mp-check-card')
    this.privToggle = document.createElement('input')
    this.privToggle.type = 'checkbox'
    const privTxt = el('div', 'mp-check-copy')
    privTxt.append(el('b', '', '设为私密房间'), el('small', '', '隐藏于公开大厅，仅可通过 6 位房号或邀请链接进入'))
    privLbl.append(this.privToggle, privTxt)

    const pwRow = this.pwRow = el('label', 'mp-form-row')
    pwRow.append(el('span', 'mp-form-label', '修改密码（留空表示不更改）'))
    this.pwInput = document.createElement('input')
    this.pwInput.type = 'text'
    this.pwInput.maxLength = 32
    this.pwInput.autocomplete = 'off'
    this.pwInput.placeholder = '输入新密码以启用或更换'
    pwRow.append(this.pwInput)

    this.clearPwRow = el('label', 'mp-check-card')
    this.clearPwToggle = document.createElement('input')
    this.clearPwToggle.type = 'checkbox'
    const clearTxt = el('div', 'mp-check-copy')
    clearTxt.append(el('b', '', '移除当前房间密码'), el('small', '', '勾选后保存将改为无密码开放进入'))
    this.clearPwRow.append(this.clearPwToggle, clearTxt)

    shell.content.append(nameRow, this.syncRow, privLbl, pwRow, this.clearPwRow)

    const cancel = mkBtn('取消', 'v19-btn')
    cancel.onclick = () => this.close()
    const save = mkBtn('保存设置', 'v19-btn amber')
    save.onclick = () => {
      const pw = this.pwInput.value.trim()
      const patch: {name: string; isPrivate?: boolean; password?: string | null; syncMode?: SyncMode} = {
        name: this.nameInput.value.trim(),
      }
      if (!this.isP2p) {
        patch.isPrivate = this.privToggle.checked
        patch.syncMode = this.draftSyncMode
        if (this.clearPwToggle.checked) patch.password = null
        else if (pw) patch.password = pw
      }
      this.close()
      this.onSave?.(patch)
    }
    shell.footer.append(cancel, save)
  }

  private syncSyncBtns(): void {
    for (const [mode, b] of this.syncBtns) {
      const sel = this.draftSyncMode === mode
      b.classList.toggle('amber', sel)
      b.setAttribute('aria-pressed', String(sel))
    }
  }

  get open(): boolean { return this.dialog.open }
  close(): void { this.closeFn() }

  show(
    room: RoomStateSnapshot,
    onSave: (patch: {name: string; isPrivate?: boolean; password?: string | null; syncMode?: SyncMode}) => void,
  ): void {
    this.onSave = onSave
    this.isP2p = room.transport === 'p2p'
    this.nameInput.value = room.name
    this.draftSyncMode = room.syncMode ?? 'state'
    this.syncSyncBtns()
    this.syncRow.hidden = this.isP2p
    this.privRow.hidden = this.isP2p
    this.pwRow.hidden = this.isP2p
    this.privToggle.checked = Boolean(room.isPrivate)
    this.pwInput.value = ''
    this.clearPwToggle.checked = false
    this.clearPwRow.hidden = this.isP2p || !room.hasPassword
    if (!this.dialog.open) this.dialog.showModal()
  }
}

export class PasswordJoinDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly descEl: HTMLElement
  private readonly errEl: HTMLElement
  private readonly pwInput: HTMLInputElement
  private pendingCode = ''
  private onSubmit?: (code: string, password: string) => void

  constructor() {
    const shell = makeDialog('输入房间密码', 'mp-pw-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close

    this.descEl = el('p', 'mp-dialog-note', '')
    const row = el('label', 'mp-form-row')
    row.append(el('span', 'mp-form-label', '房间密码'))
    this.pwInput = document.createElement('input')
    this.pwInput.type = 'password'
    this.pwInput.maxLength = 32
    this.pwInput.autocomplete = 'off'
    this.pwInput.placeholder = '输入密码后回车加入'
    this.pwInput.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        this.submit()
      }
    }
    row.append(this.pwInput)
    this.errEl = el('div', 'mp-inline-warn', '')
    this.errEl.hidden = true
    shell.content.append(this.descEl, row, this.errEl)

    const cancel = mkBtn('取消', 'v19-btn')
    cancel.onclick = () => this.close()
    const ok = mkBtn('验证并加入', 'v19-btn amber')
    ok.onclick = () => this.submit()
    shell.footer.append(cancel, ok)
  }

  get open(): boolean { return this.dialog.open }
  get code(): string { return this.pendingCode }
  close(): void { this.closeFn() }

  show(code: string, title: string, errorText: string, onSubmit: (code: string, password: string) => void): void {
    this.pendingCode = code
    this.onSubmit = onSubmit
    this.descEl.textContent = `目标房间：${title}（#${code}）`
    this.errEl.hidden = !errorText
    this.errEl.textContent = errorText
    this.pwInput.value = ''
    if (!this.dialog.open) this.dialog.showModal()
    this.pwInput.focus()
  }

  private submit(): void {
    const pw = this.pwInput.value.trim()
    if (!pw) {
      this.errEl.hidden = false
      this.errEl.textContent = '请输入房间密码'
      this.pwInput.focus()
      return
    }
    this.close()
    this.onSubmit?.(this.pendingCode, pw)
  }
}

export class SeatEditorDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly titleEl: HTMLElement
  private readonly contentEl: HTMLElement
  private readonly footerEl: HTMLElement

  constructor() {
    const shell = makeDialog('席位配置', 'mp-seat-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close
    this.titleEl = shell.title
    this.contentEl = shell.content
    this.footerEl = shell.footer
  }

  get open(): boolean { return this.dialog.open }
  close(): void { this.closeFn() }

  show(
    seat: RoomSeatView,
    room: RoomStateSnapshot,
    isMe: boolean,
    isHost: boolean,
    actions: {
      onUpdate: (patch: {
        team: number
        role?: RoomSeatRole
        race?: RaceId | 'random'
        rosterMode?: RosterMode
        aiProfile?: Exclude<AiProfile, 'none'>
        takeSeat?: boolean
        kick?: boolean
        transferHost?: boolean
      }) => void
    },
  ): void {
    this.titleEl.textContent = `${SIDES[seat.side]} · ${seat.slotIndex}号席`
    this.contentEl.replaceChildren()
    this.footerEl.replaceChildren()

    const addGroup = <T extends string>(
      label: string,
      map: Partial<Record<T, string>>,
      selected: T,
      onPick: (k: T) => void,
      badges = false,
    ) => {
      const sec = el('div', 'mp-form-row')
      sec.append(el('span', 'mp-form-label', label))
      const grp = el('div', 'mp-btn-group')
      for (const k of Object.keys(map) as T[]) {
        if (badges && !hasCrosscraftPacks && k.startsWith('wc_')) continue
        const b = mkBtn(map[k]!, 'v19-btn mp-seg-btn' + (k === selected ? ' amber' : ''))
        if (badges) b.prepend(raceBadge(k as RaceId | 'random'))
        b.onclick = () => {
          Array.from(grp.children).forEach(node => node.classList.remove('amber'))
          b.classList.add('amber')
          onPick(k)
        }
        grp.append(b)
      }
      sec.append(grp)
      this.contentEl.append(sec)
      return sec
    }

    const cancel = mkBtn('取消', 'v19-btn')
    cancel.onclick = () => this.close()

    // Case 1: Editing own seat (race + roster)
    if (isMe) {
      let draftRace: RaceId | 'random' = seat.race
      let draftRoster: RosterMode = seat.rosterMode ?? room.rosterMode
      const syncRoster = () => {
        rosterSec.hidden = !seat.rosterMode || (draftRace !== 'terran' && draftRace !== 'random')
        rosterSec.querySelector('.mp-form-label')!.textContent = draftRace === 'random' ? `抽到${RACE_TITLE.terran}时使用` : '我的人族编制'
      }
      addGroup<RaceId | 'random'>('出战种族', RACE_TITLE, draftRace, k => {
        draftRace = k
        syncRoster()
      }, true)
      const rosterSec = addGroup<RosterMode>('我的人族编制', ROSTER_TITLE, draftRoster, k => {
        draftRoster = k
      })
      syncRoster()

      const ok = mkBtn('保存配置', 'v19-btn amber')
      ok.onclick = () => {
        this.close()
        actions.onUpdate({team: seat.team, race: draftRace, rosterMode: draftRoster})
      }
      this.footerEl.append(cancel, ok)
      this.dialog.showModal()
      return
    }

    // Case 2: Host managing another human player (transfer host / kick)
    if (isHost && seat.role === 'human') {
      this.contentEl.append(
        el('p', 'mp-dialog-note', `指挥官：${seat.name} · ${RACE_TITLE[seat.race]}（${seat.ready ? '已准备' : '未准备'}）`),
        el('p', 'mp-dialog-sub', '你可以将房主权限移交给该玩家，或将其移出当前房间。'),
      )
      const transferBtn = mkBtn('移交房主权限', 'v19-btn amber')
      transferBtn.onclick = () => {
        this.close()
        actions.onUpdate({team: seat.team, transferHost: true})
      }
      const kickBtn = mkBtn('移出房间', 'v19-btn mp-danger-btn')
      kickBtn.onclick = () => {
        this.close()
        actions.onUpdate({team: seat.team, kick: true})
      }
      this.footerEl.append(cancel, transferBtn, kickBtn)
      this.dialog.showModal()
      return
    }

    // Case 3: Host editing open / empty / cpu seat
    if (isHost) {
      let draftRole: 'open' | 'cpu' | 'empty' = seat.role === 'human' ? 'open' : seat.role
      let draftRace: RaceId | 'random' = seat.race
      let draftProfile: Exclude<AiProfile, 'none'> = seat.aiProfile
      let draftRoster: RosterMode = seat.rosterMode ?? room.rosterMode
      let raceRow!: HTMLElement
      let rosterRow!: HTMLElement
      let aiRow!: HTMLElement
      const syncVis = () => {
        const isCpu = draftRole === 'cpu'
        raceRow.hidden = !isCpu
        aiRow.hidden = !isCpu
        rosterRow.hidden = !isCpu || !seat.rosterMode || (draftRace !== 'terran' && draftRace !== 'random')
        rosterRow.querySelector('.mp-form-label')!.textContent = draftRace === 'random' ? `电脑抽到${RACE_TITLE.terran}时使用` : '电脑人族编制'
      }
      addGroup<'open' | 'cpu' | 'empty'>('席位类型', {open: '开放入座', cpu: '电脑 AI', empty: '关闭席位'}, draftRole, k => {
        draftRole = k
        syncVis()
      })
      raceRow = addGroup<RaceId | 'random'>('电脑种族', RACE_TITLE, draftRace, k => {
        draftRace = k
        syncVis()
      }, true)
      rosterRow = addGroup<RosterMode>('电脑人族编制', ROSTER_TITLE, draftRoster, k => {
        draftRoster = k
      })
      aiRow = addGroup<keyof typeof BRAINS>('电脑 AI 策略', BRAINS, draftProfile, k => {
        draftProfile = k
      })
      const moveRow = el('div', 'mp-form-row')
      const moveBtn = mkBtn('我自己换到此席位', 'v19-btn')
      moveBtn.onclick = () => {
        this.close()
        actions.onUpdate({team: seat.team, takeSeat: true})
      }
      moveRow.append(moveBtn)
      this.contentEl.append(moveRow)
      syncVis()

      const ok = mkBtn('保存席位', 'v19-btn amber')
      ok.onclick = () => {
        this.close()
        actions.onUpdate({
          team: seat.team,
          role: draftRole,
          ...(draftRole === 'cpu' ? {race: draftRace, rosterMode: draftRoster, aiProfile: draftProfile} : {}),
        })
      }
      this.footerEl.append(cancel, ok)
      this.dialog.showModal()
    }
  }
}

export class MatchProposalDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly titleEl: HTMLElement
  private readonly mapEl: HTMLElement
  private readonly rosterEl: HTMLElement
  private readonly progressFill: HTMLElement
  private readonly timerEl: HTMLElement
  private readonly acceptedEl: HTMLElement
  private readonly acceptBtn: HTMLButtonElement
  private readonly declineBtn: HTMLButtonElement
  private current?: MatchmakingProposalState
  private timerId = 0

  constructor(private readonly cb: {
    onAccept: (proposalId: string) => void
    onDecline: (proposalId: string) => void
  }) {
    const shell = makeDialog('匹配成功 · 请确认出战', 'mp-proposal-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close
    this.titleEl = shell.title

    const crt = el('div', 'mp-proposal-crt v19-crt')
    this.mapEl = el('strong', 'mp-proposal-map', '')
    this.rosterEl = el('div', 'mp-proposal-roster', '')
    this.acceptedEl = el('div', 'mp-proposal-accepted', '')
    crt.append(this.mapEl, this.rosterEl, this.acceptedEl)

    const barWrap = el('div', 'mp-proposal-bar-wrap')
    const barTrack = el('div', 'mp-proposal-bar')
    this.progressFill = el('i', '')
    barTrack.append(this.progressFill)
    this.timerEl = el('span', 'mp-proposal-timer', '10 秒')
    barWrap.append(barTrack, this.timerEl)

    shell.content.append(crt, barWrap)

    this.declineBtn = mkBtn('拒绝', 'v19-btn mp-danger-btn')
    this.declineBtn.onclick = () => {
      if (this.current) this.cb.onDecline(this.current.proposalId)
    }
    this.acceptBtn = mkBtn('接受出战', 'v19-btn amber mp-proposal-accept')
    this.acceptBtn.onclick = () => {
      if (this.current && !this.current.acceptedByMe) this.cb.onAccept(this.current.proposalId)
    }
    shell.footer.append(this.declineBtn, this.acceptBtn)
  }

  get open(): boolean { return this.dialog.open }

  sync(proposal: MatchmakingProposalState | null): void {
    this.current = proposal ?? undefined
    if (!proposal) {
      this.stopTimer()
      this.closeFn()
      return
    }
    this.titleEl.textContent = `匹配成功 · ${proposal.teamSize}V${proposal.teamSize}`
    this.mapEl.textContent = `随机战区：${plainMapTitle(proposal.mapTitle)}`
    this.rosterEl.textContent = proposal.cpuFillCount > 0
      ? `阵容构成：${proposal.totalHumans} 名真人玩家 + ${proposal.cpuFillCount} 名电脑 AI 补位（阵营随机分配）`
      : `阵容构成：${proposal.totalHumans} 名真人玩家全员匹配（阵营随机分配）`
    this.acceptedEl.textContent = `确认进度：${proposal.acceptedCount} / ${proposal.totalHumans}`
    this.acceptBtn.textContent = proposal.acceptedByMe ? '✓ 已确认，等待其他玩家…' : '接受出战'
    this.acceptBtn.disabled = proposal.acceptedByMe
    this.declineBtn.disabled = false

    this.updateBar()
    this.startTimer()
    if (!this.dialog.open) this.dialog.showModal()
  }

  close(): void {
    this.stopTimer()
    this.closeFn()
  }

  private startTimer(): void {
    if (this.timerId) return
    this.timerId = window.setInterval(() => this.updateBar(), 120)
  }

  private stopTimer(): void {
    if (!this.timerId) return
    window.clearInterval(this.timerId)
    this.timerId = 0
  }

  private updateBar(): void {
    if (!this.current) return
    const leftMs = Math.max(0, this.current.expiresAt - Date.now())
    const pct = Math.min(100, Math.max(0, (leftMs / 10_000) * 100))
    this.progressFill.style.width = `${pct.toFixed(1)}%`
    this.timerEl.textContent = `${Math.ceil(leftMs / 1000)} 秒`
  }
}

export class P2pHandshakeDialog {
  readonly dialog: HTMLDialogElement
  private readonly closeFn: () => void
  private readonly titleEl: HTMLElement
  private readonly contentEl: HTMLElement
  private readonly footerEl: HTMLElement

  constructor(private readonly cb: {
    onCreateOffer: () => Promise<string>
    onAcceptAnswer: (answerCode: string) => Promise<void>
    onJoinOffer: (offerCode: string) => Promise<string>
    onCopy: (text: string, label: string) => void
  }) {
    const shell = makeDialog('无服 P2P 直连握手', 'mp-p2p-dialog')
    this.dialog = shell.dialog
    this.closeFn = shell.close
    this.titleEl = shell.title
    this.contentEl = shell.content
    this.footerEl = shell.footer
  }

  get open(): boolean { return this.dialog.open }
  close(): void { this.closeFn() }

  showHost(connectedPeers: number, existingOffer = ''): void {
    this.titleEl.textContent = `无服 P2P 邀请直连（已连 ${connectedPeers} 名访客）`
    this.contentEl.replaceChildren()
    this.footerEl.replaceChildren()

    const intro = el(
      'p',
      'mp-dialog-note',
      '无需任何服务器，浏览器之间通过 WebRTC 直连并运行确定性帧同步（可重复邀请多名好友，最多支持 4V4）。',
    )

    const step1 = el('div', 'mp-p2p-step')
    step1.append(el('span', 'mp-form-label', '第 1 步 · 生成邀请码并发给好友'))
    const offerArea = document.createElement('textarea')
    offerArea.className = 'mp-p2p-textarea'
    offerArea.readOnly = true
    offerArea.rows = 3
    offerArea.placeholder = '点击下方「生成邀请码」获取直连邀请码…'
    offerArea.value = existingOffer
    const step1Btns = el('div', 'mp-p2p-btn-row')
    const genBtn = mkBtn(existingOffer ? '重新生成邀请码' : '⚡ 生成邀请码', 'v19-btn amber')
    const copyBtn = mkBtn('复制邀请码', 'v19-btn')
    copyBtn.disabled = !existingOffer
    step1Btns.append(genBtn, copyBtn)
    step1.append(offerArea, step1Btns)

    const step2 = el('div', 'mp-p2p-step')
    step2.append(el('span', 'mp-form-label', '第 2 步 · 粘贴好友返回的应答码并连接'))
    const answerArea = document.createElement('textarea')
    answerArea.className = 'mp-p2p-textarea'
    answerArea.rows = 3
    answerArea.placeholder = '粘贴好友发回的 SC3P2P1... 应答码'
    const acceptBtn = mkBtn('确认建立 P2P 直连', 'v19-btn amber')
    step2.append(answerArea, acceptBtn)

    const statusEl = el('div', 'mp-p2p-status', '')
    statusEl.hidden = true

    const setStatus = (msg: string, isErr = false) => {
      statusEl.hidden = !msg
      statusEl.textContent = msg
      statusEl.classList.toggle('error', isErr)
    }

    const doGenerate = async () => {
      genBtn.disabled = true
      setStatus('正在收集本地与 NAT 网络地址（约 1 秒）…')
      try {
        const code = await this.cb.onCreateOffer()
        offerArea.value = code
        copyBtn.disabled = false
        setStatus('邀请码已生成！请复制发给好友，等待对方发回应答码。')
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err), true)
      } finally {
        genBtn.disabled = false
      }
    }
    genBtn.onclick = () => { void doGenerate() }
    copyBtn.onclick = () => {
      if (offerArea.value) this.cb.onCopy(offerArea.value, 'P2P 邀请码')
    }
    acceptBtn.onclick = () => {
      const code = answerArea.value.trim()
      if (!code) {
        setStatus('请先粘贴好友发回的应答码', true)
        answerArea.focus()
        return
      }
      acceptBtn.disabled = true
      setStatus('正在完成 WebRTC 握手并开启直连通道…')
      void this.cb.onAcceptAnswer(code).then(() => {
        answerArea.value = ''
        offerArea.value = ''
        copyBtn.disabled = true
        setStatus('握手完成！好友将在 1 秒内自动入座；如需再邀下一位好友，可再次点击「生成邀请码」。')
      }).catch(err => {
        setStatus(err instanceof Error ? err.message : String(err), true)
      }).finally(() => {
        acceptBtn.disabled = false
      })
    }

    this.contentEl.append(intro, step1, step2, statusEl)
    const doneBtn = mkBtn('关闭', 'v19-btn')
    doneBtn.onclick = () => this.close()
    this.footerEl.append(doneBtn)
    if (!this.dialog.open) this.dialog.showModal()
    if (!existingOffer) void doGenerate()
  }

  showGuest(): void {
    this.titleEl.textContent = '加入无服 P2P 房间（帧同步）'
    this.contentEl.replaceChildren()
    this.footerEl.replaceChildren()

    const intro = el(
      'p',
      'mp-dialog-note',
      '粘贴房主发来的 P2P 邀请码生成你的应答码；将应答码发给房主粘贴后，将自动进入房间整备室。',
    )

    const step1 = el('div', 'mp-p2p-step')
    step1.append(el('span', 'mp-form-label', '第 1 步 · 粘贴房主的邀请码'))
    const offerArea = document.createElement('textarea')
    offerArea.className = 'mp-p2p-textarea'
    offerArea.rows = 3
    offerArea.placeholder = '粘贴房主发来的 SC3P2P1... 邀请码'
    const genAnswerBtn = mkBtn('⚡ 解析邀请码并生成应答码', 'v19-btn amber')
    step1.append(offerArea, genAnswerBtn)

    const step2 = el('div', 'mp-p2p-step')
    step2.hidden = true
    step2.append(el('span', 'mp-form-label', '第 2 步 · 复制此应答码发给房主（房主粘贴后自动入房）'))
    const answerArea = document.createElement('textarea')
    answerArea.className = 'mp-p2p-textarea'
    answerArea.readOnly = true
    answerArea.rows = 3
    const copyBtn = mkBtn('一键复制应答码', 'v19-btn amber')
    step2.append(answerArea, copyBtn)

    const statusEl = el('div', 'mp-p2p-status', '')
    statusEl.hidden = true
    const setStatus = (msg: string, isErr = false) => {
      statusEl.hidden = !msg
      statusEl.textContent = msg
      statusEl.classList.toggle('error', isErr)
    }

    genAnswerBtn.onclick = () => {
      const code = offerArea.value.trim()
      if (!code) {
        setStatus('请先粘贴房主发来的邀请码', true)
        offerArea.focus()
        return
      }
      genAnswerBtn.disabled = true
      setStatus('正在解析邀请码并收集网络地址（约 1 秒）…')
      void this.cb.onJoinOffer(code).then(answerCode => {
        answerArea.value = answerCode
        step2.hidden = false
        setStatus('应答码已生成！请复制发给房主，房主确认后会自动进入房间。')
      }).catch(err => {
        setStatus(err instanceof Error ? err.message : String(err), true)
      }).finally(() => {
        genAnswerBtn.disabled = false
      })
    }
    copyBtn.onclick = () => {
      if (answerArea.value) this.cb.onCopy(answerArea.value, 'P2P 应答码')
    }

    this.contentEl.append(intro, step1, step2, statusEl)
    const cancelBtn = mkBtn('关闭', 'v19-btn')
    cancelBtn.onclick = () => this.close()
    this.footerEl.append(cancelBtn)
    if (!this.dialog.open) this.dialog.showModal()
    offerArea.focus()
  }
}
