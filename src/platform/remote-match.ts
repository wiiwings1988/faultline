import type {
  AiDebugAction,
  AiProfile,
  Command,
  DamageKind,
  DeathType,
  Frame,
  Kind,
  MapId,
  MatchSeatSpec,
  Pos,
  RosterMode,
  Sc2Race,
  Scenario,
} from '../domain/shared.ts'
import type {ProductionPlanValue} from '../domain/production-plan.ts'
import type {MatchPort, SyncMode} from '../application/contracts.ts'
import {applyFrameDelta, type NetFramePatch} from './net-protocol.ts'
import type {MultiplayerClient} from './multiplayer-client.ts'

export class RemoteMatch implements MatchPort {
  readonly isRemote = true
  readonly syncMode: SyncMode = 'state'
  private baseline?: Frame
  private queuedFrame?: Frame
  private flushRaf = 0
  private flushTimer = 0
  private renderDriven = false
  private unbindFrame?: () => void
  private active = false

  constructor(
    private readonly client: MultiplayerClient,
    private readonly accept: (frame: Frame, now?: number) => void,
    private readonly onError?: (message: string) => void,
  ) {}

  setRenderDriven(enabled: boolean): void {
    this.renderDriven = enabled
  }

  attach(): void {
    this.detach()
    this.active = true
    this.baseline = undefined
    this.queuedFrame = undefined
    this.unbindFrame = this.client.onFramePatch(patch => this.onPatch(patch))
  }

  detach(): void {
    this.active = false
    this.cancelFlush()
    this.queuedFrame = undefined
    this.baseline = undefined
    this.unbindFrame?.()
    this.unbindFrame = undefined
  }

  flush(now?: number): boolean {
    if (!this.queuedFrame) return false
    this.cancelFlush()
    const frame = this.queuedFrame
    this.queuedFrame = undefined
    this.accept(frame, now)
    return true
  }

  private cancelFlush(): void {
    if (this.flushRaf) {
      cancelAnimationFrame(this.flushRaf)
      this.flushRaf = 0
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = 0
    }
  }

  private flushQueued = () => {
    this.cancelFlush()
    const frame = this.queuedFrame
    if (!frame) return
    this.queuedFrame = undefined
    this.accept(frame)
  }

  private onPatch(patch: NetFramePatch): void {
    if (!this.active) return
    let frame: Frame
    try {
      frame = applyFrameDelta(this.baseline, patch)
    } catch (err) {
      this.onError?.(err instanceof Error ? err.message : String(err))
      return
    }
    this.baseline = frame
    const prev = this.queuedFrame
    if (prev) {
      if (prev.fx.length) frame.fx = frame.fx.length ? prev.fx.concat(frame.fx) : prev.fx
      frame.note ??= prev.note
    }
    this.queuedFrame = frame
    if (frame.tick === 0 || patch.kind === 'full') {
      this.flushQueued()
      return
    }
    if (this.renderDriven) {
      if (!this.flushTimer) {
        this.flushTimer = window.setTimeout(this.flushQueued, 100)
      }
      return
    }
    if (!this.flushRaf && !this.flushTimer) {
      if (typeof requestAnimationFrame === 'function' && (typeof document === 'undefined' || !document.hidden)) {
        this.flushRaf = requestAnimationFrame(this.flushQueued)
      }
      this.flushTimer = window.setTimeout(this.flushQueued, 64)
    }
  }

  reset(
    _scenario: Scenario,
    _map?: MapId,
    _rosterMode?: RosterMode,
    _playerRace?: Sc2Race,
    _aiRace?: Sc2Race,
    _aiProfile?: AiProfile,
    _seats?: readonly MatchSeatSpec[],
  ): void {
    // Authoritative server owns match initialization; client signals readiness instead.
    this.baseline = undefined
    this.queuedFrame = undefined
    this.client.sendMatchReady()
  }

  command(command: Command): void {
    if (!this.active) return
    this.client.sendCommand(command)
  }

  plan(value: ProductionPlanValue): void {
    if (!this.active) return
    this.client.sendPlan(value)
  }

  surrender(): void {
    if (!this.active) return
    this.client.sendSurrender()
  }

  rate(_speed: number): void {
    // Server clock is shared across all players; local speed/pause does not pause server ticks.
  }

  debugDeath(_ids: number[], _cause: DamageKind, _deathType?: DeathType): void {}
  debugMarine(_team: 0 | 1, _at: Pos, _kind?: Kind, _count?: number): void {}
  debugAi(_action: AiDebugAction): void {}
  debugCheat(_code: string): void {}
  skipCinematic(): void {}

  dispose(): void {
    this.detach()
  }
}
