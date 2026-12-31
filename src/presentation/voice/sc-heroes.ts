// PLACEHOLDER_SC2 / PLACEHOLDER_SC1. Share the same lookup between the pack
// builder and the HUD. The forms never become independent production entries.
import type {Entity,VoiceLang} from '../../domain/shared.ts'
import {isScHeroKind} from '../../units/sc-hero-catalog.ts'

export const heroVoiceForms:Partial<Record<string,string>> = {
  scx_hero_bastion: 'odin',
  scx_hero_weaver: 'dragoon',
}

export function heroVoiceKey(kind:string, form?:string):string | undefined {
  if (!isScHeroKind(kind)) return
  return form && heroVoiceForms[kind] === form ? kind + '_' + form : kind
}
export function heroVoicePack(key:string, lang:VoiceLang):string | undefined {
  if (!key.startsWith('scx_hero_')) return
  return 'presentation/sc2/packs/voice-' + lang + '-' + key + '.js'
}

export type HeroSpeaker = Pick<Entity, 'id' | 'kind' | 'heroView'>
export function formVoiceKey(owner:HeroSpeaker):string | undefined {
  return heroVoiceKey(owner.kind, owner.heroView?.scForm)
}
