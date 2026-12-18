import {VoiceChannel} from './voice.ts'
import type {ChunkLoaderPort} from '../application/contracts.ts'

// All times below are in AudioContext seconds. Audio never drives the simulation.
const spacing: Record<string, number> = {
  click: .045, select: .09, move: .085, attack: .12, build: .22,
  ready: .38, error: .32, alarm: 3.4, mine: .48, shot: .067,
  hit: .076, blast: .145, win: 2.5, loss: 2.5, start: 1,
  firebatFail: .16, firebatFall: .19, burnout: .23,
  uiHover: .05, uiNav: .08, uiPlay: .25, uiPopup: .12, uiScore: .25,
  'sc2:gauss': .055, 'sc2:grenade': .09, 'sc2:kd8': .14,
  'sc2:flame': .11, 'sc2:blue_flame': .11, 'sc2:cannon': .09,
  'sc2:siege': .14, 'sc2:missile': .08, 'sc2:anti_armor': .14,
  'sc2:laser': .065, 'sc2:heal': .28, 'sc2:stimpack': .18,
  'sc2:snipe': .14, 'sc2:emp': .18, 'sc2:yamato': .22,
  'sc2:scanner': .25, 'sc2:explode': .12,
  'sc2:bullet_impact': .048, 'sc2:death_blood': .09, 'sc2:death_fire': .12,
  'sc2:death_acid': .11, 'sc2:death_eviscerate': .09, 'sc2:death_silent': .09, 'sc2:death_eat': .12,
  'sc2:scv_mine': .38, 'sc2:mule_mine': .45, 'sc2:drone_mine': .42, 'sc2:probe_mine': .42,
  'sc2:scv_weld': .34, 'sc2:gas_terran': .55, 'sc2:gas_zerg': .55, 'sc2:gas_protoss': .55,
  'sc2:terran_build_place': .16, 'sc2:terran_build_start': .25, 'sc2:terran_build_stage': .35, 'sc2:terran_build_end': .28,
  'sc2:zerg_build_place': .16, 'sc2:zerg_build_start': .25, 'sc2:zerg_build_end': .28,
  'sc2:protoss_build_place': .16, 'sc2:protoss_build_start': .25, 'sc2:protoss_build_end': .28,
}

const sc2SfxMap: Record<string, {clip: string, gain: number}> = {
  click: {clip: 'ui_click', gain: .44},
  error: {clip: 'ui_error', gain: .52},
  uiHover: {clip: 'ui_hover', gain: .28},
  uiNav: {clip: 'ui_nav', gain: .46},
  uiPlay: {clip: 'ui_play', gain: .58},
  uiPopup: {clip: 'ui_popup', gain: .46},
  uiScore: {clip: 'ui_score', gain: .54},
  'sc2:gauss': {clip: 'rifle', gain: .38},
  'sc2:bullet_impact': {clip: 'bullet_impact', gain: .34},
  'sc2:death_blood': {clip: 'death_blood', gain: .46},
  'sc2:death_fire': {clip: 'death_fire', gain: .48},
  'sc2:death_acid': {clip: 'death_acid', gain: .50},
  'sc2:death_eviscerate': {clip: 'death_eviscerate', gain: .52},
  'sc2:death_silent': {clip: 'death_silent', gain: .48},
  'sc2:death_eat': {clip: 'death_eat', gain: .48},
  'sc2:grenade': {clip: 'grenade', gain: .46},
  'sc2:kd8': {clip: 'grenade', gain: .52},
  'sc2:flame': {clip: 'flame', gain: .44},
  'sc2:blue_flame': {clip: 'flame', gain: .46},
  'sc2:cannon': {clip: 'tank', gain: .48},
  'sc2:siege': {clip: 'siege', gain: .58},
  'sc2:missile': {clip: 'missile', gain: .44},
  'sc2:anti_armor': {clip: 'missile', gain: .50},
  'sc2:laser': {clip: 'laser', gain: .40},
  'sc2:heal': {clip: 'heal', gain: .28},
  'sc2:stimpack': {clip: 'stimpack', gain: .52},
  'sc2:snipe': {clip: 'snipe', gain: .55},
  'sc2:emp': {clip: 'emp', gain: .56},
  'sc2:yamato': {clip: 'yamato', gain: .64},
  'sc2:scanner': {clip: 'scanner', gain: .50},
  'sc2:explode': {clip: 'explode', gain: .52},
  'sc2:scv_mine': {clip: 'scv_mine', gain: .28},
  'sc2:mule_mine': {clip: 'mule_mine', gain: .30},
  'sc2:drone_mine': {clip: 'drone_mine', gain: .30},
  'sc2:probe_mine': {clip: 'probe_mine', gain: .28},
  'sc2:scv_weld': {clip: 'scv_weld', gain: .34},
  'sc2:gas_terran': {clip: 'gas_terran', gain: .32},
  'sc2:gas_zerg': {clip: 'gas_zerg', gain: .32},
  'sc2:gas_protoss': {clip: 'gas_protoss', gain: .32},
  'sc2:terran_build_place': {clip: 'terran_build_place', gain: .52},
  'sc2:terran_build_start': {clip: 'terran_build_start', gain: .48},
  'sc2:terran_build_stage': {clip: 'terran_build_stage', gain: .42},
  'sc2:terran_build_end': {clip: 'terran_build_end', gain: .54},
  'sc2:zerg_build_place': {clip: 'zerg_build_place', gain: .52},
  'sc2:zerg_build_start': {clip: 'zerg_build_start', gain: .50},
  'sc2:zerg_build_end': {clip: 'zerg_build_end', gain: .54},
  'sc2:protoss_build_place': {clip: 'protoss_build_place', gain: .52},
  'sc2:protoss_build_start': {clip: 'protoss_build_start', gain: .50},
  'sc2:protoss_build_end': {clip: 'protoss_build_end', gain: .56},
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
  private chunkLoader?: ChunkLoaderPort
  private samples = new Map<string, AudioBuffer[]>()
  private variantCursor = new Map<string, number>()
  private sfxLoading = false

  bindSc2Sfx(loader: ChunkLoaderPort): void {
    this.chunkLoader = loader
  }

  private ensureSc2Samples(): void {
    if (this.sfxLoading || !this.chunkLoader || !this.ctx || this.ctx.state === 'closed') return
    this.sfxLoading = true
    const ctx = this.ctx
    this.chunkLoader.loadVoiceSet('presentation/sc2/packs/sfx-terran.js').then(async pack => {
      for (const [key, urls] of Object.entries(pack)) {
        if (!urls?.length || this.samples.has(key)) continue
        const buffers: AudioBuffer[] = []
        for (const dataUrl of urls) {
          if (!dataUrl) continue
          try {
            const comma = dataUrl.indexOf(',')
            const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
            const bin = atob(b64)
            const bytes = new Uint8Array(bin.length)
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
            const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0))
            buffers.push(decoded)
          } catch { /* ignore individual decode error */ }
        }
        if (buffers.length) this.samples.set(key, buffers)
      }
    }).catch(() => { this.sfxLoading = false })
  }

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
      this.ensureSc2Samples()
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
    const isSc2Battle = name.startsWith('sc2:')
    const gap = spacing[name] ?? (isSc2Battle ? .065 : undefined)
    if (typeof gap !== 'number') return
    const now = c.currentTime
    if (now - (this.last.get(name) ?? -Infinity) < gap) return
    // Animation cues have independent limits. A full hit queue
    // must not silence either one, or a second failure mask a landing.
    const loss = name === 'firebatFail' || name === 'firebatFall' || name === 'burnout'
    if (loss && (c.state !== 'running' || globalThis.document?.hidden)) return
    const battle = isSc2Battle || name === 'mine' || name === 'shot' || name === 'hit' || name === 'blast'
    if (battle) {
      // Keep command feedback audible even with many simultaneous impacts.
      this.impacts = this.impacts.filter(end => end > now)
      if (this.impacts.length >= 12) return
      this.impacts.push(now + (name === 'blast' || name === 'sc2:explode' ? .75 : .24))
    }
    this.last.set(name, now)

    const sfxEntry = sc2SfxMap[name] ?? (isSc2Battle ? {clip: name.slice(4), gain: .44} : undefined)
    const pool = sfxEntry ? this.samples.get(sfxEntry.clip) : undefined
    if (pool && pool.length > 0) {
      const prevIdx = this.variantCursor.get(sfxEntry!.clip) ?? -1
      const nextIdx = pool.length === 1
        ? 0
        : (prevIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length
      this.variantCursor.set(sfxEntry!.clip, nextIdx)
      const sampleBuf = pool[nextIdx]
      const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain()
      if ('pan' in out) out.pan.value = Math.max(-1, Math.min(1, pan || 0)) * .76
      const gain = c.createGain()
      gain.gain.value = sfxEntry!.gain
      const src = c.createBufferSource()
      src.buffer = sampleBuf
      if (isSc2Battle) src.playbackRate.value = .96 + .08 * Math.random()
      src.connect(gain)
      gain.connect(out)
      out.connect(this.master ?? bus)
      src.onended = () => { src.disconnect(); gain.disconnect(); out.disconnect() }
      src.start(now + .002)
      return
    }
    if (isSc2Battle) {
      // Fallback before async SFX pack finishes decoding on first click
      name = name === 'sc2:explode' || name === 'sc2:siege' ? 'blast' : 'shot'
    }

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
