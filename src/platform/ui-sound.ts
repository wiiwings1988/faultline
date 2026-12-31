import type {UiAudioSettings, UiSoundLevel} from '../application/contracts.ts'
import type {Sc2Race} from '../domain/shared.ts'
import type {UiFoley} from './ui-foley.ts'

// UI transients are local, centred and independent of the battlefield voice limit.
// One active envelope per lane keeps a long transition from masking the next input.
const cues = {
  uiHover: ['hover', .115],
  click: ['key', .045], uiTab: ['key', .06], uiCmd: ['key', .04],
  uiAction: ['key', .05], uiGroup: ['key', .06], uiSubselect: ['key', .05],
  uiIdleWorker: ['key', .09], uiMinimap: ['key', .075],
  uiPopup: ['panel', .10], uiClose: ['panel', .065], uiNav: ['panel', .10],
  uiPlay: ['panel', .25], uiReady: ['panel', .16], uiScore: ['panel', .35],
  uiFaction: ['scene', .065], uiDoor: ['scene', .085], uiPreview: ['scene', .25],
  uiChat: ['notice', .14], error: ['notice', .26],
} as const
export type UiCue = keyof typeof cues
export type UiSurface = 'tavern' | 'steel'
type Lane = typeof cues[UiCue][0]
type PlayingCue = {bus: GainNode, sources: Set<AudioScheduledSourceNode>}

export function isUiCue(name: string): name is UiCue {
  return Object.hasOwn(cues, name)
}

const storageKey = 'faultline.uiSound.v1'
function storedLevel(): UiSoundLevel {
  try {
    const level = localStorage.getItem(storageKey)
    if (level === 'off' || level === 'soft') return level
  } catch { /* Storage is optional in local files and private windows. */ }
  return 'normal'
}

export class UiSound implements UiAudioSettings {
  private volume = storedLevel()
  private active = new Map<Lane, PlayingCue>()
  private last = new Map<UiCue, number>()
  private hoverAfter = 0
  private variation = 0
  private pending?: {cue: UiCue, race?: Sc2Race, at: number}
  private output?: GainNode
  private noise?: AudioBuffer
  private surface?: UiSurface
  private foley?: UiFoley
  private loadingFor?: BaseAudioContext

  get level() { return this.volume }

  setLevel(level: UiSoundLevel): void {
    this.volume = level
    this.stop()
    try { localStorage.setItem(storageKey, level) } catch { /* Keep the session preference. */ }
  }

  bind(master: GainNode, noise: AudioBuffer): void {
    this.stop()
    this.output = master
    this.noise = noise
    this.prepareFoley()
  }

  setSurface(surface?: UiSurface): void {
    this.stopScene()
    this.surface = surface
    this.prepareFoley()
  }

  private prepareFoley(): void {
    const ctx = this.output?.context
    if (!this.surface || !ctx || this.loadingFor === ctx) return
    this.loadingFor = ctx
    this.foley = undefined
    void import('./ui-foley.ts').then(({UiFoley}) => {
      if (ctx === this.output?.context && ctx.state !== 'closed') this.foley = new UiFoley(ctx)
    }).catch(error => {
      if (this.loadingFor === ctx) this.loadingFor = undefined
      console.warn('界面拟音加载失败，使用合成音', error)
    })
  }

  private fade(lane: Lane): void {
    const current = this.active.get(lane)
    if (!current) return
    this.active.delete(lane)
    const {bus, sources} = current
    const now = bus.context.currentTime
    bus.gain.setTargetAtTime(0, now, .004)
    bus.gain.setValueAtTime(0, now + .024)
    // Cancel scheduled door/preview impacts as well as the audible tail.
    for (const source of sources) source.stop(now + .024)
  }

  stopScene(): void {
    this.fade('scene')
    if (this.pending && cues[this.pending.cue][0] === 'scene') this.pending = undefined
  }

  stop(): void {
    for (const lane of this.active.keys()) this.fade(lane)
    this.pending = undefined
    this.last.clear()
    this.hoverAfter = 0
  }

  // A first key press can arrive during the browser's gesture unlock. Keep just
  // that immediate intent, never replay a backlog when a suspended tab returns.
  resumed(): void {
    const next = this.pending
    this.pending = undefined
    if (next && performance.now() - next.at < 140) this.play(next.cue, next.race)
  }

  play(cue: UiCue, race?: Sc2Race): void {
    const output = this.output, noise = this.noise
    if (!output || !noise || this.volume === 'off' || globalThis.document?.hidden) return
    const ctx = output.context
    if (ctx.state !== 'running') {
      if (cue !== 'uiHover' && ctx.state !== 'closed') this.pending = {cue, race, at: performance.now()}
      return
    }
    const now = ctx.currentTime
    const [lane, gap] = cues[cue]
    if (now - (this.last.get(cue) ?? -Infinity) < gap) return
    if (lane === 'hover') {
      if (now < this.hoverAfter) return
    } else {
      this.pending = undefined
      this.hoverAfter = now + (lane === 'key' ? .095 : .18)
      this.fade('hover')
    }
    if (cue === 'uiClose' || cue === 'uiNav' || cue === 'uiPlay') this.stopScene()
    this.fade(lane)
    this.last.set(cue, now)
    const bus = ctx.createGain()
    bus.gain.value = this.volume === 'soft' ? .44 : 1
    bus.connect(output)
    const playing: PlayingCue = {bus, sources: new Set()}
    this.active.set(lane, playing)
    const pitch = lane === 'key' || lane === 'hover' ? [1, .976, 1.016, .991][this.variation++ % 4] : 1
    const done = () => {
      bus.disconnect()
      if (this.active.get(lane) === playing) this.active.delete(lane)
    }
    const source = this.surface && this.foley?.source(bus, this.surface, cue, pitch, race)
    if (source) {
      playing.sources.add(source)
      source.onended = () => {
        source.disconnect()
        playing.sources.delete(source)
        done()
      }
      source.start()
    } else renderCue(ctx, noise, playing, cue, race, pitch, done)
  }
}

// A felt-backed metal key: short filtered contact, body resonance, then a
// quieter, slightly inharmonic edge. All times are in AudioContext seconds.
function renderCue(ctx: BaseAudioContext, noise: AudioBuffer, {bus, sources}: PlayingCue, cue: UiCue,
                   race: Sc2Race | undefined, pitch: number, done: () => void): void {
  const start = ctx.currentTime + .002
  function layer(source: AudioBufferSourceNode | OscillatorNode, node: AudioNode, hz: AudioParam, delay: number,
                 length: number, from: number, to: number, gain: number, attack: number): void {
    const t = start + delay, end = t + length
    hz.setValueAtTime(from * pitch, t)
    hz.exponentialRampToValueAtTime(to * pitch, end)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(gain, t + attack)
    env.gain.exponentialRampToValueAtTime(gain * .001, end)
    env.gain.linearRampToValueAtTime(0, end + .003)
    node.connect(env)
    env.connect(bus)
    sources.add(source)
    source.onended = () => {
      source.disconnect()
      if (node !== source) node.disconnect()
      env.disconnect()
      sources.delete(source)
      if (!sources.size) done()
    }
    if ('buffer' in source) source.start(t, Math.random() * .22)
    else source.start(t)
    source.stop(end + .005)
  }
  function body(at: number, len: number, from: number, to: number, gain: number,
                rise = .002, type: OscillatorType = 'sine') {
    const osc = ctx.createOscillator()
    osc.type = type
    layer(osc, osc, osc.frequency, at, len, from, to, gain, rise)
  }
  function brush(at: number, len: number, from: number, to: number, gain: number, rise = .0015, q = 1.2) {
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter()
    src.buffer = noise
    band.type = 'bandpass'
    band.Q.value = q
    src.connect(band)
    layer(src, band, band.frequency, at, len, from, to, gain, rise)
  }
  function key(at: number, hz: number, weight: number) {
    brush(at, .043, 3750, 1080, .29 * weight)
    body(at, .082, hz * 1.38, hz * .76, .115 * weight, .0018, 'triangle')
    body(at + .003, .064, hz * 4.21, hz * 4.08, .047 * weight)
  }
  function glass(at: number, hz: number, gain: number, length: number) {
    body(at, length, hz * 1.008, hz, gain, .005)
    body(at, length * .53, hz * 2.67, hz * 2.63, gain * .23, .003)
  }

  switch (cue) {
    case 'uiHover':
      brush(0, .032, 3180, 1960, .066)
      body(0, .043, 1540, 1430, .017)
      break
    case 'click':
      key(0, 312, .90)
      key(.023, 218, .38)
      break
    case 'uiCmd': key(0, 280, .78); break
    case 'uiSubselect': key(0, 366, .58); break
    case 'uiMinimap':
      key(0, 254, .53)
      body(.008, .095, 845, 620, .047)
      break
    case 'uiReady':
    case 'uiAction':
      key(0, 282, .83)
      glass(.023, 836, .056, .118)
      break
    case 'uiGroup':
      key(0, 222, .69)
      key(.034, 335, .56)
      break
    case 'uiIdleWorker':
      key(0, 236, .75)
      body(.018, .132, 546, 768, .061)
      break
    case 'uiTab':
      key(0, 266, .76)
      brush(.006, .098, 980, 3620, .15, .021)
      key(.047, 382, .56)
      break
    case 'uiPopup':
      key(0, 224, .84)
      brush(.006, .169, 710, 2950, .19, .039)
      body(.007, .141, 295, 578, .065, .014)
      glass(.066, 880, .054, .19)
      break
    case 'uiClose':
      brush(0, .122, 2460, 560, .16, .011)
      body(0, .122, 477, 209, .066, .005)
      key(.042, 194, .78)
      break
    case 'uiNav':
      key(0, 205, .92)
      brush(.004, .246, 495, 3210, .24, .059)
      body(.012, .206, 124, 259, .093, .023)
      key(.089, 329, .68)
      glass(.094, 667, .049, .21)
      break
    case 'uiPlay':
    case 'uiPreview': {
      const preview = cue === 'uiPreview'
      const lock = preview ? .94 : .116
      key(0, 192, 1)
      body(.003, .225, 181, 61, .13)
      brush(.02, preview ? 1.28 : .276, 410, 3290, .26, preview ? .63 : .076)
      body(.022, preview ? 1.19 : .26, 79, 232, .092, preview ? .51 : .054, 'triangle')
      key(lock, 291, .94)
      body(lock, .39, 157, 65, .15, .008)
      glass(lock + .008, 741, .066, .39)
      break
    }
    case 'uiScore':
      brush(0, .425, 3050, 340, .235, .069)
      key(.077, 190, .90)
      glass(.08, 494, .071, .48)
      break
    case 'uiChat':
      key(0, 349, .38)
      glass(.011, 950, .063, .17)
      break
    case 'error':
      for (const at of [0, .087]) {
        key(at, 162, .66)
        body(at, .128, 257, 147, .105, .004, 'triangle')
      }
      break
    case 'uiFaction':
    case 'uiDoor': {
      const door = cue === 'uiDoor'
      key(0, 231, .82)
      // The same latch seats in a different material for each faction.
      switch (race) {
        case 'wc_human': // brass
          glass(.016, 578, .088, .255)
          key(.039, 323, .6)
          break
        case 'wc_orc': // hide drum and wood
          body(.008, .23, 186, 77, .14, .005, 'triangle')
          key(.06, 140, .72)
          break
        case 'wc_undead': // hollow, narrow air band
          brush(.005, .31, 2350, 412, .31, .053, 5)
          body(.01, .276, 466, 266, .074, .028)
          break
        case 'wc_nightelf': // soft breath and a fine glass edge
          brush(.007, .235, 960, 3270, .166, .046)
          glass(.031, 1112, .065, .32)
          break
        case 'zerg':
          brush(.007, .19, 2170, 329, .28, .012)
          body(.016, .188, 379, 121, .097)
          if (door) {
            for (const at of [.09, .16, .28, .43, .51, .67]) key(at, 140 + at * 178, .54)
            brush(.06, .91, 370, 2050, .29, .24)
            body(.49, .52, 167, 58, .146, .051)
          }
          break
        case 'protoss':
          glass(.006, 683, .084, door ? .91 : .31)
          if (door) {
            brush(.01, 1.04, 480, 4680, .24, .385)
            glass(.28, 1368, .044, .74)
            body(.09, .92, 161, 230, .095, .17)
          }
          break
        default: // steel bolt, piston and end stop
          key(.048, 178, .85)
          body(.021, .176, 187, 91, .098)
          if (door) {
            brush(.086, .76, 3780, 690, .26, .124)
            body(.125, .655, 97, 48, .13, .18, 'triangle')
            key(.735, 126, 1.05)
            body(.744, .293, 141, 58, .14)
          }
      }
      break
    }
  }
}
