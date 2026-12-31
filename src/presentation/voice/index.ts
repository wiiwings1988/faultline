import type {ChunkLoaderPort, UnitVoicePort} from '../../application/contracts.ts'
import {D, HZ, MEDIC, type Command, type Entity, type Frame, type Pos, type VoiceLang} from '../../domain/shared.ts'
import {isSc2WorkerKind, sc2VoiceKeyForKind} from '../../units/sc2-terran.ts'
import {SC2_VOICE_PACKS} from '../sc2/manifest.ts'
import {wc3VoicePacks} from '../models/wc3/assets.ts'
import {priority, type VoiceBank, type VoiceClip, type VoiceCue, type VoiceSet} from './bank.ts'
import {bunkerSpeakers, silentDeaths, voiceFallback} from './events.ts'
import {heroSpellCues, skillTransitions} from './skills.ts'
import {recruitsHeroes,tavernOffer,tavernSchedule} from '../wc3-recruitment.ts'
import {formVoiceKey, heroVoiceForms, heroVoicePack, type HeroSpeaker} from './sc-heroes.ts'
import {isScHeroKind} from '../../units/sc-hero-catalog.ts'
import {isWc3Race, isWc3Kind, WC3_ROSTERS, WC3_UNIT_SPECS, type Wc3Race} from '../../units/wc3-catalog.ts'

type Speaker = HeroSpeaker
type Loading = Promise<VoiceSet | undefined>
type Line = {owner: Speaker, cue: VoiceCue} & ({clips: readonly VoiceClip[]} | {loading: Loading})
type Channel = {
  play(owner: number, source: VoiceClip, priority: number): boolean
  stop(owner?: number): void
  prepare?(clips: readonly VoiceClip[]): void
}
const orders: Partial<Record<Command['action'], VoiceCue>> = {
  move: 'move', attack: 'attack', advance: 'attack', patrol: 'move',
  hold: 'hold', stop: 'stop', build: 'build', halt_build: 'stop',
  harvest: 'harvest', return_cargo: 'move',
  repair: 'move', load: 'move', heal: 'move', ability: 'attack',
}
const gap: Partial<Record<VoiceCue, number>> = {
  ready: 1.2, select: .45, repeat: 10, hurt: 4, death: .8, burnt: .8, exploded: .8,
  skillPeak: 2, skillExhausted: 1, skillReady: 1,
}
const EMPTY_IDS: readonly number[] = []
const isOwnedUnit = (e: Entity, selfTeam: number) => e.team === selfTeam && e.hp > 0 && !D[e.kind].building

/** A single radio response per gesture or snapshot. Supports live zh/en switching via lazy SC2 packs. */
export class UnitVoices implements UnitVoicePort {
  private previous = new Map<number, Entity>()
  private previousScratch = new Map<number, Entity>()
  private last = new Map<string, number>()
  private bunkers = new Map<number, readonly number[]>()
  private bunkersScratch = new Map<number, readonly number[]>()
  private depleted = new Set<number>()
  private readonly producedScratch = new Set<number>()
  private readonly pulsesScratch = new Map<number, number>()
  private readonly ensuredPacks = new Set<string>()
  private readonly heroRosters = new Map<Wc3Race, boolean>()
  private pending?: Line
  private lastSpeaker?: number
  private variants = new Map<readonly VoiceClip[], number>()
  private tick = -1
  private selfTeam = 0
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
  private readonly loading = new Map<string, Loading>()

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
    this.heroRosters.clear()
    this.silence()
    this.last.clear()
    this.ensuredPacks.clear()
  }

  setBank(bank:VoiceBank) {
    if (this.bank===bank) return
    this.silence()
    this.bank=bank
    this.heroRosters.clear()
    this.last.clear()
    this.variants.clear()
    this.ensuredPacks.clear()
  }

  silence() {
    this.pending = undefined
    this.lastSpeaker = undefined
    this.channel.stop()
    this.clicks = undefined
  }

  dispose() {
    this.silence()
    this.lazyCache.zh.clear()
    this.lazyCache.en.clear()
    this.loading.clear()
    this.previous.clear()
    this.previousScratch.clear()
    this.bunkers.clear()
    this.bunkersScratch.clear()
    this.depleted.clear()
    this.producedScratch.clear()
    this.pulsesScratch.clear()
    this.heroRosters.clear()
    this.ensuredPacks.clear()
    this.last.clear()
    this.variants.clear()
  }

  // Prefetch and a simultaneous first gesture must join the same request.
  private ensurePack(vkey: string, lang = this.lang): VoiceSet | Loading | undefined {
    const cached = this.lazyCache[lang].get(vkey)
    if (cached) return cached
    const packId = wc3VoicePacks[vkey] ?? heroVoicePack(vkey,lang) ?? SC2_VOICE_PACKS[lang]?.[vkey]
    if (!packId || !this.loader) return undefined
    const key = lang + ':' + vkey
    const pending = this.loading.get(key)
    if (pending) return pending
    const loading = this.loader.loadVoiceSet(packId).then(raw => {
      const set = raw as VoiceSet
      this.lazyCache[lang].set(vkey, set)
      return set
    }).catch(error => {
      console.warn('无法加载本地语音包', packId, error)
      return undefined
    }).finally(() => this.loading.delete(key))
    this.loading.set(key, loading)
    return loading
  }

  private hasAuthoredClips(kind: Entity['kind']): boolean {
    const set = this.bank[kind]
    return !!set && Object.values(set).some(clips => clips && clips.length > 0)
  }

  private resolveSet(owner: Speaker): VoiceSet | Loading | undefined {
    const {kind} = owner
    if (wc3VoicePacks[kind] && this.loader) return this.ensurePack(kind,this.lang)
    if (this.lang === 'zh' && this.hasAuthoredClips(kind)) return this.bank[kind]
    const vkey = formVoiceKey(owner) ?? sc2VoiceKeyForKind(kind)
    if (vkey && this.loader) return this.ensurePack(vkey, this.lang)
    return this.hasAuthoredClips(kind) ? this.bank[kind] : undefined
  }

  private pickClips(set: VoiceSet | undefined, cue: VoiceCue): readonly VoiceClip[] | undefined {
    if (!set) return undefined
    if (set[cue]?.length) return set[cue]
    const fallback = voiceFallback[cue]
    return fallback ? set[fallback] : undefined
  }

  // Do not share the medic's automatic treatment intervals with Firebat Q.
  private cueKey(owner: Speaker, cue: VoiceCue) {
    return owner.kind === 'medic' && cue.startsWith('skill') ? 'medic.' + cue : cue
  }

  private candidate(owner: Speaker, cue: VoiceCue): Line | undefined {
    const key = this.cueKey(owner, cue)
    const interval = key === 'medic.skillStart' ? 5 : key === 'medic.skillExhausted' ? 10 : gap[cue] ?? .32
    if (this.tick - (this.last.get(key) ?? -Infinity) < HZ * interval) return undefined
    const set = this.resolveSet(owner)
    if (set instanceof Promise) return {owner, cue, loading: set}
    const clips = this.pickClips(set, cue)
    return clips?.length ? {owner, cue, clips} : undefined
  }

  private say(line: Line) {
    const {owner, cue} = line
    if (this.pending && priority[this.pending.cue] > priority[cue]) return
    this.pending = undefined
    if ('loading' in line) {
      // Only the winning speaker may respond. Cancel on silence, death,
      // replacement, reset or language change, and never replay stale orders.
      this.pending = line
      const tick = this.tick
      void line.loading.then(set => {
        if (this.pending !== line) return
        this.pending = undefined
        const clips = this.pickClips(set, cue)
        if (clips?.length && this.tick - tick <= HZ) this.say({owner, cue, clips})
      })
      return
    }
    const {clips} = line
    const index = this.variants.get(clips) ?? 0
    if (!this.channel.play(owner.id, clips[index], priority[cue])) return
    this.lastSpeaker = owner.id
    this.variants.set(clips, (index + 1) % clips.length)
    this.last.set(this.cueKey(owner, cue), this.tick)
  }

  input(action: 'select' | Command['action'], units: readonly Entity[], targetId?: number) {
    const group = units.filter(e => isOwnedUnit(e, this.selfTeam))
    const single = group.length === 1 ? group[0] : undefined
    if (action === 'select' && single && single.order === 'idle' && !single.firing && !single.moving && single.healingTarget === undefined) {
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
    const patient = action === 'heal' && targetId !== undefined ? this.previous.get(targetId) : undefined
    for (const unit of group) {
      // A remote order starts with movement. In range, wait for actual healing.
      if (action === 'heal' && (unit.kind !== 'medic' || !patient ||
          Math.hypot(unit.x - patient.x, unit.y - patient.y) <= MEDIC.range)) continue
      // Level-up buttons, target previews and cancelled orders never speak.
      if (action === 'ability' && isScHeroKind(unit.kind)) continue
      if (unit.kind === 'medic' && (action === 'attack' || action === 'ability')) continue
      if ((cue === 'harvest' || cue === 'build') && unit.kind !== 'worker' && unit.kind!=='wc3_ugho' && !isSc2WorkerKind(unit.kind)) continue
      const line = this.candidate(unit, cue)
      if (line) return this.say(line)
    }
  }

  // Visible enemies can also trigger a full bank load on first sight. Use
  // only public seat races, and only predecode our own recruitment lines.
  private prepareHeroes(race: Frame['playerRace'], local: boolean) {
    if (!race || !this.loader || !isWc3Race(race)) return
    const previous=this.heroRosters.get(race)
    if (previous===true || (previous===false && !local)) return
    this.heroRosters.set(race,local)
    void this.readHeroVoices(race,local)
  }

  // Read one bank per roster at a time. If the first order arrives while
  // warming, ensurePack hands both requests the same in-flight promise.
  private async readHeroVoices(race:Wc3Race, local:boolean) {
    const lang=this.lang
    for (const kind of WC3_ROSTERS[race].heroes) {
      if (lang!==this.lang || this.heroRosters.get(race)!==local) return
      if (!wc3VoicePacks[kind]) continue
      this.ensuredPacks.add(kind)
      const set=await this.ensurePack(kind,lang)
      if (lang!==this.lang || this.heroRosters.get(race)!==local) return
      if (!set) this.ensuredPacks.delete(kind)
      else if (local && set.ready?.length) this.channel.prepare?.(set.ready)
    }
  }

  // No playback or FX events during preparation. Normal WC orders use the
  // attack bank, while SCX skill cues are dispatched on actual release.
  private prepareOrders(kind:Entity['kind'],form?:string) {
    if (!this.channel.prepare || !this.loader) return
    const sc=isScHeroKind(kind)
    if (!sc && (!wc3VoicePacks[kind] || !isWc3Kind(kind))) return
    const vkey=form ? kind+'_'+form : kind
    const key='orders:'+vkey
    if (this.ensuredPacks.has(key)) return
    this.ensuredPacks.add(key)
    const lang=this.lang
    void Promise.resolve(this.ensurePack(vkey,lang)).then(set=>{
      if (lang!==this.lang || !this.ensuredPacks.has(key)) return
      if (!set) {this.ensuredPacks.delete(key);return}
      const clips=new Set<readonly VoiceClip[]>()
      const cues:VoiceCue[]=sc ? ['ready','skillStart','skillPeak'] : ['attack']
      // Altar ready lines already come from readHeroVoices.
      if (isWc3Kind(kind) && (!WC3_UNIT_SPECS[kind].hero || WC3_UNIT_SPECS[kind].neutral)) cues.push('ready')
      for (const cue of cues) {
        const group=this.pickClips(set,cue)
        if (group) clips.add(group)
      }
      for (const group of clips) this.channel.prepare?.(group)
    })
  }

  accept(frame: Frame, audible: boolean) {
    if (!frame.tick || frame.tick < this.tick) {
      this.silence()
      this.last.clear()
      this.variants.clear()
      this.previous.clear()
      this.previousScratch.clear()
      this.depleted.clear()
      this.bunkers.clear()
      this.bunkersScratch.clear()
    } else if (frame.tick === this.tick) return
    this.tick = frame.tick
    const current = this.previousScratch
    current.clear()
    const bunkers = this.bunkersScratch
    bunkers.clear()
    const selfTeam = frame.viewerTeam ?? 0
    this.selfTeam = selfTeam
    const melee=!frame.campaign?.missionId?.startsWith('wc3_ugc:')
    const heroes=melee && frame.rules!=='starcraft'
    let tavern=false,altar=false
    if (heroes) {
      this.prepareHeroes(frame.playerRace,true)
      if (frame.players?.length) {
        for (const player of frame.players) this.prepareHeroes(player.race,false)
      } else this.prepareHeroes(frame.aiRace,false)
    }
    for (const e of frame.entities) {
      if (isOwnedUnit(e, selfTeam)) current.set(e.id, e)
      if (heroes && e.kind==='wc3_ntav') tavern=true
      if (melee && e.team===selfTeam && !e.ugcModel && e.hp>0) {
        if (e.queue?.length) this.prepareOrders(e.queue[0])
        if (heroes && recruitsHeroes(e.kind)) altar=true
        if (heroes && e.heroView) {
          for (const a of e.heroView.actions ?? []) {
            const kind=tavernOffer(a.id,a.cd)
            if (kind) this.prepareOrders(kind)
            if ((a.id==='hero:learn:scx_bastion_r' || a.id==='hero:learn:scx_weaver_r') && !a.disabled) {
              this.prepareOrders(e.kind,heroVoiceForms[e.kind])
            }
          }
        }
      }
      if (e.team === selfTeam && e.kind === 'sc2_bunker' && e.hp > 0) bunkers.set(e.id, e.passengerIds ?? EMPTY_IDS)
      if (e.hp > 0 && !D[e.kind].building) {
        const vk = wc3VoicePacks[e.kind] ? e.kind : formVoiceKey(e) ?? sc2VoiceKeyForKind(e.kind)
        if (vk && !this.ensuredPacks.has(vk)) {
          this.ensuredPacks.add(vk)
          this.ensurePack(vk, this.lang)
        }
      }
    }
    if (tavern && altar) {
      for (const {kind,tick} of tavernSchedule) {
        if (frame.tick>=tick && !this.ensuredPacks.has('orders:'+kind)) {
          this.prepareOrders(kind)
          if (wc3VoicePacks[kind] && this.channel.prepare && this.loader) break
        }
      }
    }
    const before = this.previous
    const previousBunkers = this.bunkers
    this.bunkers = bunkers
    this.bunkersScratch = previousBunkers
    this.previous = current
    this.previousScratch = before
    for (const id of this.depleted) {
      // Fractional regen near zero can allow a single pulse every few ticks.
      if (!current.has(id) || (current.get(id)?.energy ?? 0) >= 5) this.depleted.delete(id)
    }
    if (!frame.tick || !audible || frame.winner !== null) return this.silence()

    let best: Line | undefined
    const offer = (owner: Speaker, cue: VoiceCue) => {
      if (!best || priority[cue] > priority[best.cue]) best = this.candidate(owner, cue) ?? best
    }
    const stopUnit = (id: number) => {
      if (this.pending?.owner.id === id) this.pending = undefined
      if (this.lastSpeaker === id) this.lastSpeaker = undefined
      this.channel.stop(id)
    }
    const leftField = (id: number) => {
      const unit = before.get(id)
      return unit && bunkerSpeakers.has(unit.kind) && !current.has(id)
    }
    // A pickup can remove a whole squad at once, while a confirmed loss in
    // this same frame owns its speaker interruption once below.
    const isBlastOf = (id: number) => frame.fx.some(f => f.type === 'blast' && f.subject?.id === id)
    const departed = this.lastSpeaker !== undefined && leftField(this.lastSpeaker) && !isBlastOf(this.lastSpeaker)
      ? this.lastSpeaker : undefined
    if (departed !== undefined) stopUnit(departed)
    if (this.pending && leftField(this.pending.owner.id) && !isBlastOf(this.pending.owner.id)) this.pending = undefined
    // Match the same living allied bunker in both snapshots. A load order,
    // a transport pickup and forced ejection on destruction are not cues.
    for (const [host, passengers] of bunkers) {
      const previous = previousBunkers.get(host)
      if (!previous) continue
      for (const id of passengers) {
        const who = before.get(id)
        if (who && leftField(id) && !previous.includes(id)) offer(who, 'enterBunker')
      }
      for (const id of previous) {
        const who = current.get(id)
        if (who && bunkerSpeakers.has(who.kind) && !before.has(id) && !passengers.includes(id)) {
          stopUnit(id)
          offer(who, 'exitBunker')
        }
      }
    }
    const produced = this.producedScratch
    produced.clear()
    const pulses = this.pulsesScratch
    pulses.clear()
    let legacyReady = false
    for (const f of frame.fx) {
      if (f.type === 'spell' && f.team === selfTeam && f.phase === 'cast' &&
          f.spellId?.startsWith('scx_') && f.shooterId !== undefined) {
        const speaker = current.get(f.shooterId)
        const cue = heroSpellCues[f.spellId]
        if (cue && speaker && isScHeroKind(speaker.kind) && this.inView(speaker)) offer(speaker, cue)
      }
      if (f.type === 'ready' && f.team === selfTeam) {
        if (f.readyUnitId !== undefined) produced.add(f.readyUnitId)
        else if (!f.style) legacyReady = true
      }
      if (f.team === selfTeam && f.type === 'shot' && f.style === 'heal' &&
          f.healTargetId !== undefined && f.shooterId !== undefined) pulses.set(f.shooterId, f.healTargetId)
      if (f.team === 2 || f.type !== 'blast' || !f.subject || D[f.subject.kind].building) continue
      // A confirmed death must stop its owner even if no voice set loaded.
      stopUnit(f.subject.id)
      const dt = f.deathType
      if (dt && silentDeaths.has(dt)) {
        continue
      }
      if (this.inView(f)) {
        const cue: VoiceCue = (dt === 'fire' || f.cause === 'fire')
          ? 'burnt'
          : (dt === 'blast' || f.cause === 'explosive')
            ? 'exploded'
            : 'death'
        offer(before.get(f.subject.id) ?? f.subject, cue)
      }
    }
    for (const e of current.values()) {
      const prior = before.get(e.id)
      if (!prior) {
        if (produced.has(e.id)) {
          offer(e, 'ready')
        } else if (legacyReady && e.kind !== 'medic') {
          let wasInBunker = false
          for (const ids of previousBunkers.values()) {
            if (ids.includes(e.id)) { wasInBunker = true; break }
          }
          if (!wasInBunker) offer(e, 'ready')
        }
        continue
      }
      if (e.heroView?.scForm !== prior.heroView?.scForm && e.heroView?.scForm === 'odin') offer(e, 'ready')
      // A one-tick top-up can finish and clear the command before snapshot.
      const pulse = e.kind === 'medic' && e.healingTarget === undefined ? pulses.get(e.id) : undefined
      const cue = skillTransitions[e.kind]?.(prior, pulse === undefined ? e : {...e, healingTarget: pulse})
      if (cue && !this.depleted.has(e.id)) {
        if (e.kind === 'medic' && cue === 'skillExhausted') this.depleted.add(e.id)
        offer(e, cue)
      }
      if (e.hp < prior.hp && this.inView(e) &&
          (!isScHeroKind(e.kind) || e.hp <= (e.maxHp ?? D[e.kind].hp) * .35)) offer(e, 'hurt')
    }
    if (best) this.say(best)
  }
}
