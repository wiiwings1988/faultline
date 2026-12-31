import type {MapId} from '../../../../domain/shared.ts'
import {
  MAP_DOMAIN_META,
  MAP_TRACK_META,
  applyClassicCatalogMap,
  downloadMapPack,
  formatByteSize,
  getCachedClassicPreview,
  getCatalogMapById,
  getCatalogMaps,
  getCategoryDisplayName,
  getMapDomain,
  getMapPackById,
  getMapPacks,
  getMapTrack,
  getSubFiltersFor,
  isMapReadyLocal,
  isPackInstalled,
  loadClassicPreviewRegion,
  matchesSubFilter,
  reconcileInstalledMapPacks,
  type CatalogMapEntry,
  type MapDomain,
  type MapPackSpec,
  type MapSubFilter,
  type MapTrack,
} from '../../../maps/map-library.ts'
import {escapeHtml} from '../../shared/top-bar.ts'
import type {LocalMapSummary, UIPageContext, UISharedState} from '../../types.ts'
import {drawRadar} from './tactical.mjs'

export type PlayerCountFilter = 'all' | '2' | '3-4' | '5-8'

export interface MapVaultOpenOptions {
  readonly domain?: MapDomain
  readonly track?: MapTrack
}

const LOCAL_UGC_ROW_ID = '__local_ugc__'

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
    const isWc3 = lm.region.crosscraft?.source === 'warcraft' || catEntry?.game === 'wc3'
    const isScripted = Boolean(catEntry?.isScriptedUgc || lm.region.crosscraft?.mode === 'ugc_scripted')
    const trackLabel = catEntry
      ? (catEntry.isScriptedUgc ? '内置 UGC' : getMapTrack(catEntry) === 'competitive' ? '对战赛事' : '用户 UGC')
      : '本地 UGC'
    const isTd = catEntry?.id === 'wc3_ugc_blizzard_td' || /塔防|\bTD\b|\bTW\b/i.test(`${lm.name} ${era}`)
    const is3k = catEntry?.id === 'wc3_ugc_zhensan_39d' || catEntry?.id === 'wc3_ugc_jiange_25' || /三国|蜀|魏/.test(`${lm.name} ${era}`)
    const isJiange = catEntry?.id === 'wc3_ugc_jiange_25'
    const isZhensan = catEntry?.id === 'wc3_ugc_zhensan_39d'
    const isBlizzTd = catEntry?.id === 'wc3_ugc_blizzard_td'
    return {
      title: lm.catalogId ? lm.name : '本地 · ' + lm.name.replace(/\.(scm|scx|w3m|w3x|json)$/i, ''),
      sizeLabel,
      startsLabel: isScripted
        ? (isBlizzTd ? '6P 迷宫塔防' : isJiange ? '蜀汉剑阁防守' : isZhensan ? '5v5 蜀魏对抗' : `${starts}P ${era}`)
        : `${starts} 出生点`,
      resourceLabel: isScripted
        ? (catEntry?.isScriptedUgc ? `${isTd ? '箭塔' : is3k ? '武将' : '英雄'} ${vents} · 树木 ${minerals}` : `树木 ${minerals} · 脚本场景`)
        : (isWc3 ? `树木 ${minerals} · 金矿 ${vents}` : `${minerals}矿 · ${vents}气`),
      terrainLabel: `${isWc3 ? '魔兽' : '星际'} · ${trackLabel} · ${era}`,
    }
  }
  const official = getCatalogMapById(state.selectedMap) ?? getCatalogMapById('ashes')!
  return {
    title: official.title,
    sizeLabel: official.sizeLabel,
    startsLabel: `${official.starts} 出生点`,
    resourceLabel: `${official.minerals}矿 · ${official.vents}气`,
    terrainLabel: `星际 · 对战赛事 · ${official.era}`,
  }
}

function synthesizeLocalUgcEntry(local: LocalMapSummary): CatalogMapEntry {
  const isWc3 = local.region.crosscraft?.source === 'warcraft' || /\.(w3m|w3x)$/i.test(local.name)
  const wTiles = Math.round(local.region.size.width / 32)
  const hTiles = Math.round(local.region.size.height / 32)
  const sizeLabel = local.sizeLabel ?? `${wTiles}×${hTiles}`
  const starts = local.starts ?? local.region.layout.starts.length
  const minerals = local.minerals ?? local.region.layout.ores.length
  const vents = local.vents ?? local.region.vents.length
  const era = local.era ?? (isWc3 ? '魔兽地貌' : '异星地貌')
  const cleanTitle = local.name.replace(/\.(scm|scx|w3m|w3x|json)$/i, '')
  const extMatch = /\.([a-z0-9]+)$/i.exec(local.name)
  const format = (extMatch?.[1] ?? 'LOCAL').toUpperCase()
  return {
    id: LOCAL_UGC_ROW_ID,
    kind: 'classic',
    game: isWc3 ? 'wc3' : 'sc1',
    title: cleanTitle,
    rawName: local.name,
    category: 'comm_macro',
    subtag: isWc3 ? 'wc3_ffa' : 'macro',
    subtagLabel: '本地导入 UGC',
    packId: 'official',
    widthTiles: wTiles,
    heightTiles: hTiles,
    sizeLabel,
    starts,
    minerals,
    vents,
    era,
    format,
    source: '玩家本机导入',
    brief: `玩家本机导入的${isWc3 ? '魔兽争霸Ⅲ' : '星际争霸'} UGC 自定义地图布局（${sizeLabel} 格，${starts} 处起始基地点位）。`,
    sha12: 'local-import',
    layout12: 'local-import',
    featured: true,
    isObserver: false,
    isScriptedUgc: local.region.crosscraft?.mode === 'ugc_scripted',
    searchKey: `${cleanTitle} ${local.name} ${era} 本地 ugc 自定义`.toLowerCase(),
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
  ctx.fillText('正在按需载入地形雷达分块…', cw / 2, ch / 2 - 14)
  ctx.fillStyle = '#9db894'
  ctx.font = '500 11.5px "DIN Alternate","PingFang SC",sans-serif'
  const resText = entry.game === 'wc3'
    ? `树木 ${entry.minerals} / 金矿 ${entry.vents}`
    : `${entry.minerals}矿 / ${entry.vents}气`
  ctx.fillText(`${entry.sizeLabel} · ${entry.starts}出生点 · ${resText}`, cw / 2, ch / 2 + 7)
  if (pack) {
    ctx.fillStyle = '#c5ab70'
    ctx.fillText(`所属「${pack.name}」· 单击可直接选定出战`, cw / 2, ch / 2 + 26)
  }
}

export class VersusMapVaultController {
  private open = false
  private viewMode: 'maps' | 'packs' = 'maps'
  private domain: MapDomain = 'starcraft'
  private track: MapTrack = 'competitive'
  private subFilter: MapSubFilter = 'all'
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

  openModal(opts?: MapVaultOpenOptions): void {
    if (!this.hostEl || !this.ctx) return
    this.open = true
    this.viewMode = 'maps'
    this.previewError = ''
    const {state} = this.ctx
    if (state.selectedMap === 'local' && state.localMap) {
      if (state.localMap.catalogId) {
        const entry = getCatalogMapById(state.localMap.catalogId)
        if (entry) {
          this.domain = getMapDomain(entry)
          this.track = getMapTrack(entry)
          this.focusedMapId = entry.id
        }
      } else {
        const localEntry = synthesizeLocalUgcEntry(state.localMap)
        this.domain = getMapDomain(localEntry)
        this.track = 'ugc'
        this.focusedMapId = LOCAL_UGC_ROW_ID
      }
    } else if (state.selectedMap !== 'local' && state.selectedMap !== 'training') {
      this.domain = 'starcraft'
      this.track = 'competitive'
      this.focusedMapId = state.selectedMap
    }
    if (opts?.domain && opts.domain !== this.domain) {
      this.domain = opts.domain
      this.subFilter = 'all'
    }
    if (opts?.track && opts.track !== this.track) {
      this.track = opts.track
      this.subFilter = 'all'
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

  private getImportedLocalUgcForDomain(domain: MapDomain): CatalogMapEntry | undefined {
    const lm = this.ctx?.state.localMap
    if (!lm || lm.catalogId) return undefined
    const entry = synthesizeLocalUgcEntry(lm)
    return getMapDomain(entry) === domain ? entry : undefined
  }

  private resolveEntryById(id: string): CatalogMapEntry | undefined {
    if (id === LOCAL_UGC_ROW_ID) {
      const lm = this.ctx?.state.localMap
      return lm && !lm.catalogId ? synthesizeLocalUgcEntry(lm) : undefined
    }
    return getCatalogMapById(id)
  }

  private getBasePool(domain: MapDomain, track: MapTrack): CatalogMapEntry[] {
    const catalog = getCatalogMaps().filter(m => getMapDomain(m) === domain && getMapTrack(m) === track)
    if (track === 'ugc') {
      const localUgc = this.getImportedLocalUgcForDomain(domain)
      if (localUgc) return [localUgc, ...catalog]
    }
    return catalog
  }

  private getFilteredMaps(): readonly CatalogMapEntry[] {
    const pool = this.getBasePool(this.domain, this.track)
    const q = this.query.trim().toLowerCase()
    const list = pool.filter(m => {
      if (m.id !== LOCAL_UGC_ROW_ID && !matchesSubFilter(m, this.subFilter)) return false
      if (this.playerFilter === '2' && m.starts !== 2) return false
      if (this.playerFilter === '3-4' && (m.starts < 3 || m.starts > 4)) return false
      if (this.playerFilter === '5-8' && m.starts < 5) return false
      if (this.onlyReady && m.id !== LOCAL_UGC_ROW_ID && !isMapReadyLocal(m)) return false
      if (q && !m.searchKey.includes(q)) return false
      return true
    })
    // Keep imported local UGC, built-in scripted UGC works, official maps, featured pre-bundled classics, and ready maps at the top
    return list.slice().sort((a, b) => {
      if (a.id === LOCAL_UGC_ROW_ID || b.id === LOCAL_UGC_ROW_ID) {
        return Number(b.id === LOCAL_UGC_ROW_ID) - Number(a.id === LOCAL_UGC_ROW_ID)
      }
      if (a.isScriptedUgc !== b.isScriptedUgc) return Number(b.isScriptedUgc) - Number(a.isScriptedUgc)
      if (a.kind !== b.kind) return Number(b.kind === 'official') - Number(a.kind === 'official')
      const readyDiff = Number(isMapReadyLocal(b)) - Number(isMapReadyLocal(a))
      if (readyDiff !== 0) return readyDiff
      return Number(b.featured) - Number(a.featured)
    })
  }

  private countDomain(domain: MapDomain): number {
    const base = getCatalogMaps().filter(m => getMapDomain(m) === domain).length
    return base + (this.getImportedLocalUgcForDomain(domain) ? 1 : 0)
  }

  private countTrack(domain: MapDomain, track: MapTrack): number {
    return this.getBasePool(domain, track).length
  }

  private mountShell(): void {
    if (!this.hostEl) return
    this.hostEl.innerHTML = `
      <div class="v19-map-vault-backdrop" data-vault-backdrop="true">
        <section class="v19-map-vault ${this.ctx?.pageId==='versus'?'vs-frame v19-plate-box':'v19-boiler-box'}" role="dialog" aria-modal="true" aria-label="战略地图档案库与扩展包下载器">
          <header class="vault-header">
            <div class="vault-title-group">
              <h2>战略地图档案库</h2>
              <span class="vault-subtitle" data-vault-summary></span>
            </div>
            <div class="vault-header-actions">
              <button type="button" class="v19-btn vault-mode-btn" data-vault-cmd="toggle-packs"></button>
              <button type="button" class="v19-btn vault-import-btn" data-vault-cmd="import-local">
                <b>导入本地 SCM/SCX/W3M/W3X/JSON</b>
              </button>
              <button type="button" class="v19-btn vault-close-btn" data-vault-cmd="close" aria-label="关闭地图档案库">
                <b>× 关闭</b>
              </button>
            </div>
          </header>

          <nav class="vault-filter-bar" aria-label="两级地图分类与玩法筛选">
            <div class="vault-domain-tabs" role="tablist" aria-label="第一级：选择星际地图或魔兽地图" data-vault-domains></div>
            <div class="vault-track-tabs" role="tablist" aria-label="第二级：选择对战赛事或用户 UGC 地图" data-vault-tracks></div>
            <div class="vault-comp-subbar" data-vault-comp-sub></div>
            <div class="vault-subfilters">
              <div class="vault-player-pills" data-vault-players></div>
              <button type="button" class="vault-pill-btn" data-vault-cmd="toggle-ready-only"></button>
              <label class="vault-search-box">
                <span class="vault-search-icon" aria-hidden="true">⌕</span>
                <input type="search" class="vault-search-input" autocomplete="off" spellcheck="false"
                  placeholder=""
                  value="${escapeHtml(this.query)}">
              </label>
            </div>
          </nav>

          <div class="vault-workspace">
            <div class="vault-left-pane" data-vault-left></div>
            <aside class="vault-right-pane" data-vault-right></aside>
          </div>

          <footer class="vault-room-sync-dock" aria-label="联机房间地图自动同步预留区">
            <div class="room-sync-badge">✓ 房间直连同步</div>
            <div class="room-sync-copy">
              <strong>联机房间 · 地图自动同步功能区</strong>
              <span>加入他人对战房间时，终端将核对房主所选地图指纹（SHA-256），自动拉取对应星际或魔兽地图分块并同步战术预览。</span>
            </div>
            <div class="room-sync-status">双图源已接入</div>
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
        this.ctx?.services.playSound('close')
        this.closeModal()
        return
      }
      const btn = target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (!btn) return

      const dom = btn.dataset.vaultDomain as MapDomain | undefined
      if (dom) {
        this.ctx?.services.playSound('tab')
        if (this.domain !== dom) {
          this.domain = dom
          this.subFilter = 'all'
          this.pageLimit = 100
        }
        this.refreshBody()
        return
      }

      const trk = btn.dataset.vaultTrack as MapTrack | undefined
      if (trk) {
        this.ctx?.services.playSound('tab')
        this.viewMode = 'maps'
        if (this.track !== trk) {
          this.track = trk
          this.subFilter = 'all'
          this.pageLimit = 100
        }
        this.refreshBody()
        return
      }

      const sub = btn.dataset.vaultCompSub as MapSubFilter | undefined
      if (sub) {
        this.ctx?.services.playSound('tab')
        this.viewMode = 'maps'
        this.subFilter = sub
        this.pageLimit = 100
        this.refreshBody()
        return
      }

      const pf = btn.dataset.vaultPlayer as PlayerCountFilter | undefined
      if (pf) {
        this.ctx?.services.playSound('tab')
        this.viewMode = 'maps'
        this.playerFilter = pf
        this.pageLimit = 100
        this.refreshBody()
        return
      }

      const mapId = btn.dataset.vaultMap
      if (mapId) {
        const now = performance.now()
        const isDouble = this.lastRowClick?.id === mapId && now - this.lastRowClick.at < 420
        this.lastRowClick = {id: mapId, at: now}
        this.focusedMapId = mapId
        this.previewError = ''
        const entry = this.resolveEntryById(mapId)
        this.ctx?.services.playSound(isDouble && entry ? 'confirm' : 'click')
        if (isDouble && entry) {
          void this.confirmMapSelection(entry)
          return
        }
        this.refreshBody()
        return
      }

      const dlPackId = btn.dataset.vaultDownloadPack
      if (dlPackId) {
        const autoApplyId = btn.dataset.vaultApplyAfter || undefined
        this.ctx?.services.playSound('confirm')
        void this.triggerPackDownload(dlPackId, autoApplyId)
        return
      }

      const cmd = btn.dataset.vaultCmd
      if (cmd === 'close') {
        this.ctx?.services.playSound('close')
        this.closeModal()
        return
      }
      if (cmd === 'import-local') {
        this.ctx?.services.playSound('popup')
        this.onRequestLocalFile?.()
        return
      }
      if (cmd === 'toggle-packs') {
        this.ctx?.services.playSound('tab')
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
        const entry = this.resolveEntryById(this.focusedMapId)
        if (entry) {
          this.ctx?.services.playSound('confirm')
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
    if (entry.id === LOCAL_UGC_ROW_ID && this.ctx.state.localMap) {
      this.ctx.patchState({selectedMap: 'local', localMap: this.ctx.state.localMap, lobbyError: false})
      this.closeModal()
      return
    }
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

    // Level 1: 星际地图 vs 魔兽地图
    const domainsEl = root.querySelector<HTMLElement>('[data-vault-domains]')
    if (domainsEl) {
      domainsEl.innerHTML = MAP_DOMAIN_META.map(d => {
        const active = this.domain === d.id
        const cnt = this.countDomain(d.id)
        return `<button type="button" role="tab" aria-selected="${active}"
          class="vault-domain-tab${active ? ' active' : ''}" data-vault-domain="${d.id}" data-domain="${d.id}">
          <span class="domain-tab-copy">
            <b>${d.label}</b>
            <small>${d.subtitle}</small>
          </span>
          <em class="domain-tab-count">${cnt} 张</em>
        </button>`
      }).join('')
    }

    // Level 2: 对战赛事 vs 用户 UGC
    const tracksEl = root.querySelector<HTMLElement>('[data-vault-tracks]')
    if (tracksEl) {
      tracksEl.hidden = this.viewMode === 'packs'
      if (this.viewMode === 'maps') {
        tracksEl.innerHTML = MAP_TRACK_META.map(t => {
          const active = this.track === t.id
          const cnt = this.countTrack(this.domain, t.id)
          return `<button type="button" role="tab" aria-selected="${active}"
            class="vault-track-tab${active ? ' active' : ''}" data-vault-track="${t.id}">
            <span class="track-tab-copy">
              <b>${t.label}</b>
              <small>${t.subtitle}</small>
            </span>
            <em class="track-tab-count">${cnt}</em>
          </button>`
        }).join('')
      }
    }

    // Level 3: Sub-filter pills for the active (domain, track)
    const compSubEl = root.querySelector<HTMLElement>('[data-vault-comp-sub]')
    if (compSubEl) {
      const showSub = this.viewMode === 'maps'
      compSubEl.hidden = !showSub
      if (showSub) {
        const basePool = this.getBasePool(this.domain, this.track)
        const subFilters = getSubFiltersFor(this.domain, this.track)
        compSubEl.innerHTML = subFilters.map(sf => {
          const cnt = sf.id === 'all'
            ? basePool.length
            : basePool.filter(m => m.id !== LOCAL_UGC_ROW_ID && matchesSubFilter(m, sf.id)).length
          const active = this.subFilter === sf.id
          return `<button type="button" class="vault-pill-btn${active ? ' active' : ''}" data-vault-comp-sub="${sf.id}">
            ${sf.label} (${cnt})
          </button>`
        }).join('')
      }
    }

    const subfiltersRow = root.querySelector<HTMLElement>('.vault-subfilters')
    if (subfiltersRow) subfiltersRow.hidden = this.viewMode === 'packs'

    const searchInput = root.querySelector<HTMLInputElement>('.vault-search-input')
    if (searchInput) {
      searchInput.placeholder = this.domain === 'warcraft'
        ? '搜索魔兽地图名或玩法（如 真三国无双 / 回音群岛 / Echo Isles / 扭曲牧场 / Turtle Rock）…'
        : '搜索星际地图名或玩法（如 灰烬之地 / Fighting Spirit / 失落神庙 / 富矿 / 岛战）…'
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
    let focused = this.resolveEntryById(this.focusedMapId)
    if (!focused || (this.viewMode === 'maps' && filtered.length > 0 && !filtered.some(m => m.id === focused!.id))) {
      focused = filtered[0] ?? this.getBasePool(this.domain, this.track)[0] ?? focused ?? allMaps[0]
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

  private renderUgcImportBanner(): string {
    if (this.track !== 'ugc') return ''
    const fmtHint = this.domain === 'warcraft' ? '.w3m / .w3x / .json' : '.scm / .scx / .json'
    const label = this.domain === 'warcraft' ? '魔兽' : '星际'
    return `<div class="vault-ugc-bar">
      <div class="ugc-bar-copy">
        <strong>玩家社区与本地 UGC 工坊（${label}）</strong>
        <span>除直接选用下方社区 UGC 地图外，可从本机导入任意 ${fmtHint} 自定义布局开战。</span>
      </div>
      <button type="button" class="v19-btn vault-ugc-import-btn" data-vault-cmd="import-local">
        <b>＋ 导入本地${label} UGC</b>
      </button>
    </div>`
  }

  private renderCategoryPackBanner(): string {
    const missingPacks = getMapPacks().filter(p => {
      if (p.builtin || isPackInstalled(p.id)) return false
      const isWc3Pack = p.id.startsWith('pack-wc3-')
      if ((this.domain === 'warcraft') !== isWc3Pack) return false
      const isCompPack = p.category === 'competitive'
      if ((this.track === 'competitive') !== isCompPack) return false
      if (this.subFilter !== 'all' && this.subFilter !== 'featured') {
        if (this.subFilter === 'wc3_w3c') return p.id === 'pack-wc3-w3c'
        if (this.subFilter === 'wc3_official') return p.id === 'pack-wc3-official'
        if (this.subFilter === 'wc3_ffa') return p.id === 'pack-wc3-ffa'
        if (this.subFilter === 'melee') return p.id === 'pack-competitive-melee'
        if (['esports', 'lt', 'observer'].includes(this.subFilter)) return p.id === 'pack-competitive-pro'
        if (this.subFilter.startsWith('comm_')) return p.category === this.subFilter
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
          <strong>扩展包可整包缓存 · ${escapeHtml(pack.name)}</strong>
          <span>含 ${pack.mapCount} 张地图 · 约 ${formatByteSize(pack.approxBytes)}（任意单张地图也可直接点击按需载入）</span>
        </div>
        <button type="button" class="v19-btn amber pack-banner-btn" data-vault-download-pack="${pack.id}">
          <b>⬇ 整包缓存</b>
        </button>
      </div>`
    }).join('')
  }

  private renderMapListHtml(list: readonly CatalogMapEntry[], focusedId?: string): string {
    const ugcBar = this.renderUgcImportBanner()
    const banner = this.renderCategoryPackBanner()
    if (!list.length) {
      return `${ugcBar}${banner}<div class="vault-empty-hint">当前筛选条件下没有匹配的地图。可清空搜索词、切换上方二级页签，或导入本机地图。</div>`
    }
    const visible = list.slice(0, this.pageLimit)
    const activeLobbyCatalogId = this.ctx?.state.selectedMap === 'local'
      ? (this.ctx.state.localMap?.catalogId ?? LOCAL_UGC_ROW_ID)
      : this.ctx?.state.selectedMap

    const rowsHtml = visible.map(m => {
      const isFocused = m.id === focusedId
      const isCurrent = m.id === activeLobbyCatalogId
      const isLocalUgc = m.id === LOCAL_UGC_ROW_ID
      const ready = isLocalUgc || isMapReadyLocal(m)
      const statusHtml = isCurrent
        ? '<em class="map-tag current">当前出战</em>'
        : isLocalUgc
          ? '<em class="map-tag official">本机 UGC</em>'
          : m.kind === 'official' || m.isScriptedUgc
            ? `<em class="map-tag official">${m.isScriptedUgc ? '随端内置' : '官方内置'}</em>`
            : ready
              ? '<em class="map-tag ready">✓ 已就绪</em>'
              : '<em class="map-tag ready">按需直连</em>'
      const resLine = m.isScriptedUgc
        ? (m.id === 'wc3_ugc_blizzard_td'
          ? `迷宫塔防 TD · ${m.vents} 箭塔 / 树木 ${m.minerals}`
          : `${m.id === 'wc3_ugc_jiange_25' ? '剑阁防守' : '5v5 蜀魏三路'} · ${m.vents} 武将 / 树木 ${m.minerals}`)
        : m.game === 'wc3'
          ? `树木 ${m.minerals} / 金矿 ${m.vents}`
          : `${m.minerals}矿 / ${m.vents}气`
      const trackBadge = getMapTrack(m) === 'ugc' || isLocalUgc ? `UGC · ${m.subtagLabel}` : m.subtagLabel
      return `<button type="button" class="vault-map-row${isFocused ? ' active' : ''}"
        data-vault-map="${m.id}" title="单击预览地图参数 · 双击直接选定出战">
        <span class="map-row-players" data-p="${m.starts}">${m.starts}P</span>
        <span class="map-row-main">
          <b>${escapeHtml(m.title)}</b>
          <small>[${escapeHtml(trackBadge)}] ${m.sizeLabel} · ${escapeHtml(m.era)} · ${resLine}</small>
        </span>
        ${statusHtml}
      </button>`
    }).join('')

    const moreBtn = list.length > this.pageLimit
      ? `<button type="button" class="v19-btn vault-more-btn" data-vault-cmd="load-more">
          <b>加载更多地图（当前显示 ${visible.length} / ${list.length} 张）</b>
        </button>`
      : ''

    return `${ugcBar}${banner}<div class="vault-map-list">${rowsHtml}${moreBtn}</div>`
  }

  private renderPacksManagerHtml(): string {
    const domainTitle = this.domain === 'warcraft' ? '魔兽地图' : '星际地图'
    const packs = getMapPacks().filter(p => {
      if (p.builtin) return true
      const isWc3Pack = p.id.startsWith('pack-wc3-')
      return (this.domain === 'warcraft') === isWc3Pack
    })
    const cards = packs.map(p => {
      const installed = isPackInstalled(p.id)
      const dl = this.downloadingPacks.get(p.id)
      const trackTag = p.builtin
        ? '双图源通用预置'
        : p.category === 'competitive'
          ? `${domainTitle} · 对战赛事包`
          : `${domainTitle} · 用户 UGC 包`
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
          <small>[${trackTag}] ${p.mapCount} 张 · ${formatByteSize(p.approxBytes)}</small>
        </div>
        <p class="pack-card-desc">${escapeHtml(p.desc)}</p>
        <div class="pack-card-foot">${actionHtml}</div>
      </article>`
    }).join('')
    return `<div class="vault-packs-grid">${cards}</div>`
  }

  private renderDossierHtml(entry: CatalogMapEntry): string {
    const isLocalUgc = entry.id === LOCAL_UGC_ROW_ID
    const pack = isLocalUgc ? undefined : getMapPackById(entry.packId)
    const dl = pack ? this.downloadingPacks.get(pack.id) : undefined
    const catLabel = isLocalUgc ? '玩家本机导入 · 用户 UGC' : getCategoryDisplayName(entry.category)

    let ctaHtml = ''
    if (dl) {
      ctaHtml = `<div class="dossier-dl-box">
        <div class="dossier-dl-meta">正在缓存「${escapeHtml(pack!.name)}」… ${dl.pct}%</div>
        <div class="vault-dl-bar"><i style="width:${dl.pct}%"></i></div>
      </div>`
    } else {
      const busy = this.previewLoadingId === entry.id
      ctaHtml = `<button type="button" class="v19-btn amber dossier-apply-btn" data-vault-cmd="apply-focused" ${busy ? 'disabled' : ''}>
        <b>${busy ? '正在解析地形…' : '✓ 选定此地图出战'}</b>
      </button>`
    }

    const errHtml = this.previewError
      ? `<div class="dossier-error" role="alert">${escapeHtml(this.previewError)}</div>`
      : ''

    const isWc3 = entry.game === 'wc3'
    const isScripted = entry.isScriptedUgc
    const domainName = isWc3 ? '魔兽地图' : '星际地图'
    const trackName = isScripted ? '随端内置 UGC' : (isLocalUgc || getMapTrack(entry) === 'ugc' ? '用户 UGC' : '对战赛事')
    const primaryDotLabel = isWc3 ? '林木林带' : '晶矿簇'
    const secondaryDotLabel = isScripted ? '酒馆与据点' : (isWc3 ? '黄金矿洞' : '瓦斯井')
    const primarySpecDt = isWc3 ? '林木规模' : '晶矿储量'
    const primarySpecDd = isWc3 ? `${entry.minerals} 棵林木` : `${entry.minerals} 簇晶矿`
    const secondarySpecDt = isScripted ? '登场武将' : (isWc3 ? '黄金矿洞' : '高能瓦斯')
    const secondarySpecDd = isScripted ? `${entry.vents} 位三国名将` : (isWc3 ? `${entry.vents} 座金矿` : `${entry.vents} 座气井`)

    return `
      <div class="dossier-radar-frame${this.ctx?.pageId==='versus'?'':' v19-crt'}">
        <div class="dossier-radar-head">
          <strong>${escapeHtml(entry.title)}</strong>
          <span>${domainName} · ${trackName}</span>
        </div>
        <canvas class="vault-preview-canvas" width="292" height="236" aria-label="所选地图地形等高线与矿点预览"></canvas>
        <div class="dossier-radar-legend">
          <span><i class="dot spawn"></i>出生点</span>
          <span><i class="dot mineral"></i>${primaryDotLabel}</span>
          <span><i class="dot gas"></i>${secondaryDotLabel}</span>
          <span><i class="dot cliff"></i>高地坡口</span>
        </div>
      </div>

      <dl class="vault-spec-grid">
        <div><dt>战场尺寸</dt><dd>${entry.sizeLabel} 格</dd></div>
        <div><dt>出生点位</dt><dd>${entry.starts} 处基地点</dd></div>
        <div><dt>${primarySpecDt}</dt><dd>${primarySpecDd}</dd></div>
        <div><dt>${secondarySpecDt}</dt><dd>${secondarySpecDd}</dd></div>
        <div><dt>地貌 / 格式</dt><dd>${escapeHtml(entry.era)} · ${escapeHtml(entry.format)}</dd></div>
        <div><dt>分类层级</dt><dd>${domainName} / ${trackName}</dd></div>
      </dl>

      <p class="dossier-brief">${escapeHtml(entry.brief)}（归属：${escapeHtml(catLabel)}）</p>
      <div class="dossier-hash">地图校验指纹：<code>${escapeHtml(entry.sha12)}</code> · 原始档案：<code>${escapeHtml(entry.rawName)}</code></div>
      ${errHtml}
      <div class="dossier-cta-row">${ctaHtml}</div>`
  }

  // The independent multiplayer browser still follows the player's faction.
  private get radarAccent() {
    return this.ctx?.pageId === 'versus' ? 'chart' : this.ctx?.state.playerRace
  }

  private async paintDossierRadar(rightEl: HTMLElement, entry: CatalogMapEntry): Promise<void> {
    const canvas = rightEl.querySelector<HTMLCanvasElement>('.vault-preview-canvas')
    if (!canvas) return
    if (entry.id === LOCAL_UGC_ROW_ID && this.ctx?.state.localMap?.region) {
      drawRadar(canvas, {entry, region: this.ctx.state.localMap.region}, [], this.radarAccent)
      return
    }
    if (entry.kind === 'official' && entry.officialMapId) {
      drawRadar(canvas, {entry}, [], this.radarAccent)
      return
    }
    const cached = getCachedClassicPreview(entry.id)
    if (cached) {
      drawRadar(canvas, {entry, region: cached}, [], this.radarAccent)
      return
    }
    drawLockedPackRadarPlaceholder(canvas, entry, getMapPackById(entry.packId))
    if (!this.ctx) return
    const wasReady = isMapReadyLocal(entry)
    const token = ++this.renderToken
    try {
      const region = await loadClassicPreviewRegion(this.ctx.services, entry)
      if (!this.open || token !== this.renderToken || this.focusedMapId !== entry.id) return
      const liveCanvas = this.hostEl?.querySelector<HTMLCanvasElement>('.vault-preview-canvas')
      if (liveCanvas) drawRadar(liveCanvas, {entry, region}, [], this.radarAccent)
      if (!wasReady && isMapReadyLocal(entry)) {
        const rowTag = this.hostEl?.querySelector<HTMLElement>(`[data-vault-map="${entry.id}"] .map-tag`)
        if (rowTag && rowTag.textContent === '按需直连') rowTag.textContent = '✓ 已就绪'
      }
    } catch (err) {
      if (!this.open || token !== this.renderToken) return
      console.warn('Map preview decode failed:', entry.id, err)
    }
  }
}
