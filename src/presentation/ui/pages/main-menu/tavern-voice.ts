// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. Use the same local move takes as the
// field, without inventing an entity or sending a simulated match order.
import {tavernReaver, wc3VoicePacks} from '../../../models/wc3/assets.ts'
import {SC2_VOICE_PACKS} from '../../../sc2/manifest.ts'
import type {UIPageContext} from '../../types.ts'

export class TavernVoice {
  private readonly variants = new Map<string, number>()
  private nextAt = 0
  private active?: UIPageContext['services']['tavernVoice']
  private language?: UIPageContext['state']['voiceLang']
  private request = 0

  sync({services, state}: UIPageContext) {
    if (this.active && (services.isMuted() || this.language !== state.voiceLang || state.busy ||
        state.settingsOpen || state.guideOpen)) this.stop()
  }

  async move(ctx: UIPageContext, avatar: string) {
    const {services, state} = ctx
    const now = performance.now()
    if (!services.tavernVoice || services.isMuted() || now < this.nextAt || document.hidden) return
    const pack = avatar === 'reaver' ? tavernReaver?.voicePack
      : wc3VoicePacks['wc3_' + avatar] ?? SC2_VOICE_PACKS[state.voiceLang][avatar]
    if (!pack) return
    this.active = services.tavernVoice
    this.language = state.voiceLang
    this.nextAt = now + 2400
    const request = ++this.request
    try {
      const {move} = await services.chunkLoader.loadVoiceSet(pack)
      if (!move?.length || request !== this.request || performance.now() - now > 1000 ||
          document.hidden || services.isMuted()) return
      const index = this.variants.get(pack) ?? 0
      if (services.tavernVoice.play(move[index])) this.variants.set(pack, (index + 1) % move.length)
    } catch (error) {
      if (request === this.request) console.warn('酒馆移动语音载入失败', pack, error)
    }
  }

  stop() {
    if (!this.active) return
    this.request++
    this.active.stop()
    this.active = undefined
    this.nextAt = 0
  }
}
