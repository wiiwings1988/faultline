import type {ChunkLoaderPort, UnitVoicePort} from '../../application/contracts.ts'
import {D, HZ, type Command, type Entity, type Frame, type Pos, type VoiceLang} from '../../domain/shared.ts'
import {isSc2WorkerKind, sc2VoiceKeyForKind} from '../../units/sc2-terran.ts'
import {SC2_VOICE_PACKS} from '../sc2/manifest.ts'
import {priority, type VoiceBank, type VoiceCue, type VoiceSet} from './bank.ts'
import {skillTransitions} from './skills.ts'

type Speaker = Pick<Entity, 'id' | 'kind'>
type Line = {owner: Speaker, cue: VoiceCue, clips: readonly string[]}
type Channel = {
  play(owner: number, source: string, priority: number): boolean
  stop(owner?: number): void
}
const orders: Partial<Record<Command['action'], VoiceCue>> = {
  move: 'move', attack: 'attack', advance: 'attack', patrol: 'move',
  hold: 'hold', stop: 'stop', build: 'build', halt_build: 'stop',
  harvest: 'harvest', return_cargo: 'move',
  repair: 'move', load: 'move', ability: 'attack',
}
const gap: Partial<Record<VoiceCue, number>> = {
  ready: 1.2, select: .45, repeat: 10, hurt: 4, death: .8, burnt: .8, exploded: .8,
  skillPeak: 2, skillExhausted: 1, skillReady: 1,
}
const ally = (e: Entity) => e.team === 0 && e.hp > 0 && !D[e.kind].building

/** A single radio response per gesture or snapshot. Supports live zh/en switching via lazy SC2 packs. */
export class UnitVoices implements UnitVoicePort {
  private previous = new Map<number, Entity>()
  private last = new Map<VoiceCue, number>()
  private variants = new Map<readonly string[], number>()
  private tick = -1
  private clicks?: {id: number, tick: number, count: number}
  private lang: VoiceLang = 'zh'
  private bank: VoiceBank
  private readonly channel: Channel
  private readonly inView: (p: Pos) => boolean
  private readonly loader?: ChunkLoaderPort
  private readonly lazyCache: Record<VoiceLang, Map<string, VoiceSet>> = {
    zh: new Map(),
    en: new Map(),
  }
  private readonly loading = new Set<string>()

  constructor(bank: VoiceBank, channel: Channel, inView: (p: Pos) => boolean, loader?: ChunkLoaderPort) {
    this.bank = bank
    this.channel = channel
    this.inView = inView
    this.loader = loader
  }

  setLanguage(lang: VoiceLang) {
    if (lang !== 'zh' && lang !== 'en') return
    if (this.lang === lang) return
    this.lang = lang
    this.silence()
  }

  setBank(bank:VoiceBank) {
    if (this.bank===bank) return
    this.silence()
    this.bank=bank
    this.last.clear()
    this.variants.clear()
  }

  silence() {
    this.channel.stop()
    this.clicks = undefined
  }

  private ensurePack(vkey: string, lang = this.lang, onLoaded?: (set: VoiceSet) => void): VoiceSet | undefined {
    const cached = this.lazyCache[lang].get(vkey)
    if (cached) return cached
    const packId = SC2_VOICE_PACKS[lang]?.[vkey]
    if (!packId || !this.loader) return undefined
    const inflightKey = lang + ':' + vkey
    if (!this.loading.has(inflightKey)) {
      this.loading.add(inflightKey)
      this.loader.loadVoiceSet(packId).then(raw => {
        const set = raw as VoiceSet
        this.lazyCache[lang].set(vkey, set)
        onLoaded?.(set)
      }).catch(() => {}).finally(() => this.loading.delete(inflightKey))
    }
    return undefined
  }

  private hasAuthoredClips(kind: Entity['kind']): boolean {
    const set = this.bank[kind]
    return !!set && Object.values(set).some(clips => clips && clips.length > 0)
  }

  private resolveSet(kind: Entity['kind']): VoiceSet | undefined {
    if (this.lang === 'zh' && this.hasAuthoredClips(kind)) return this.bank[kind]
    const vkey = sc2VoiceKeyForKind(kind)
    if (vkey && this.loader) return this.ensurePack(vkey, this.lang)
    return this.hasAuthoredClips(kind) ? this.bank[kind] : undefined
  }

  private pickClips(set: VoiceSet | undefined, cue: VoiceCue): readonly string[] | undefined {
    if (!set) return undefined
    if (set[cue]?.length) return set[cue]
    if (cue === 'harvest' || cue === 'build') return set.move
    if (cue === 'burnt' || cue === 'exploded') return set.death
    return undefined
  }

  private candidate(owner: Speaker, cue: VoiceCue): Line | undefined {
    const set = this.resolveSet(owner.kind)
    const clips = this.pickClips(set, cue)
    if (!clips?.length) {
      // Warm pack asynchronously and play immediately if this was a direct user click/command
      const vkey = sc2VoiceKeyForKind(owner.kind)
      if (vkey) {
        const reqLang = this.lang
        this.ensurePack(vkey, reqLang, loaded => {
          if (this.lang !== reqLang) return
          const c = this.pickClips(loaded, cue)
          if (c?.length && this.tick - (this.last.get(cue) ?? -Infinity) >= HZ * (gap[cue] ?? .32)) {
            this.say({owner, cue, clips: c})
          }
        })
      }
      return undefined
    }
    if (this.tick - (this.last.get(cue) ?? -Infinity) < HZ * (gap[cue] ?? .32)) return undefined
    return {owner, cue, clips}
  }

  private say({owner, cue, clips}: Line) {
    const index = this.variants.get(clips) ?? 0
    if (!this.channel.play(owner.id, clips[index], priority[cue])) return
    this.variants.set(clips, (index + 1) % clips.length)
    this.last.set(cue, this.tick)
  }

  input(action: 'select' | Command['action'], units: readonly Entity[]) {
    const group = units.filter(ally)
    const single = group.length === 1 ? group[0] : undefined
    if (action === 'select' && single && single.order === 'idle' && !single.firing && !single.moving) {
      const prev = this.clicks
      const count = prev?.id === single.id && this.tick - prev.tick <= HZ ? prev.count + 1 : 1
      this.clicks = {id: single.id, tick: this.tick, count}
      if (count >= 5) {
        this.clicks = undefined
        const joke = this.candidate(single, 'repeat')
        if (joke) return this.say(joke)
      }
    } else this.clicks = undefined
    const cue = action === 'select' ? 'select' : orders[action]
    if (!cue) return
    for (const unit of group) {
      if ((cue === 'harvest' || cue === 'build') && unit.kind !== 'worker' && !isSc2WorkerKind(unit.kind)) continue
      const line = this.candidate(unit, cue)
      if (line) return this.say(line)
    }
  }

  accept(frame: Frame, audible: boolean) {
    if (!frame.tick || frame.tick < this.tick) {
      this.silence()
      this.last.clear()
      this.variants.clear()
      this.previous.clear()
    } else if (frame.tick === this.tick) return
    this.tick = frame.tick
    const current = new Map<number, Entity>()
    for (const e of frame.entities) {
      if (ally(e)) current.set(e.id, e)
      if (e.hp > 0 && !D[e.kind].building) {
        const vk = sc2VoiceKeyForKind(e.kind)
        if (vk) this.ensurePack(vk, this.lang)
      }
    }
    const before = this.previous
    this.previous = current
    if (!frame.tick || !audible || frame.winner !== null) return this.silence()

    let best: Line | undefined
    const offer = (owner: Speaker, cue: VoiceCue) => {
      if (!best || priority[cue] > priority[best.cue]) best = this.candidate(owner, cue) ?? best
    }
    for (const f of frame.fx) {
      if ((f.team !== 0 && f.team !== 1) || f.type !== 'blast' || !f.subject || D[f.subject.kind].building) continue
      this.channel.stop(f.subject.id)
      const dt = f.deathType
      if (dt === 'silentkill' || dt === 'timeout' || dt === 'salvage' || dt === 'remove' || dt === 'under_construction') {
        continue
      }
      if (this.inView(f)) {
        const cue: VoiceCue = (dt === 'fire' || f.cause === 'fire')
          ? 'burnt'
          : (dt === 'blast' || f.cause === 'explosive')
            ? 'exploded'
            : 'death'
        offer(f.subject, cue)
      }
    }
    const produced = frame.fx.some(f => f.team === 0 && f.type === 'ready')
    for (const e of current.values()) {
      const prior = before.get(e.id)
      if (!prior) {
        if (produced) offer(e, 'ready')
        continue
      }
      const cue = skillTransitions[e.kind]?.(prior, e)
      if (cue) offer(e, cue)
      if (e.hp < prior.hp && this.inView(e)) offer(e, 'hurt')
    }
    if (best) this.say(best)
  }
}
