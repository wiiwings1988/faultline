import captain from '../../../assets/hud/19/captain.jpg'
import reel from '../../../assets/hud/19/clips.json'
import {HZ} from '../../domain/shared.ts'
import type {HudView} from '../../application/contracts.ts'

type Clip = keyof typeof reel.ranges

/** V19 radio animation. Acknowledgements follow observed state changes, never unconfirmed clicks. */
export class Communications {
  private atlas = new Image()
  private index = -1
  private since = 0
  private clip:Clip = 'idle'
  private last = ''
  private signal = ''
  private ctx:CanvasRenderingContext2D

  constructor(canvas:HTMLCanvasElement) {
    canvas.width=canvas.height=reel.S
    this.ctx=canvas.getContext('2d')!
    this.atlas.src=captain
  }

  render({frame,selection}:HudView):void {
    const tick=frame.tick
    const ids=selection.map(e=>e.id).join(',')
    const signal=selection.some(e=>!e.team && e.firebat?.mode==='push')?'cast':
      selection.some(e=>!e.team && e.moving)?'move':''
    const clip=ids!==this.last?'select':signal!==this.signal && signal?signal:
      frame.fx.some(event=>!event.team && event.type==='ready')?'ready':undefined
    if (!tick || this.since>tick) {
      this.since=0
      this.clip='idle'
    } else if (clip && (clip!=='ready'||tick-this.since>=HZ)) {
      this.clip=clip
      this.since=tick
    }
    this.last=ids
    this.signal=signal
    let [base,count]=reel.ranges[this.clip]
    let offset=Math.floor((tick-this.since)*reel.fps/HZ)
    if (this.clip!=='idle' && offset>=count) {
      this.since+=count*HZ/reel.fps
      offset-=count
      this.clip='idle'
      ;[base,count]=reel.ranges.idle
    }
    const i=base+offset%count
    if (i===this.index || !this.atlas.naturalWidth) return
    this.index=i
    const {S,cols}=reel
    this.ctx.drawImage(this.atlas,i%cols*S+1,Math.floor(i/cols)*S+1,S-2,S-2,0,0,S,S)
  }
}
