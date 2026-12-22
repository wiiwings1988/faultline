import type {MapId} from '../../../../domain/shared.ts'
import {
  COMPETITIVE_SUBFILTERS,
  MAP_CATEGORY_META,
  applyClassicCatalogMap,
  downloadMapPack,
  formatByteSize,
  getCachedClassicPreview,
  getCatalogMapById,
  getCatalogMaps,
  getCategoryDisplayName,
  getMapPackById,
  getMapPacks,
  isMapReadyLocal,
  isPackInstalled,
  loadClassicPreviewRegion,
  reconcileInstalledMapPacks,
  type CatalogMapEntry,
  type CompetitiveSubFilter,
  type MapPackSpec,
  type MapPoolCategory,
} from '../../../maps/map-library.ts'
import {escapeHtml} from '../../shared/top-bar.ts'
import type {UIPageContext, UISharedState} from '../../types.ts'
import {drawRadar} from './tactical.mjs'

export type PlayerCountFilter = 'all' | '2' | '3-4' | '5-8'

export interface ActiveLobbyMapSpec {
  readonly title: string
  readonly sizeLabel: string
  readonly startsLabel: string
  readonly resourceLabel: string
  readonly terrainLabel: string
}

/** Resolves the 4-item telemetry summary shown right underneath the Versus Lobby's CRT radar screen. */
export function resolveActiveLobbyMapSpec(state: Readonly<UISharedState>): ActiveLobbyMapSpec {
  if (state.selectedMap === 'local' && state.localMap) {
    const lm = state.localMap
    const catEntry = lm.catalogId ? getCatalogMapById(lm.catalogId) : undefined
    const sizeLabel = lm.sizeLabel ?? catEntry?.sizeLabel ?? '128×128'
    const starts = lm.starts ?? catEntry?.starts ?? 2
    const minerals = lm.minerals ?? catEntry?.minerals ?? 0
    const vents = lm.vents ?? catEntry?.vents ?? 0
    const era = lm.era ?? catEntry?.era ?? '风暴地貌'
    const cat = lm.categoryLabel ?? catEntry?.subtagLabel ?? '本地导入'
    return {
      title: lm.catalogId ? lm.name : '本地 · ' + lm.name.replace(/\.(scm|scx|json)$/i, ''),
      sizeLabel,
      startsLabel: `${starts} 出生点`,
      resourceLabel: `${minerals}矿 · ${vents}气`,
      terrainLabel: `${era} · ${cat}`,
    }
  }
  const official = getCatalogMapById(state.selectedMap) ?? getCatalogMapById('ashes')!
  return {
    title: official.title,
    sizeLabel: official.sizeLabel,
    startsLabel: `${official.starts} 出生点`,
    resourceLabel: `${official.minerals}矿 · ${official.vents}气`,
    terrainLabel: `${official.era} · 官方自带`,
  }
}

function drawLockedPackRadarPlaceholder(canvas: HTMLCanvasElement, entry: CatalogMapEntry, pack?: MapPackSpec): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const rect = canvas.getBoundingClientRect()
  if (rect.width >= 60 && rect.height >= 60) {
    const rw = Math.round(rect.width)
    const rh = Math.round(rect.height)
    if (canvas.width !== rw || canvas.height !== rh) {
      canvas.width = rw
      canvas.height = rh
    }
  }
  const cw = canvas.width, ch = canvas.height
  ctx.clearRect(0, 0, cw, ch)
  ctx.fillStyle = '#040a06'
  ctx.fillRect(0, 0, cw, ch)

  const pad = 12
  const aspect = entry.widthTiles / Math.max(1, entry.heightTiles)
  let mw = cw - pad * 2
  let mh = Math.round(mw / aspect)
  if (mh > ch - pad * 2) {
    mh = ch - pad * 2
    mw = Math.round(mh * aspect)
  }
  const ox = Math.floor((cw - mw) / 2)
  const oy = Math.floor((ch - mh) / 2)

  ctx.fillStyle = 'rgba(16, 38, 22, 0.55)'
  ctx.fillRect(ox, oy, mw, mh)
  ctx.strokeStyle = 'rgba(154, 212, 142, 0.16)'
  ctx.lineWidth = 1
  const step = Math.max(18, Math.round(Math.min(mw, mh) / 6))
  ctx.beginPath()
  for (let x = ox + step; x < ox + mw; x += step) { ctx.moveTo(x + 0.5, oy); ctx.lineTo(x + 0.5, oy + mh) }
  for (let y = oy + step; y < oy + mh; y += step) { ctx.moveTo(ox, y + 0.5); ctx.lineTo(ox + mw, y + 0.5) }
  ctx.stroke()

  ctx.strokeStyle = 'rgba(218, 178, 102, 0.48)'
  ctx.strokeRect(ox + 0.5, oy + 0.5, mw - 1, mh - 1)

  ctx.fillStyle = '#d9c394'
  ctx.textAlign = 'center'
  ctx.font = '700 13px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.fillText('地形分卷尚未下载', cw / 2, ch / 2 - 14)
  ctx.fillStyle = '#9db894'
  ctx.font = '500 11.5px "DIN Alternate","PingFang SC",sans-serif'
  ctx.fillText(`${entry.sizeLabel} · ${entry.starts}出生点 · ${entry.minerals}矿 / ${entry.vents}气`, cw / 2, ch / 2 + 7)
  if (pack) {
    ctx.fillStyle = '#c5ab70'
    ctx.fillText(`下载「${pack.name}」(${formatByteSize(pack.approxBytes)}) 后实时渲染雷达`, cw / 2, ch / 2 + 26)
  }
}

export class VersusMapVaultController {
  private open = false
  private viewMode: 'maps' | 'packs' = 'maps'
  private category: MapPoolCategory = 'builtin'
  private compSubFilter: CompetitiveSubFilter = 'all'
  private playerFilter: PlayerCountFilter = 'all'
  private onlyReady = false
  private query = ''
  private pageLimit = 100
  private focusedMapId = 'ashes'
  private downloadingPacks = new Map<string, {pct: number, loadedBytes: number, totalBytes: number}>()
  private previewLoadingId: string | null = null
  private previewError = ''
  private hostEl?: HTMLElement
  private ctx?: UIPageContext
  private onRequestLocalFile?: () => void
  private renderToken = 0
  private lastRowClick?: {id: string, at: number}

  get isOpen(): boolean {
    return this.open
  }

  attach(hostEl: HTMLElement, ctx: UIPageContext, onRequestLocalFile: () => void): void {
    this.hostEl = hostEl
    this.ctx = ctx
    this.onRequestLocalFile = onRequestLocalFile
    if (this.open) {
      this.mountShell()
      this.refreshBody()
    } else {
      this.hostEl.hidden = true
      this.hostEl.replaceChildren()
    }
  }

  updateContext(ctx: UIPageContext): void {
    this.ctx = ctx
  }

  openModal(): void {
    if (!this.hostEl || !this.ctx) return
    this.open = true
    this.previewError = ''
    const {state} = this.ctx
    if (state.selectedMap === 'local' && state.localMap?.catalogId) {
      this.focusedMapId = state.localMap.catalogId
    } else if (state.selectedMap !== 'local' && state.selectedMap !== 'training') {
      this.focusedMapId = state.selectedMap
    }
    this.hostEl.hidden = false
    this.mountShell()
    this.refreshBody()
    void reconcileInstalledMapPacks(this.ctx.services).then(() => {
      if (this.open) this.refreshBody()
    })
  }

  closeModal(): void {
    if (!this.open) return
    this.open = false
    if (this.hostEl) {
      this.hostEl.hidden = true
      this.hostEl.replaceChildren()
    }
  }

  private getFilteredMaps(): readonly CatalogMapEntry[] {
    const all = getCatalogMaps()
    const q = this.query.trim().toLowerCase()
    const list = all.filter(m => {
      if (this.category === 'builtin') {
        if (!m.featured) return false
      } else if (m.category !== this.category) {
        return false
      }
      if (this.category === 'competitive' && this.compSubFilter !== 'all') {
        if (m.subtag !== this.compSubFilter) return false
      }
      if (this.playerFilter === '2' && m.starts !== 2) return false
      if (this.playerFilter === '3-4' && (m.starts < 3 || m.starts > 4)) return false
      if (this.playerFilter === '5-8' && m.starts < 5) return false
      if (this.onlyReady && !isMapReadyLocal(m)) return false
      if (q && !m.searchKey.includes(q)) return false
      return true
    })
    // Put already-ready maps (official + pre-bundled representatives + downloaded packs) first inside every tab
    return list.slice().sort((a, b) => Number(isMapReadyLocal(b)) - Number(isMapReadyLocal(a)))
  }

  private countCategory(cat: MapPoolCategory): number {
    const all = getCatalogMaps()
    if (cat === 'builtin') return all.filter(m => m.featured).length
    return all.filter(m => m.category === cat).length
  }

  private mountShell(): void {
    if (!this.hostEl) return
    this.hostEl.innerHTML = `
      <div class="v19-map-vault-backdrop" data-vault-backdrop="true">
        <section class="v19-map-vault v19-boiler-box" role="dialog" aria-modal="true" aria-label="战略地图档案库与扩展包下载器">
          <header class="vault-header">
            <div class="vault-title-group">
              <h2>战略地图档案库</h2>
              <span class="vault-subtitle" data-vault-summary></span>
            </div>
            <div class="vault-header-actions">
              <button type="button" class="v19-btn vault-mode-btn" data-vault-cmd="toggle-packs"></button>
              <button type="button" class="v19-btn vault-import-btn" data-vault-cmd="import-local">
                <b>导入本地 SCM/SCX/JSON</b>
              </button>
              <button type="button" class="v19-btn vault-close-btn" data-vault-cmd="close" aria-label="关闭地图档案库">
                <b>× 关闭</b>
              </button>
            </div>
          </header>

          <nav class="vault-filter-bar" aria-label="地图分类与玩法筛选">
            <div class="vault-cat-tabs" data-vault-cats></div>
            <div class="vault-comp-subbar" data-vault-comp-sub hidden></div>
            <div class="vault-subfilters">
              <div class="vault-player-pills" data-vault-players></div>
              <button type="button" class="vault-pill-btn" data-vault-cmd="toggle-ready-only"></button>
              <label class="vault-search-box">
                <span class="vault-search-icon" aria-hidden="true">⌕</span>
                <input type="search" class="vault-search-input" autocomplete="off" spellcheck="false"
                  placeholder="搜索地图名、玩法标签或地貌（如 Fighting Spirit / 失落神庙 / 富矿 / 观战 / 沙漠）…"
                  value="${escapeHtml(this.query)}">
              </label>
            </div>
          </nav>

          <div class="vault-workspace">
            <div class="vault-left-pane" data-vault-left></div>
            <aside class="vault-right-pane" data-vault-right></aside>
          </div>

          <footer class="vault-room-sync-dock" aria-label="联机房间地图自动同步预留区">
            <div class="room-sync-badge">🔒 暂未开放</div>
            <div class="room-sync-copy">
              <strong>联机房间 · 地图自动同步功能区</strong>
              <span>加入他人对战房间时，终端将核对房主所选地图指纹（SHA-256），若本地未安装则自动触发对应地图分块下载并同步战术预览。</span>
            </div>
            <div class="room-sync-status">待接入多人房间</div>
          </footer>
        </section>
      </div>`

    const root = this.hostEl
    const searchInput = root.querySelector<HTMLInputElement>('.vault-search-input')
    searchInput?.addEventListener('input', () => {
      this.query = searchInput.value
      this.pageLimit = 100
      if (this.viewMode !== 'maps') this.viewMode = 'maps'
      this.refreshBody()
    })

    root.onclick = e => {
      const target = e.target as HTMLElement
      if (target.dataset.vaultBackdrop === 'true') {
        this.ctx?.services.playSound('click')
        this.closeModal()
        return
      }
      const btn = target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (!btn) return

      const cat = btn.dataset.vaultCat as MapPoolCategory | undefined
      if (cat) {
        this.ctx?.services.playSound('click')
        this.viewMode = 'maps'
        this.category = cat
        this.pageLimit = 100
        this.refreshBody()
        return
      }

      const compSub = btn.dataset.vaultCompSub as CompetitiveSubFilter | undefined
      if (compSub) {
        this.ctx?.services.playSound('click')
        this.viewMode = 'maps'
        this.compSubFilter = compSub
        this.pageLimit = 100
        this.refreshBody()
        return
      }

      const pf = btn.dataset.vaultPlayer as PlayerCountFilter | undefined
      if (pf) {
        this.ctx?.services.playSound('click')
        this.viewMode = 'maps'
        this.playerFilter = pf
        this.pageLimit = 100
        this.refreshBody()
        return
      }

      const mapId = btn.dataset.vaultMap
      if (mapId) {
        this.ctx?.services.playSound('click')
        const now = performance.now()
        const isDouble = this.lastRowClick?.id === mapId && now - this.lastRowClick.at < 420
        this.lastRowClick = {id: mapId, at: now}
        this.focusedMapId = mapId
        this.previewError = ''
        const entry = getCatalogMapById(mapId)
        if (isDouble && entry && isMapReadyLocal(entry)) {
          void this.confirmMapSelection(entry)
          return
        }
        this.refreshBody()
        return
      }

      const dlPackId = btn.dataset.vaultDownloadPack
      if (dlPackId) {
        const autoApplyId = btn.dataset.vaultApplyAfter || undefined
        this.ctx?.services.playSound('play')
        void this.triggerPackDownload(dlPackId, autoApplyId)
        return
      }

      const cmd = btn.dataset.vaultCmd
      if (cmd === 'close') {
        this.ctx?.services.playSound('click')
        this.closeModal()
        return
      }
      if (cmd === 'import-local') {
        this.ctx?.services.playSound('popup')
        this.onRequestLocalFile?.()
        return
      }
      if (cmd === 'toggle-packs') {
        this.ctx?.services.playSound('click')
        this.viewMode = this.viewMode === 'packs' ? 'maps' : 'packs'
        this.refreshBody()
        return
      }
      if (cmd === 'toggle-ready-only') {
        this.ctx?.services.playSound('click')
        this.onlyReady = !this.onlyReady
        this.pageLimit = 100
        this.refreshBody()
        return
      }
      if (cmd === 'load-more') {
        this.ctx?.services.playSound('click')
        this.pageLimit += 120
        this.refreshBody()
        return
      }
      if (cmd === 'apply-focused') {
        const entry = getCatalogMapById(this.focusedMapId)
        if (entry) {
          this.ctx?.services.playSound('play')
          void this.confirmMapSelection(entry)
        }
      }
    }
  }

  private async triggerPackDownload(packId: string, autoApplyMapId?: string): Promise<void> {
    if (this.downloadingPacks.has(packId) || !this.ctx) return
    const spec = getMapPackById(packId)
    if (!spec) return
    this.previewError = ''
    this.downloadingPacks.set(packId, {pct: 3, loadedBytes: 0, totalBytes: spec.approxBytes})
    this.refreshBody()
    try {
      await downloadMapPack(this.ctx.services, packId, (pct, loadedBytes, totalBytes) => {
        this.downloadingPacks.set(packId, {
          pct,
          loadedBytes,
          totalBytes: totalBytes || spec.approxBytes,
        })
        if (this.open) this.refreshBody()
      })
      this.downloadingPacks.delete(packId)
      if (autoApplyMapId && this.ctx) {
        const target = getCatalogMapById(autoApplyMapId)
        if (target && isMapReadyLocal(target)) {
          await loadClassicPreviewRegion(this.ctx.services, target)
        }
      }
      if (this.open) this.refreshBody()
    } catch (err) {
      this.downloadingPacks.delete(packId)
      this.previewError = '地图包下载失败：' + (err instanceof Error ? err.message : String(err))
      this.ctx?.services.playSound('error')
      if (this.open) this.refreshBody()
    }
  }

  private async confirmMapSelection(entry: CatalogMapEntry): Promise<void> {
    if (!this.ctx) return
    if (entry.kind === 'official' && entry.officialMapId) {
      this.ctx.patchState({selectedMap: entry.officialMapId as MapId, lobbyError: false})
      this.closeModal()
      return
    }
    try {
      this.previewLoadingId = entry.id
      this.refreshBody()
      await applyClassicCatalogMap(this.ctx.services, entry)
      this.previewLoadingId = null
      this.ctx.patchState({selectedMap: 'local', lobbyError: false})
      this.closeModal()
    } catch (err) {
      this.previewLoadingId = null
      this.previewError = '地图地形解析失败：' + (err instanceof Error ? err.message : String(err))
      this.ctx.services.playSound('error')
      this.refreshBody()
    }
  }

  refreshBody(): void {
    const root = this.hostEl
    if (!root || !this.open) return

    const allMaps = getCatalogMaps()
    const readyCount = allMaps.filter(m => isMapReadyLocal(m)).length
    const allPacks = getMapPacks().filter(p => !p.builtin)
    const installedExpandCount = allPacks.filter(p => isPackInstalled(p.id)).length

    const summaryEl = root.querySelector<HTMLElement>('[data-vault-summary]')
    if (summaryEl) {
      summaryEl.textContent = `已就绪 ${readyCount} / ${allMaps.length} 张地图 · 扩展包已装 ${installedExpandCount} / ${allPacks.length}`
    }

    const modeBtn = root.querySelector<HTMLButtonElement>('[data-vault-cmd="toggle-packs"]')
    if (modeBtn) {
      modeBtn.classList.toggle('amber', this.viewMode === 'packs')
      modeBtn.innerHTML = `<b>${this.viewMode === 'packs' ? '← 返回地图列表' : `扩展包管理 (${installedExpandCount}/${allPacks.length})`}</b>`
    }

    const catsEl = root.querySelector<HTMLElement>('[data-vault-cats]')
    if (catsEl) {
      catsEl.innerHTML = MAP_CATEGORY_META.map(c => {
        const active = this.viewMode === 'maps' && this.category === c.id
        const cnt = this.countCategory(c.id)
        return `<button type="button" class="vault-cat-tab${active ? ' active' : ''}" data-vault-cat="${c.id}">
          <b>${c.label}</b><small>${cnt}</small>
        </button>`
      }).join('')
    }

    const compSubEl = root.querySelector<HTMLElement>('[data-vault-comp-sub]')
    if (compSubEl) {
      const showSub = this.viewMode === 'maps' && this.category === 'competitive'
      compSubEl.hidden = !showSub
      if (showSub) {
        const compAll = allMaps.filter(m => m.category === 'competitive')
        compSubEl.innerHTML = COMPETITIVE_SUBFILTERS.map(sf => {
          const cnt = sf.id === 'all' ? compAll.length : compAll.filter(m => m.subtag === sf.id).length
          const active = this.compSubFilter === sf.id
          return `<button type="button" class="vault-pill-btn${active ? ' active' : ''}" data-vault-comp-sub="${sf.id}">
            ${sf.label} (${cnt})
          </button>`
        }).join('')
      }
    }

    const playersEl = root.querySelector<HTMLElement>('[data-vault-players]')
    if (playersEl) {
      const pOpts: readonly [PlayerCountFilter, string][] = [
        ['all', '全部人数'],
        ['2', '2人单挑'],
        ['3-4', '3–4人'],
        ['5-8', '5–8人混战'],
      ]
      playersEl.innerHTML = pOpts.map(([id, label]) =>
        `<button type="button" class="vault-pill-btn${this.playerFilter === id ? ' active' : ''}" data-vault-player="${id}">${label}</button>`,
      ).join('')
    }

    const readyBtn = root.querySelector<HTMLButtonElement>('[data-vault-cmd="toggle-ready-only"]')
    if (readyBtn) {
      readyBtn.classList.toggle('active', this.onlyReady)
      readyBtn.textContent = this.onlyReady ? '✓ 仅看已就绪' : '仅看已就绪'
    }

    const filtered = this.getFilteredMaps()
    let focused = getCatalogMapById(this.focusedMapId)
    if (!focused || (this.viewMode === 'maps' && filtered.length > 0 && !filtered.some(m => m.id === focused!.id))) {
      focused = filtered[0] ?? focused ?? allMaps[0]
      if (focused) this.focusedMapId = focused.id
    }

    const leftEl = root.querySelector<HTMLElement>('[data-vault-left]')
    const rightEl = root.querySelector<HTMLElement>('[data-vault-right]')
    if (!leftEl || !rightEl) return

    const prevScroll = leftEl.querySelector<HTMLElement>('.vault-map-list, .vault-packs-grid')?.scrollTop ?? 0
    if (this.viewMode === 'packs') {
      leftEl.innerHTML = this.renderPacksManagerHtml()
    } else {
      leftEl.innerHTML = this.renderMapListHtml(filtered, focused?.id)
    }
    const nextScrollEl = leftEl.querySelector<HTMLElement>('.vault-map-list, .vault-packs-grid')
    if (nextScrollEl && prevScroll > 0) nextScrollEl.scrollTop = prevScroll

    rightEl.innerHTML = focused ? this.renderDossierHtml(focused) : ''
    if (focused) {
      void this.paintDossierRadar(rightEl, focused)
    }
  }

  private renderCategoryPackBanner(): string {
    if (this.category === 'builtin') return ''
    const missingPacks = getMapPacks().filter(p => {
      if (p.builtin || isPackInstalled(p.id) || p.category !== this.category) return false
      if (this.category === 'competitive' && this.compSubFilter !== 'all') {
        if (this.compSubFilter === 'melee') return p.id === 'pack-competitive-melee'
        return p.id === 'pack-competitive-pro'
      }
      return true
    })
    if (!missingPacks.length) return ''
    return missingPacks.map(pack => {
      const dl = this.downloadingPacks.get(pack.id)
      if (dl) {
        return `<div class="vault-pack-banner downloading">
          <div class="pack-banner-info">
            <strong>正在下载 · ${escapeHtml(pack.name)}</strong>
            <span>${dl.pct}% · ${formatByteSize(dl.loadedBytes)} / ${formatByteSize(dl.totalBytes)}</span>
          </div>
          <div class="vault-dl-bar"><i style="width:${dl.pct}%"></i></div>
        </div>`
      }
      return `<div class="vault-pack-banner">
        <div class="pack-banner-info">
          <strong>扩展包可下载 · ${escapeHtml(pack.name)}</strong>
          <span>含 ${pack.mapCount} 张地图 · 约 ${formatByteSize(pack.approxBytes)}（顶部代表图已预置可直接试玩）</span>
        </div>
        <button type="button" class="v19-btn amber pack-banner-btn" data-vault-download-pack="${pack.id}">
          <b>⬇ 下载此包</b>
        </button>
      </div>`
    }).join('')
  }

  private renderMapListHtml(list: readonly CatalogMapEntry[], focusedId?: string): string {
    const banner = this.renderCategoryPackBanner()
    if (!list.length) {
      return `${banner}<div class="vault-empty-hint">当前筛选条件下没有匹配的地图。可清空搜索词或取消「仅看已就绪」查看待下载地图包。</div>`
    }
    const visible = list.slice(0, this.pageLimit)
    const activeLobbyCatalogId = this.ctx?.state.selectedMap === 'local'
      ? this.ctx.state.localMap?.catalogId
      : this.ctx?.state.selectedMap

    const rowsHtml = visible.map(m => {
      const isFocused = m.id === focusedId
      const isCurrent = m.id === activeLobbyCatalogId
      const ready = isMapReadyLocal(m)
      const statusHtml = m.kind === 'official'
        ? '<em class="map-tag official">官方自带</em>'
        : isCurrent
          ? '<em class="map-tag current">当前出战</em>'
          : ready
            ? '<em class="map-tag ready">✓ 已就绪</em>'
            : '<em class="map-tag pending">⬇ 待下载</em>'
      return `<button type="button" class="vault-map-row${isFocused ? ' active' : ''}${ready ? '' : ' locked-pack'}"
        data-vault-map="${m.id}" title="单击预览地图参数 · 双击已就绪地图直接选定">
        <span class="map-row-players" data-p="${m.starts}">${m.starts}P</span>
        <span class="map-row-main">
          <b>${escapeHtml(m.title)}</b>
          <small>[${escapeHtml(m.subtagLabel)}] ${m.sizeLabel} · ${escapeHtml(m.era)} · ${m.minerals}矿 / ${m.vents}气</small>
        </span>
        ${statusHtml}
      </button>`
    }).join('')

    const moreBtn = list.length > this.pageLimit
      ? `<button type="button" class="v19-btn vault-more-btn" data-vault-cmd="load-more">
          <b>加载更多地图（当前显示 ${visible.length} / ${list.length} 张）</b>
        </button>`
      : ''

    return `${banner}<div class="vault-map-list">${rowsHtml}${moreBtn}</div>`
  }

  private renderPacksManagerHtml(): string {
    const packs = getMapPacks()
    const cards = packs.map(p => {
      const installed = isPackInstalled(p.id)
      const dl = this.downloadingPacks.get(p.id)
      const actionHtml = p.builtin
        ? '<span class="pack-card-pill builtin">随端预置 · 已激活</span>'
        : dl
          ? `<div class="pack-card-progress">
              <span>正在下载 ${dl.pct}% (${formatByteSize(dl.loadedBytes)} / ${formatByteSize(dl.totalBytes)})</span>
              <div class="vault-dl-bar"><i style="width:${dl.pct}%"></i></div>
            </div>`
          : installed
            ? '<span class="pack-card-pill installed">✓ 已下载并缓存就绪</span>'
            : `<button type="button" class="v19-btn amber pack-card-dl-btn" data-vault-download-pack="${p.id}">
                <b>⬇ 下载地图包 (${formatByteSize(p.approxBytes)})</b>
              </button>`
      return `<article class="vault-pack-card${installed ? ' installed' : ''}">
        <div class="pack-card-head">
          <strong>${escapeHtml(p.name)}</strong>
          <small>${p.mapCount} 张地图 · ${formatByteSize(p.approxBytes)}</small>
        </div>
        <p class="pack-card-desc">${escapeHtml(p.desc)}</p>
        <div class="pack-card-foot">${actionHtml}</div>
      </article>`
    }).join('')
    return `<div class="vault-packs-grid">${cards}</div>`
  }

  private renderDossierHtml(entry: CatalogMapEntry): string {
    const ready = isMapReadyLocal(entry)
    const pack = getMapPackById(entry.packId)
    const dl = pack ? this.downloadingPacks.get(pack.id) : undefined
    const catLabel = getCategoryDisplayName(entry.category)

    let ctaHtml = ''
    if (dl) {
      ctaHtml = `<div class="dossier-dl-box">
        <div class="dossier-dl-meta">正在下载「${escapeHtml(pack!.name)}」… ${dl.pct}%</div>
        <div class="vault-dl-bar"><i style="width:${dl.pct}%"></i></div>
      </div>`
    } else if (ready) {
      const busy = this.previewLoadingId === entry.id
      ctaHtml = `<button type="button" class="v19-btn amber dossier-apply-btn" data-vault-cmd="apply-focused" ${busy ? 'disabled' : ''}>
        <b>${busy ? '正在解析地形…' : '✓ 选定此地图出战'}</b>
      </button>`
    } else if (pack) {
      ctaHtml = `<button type="button" class="v19-btn amber dossier-apply-btn"
        data-vault-download-pack="${pack.id}" data-vault-apply-after="${entry.id}">
        <b>⬇ 下载所属扩展包并预览 (${formatByteSize(pack.approxBytes)})</b>
      </button>`
    }

    const errHtml = this.previewError
      ? `<div class="dossier-error" role="alert">${escapeHtml(this.previewError)}</div>`
      : ''

    return `
      <div class="dossier-radar-frame v19-crt">
        <div class="dossier-radar-head">
          <strong>${escapeHtml(entry.title)}</strong>
          <span>${ready ? '实时等高线雷达' : '扩展包待下载'}</span>
        </div>
        <canvas class="vault-preview-canvas" width="292" height="236" aria-label="所选地图地形等高线与矿点预览"></canvas>
        <div class="dossier-radar-legend">
          <span><i class="dot spawn"></i>出生点</span>
          <span><i class="dot mineral"></i>晶矿簇</span>
          <span><i class="dot gas"></i>瓦斯井</span>
          <span><i class="dot cliff"></i>高地坡口</span>
        </div>
      </div>

      <dl class="vault-spec-grid">
        <div><dt>战场尺寸</dt><dd>${entry.sizeLabel} 格</dd></div>
        <div><dt>出生点位</dt><dd>${entry.starts} 处基地点</dd></div>
        <div><dt>晶矿储量</dt><dd>${entry.minerals} 簇晶矿</dd></div>
        <div><dt>高能瓦斯</dt><dd>${entry.vents} 座气井</dd></div>
        <div><dt>地貌 / 格式</dt><dd>${escapeHtml(entry.era)} · ${escapeHtml(entry.format)}</dd></div>
        <div><dt>玩法归类</dt><dd>${escapeHtml(entry.subtagLabel)}</dd></div>
      </dl>

      <p class="dossier-brief">${escapeHtml(entry.brief)}（所属：${escapeHtml(catLabel)}）</p>
      <div class="dossier-hash">地图校验指纹：<code>${escapeHtml(entry.sha12)}</code> · 原始档案：<code>${escapeHtml(entry.rawName)}</code></div>
      ${errHtml}
      <div class="dossier-cta-row">${ctaHtml}</div>`
  }

  private async paintDossierRadar(rightEl: HTMLElement, entry: CatalogMapEntry): Promise<void> {
    const canvas = rightEl.querySelector<HTMLCanvasElement>('.vault-preview-canvas')
    if (!canvas) return
    if (entry.kind === 'official' && entry.officialMapId) {
      drawRadar(canvas, {entry}, [], this.ctx?.state.playerRace)
      return
    }
    if (!isMapReadyLocal(entry)) {
      drawLockedPackRadarPlaceholder(canvas, entry, getMapPackById(entry.packId))
      return
    }
    const cached = getCachedClassicPreview(entry.id)
    if (cached) {
      drawRadar(canvas, {entry, region: cached}, [], this.ctx?.state.playerRace)
      return
    }
    if (!this.ctx) return
    const token = ++this.renderToken
    try {
      const region = await loadClassicPreviewRegion(this.ctx.services, entry)
      if (!this.open || token !== this.renderToken || this.focusedMapId !== entry.id) return
      const liveCanvas = this.hostEl?.querySelector<HTMLCanvasElement>('.vault-preview-canvas')
      if (liveCanvas) drawRadar(liveCanvas, {entry, region}, [], this.ctx?.state.playerRace)
    } catch (err) {
      if (!this.open || token !== this.renderToken) return
      drawLockedPackRadarPlaceholder(canvas, entry, getMapPackById(entry.packId))
      console.warn('Map preview decode failed:', entry.id, err)
    }
  }
}
