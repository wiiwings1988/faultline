import {SC2_FASTER, SC2_GAMEDATA, SC2_GRID_SCALE} from './sc2-gamedata.generated.ts'

// The barracks slot keeps its infantry upgrades, target filters and damage
// data. Only the custom 04A rack sequences the two launch effects separately.
const weapon = SC2_GAMEDATA.weapons.PunisherGrenades
const payload = SC2_GAMEDATA.effects.PunisherGrenadesU
// Coverage in thousandths of the target's surface, time in match seconds.
const erosion = Object.freeze({first:145, gain:92, cap:630, threshold:400, hold:2, dry:2.8})
export const MISSILE_PODS = Object.freeze({
  name: '啄木鸟',
  weapon: '反甲导弹',
  erosion,
  erosionTip: `原生二代，自带镜面侵蚀。镜面覆盖达到 ${erosion.threshold / 10}% 后，目标护甲降低 1 点，不叠加。停止命中 ${erosion.hold} 秒后逐渐消退，低于门槛时恢复护甲。`,
  speed: SC2_GAMEDATA.units.Marauder.speed * SC2_FASTER * SC2_GRID_SCALE,
  range: weapon.range,
  damage: payload.amount!,
  armoredBonus: payload.attributeBonus!.Armored,
  period: weapon.period / SC2_FASTER,
  open: 0.40,
  hold: 1.50,
  close: 0.50,
  interval: 0.15,
  flightSpeed: 460,
  minFlight: 0.20,
  maxFlight: 0.90,
})

export type MarauderKit = '04A' | 'anvil'
export type PodSide = 'left' | 'right'
export type PodLaunch = {podSide: PodSide, podCell: number, podFlight: number, podTargetId: number}

/** One pair of racks per unit. Only the still-loaded second round belongs
 * to this state. A missile in flight is owned by the projectile queue. */
export class MissilePods {
  open = 0
  targetId?: number
  private lastLock = -Infinity
  private secondAt = -Infinity
  private secondTarget?: number
  private cell = -1
  private readonly rise: number
  private readonly fall: number
  private readonly holdTicks: number
  private readonly intervalTicks: number

  constructor(hz: number) {
    this.rise = 1 / Math.round(MISSILE_PODS.open * hz)
    this.fall = 1 / Math.round(MISSILE_PODS.close * hz)
    this.holdTicks = Math.round(MISSILE_PODS.hold * hz)
    this.intervalTicks = Math.round(MISSILE_PODS.interval * hz)
  }

  /** Resolve a lost lock only after this tick's order and target checks.
   * A partial lift cannot gain the final step on an interrupted tick. */
  finishTick(tick: number): void {
    if (this.lastLock === tick) return
    this.interrupt()
    if (this.open < 1 || tick - this.lastLock > this.holdTicks) {
      this.open = this.open <= this.fall + 1e-8 ? 0 : this.open - this.fall
    }
  }

  /** Called only after a currently visible ground target passed both the
   * weapon's distance and facing checks. A missed lock cancels the pair. */
  track(tick: number, id: number, ready: boolean): PodSide | undefined {
    if (this.lastLock === tick - 1) this.open = Math.min(1, this.open + this.rise)
    this.lastLock = tick
    this.targetId = id
    if (this.open < 1) return
    if (this.secondAt >= tick && this.secondTarget === id) {
      if (tick !== this.secondAt) return
      this.secondAt = -Infinity
      return 'right'
    }
    this.secondAt = -Infinity
    if (!ready) return
    this.cell = (this.cell + 1) % 4
    this.secondAt = tick + this.intervalTicks
    this.secondTarget = id
    return 'left'
  }

  launch(side: PodSide, targetId: number, distance: number, hz: number): PodLaunch {
    const seconds = Math.max(MISSILE_PODS.minFlight, Math.min(MISSILE_PODS.maxFlight, distance / MISSILE_PODS.flightSpeed))
    return {podSide: side, podCell: this.cell, podFlight: Math.round(seconds * hz) / hz, podTargetId: targetId}
  }

  interrupt(): void {
    this.secondAt = -Infinity
    this.targetId = undefined
  }

  stow(): void {
    this.interrupt()
    this.lastLock = -Infinity
    this.open = 0
  }
}
