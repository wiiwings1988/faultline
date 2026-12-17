import {VoiceChannel} from './voice.ts'

// All times below are in AudioContext seconds. Audio never drives the simulation.
const spacing: Record<string, number> = {
  click: .045, select: .09, move: .085, attack: .12, build: .22,
  ready: .38, error: .32, alarm: 3.4, mine: .48, shot: .067,
  hit: .076, blast: .145, win: 2.5, loss: 2.5, start: 1,
  firebatFail: .16, firebatFall: .19, burnout: .23,
}

export class Sound {
  readonly voice = new VoiceChannel()
  private ctx?: AudioContext
  private master?: GainNode
  private bus?: BiquadFilterNode
  private noise?: AudioBuffer
  private muted = false
  private last = new Map<string, number>()
  private impacts: number[] = []

  // Call from a user gesture. A missing or blocked audio device must not stop play.
  unlock(): void {
    if (typeof window === 'undefined') return
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const Audio = window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        const ctx = new Audio({ latencyHint: 'interactive' })
        const bus = ctx.createDynamicsCompressor()
        bus.threshold.value = -19
        bus.knee.value = 9
        bus.ratio.value = 5
        bus.attack.value = .004
        bus.release.value = .16
        const master = ctx.createGain()
        master.gain.value = this.muted ? 0 : .66
        const rolloff = ctx.createBiquadFilter()
        rolloff.type = 'lowpass'
        rolloff.frequency.value = Math.min(6500, ctx.sampleRate * .42)
        rolloff.Q.value = -.8
        rolloff.connect(bus)
        bus.connect(master)
        master.connect(ctx.destination)

        const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.6), ctx.sampleRate)
        const samples = noise.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
        this.ctx = ctx
        this.noise = noise
        this.bus = rolloff
        this.master = master
        this.voice.bind(ctx, master)
        this.last.clear()
        this.impacts.length = 0
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
    } catch { /* silent fallback */ }
  }

  mute(muted: boolean): void {
    this.muted = muted
    this.voice.mute(muted)
    if (!this.master || !this.ctx || this.ctx.state === 'closed') return
    const t = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setTargetAtTime(muted ? 0 : .66, t, .009)
  }

  play(name: string, pan = 0): void {
    const c = this.ctx, bus = this.bus, buffer = this.noise
    if (!c || !bus || !buffer || this.muted || c.state === 'closed') return
    const gap = spacing[name]
    if (typeof gap !== 'number') return
    const now = c.currentTime
    if (now - (this.last.get(name) ?? -Infinity) < gap) return
    // Animation cues have independent limits. A full hit queue
    // must not silence either one, or a second failure mask a landing.
    const loss = name === 'firebatFail' || name === 'firebatFall' || name === 'burnout'
    if (loss && (c.state !== 'running' || globalThis.document?.hidden)) return
    const battle = name === 'mine' || name === 'shot' || name === 'hit' || name === 'blast'
    if (battle) {
      // Keep command feedback audible even with many simultaneous impacts.
      this.impacts = this.impacts.filter(end => end > now)
      if (this.impacts.length >= 9) return
      this.impacts.push(now + (name === 'blast' ? .95 : .25))
    }
    this.last.set(name, now)

    const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
    if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
    out.connect(bus)
    const jitter = battle || loss ? .93 + .14 * Math.random() : 1
    const t = now + .003
    let active = 0

    // All sources in one cue share its stereo position. No interval or looping node.
    function voice(source: AudioScheduledSourceNode, input: AudioNode, at: number,
                   duration: number, gain: number, attack: number) {
      const env = c!.createGain()
      env.gain.setValueAtTime(0, at)
      env.gain.linearRampToValueAtTime(gain, at + attack)
      env.gain.exponentialRampToValueAtTime(.0001, at + duration)
      env.gain.linearRampToValueAtTime(0, at + duration + .005)
      input.connect(env)
      env.connect(out)
      active++
      source.onended = () => {
        source.disconnect()
        if (source !== input) input.disconnect()
        env.disconnect()
        if (--active === 0) out.disconnect()
      }
      source.stop(at + duration + .01)
    }
    const tone = (wave: OscillatorType, from: number, to: number, delay: number,
                  duration: number, gain: number, rise = .004) => {
      const at = t + delay, osc = c.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(from * jitter, at)
      osc.frequency.exponentialRampToValueAtTime(to * jitter, at + duration * .82)
      osc.start(at)
      voice(osc, osc, at, duration, gain, rise)
    }
    const air = (from: number, to: number, delay: number, duration: number,
                 gain: number, q = 1.5, low = false, rise = .003) => {
      const at = t + delay, src = c.createBufferSource(), f = c.createBiquadFilter()
      src.buffer = buffer
      f.type = low ? 'lowpass' : 'bandpass'
      f.Q.value = q
      f.frequency.setValueAtTime(from * jitter, at)
      f.frequency.exponentialRampToValueAtTime(to * jitter, at + duration * .75)
      src.connect(f)
      src.start(at, Math.random() * .45)
      voice(src, f, at, duration, gain, rise)
    }
    const bell = (hz: number, delay: number, gain = .095, length = .4) => {
      tone('sine', hz, hz, delay, length, gain, .007)
      tone('sine', hz * 2.015, hz * 2, delay, length * .38, gain * .23)
    }

    switch (name) {
      case 'click':
        air(2800, 1350, 0, .047, .14)
        tone('triangle', 1010, 640, 0, .055, .065)
        break
      case 'select':
        air(1650, 810, 0, .105, .19)
        tone('triangle', 201, 142, 0, .115, .135)
        tone('sine', 494, 588, .038, .122, .076)
        break
      case 'move':
        tone('triangle', 314, 423, 0, .079, .106)
        tone('sine', 587, 586, .051, .101, .068)
        break
      case 'attack':
        tone('triangle', 441, 271, 0, .142, .15)
        tone('triangle', 221, 164, .068, .146, .13)
        air(2140, 690, .058, .095, .135)
        break
      case 'build':
        for (const at of [0, .092, .168]) {
          air(1850, 390, at, .162, .22)
          tone('triangle', 180, 78, at, .19, .129)
        }
        tone('sine', 196, 582, .16, .37, .075, .04)
        break
      case 'ready':
        bell(440, 0, .08, .25)
        bell(659.25, .095)
        bell(880, .18, .06, .55)
        break
      case 'error':
        for (const at of [0, .116]) tone('triangle', 230, 172, at, .125, .166)
        break
      case 'alarm':
        for (const at of [0, .23, .46]) {
          tone('triangle', 466, 550, at, .2, .145, .025)
          tone('sine', 621, 734, at, .184, .044, .025)
        }
        break
      case 'mine':
        air(2240, 1890, 0, .145, .073, 4)
        bell(1174.66, .026, .026, .22)
        break
      case 'shot':
        tone('triangle', 970, 98, 0, .185, .111)
        tone('sine', 240, 60, 0, .14, .112)
        air(3080, 690, 0, .134, .192)
        break
      case 'hit':
        air(2400, 520, 0, .165, .3, .7)
        tone('sine', 135, 46, 0, .22, .23)
        tone('sine', 563, 507, .003, .18, .068)
        tone('sine', 867, 820, .006, .145, .043)
        break
      case 'burnout':
        air(1240, 350, 0, .57, .24, .42, true, .018)
        air(3350, 870, .032, .61, .15, .82, false, .035)
        for (const at of [.08,.19,.33,.41]) air(2700, 920, at, .074, .12)
        break
      case 'firebatFail':
        // A coupling snaps, the drive winds down and pressure escapes.
        air(3660, 970, 0, .095, .43, .65)
        tone('triangle', 318, 121, 0, .15, .155)
        tone('sine', 1350, 1160, .012, .16, .065)
        tone('triangle', 587, 62, .014, .54, .107, .018)
        air(3980, 630, .022, .85, .32, .83, false, .035)
        break
      case 'firebatFall':
        // The shell lands first. Loose plates strike and ring out of tune.
        air(1650, 125, 0, .44, .63, .3, true)
        tone('sine', 99, 42, 0, .56, .35)
        tone('triangle', 177, 90, .008, .34, .16)
        tone('sine', 329, 318, .011, .53, .105)
        air(2470, 590, .053, .21, .32, .72)
        tone('sine', 763, 737, .054, .42, .076)
        tone('sine', 1108, 1091, .062, .27, .043)
        air(1620, 380, .137, .21, .19, .88)
        break
      case 'blast':
        air(3500, 150, 0, .4, .38, .05, true)
        air(940, 88, .038, .96, .62, .2, true)
        tone('sine', 170, 36, 0, .55, .34)
        tone('triangle', 77, 39, .054, .76, .24)
        air(2270, 630, .132, .22, .125)
        break
      case 'start':
        tone('triangle', 73.42, 146.83, 0, .95, .16, .075)
        ;[293.66, 440, 587.33].forEach((hz, i) => bell(hz, .12 * i, .08, .73))
        break
      case 'win':
      case 'loss': {
        const win = name === 'win'
        const notes = win ? [293.66, 440, 587.33, 739.99, 880] : [440, 349.23, 329.63, 293.66]
        const chord = win ? [146.83, 220, 369.99] : [73.42, 110, 174.61]
        notes.forEach((hz, i) => bell(hz, i * (win ? .15 : .235), .095, 1.2))
        chord.forEach(hz => tone('triangle', hz, hz, .54, 2.02, .093, .16))
        air(630, 160, .54, .85, .15, .7)
        break
      }
    }
  }
}
