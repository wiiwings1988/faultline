// PLACEHOLDER_SC2 / PLACEHOLDER_SC1. The two alternate suits change sounds
// without changing the simulation kind. Verify each actual lazy packet.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readVoicePack} from './voice-pack.mjs'
import {SC_HERO_SPECS} from '../src/units/sc-hero-catalog.ts'
import {sc2VoiceKeyForKind} from '../src/units/sc2-terran.ts'
import {heroVoiceKey, heroVoicePack, heroVoiceForms} from '../src/presentation/voice/sc-heroes.ts'
import {heroSpellCues} from '../src/presentation/voice/skills.ts'

export function checkHeroVoices({covered,packs,report,checkVoiceSpec,verifyVoicePack}) {
  const cards = []
  for (const hero of Object.values(SC_HERO_SPECS)) {
    assert(!covered.has(hero.id), '英雄语音重复登记 ' + hero.id)
    assert.equal(sc2VoiceKeyForKind(hero.id), heroVoiceKey(hero.id), '英雄语音键错配 ' + hero.id)
    const alternate = heroVoiceForms[hero.id]
    for (const form of alternate ? [undefined,alternate] : [undefined]) {
      const key = heroVoiceKey(hero.id,form)
      const card = JSON.parse(readFileSync(new URL('../src/units/sc-hero-voices/' + key + '.spec.json', import.meta.url),'utf8'))
      checkVoiceSpec(card)
      const {voice} = card
      assert.equal(card.id, key)
      assert.equal(voice.key, key)
      assert.deepEqual(voice.kinds,[hero.id])
      for (const lang of ['zh','en']) {
        const pack = heroVoicePack(key,lang)
        assert.equal(pack, 'presentation/sc2/packs/voice-' + lang + '-' + key + '.js')
        const {cues,sounds} = readVoicePack('src/' + pack.slice(0,-3) + '.ts',{lang,key,source:voice.source})
        verifyVoicePack(voice,lang,cues)
        for (const event of Object.keys(cues)) {
          if (event.startsWith('skill')) assert(Object.entries(heroSpellCues).some(([id,cue]) =>
            id.startsWith(hero.id.replace('scx_hero_', 'scx_') + '_') && cue === event), key + ' 技能录音未绑定 ' + event)
        }
        for (const [cue,rule] of Object.entries(voice.events)) {
          const r = rule[lang] ?? rule
          if (r.missing) report(key + '/' + lang + '/' + cue, r.missing)
        }
        assert(!packs.has(pack),'英雄语音包重复登记 ' + pack)
        packs.set(pack,sounds)
      }
      cards.push(card)
    }
    covered.add(hero.id)
  }
  for (const [kind,base] of Object.entries({
    scx_hyperion:'sc2_battlecruiser',scx_trooper:'sc2_marine',scx_ling:'sc2_zergling',scx_hunter:'sc2_hydralisk',
  })) {
    assert(!covered.has(kind) && covered.has(base) && sc2VoiceKeyForKind(base) &&
      sc2VoiceKeyForKind(kind) === sc2VoiceKeyForKind(base),kind + ' 的原型应答包不符')
    covered.add(kind)
    report(kind,'限时部队使用 ' + base + ' 的应答包。')
  }
  return cards
}
