import {D, HZ, type Entity, type Frame} from '../../domain/shared.ts'
import reel from '../../../assets/units/marine/08/comms-hud.webp'
import {COMMS_DURATIONS,drawComms} from './comms-painter.mjs'

type Clip = 'select' | 'ack' | 'idle' | 'fire' | 'critical' | 'lost'

/** The selected Marine's receiver, driven only by the visible match snapshot. */
export class MarinePortrait {
  private readonly image = new Image()
  private last?: Entity
  private tick = -1
  private since = 0
  private clip: Clip = 'idle'
  private painted = false

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.image.src = reel
  }

  private play(clip: Clip, tick: number) {
    this.clip = clip
    this.since = tick
  }

  private sample(e: Entity, frame: Frame) {
    const {tick,fx} = frame
    const prev = this.last
    const fresh = !prev || prev.id !== e.id || prev.team !== e.team
    const shot = !e.moving && ((e.firing && (fresh || !prev.firing)) ||
      fx.some(event => event.type === 'shot' && event.shooterId === e.id))
    const red = (e.maxHp ?? D[e.kind].hp) / 3
    if (shot) this.play('fire',tick)
    else if (fresh) this.play('select',tick)
    else if (e.hp <= red && prev.hp > red) this.play('critical',tick)
    else if (e.team === 0 && e.moving && !prev.moving) this.play('ack',tick)
    else if (e.moving && this.clip === 'fire') this.play('idle',tick)
    else {
      // One shot event is one burst. Never play the demo's second burst
      // unless the simulation reports another shot.
      const length = this.clip === 'fire' ? .73 : COMMS_DURATIONS[this.clip]
      if ((tick-this.since)/HZ >= length) this.play('idle',tick)
    }
    this.last = e
  }

  /** Return true while the Marine (or his confirmed loss) owns the screen. */
  render(selected: Entity | undefined, frame: Frame, allowCustom = true): boolean {
    const {tick} = frame
    if (tick < this.tick) this.last = undefined
    if (allowCustom && (selected?.kind === 'marine' || selected?.kind === 'sc2_marine')) {
      if (this.tick !== tick || this.last?.id !== selected.id || this.last.team !== selected.team) {
        this.sample(selected,frame)
        this.painted = false
      }
    } else {
      if (!selected && this.last && this.clip !== 'lost' &&
        frame.fx.some(f => f.type === 'blast' && f.subject?.id === this.last?.id)) {
        this.play('lost',tick)
        this.painted = false
      }
      if (selected || this.clip !== 'lost' || (tick-this.since)/HZ >= COMMS_DURATIONS.lost) {
        this.last = undefined
      }
    }
    if (!this.last) return false
    if (this.tick !== tick) this.painted = false
    this.tick = tick
    if (!this.painted && this.image.naturalWidth) {
      // Skip the staged 100 ms wind-up. Tick zero is the weapon event.
      const time = (tick-this.since)/HZ + (this.clip === 'fire' ? .10 : 0)
      drawComms(this.ctx,this.image,{time,clock:tick/HZ,mode:this.clip,
        team:this.last.team === 1 ? 'red' : 'blue',screen:false})
      this.painted = true
    }
    return true
  }
}
