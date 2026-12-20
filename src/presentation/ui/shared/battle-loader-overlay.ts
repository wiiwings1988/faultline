import type {AssetLoadPolicy} from '../types.ts'

export type BattleLoaderView = {
  readonly title: string
  readonly subtitle: string
  readonly mode: AssetLoadPolicy
  readonly phaseText: string
  readonly loadedBytes: number
  readonly totalBytes: number
  readonly playableBytes: number
  readonly cachedBytes: number
  readonly speedBps: number
  readonly playableReady: boolean
  readonly persistentCache: boolean
}

function fmtMb(bytes: number): string {
  return (bytes / 1048576).toFixed(1)
}

function fmtSpeed(bps: number): string {
  if (bps <= 0) return ''
  if (bps >= 1048576) return (bps / 1048576).toFixed(1) + ' MB/s'
  return Math.max(1, Math.round(bps / 1024)) + ' KB/s'
}

/**
 * StarCraft V19 Dual-Mark Battle Preload Overlay + In-Game Streaming Pill.
 * - Shows Yellow "Playable (基地就绪)" threshold and Green "Optimal (100% 完整预载)" threshold.
 * - Default Mode 2 (`full`) loads 100% while offering one-click early entry once Playable is reached.
 * - Mode 1 (`stream`) auto-enters at Playable and displays a compact non-blocking pill in-game.
 */
export class BattleLoaderOverlay {
  private readonly root: HTMLElement
  private readonly pill: HTMLElement
  private onEarlyEnter?: () => void
  private pillHideTimer = 0

  // Cached DOM refs for 60fps zero-layout-thrash progress updates
  private readonly titleEl: HTMLElement
  private readonly subEl: HTMLElement
  private readonly modeTagEl: HTMLElement
  private readonly fillEl: HTMLElement
  private readonly markEl: HTMLElement
  private readonly markLabelEl: HTMLElement
  private readonly pctEl: HTMLElement
  private readonly phaseEl: HTMLElement
  private readonly bytesEl: HTMLElement
  private readonly cacheNoteEl: HTMLElement
  private readonly earlyBtn: HTMLButtonElement
  private readonly hintEl: HTMLElement
  private readonly pillTextEl: HTMLElement
  private readonly pillFillEl: HTMLElement

  constructor(parent: HTMLElement) {
    const style = document.createElement('style')
    style.textContent = `
      #battle-loader-overlay{position:fixed;inset:0;z-index:120;display:grid;place-items:center;background:radial-gradient(circle at 50% 38%,#1a252de8,#090d11f7);backdrop-filter:blur(7px);color:#e6e8df;font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;user-select:none}
      #battle-loader-overlay[hidden]{display:none!important}
      .blo-card{width:min(640px,90vw);padding:26px 30px 24px;border:1px solid #5e6d64;background:linear-gradient(180deg,#161f24f8,#0d1317fc);box-shadow:0 24px 68px #000d,inset 0 1px 0 #ffffff18;display:grid;gap:16px}
      .blo-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;border-bottom:1px solid #33413d;padding-bottom:12px}
      .blo-title{margin:0;font-size:18px;font-weight:700;color:#efdba6;letter-spacing:.1em}
      .blo-sub{margin:5px 0 0;font-size:12px;color:#9cb0a7;letter-spacing:.06em}
      .blo-badge{padding:4px 10px;border:1px solid #6b5b3b;background:#262116;color:#ebd394;font-size:11px;letter-spacing:.08em;white-space:nowrap}
      .blo-track-wrap{position:relative;padding:18px 0 8px}
      .blo-track{position:relative;height:12px;background:#080c0f;border:1px solid #45554f;box-shadow:inset 0 2px 5px #000b;overflow:hidden}
      .blo-fill{height:100%;width:1%;background:linear-gradient(90deg,#9c7432,#dfb86a 60%,#7ce0c3);box-shadow:0 0 14px #dfb86a66;transition:width 90ms linear}
      .blo-mark{position:absolute;top:12px;bottom:2px;width:2px;background:#e5c165;box-shadow:0 0 6px #e5c165aa;pointer-events:none;transition:left 150ms ease}
      .blo-mark[data-ready="true"]{background:#6ee7c2;box-shadow:0 0 8px #6ee7c2cc}
      .blo-mark-label{position:absolute;top:-2px;transform:translateX(-50%);font-size:10px;color:#dfc176;letter-spacing:.06em;white-space:nowrap;pointer-events:none}
      .blo-mark[data-ready="true"]+.blo-mark-label{color:#79ecc8}
      .blo-end-label{position:absolute;right:0;top:-2px;font-size:10px;color:#8fa69c;letter-spacing:.06em}
      .blo-meta{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:12px}
      .blo-phase{color:#cad6cf;letter-spacing:.04em}
      .blo-bytes{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#8fd8c8;font-size:12px;white-space:nowrap}
      .blo-pct{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;color:#f1dfa9;letter-spacing:.04em}
      .blo-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding-top:10px;border-top:1px solid #293532}
      .blo-note{font-size:11px;color:#8b9e95;line-height:1.5}
      .blo-early-btn{padding:8px 16px;border:1px solid #c5a358;background:linear-gradient(180deg,#3b331f,#231e12);color:#f7e3a9;font:600 12px/1.2 inherit;letter-spacing:.08em;cursor:pointer;box-shadow:0 4px 14px #0008}
      .blo-early-btn:hover{filter:brightness(1.18);border-color:#ebd08c}
      .blo-early-btn[hidden]{display:none!important}
      #battle-stream-pill{position:fixed;left:14px;top:calc(var(--top,44px) + 10px);z-index:30;padding:5px 11px;border:1px solid #4d635c;background:#10191de6;color:#cbe0d7;font:11px/1.35 "PingFang SC",system-ui,sans-serif;letter-spacing:.05em;display:grid;gap:4px;pointer-events:none;box-shadow:0 4px 14px #0008}
      #battle-stream-pill[hidden]{display:none!important}
      .bsp-track{height:3px;background:#070b0d;overflow:hidden}
      .bsp-fill{height:100%;width:0%;background:linear-gradient(90deg,#c9a252,#6fe3c1);transition:width 120ms linear}
    `
    document.head.append(style)

    const root = document.createElement('div')
    root.id = 'battle-loader-overlay'
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-label', '战场资产装载进度')
    root.innerHTML = `
      <div class="blo-card">
        <div class="blo-head">
          <div>
            <h2 class="blo-title">战前战备装载</h2>
            <p class="blo-sub"></p>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <span class="blo-badge"></span>
            <span class="blo-pct">0%</span>
          </div>
        </div>
        <div class="blo-track-wrap">
          <div class="blo-mark" data-ready="false"></div>
          <div class="blo-mark-label">可开局</div>
          <div class="blo-end-label">100% 完整包</div>
          <div class="blo-track"><div class="blo-fill"></div></div>
        </div>
        <div class="blo-meta">
          <span class="blo-phase">正在准备战场资源…</span>
          <span class="blo-bytes">0.0 / 0.0 MB</span>
        </div>
        <div class="blo-foot">
          <div class="blo-note">
            <div class="blo-hint"></div>
            <div class="blo-cache"></div>
          </div>
          <button type="button" class="blo-early-btn" hidden>基地已就绪 · 先行进入战场（后台继续装载）</button>
        </div>
      </div>
    `
    parent.append(root)
    this.root = root

    this.titleEl = root.querySelector('.blo-title')!
    this.subEl = root.querySelector('.blo-sub')!
    this.modeTagEl = root.querySelector('.blo-badge')!
    this.pctEl = root.querySelector('.blo-pct')!
    this.fillEl = root.querySelector('.blo-fill')!
    this.markEl = root.querySelector('.blo-mark')!
    this.markLabelEl = root.querySelector('.blo-mark-label')!
    this.phaseEl = root.querySelector('.blo-phase')!
    this.bytesEl = root.querySelector('.blo-bytes')!
    this.hintEl = root.querySelector('.blo-hint')!
    this.cacheNoteEl = root.querySelector('.blo-cache')!
    this.earlyBtn = root.querySelector('.blo-early-btn')!

    this.earlyBtn.addEventListener('click', () => {
      this.onEarlyEnter?.()
    })

    const pill = document.createElement('div')
    pill.id = 'battle-stream-pill'
    pill.hidden = true
    pill.innerHTML = `<div class="bsp-text">后台流式装载中…</div><div class="bsp-track"><div class="bsp-fill"></div></div>`
    parent.append(pill)
    this.pill = pill
    this.pillTextEl = pill.querySelector('.bsp-text')!
    this.pillFillEl = pill.querySelector('.bsp-fill')!
  }

  show(view: BattleLoaderView, onEarlyEnter?: () => void): void {
    this.onEarlyEnter = onEarlyEnter
    this.root.hidden = false
    this.update(view)
  }

  update(view: BattleLoaderView): void {
    const total = Math.max(1, view.totalBytes)
    const loaded = Math.min(total, Math.max(0, view.loadedBytes))
    const pct = Math.min(100, Math.round((loaded / total) * 100))
    const playRatio = Math.min(0.88, Math.max(0.08, view.playableBytes / total))
    const playPct = Math.round(playRatio * 100)

    this.titleEl.textContent = view.title
    this.subEl.textContent = view.subtitle
    this.modeTagEl.textContent = view.mode === 'stream' ? '默认模式 · 丝滑流式进局' : '完整模式 · 阵营整包预载'
    this.pctEl.textContent = pct + '%'
    this.fillEl.style.width = Math.max(1, pct) + '%'

    const showDualMark = view.mode === 'full' && playRatio < 0.86
    this.markEl.style.display = showDualMark ? 'block' : 'none'
    this.markLabelEl.style.display = showDualMark ? 'block' : 'none'
    this.markEl.style.left = playPct + '%'
    this.markLabelEl.style.left = playPct + '%'
    this.markEl.dataset.ready = String(view.playableReady)
    this.markLabelEl.textContent = view.playableReady
      ? `✓ 可开局 (${fmtMb(view.playableBytes)} MB)`
      : `可开局线 (${fmtMb(view.playableBytes)} MB)`

    this.phaseEl.textContent = view.phaseText
    const speedStr = fmtSpeed(view.speedBps)
    this.bytesEl.textContent =
      `${fmtMb(loaded)} / ${fmtMb(total)} MB` + (speedStr ? ` · ${speedStr}` : '')

    if (view.mode === 'stream') {
      this.hintEl.textContent = '流式模式：达成「可开局线」立即进场，后续科技树资产将在后台空闲通道静默补齐'
      this.earlyBtn.hidden = true
    } else {
      this.hintEl.textContent = view.playableReady
        ? '基地与开局资产已就位；继续读满 100% 可获全程零网络抖动完整体验，亦可点击右侧提前进场'
        : '默认完整装载本局参战阵营包，进场后 100% 零模型迟到、零解码掉帧'
      this.earlyBtn.hidden = !(view.playableReady && pct < 98 && Boolean(this.onEarlyEnter))
    }

    if (view.persistentCache) {
      this.cacheNoteEl.textContent = view.cachedBytes > 1048576
        ? `本地持久缓存已命中 ${fmtMb(view.cachedBytes)} MB · 已下资产下次打开 0 秒秒进`
        : '下载完成的模块正实时写入浏览器持久缓存，下次打开免重复下载'
    } else {
      this.cacheNoteEl.textContent = ''
    }
  }

  hide(): void {
    this.root.hidden = true
    this.onEarlyEnter = undefined
  }

  updateStreamPill(loadedBytes: number, totalBytes: number, done = false): void {
    window.clearTimeout(this.pillHideTimer)
    if (done || totalBytes <= 0 || loadedBytes >= totalBytes) {
      this.pillTextEl.textContent = '✓ 本局阵营资产后台装载完毕 (100%)'
      this.pillFillEl.style.width = '100%'
      this.pill.hidden = false
      this.pillHideTimer = window.setTimeout(() => {
        this.pill.hidden = true
      }, 1800)
      return
    }
    const pct = Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
    this.pillTextEl.textContent = `后台流式装载 ${pct}% · ${fmtMb(loadedBytes)} / ${fmtMb(totalBytes)} MB`
    this.pillFillEl.style.width = Math.max(2, pct) + '%'
    this.pill.hidden = false
  }

  hideStreamPill(): void {
    window.clearTimeout(this.pillHideTimer)
    this.pill.hidden = true
  }

  dispose(): void {
    window.clearTimeout(this.pillHideTimer)
    this.root.remove()
    this.pill.remove()
  }
}
