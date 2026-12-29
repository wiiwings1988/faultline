// Short, non-looping mechanical sounds. Use the deck's own audio clock and
// a single source for both gestures so a cancelled drop can never fire later.
const rate = 24000
const surfaceTime = .60
const surfaceGain = 10 ** (3 / 20) // +3 dB on the brushing texture only.
const peak = .031 // Below -30 dBFS before the menu master, even on a dust pop.
const profiles = [
  {body:178, dust:[.093,.240,.391]},
  {body:205, dust:[.145,.337]},
  {body:163, dust:[.079,.286,.422]},
  {body:191, dust:[.120,.303]},
]

function makeCue(ctx:AudioContext, dropAfter:number, variant:number) {
  const {body,dust} = profiles[variant]
  const drop = Math.round(dropAfter*rate)
  const n = Math.round(surfaceTime*rate)
  const buffer = ctx.createBuffer(1,drop+n,rate)
  const pcm = buffer.getChannelData(0)
  let seed = 7031 + 131*variant
  function noise() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed/2147483648-1
  }

  // A short soft impact followed by the cartridge's damped mechanical
  // resonance. Smaller, much shorter contacts model dust in the lead-in.
  function tap(at:number, level:number, hz:number, decay:number) {
    const length = Math.min(pcm.length-at, Math.ceil(6*decay*rate))
    let grit = 0
    for (let i=0;i<length;i++) {
      const t = i/rate
      grit += .58*(noise()-grit)
      const ring = Math.sin(2*Math.PI*hz*t) + .28*Math.sin(2*Math.PI*hz*2.71*t)
      const envelope = Math.min(1,t*6000)*Math.exp(-t/decay)
      pcm[at+i] += level*envelope*(.8*ring + grit*Math.exp(-3*t/decay))
    }
  }
  tap(0,.012,body*3.8,.006)
  tap(Math.round(.032*rate),.007,body*1.83,.009)
  tap(drop,.026,body,.016)
  tap(drop,.016,body*6.3,.004)
  for (const at of dust) tap(drop+Math.round(at*rate),.010+.003*noise(),1470+390*noise(),.0015)

  // Band-limit the groove noise. The contact comes first, with the soft
  // brushing texture dying away under the first fraction of the new song.
  let high = 0, mid = 0, low = 0
  for (let i=0;i<n;i++) {
    high += .56*(noise()-high)
    mid += .29*(high-mid)
    low += .052*(mid-low)
    const t = i/rate
    const fade = Math.min(1,t/.014) * Math.min(1,(surfaceTime-t)/.46)
    pcm[drop+i] += (.018*(mid-low) + .003*(high-mid))*fade*surfaceGain
  }
  for (let i=0;i<pcm.length;i++) pcm[i] = peak*Math.tanh(pcm[i]/peak)
  return buffer
}

export class TavernVinyl {
  private playing?:AudioBufferSourceNode
  private last = -1

  play(ctx:AudioContext, master:GainNode, start:number, drop:number) {
    this.stop()
    const count = profiles.length
    const variant = this.last<0 ? Math.floor(Math.random()*count)
      : (this.last+1+Math.floor(Math.random()*(count-1)))%count
    this.last = variant
    const lift = start+.035
    const src = ctx.createBufferSource()
    src.buffer = makeCue(ctx,drop-lift,variant)
    src.connect(master)
    src.onended = () => {
      src.disconnect()
      if (this.playing===src) this.playing=undefined
    }
    // If the main thread was briefly busy, keep the point of contact on
    // the music clock instead of delaying the whole change.
    const when = Math.max(lift,ctx.currentTime)
    src.start(when,when-lift)
    this.playing = src
  }

  stop() {
    const src = this.playing
    if (!src) return
    this.playing = undefined
    src.stop()
    src.disconnect()
  }
}
