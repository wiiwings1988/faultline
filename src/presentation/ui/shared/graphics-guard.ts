import {
  evaluateGraphicsChangeRisk,
  graphicsQuality,
  type GraphicsChangeAction,
  type GraphicsRiskAssessment,
  type GraphicsSettingsState,
} from '../../quality.ts'

const REVERT_SECONDS = 15

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type GraphicsGuardHostOptions = {
  readonly container: HTMLElement
  readonly playSound?: (cue: 'click' | 'popup' | 'close' | 'confirm') => void
  readonly onRefresh?: () => void
}

type GuardPhase =
  | {readonly kind: 'warning'; readonly action: GraphicsChangeAction; readonly risk: GraphicsRiskAssessment; readonly prev: GraphicsSettingsState}
  | {readonly kind: 'countdown'; readonly targetLabel: string; readonly prev: GraphicsSettingsState; remaining: number}

/**
 * Shared two-stage safeguard for graphics settings that exceed detected hardware capability:
 * 1) Explicit warning dialog explaining why the setting exceeds this device's detected tier.
 * 2) Unpersisted live trial (`persist = false`) with a 15-second auto-revert countdown so a
 *    frozen, black, or crashing configuration never gets written to `localStorage`.
 */
export class GraphicsGuardOverlay {
  private readonly container: HTMLElement
  private readonly playSound?: (cue: 'click' | 'popup' | 'close' | 'confirm') => void
  private readonly onRefresh?: () => void
  private phase: GuardPhase | null = null
  private timerId = 0
  private readonly onClickBound: (e: MouseEvent) => void

  constructor(opts: GraphicsGuardHostOptions) {
    this.container = opts.container
    this.playSound = opts.playSound
    this.onRefresh = opts.onRefresh
    this.onClickBound = e => this.handleClick(e)
    this.container.addEventListener('click', this.onClickBound)
  }

  get active(): boolean {
    return this.phase !== null
  }

  requestChange(action: GraphicsChangeAction): void {
    const snap = graphicsQuality.snapshot()
    const risk = evaluateGraphicsChangeRisk(action, snap)
    if (!risk.risky) {
      this.clearTimer()
      this.phase = null
      this.render()
      graphicsQuality.applyAction(action, true)
      this.playSound?.('click')
      this.onRefresh?.()
      return
    }
    const prev = this.phase ? this.phase.prev : graphicsQuality.captureState()
    this.clearTimer()
    this.phase = {kind: 'warning', action, risk, prev}
    this.playSound?.('popup')
    this.render()
  }

  /** Cancel warning or immediately revert an unconfirmed trial. Returns true if an overlay was open. */
  cancelAndRevertIfActive(): boolean {
    if (!this.phase) return false
    const current = this.phase
    this.clearTimer()
    this.phase = null
    if (current.kind === 'countdown') {
      graphicsQuality.restoreState(current.prev, true)
    }
    this.render()
    this.onRefresh?.()
    return true
  }

  dispose(): void {
    this.cancelAndRevertIfActive()
    this.container.removeEventListener('click', this.onClickBound)
    this.container.replaceChildren()
    this.container.hidden = true
  }

  private clearTimer(): void {
    if (this.timerId) {
      window.clearInterval(this.timerId)
      this.timerId = 0
    }
  }

  private handleClick(e: MouseEvent): void {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-guard-cmd]')
    if (!btn || !this.phase) return
    e.stopPropagation()
    const cmd = btn.dataset.guardCmd
    if (cmd === 'cancel' && this.phase.kind === 'warning') {
      this.playSound?.('close')
      this.phase = null
      this.render()
      this.onRefresh?.()
      return
    }
    if (cmd === 'proceed' && this.phase.kind === 'warning') {
      const {action, risk, prev} = this.phase
      this.playSound?.('click')
      graphicsQuality.applyAction(action, false)
      this.phase = {kind: 'countdown', targetLabel: risk.targetLabel, prev, remaining: REVERT_SECONDS}
      this.render()
      this.onRefresh?.()
      this.clearTimer()
      this.timerId = window.setInterval(() => {
        if (!this.phase || this.phase.kind !== 'countdown') {
          this.clearTimer()
          return
        }
        this.phase.remaining--
        if (this.phase.remaining <= 0) {
          const prevToRestore = this.phase.prev
          this.clearTimer()
          this.phase = null
          graphicsQuality.restoreState(prevToRestore, true)
          this.render()
          this.onRefresh?.()
          return
        }
        const badge = this.container.querySelector<HTMLElement>('[data-guard-seconds]')
        if (badge) badge.textContent = String(this.phase.remaining)
      }, 1000)
      return
    }
    if (cmd === 'keep' && this.phase.kind === 'countdown') {
      this.clearTimer()
      this.phase = null
      graphicsQuality.commitCurrent()
      graphicsQuality.armBootGuard()
      this.playSound?.('confirm')
      this.render()
      this.onRefresh?.()
      return
    }
    if (cmd === 'revert' && this.phase.kind === 'countdown') {
      const prevToRestore = this.phase.prev
      this.clearTimer()
      this.phase = null
      graphicsQuality.restoreState(prevToRestore, true)
      this.playSound?.('close')
      this.render()
      this.onRefresh?.()
    }
  }

  private render(): void {
    if (!this.phase) {
      this.container.hidden = true
      this.container.replaceChildren()
      return
    }
    this.container.hidden = false
    if (this.phase.kind === 'warning') {
      const {risk} = this.phase
      this.container.innerHTML = `<div class="gfx-guard-backdrop" role="alertdialog" aria-modal="true" aria-label="${escapeHtml(risk.title)}">
        <section class="gfx-guard-dialog severity-${risk.severity}">
          <header class="gfx-guard-head">
            <span class="gfx-guard-badge">${risk.severity === 'high' ? '高风险配置' : '超出推荐配置'}</span>
            <h3>${escapeHtml(risk.title)}</h3>
          </header>
          <div class="gfx-guard-meta">
            <div><span>本机检测</span><b>${escapeHtml(risk.deviceLabel)}</b></div>
            <div><span>目标改动</span><b>${escapeHtml(risk.targetLabel)}</b></div>
          </div>
          <p class="gfx-guard-desc">${escapeHtml(risk.detail)}</p>
          <p class="gfx-guard-note">点击「仍要尝试」后将先进行 ${REVERT_SECONDS} 秒试运行（暂不保存）；若画面异常或未手动确认，会自动恢复原配置。</p>
          <footer class="gfx-guard-actions">
            <button type="button" class="gfx-guard-btn primary" data-guard-cmd="cancel">取消（保持当前）</button>
            <button type="button" class="gfx-guard-btn warn" data-guard-cmd="proceed">仍要尝试</button>
          </footer>
        </section>
      </div>`
      return
    }

    const {targetLabel, remaining} = this.phase
    this.container.innerHTML = `<div class="gfx-guard-backdrop" role="alertdialog" aria-modal="true" aria-label="确认画面是否正常">
      <section class="gfx-guard-dialog severity-countdown">
        <header class="gfx-guard-head">
          <span class="gfx-guard-badge">试运行确认</span>
          <h3>确认当前画面是否正常</h3>
        </header>
        <div class="gfx-guard-meta">
          <div><span>已临时应用</span><b>${escapeHtml(targetLabel)}</b></div>
        </div>
        <div class="gfx-guard-timer">
          <b data-guard-seconds>${remaining}</b>
          <span>秒后未确认将自动恢复原配置（当前尚未写入本地保存）</span>
        </div>
        <footer class="gfx-guard-actions">
          <button type="button" class="gfx-guard-btn safe" data-guard-cmd="revert">立即恢复原配置</button>
          <button type="button" class="gfx-guard-btn primary" data-guard-cmd="keep">保留新配置</button>
        </footer>
      </section>
    </div>`
  }
}
