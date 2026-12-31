import {clipToArrayBufferCopy} from './pcm-cache.ts'
import type {UiCue, UiSurface} from './ui-sound.ts'
import type {Sc2Race} from '../domain/shared.ts'
import skim from '../../assets/ui/foley/skim.mp3'
import chip from '../../assets/ui/foley/chip.mp3'
import leaf from '../../assets/ui/foley/leaf.mp3'
import drawer from '../../assets/ui/foley/drawer.mp3'
import badge from '../../assets/ui/foley/badge.mp3'
import mug from '../../assets/ui/foley/mug.mp3'
import latch from '../../assets/ui/foley/latch.mp3'
import slide from '../../assets/ui/foley/slide.mp3'
import hatch from '../../assets/ui/foley/hatch.mp3'

// Only the individual original audition takes. No room loop or comparison tracks.
const clips = {skim, chip, leaf, drawer, badge, mug, latch, slide, hatch}
type Clip = keyof typeof clips
type Take = readonly [clip: Clip, level: number, rate: number]

const tavern: Partial<Record<UiCue, Take>> = {
  uiHover: ['skim', .5, 1.08], click: ['chip', .75, 1],
  uiTab: ['leaf', .62, 1.12], uiNav: ['leaf', .74, 1],
  uiPopup: ['drawer', .59, 1.08], uiClose: ['chip', .73, .79],
  uiAction: ['badge', .63, 1], uiChat: ['chip', .54, 1.2],
}
const steel: Partial<Record<UiCue, Take>> = {
  uiHover: ['skim', .42, 1.28], click: ['latch', .8, 1],
  uiTab: ['latch', .9, .84], uiNav: ['slide', .6, 1.06],
  uiPopup: ['slide', .48, 1.25], uiClose: ['latch', .73, .75],
  uiAction: ['badge', .62, 1.07], uiChat: ['latch', .52, 1.24],
}
const emblems: Record<Sc2Race, Take> = {
  terran: ['slide', .77, 1],
  zerg: ['latch', 1, .66],
  protoss: ['badge', .71, 1.23],
  wc_human: ['badge', .78, .94],
  wc_orc: ['chip', 1, .72],
  wc_undead: ['drawer', .66, .82],
  wc_nightelf: ['leaf', .74, 1.18],
}

function take(surface: UiSurface, cue: UiCue, race?: Sc2Race): Take | undefined {
  switch (cue) {
    case 'uiFaction': return race ? emblems[race] : ['badge', .7, 1]
    case 'uiReady': return ['mug', .69, 1]
    case 'uiPlay': return ['hatch', .66, 1.04]
    case 'uiDoor':
      // The short split door opens in 385ms. Keep other campaign races' own cues.
      if (!race) return ['slide', .76, 1.06]
      return race === 'terran' ? ['hatch', .67, 1] : undefined
    case 'error': return ['latch', .9, .56]
    default: return (surface === 'tavern' ? tavern : steel)[cue]
  }
}

export class UiFoley {
  private readonly buffers = new Map<Clip, AudioBuffer>()

  constructor(ctx: BaseAudioContext) {
    for (const id of Object.keys(clips) as Clip[]) {
      void ctx.decodeAudioData(clipToArrayBufferCopy(clips[id]))
        .then(buffer => this.buffers.set(id, buffer))
        .catch(error => console.warn('界面拟音解码失败，使用合成音', id, error))
    }
  }

  source(bus: GainNode, surface: UiSurface, cue: UiCue, pitch: number, race?: Sc2Race) {
    const pick = take(surface, cue, race)
    if (!pick) return
    const [id, level, rate] = pick
    const buffer = this.buffers.get(id)
    if (!buffer) return
    const source = bus.context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate * pitch
    bus.gain.value *= level
    source.connect(bus)
    return source
  }
}
