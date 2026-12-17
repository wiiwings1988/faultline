import {makeFirebat, startPush, stopPush, stepFirebat, fireProfile, inFlame} from '../units/firebat.ts'

/** One cycle per suit. Orders cannot edit heat, bypass venting or retain a live snapshot. */
export class FirebatCycle {
  private readonly state = makeFirebat()
  get mode() { return this.state.mode }
  get yaw() { return this.state.yaw }
  get mobility() { return fireProfile(this.state).speed }
  get firing() { return this.mode==='push' || this.mode==='basic' }
  snapshot() { return {...this.state} }

  push(yaw: number) { startPush(this.state,yaw) }
  cease() { stopPush(this.state) }
  step(seconds: number, targetYaw: number|null) { return stepFirebat(this.state,seconds,targetYaw) }
  covers(dx: number, dy: number, radius: number) { return inFlame(this.state,dx,dy,radius) }
}
