// All field units are accounted for, including forms without a production card.
// Check the same routing tables the client uses, not a second list of pack names.
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {D} from '../src/domain/shared.ts'
import {sc2VoiceKeyForKind, isSc2WorkerKind} from '../src/units/sc2-terran.ts'
import {SC2_VOICE_PACKS} from '../src/presentation/sc2/manifest.ts'
import {bunkerSpeakers, priority, silentDeaths, voiceFallback} from '../src/presentation/voice/events.ts'
import {skillTransitions} from '../src/presentation/voice/skills.ts'
import {readVoiceOverrides,readVoicePack} from './voice-pack.mjs'
import {checkCrosscraftVoices, localWc3Media} from './wc3-packs.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const readJson = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'))
const languages = ['zh', 'en']
const events = Object.keys(priority)
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const has = (value, key) => object(value) && Object.hasOwn(value, key)
const exception = value => has(value, 'missing') || has(value, 'notApplicable')
const ruleFor = (entry, lang) => has(entry,'zh') || has(entry,'en') ? entry[lang] : entry

function exactKeys(record, keys, label) {
  assert(object(record), label + ' 缺少声明')
  for (const key of keys) assert(has(record,key), label + ' 缺少 ' + key)
  for (const key of Object.keys(record)) assert(keys.includes(key), label + ' 未知项 ' + key)
}

function reasonFor(entry, label) {
  assert(exception(entry) && Object.keys(entry).length === 1, label + ' 缺失或不适用须单独说明')
  const text = entry.missing ?? entry.notApplicable
  assert(typeof text === 'string' && text.trim() &&
    !/^(?:todo|tbd|fixme|n\/?a|none|null|无|没有|缺失|暂无|待定|待补(?:充|录)?|未配音|未提供|不适用|未知|略|同上|无录音)[\s。.!！]*$/i.test(text.trim()) &&
    /[\p{L}]/u.test(text), label + ' 需要具体说明缺失或不适用的原因')
  return text.trim()
}

function checkRule(rule, cue, label) {
  if (Number.isInteger(rule) && rule > 0) return
  if (exception(rule)) return reasonFor(rule,label)
  assert(object(rule) && Object.keys(rule).length === 1, label + ' 须填正整数或单一事件策略')
  if (has(rule,'reuse')) {
    assert(events.includes(rule.reuse) && rule.reuse !== cue, label + ' 无效的复用来源')
  } else {
    assert(has(rule,'fallback') && voiceFallback[cue] === rule.fallback, label + ' 与运行时回退关系不符')
  }
}

export function checkVoiceSpec({id, runtime, voice}) {
  const label = id + '.voice'
  assert(object(voice), label + ' 必交，整兵无语音也须登记原因')
  assert(Array.isArray(voice.kinds) && voice.kinds.includes(runtime?.kind ?? id) &&
    new Set(voice.kinds).size === voice.kinds.length, label + ' 须列出实际兵种与别名')
  for (const kind of voice.kinds) assert(has(D,kind) && !D[kind].building && kind !== 'ore', label + ' 非兵种 ' + kind)
  for (const type of silentDeaths) {
    assert(runtime?.deaths?.[type]?.voice !== true, label + ' 禁播 ' + type)
  }
  if (exception(voice)) {
    const {kinds, ...entry} = voice
    reasonFor(entry,label)
    return
  }
  exactKeys(voice, ['kinds','key','source','locales','events'],label)
  const format = voice.source === 'PLACEHOLDER_WC3' ? /^wc3_[a-zA-Z0-9]{4}$/ : /^[a-z][a-z0-9_-]*$/
  assert(typeof voice.key === 'string' && format.test(voice.key), label + ' 无效语音键')
  assert(['original','PLACEHOLDER_SC1','PLACEHOLDER_SC2','PLACEHOLDER_WC3'].includes(voice.source), label + ' 需要标注录音来源')
  exactKeys(voice.locales,languages,label + '.locales')
  exactKeys(voice.events,events,label + '.events')
  for (const lang of languages) {
    const locale = voice.locales[lang]
    if (has(locale,'missing')) reasonFor(locale,label + '.' + lang)
    else assert(typeof locale === 'string' && new RegExp('^' + lang + '(-?[A-Z]{2})?$').test(locale),
      label + '.' + lang + ' 需登记实际语种或缺包原因')
  }
  for (const [cue,rule] of Object.entries(voice.events)) {
    const field = label + '.' + cue
    if (has(rule,'zh') || has(rule,'en')) exactKeys(rule,languages,field)
    for (const lang of languages) checkRule(ruleFor(rule,lang),cue,field + '.' + lang)
  }
}

export function verifyVoicePack(voice, lang, cues) {
  const label = voice.key + '/' + lang
  assert(object(cues) && Object.keys(cues).length, label + ' 空语音包')
  for (const [cue,clips] of Object.entries(cues)) {
    assert(events.includes(cue), label + ' 未登记事件 ' + cue)
    assert(Array.isArray(clips) && clips.length && clips.every(c => typeof c === 'string' && c.trim()),
      label + ' 空声组 ' + cue)
  }
  if (cues.enterBunker || cues.exitBunker) {
    for (const kind of voice.kinds) assert(bunkerSpeakers.has(kind), label + ' 未接通地堡语音分派 ' + kind)
  }
  for (const cue of events) {
    const rule = ruleFor(voice.events[cue],lang)
    const clips = cues[cue], field = label + '/' + cue
    checkRule(rule,cue,field)
    if (Number.isInteger(rule)) {
      assert(clips && new Set(clips).size >= rule, field + ' 缺少录音，至少需要 ' + rule + ' 条')
    } else if (has(rule,'reuse')) {
      assert(clips && clips.every(file => cues[rule.reuse]?.includes(file)), field + ' 未复用 ' + rule.reuse)
    } else if (has(rule,'fallback')) {
      assert(!clips && cues[rule.fallback]?.length, field + ' 回退目标不可用或已有独立声组')
    } else {
      assert(!clips, field + ' 仍有录音，不能登记为缺失或不适用')
      if (has(rule,'missing')) assert(!cues[voiceFallback[cue]], field + ' 有有效回退，应登记 fallback')
    }
  }
}

// Migration inventory only. A unit with its own spec must declare its own
// event table. An unlisted kind never inherits these historical omissions.
function legacyVoice(key, kinds, legacy) {
  const table = {
    ready:1, select:1, move:1, attack:1, repeat:1,
    stop:{reuse:'select'}, hold:{reuse:'select'},
    death:1, burnt:{reuse:'death'}, exploded:{reuse:'death'},
  }
  for (const cue of ['build','harvest']) {
    table[cue] = kinds.some(isSc2WorkerKind) ? {fallback:'move'} : {notApplicable:'非采集施工单位'}
  }
  for (const [cue,missing] of Object.entries(legacy.missingEvents)) table[cue] = {missing}
  if (legacy.missingDeaths.keys.includes(key)) {
    table.death = table.burnt = table.exploded = {missing:legacy.missingDeaths.reason}
  } else if (legacy.deathFallbacks.includes(key)) {
    table.burnt = table.exploded = {fallback:'death'}
  }
  return {kinds, key, source:'PLACEHOLDER_SC2', locales:{zh:'zhTW',en:'enUS'}, events:table}
}

function inventory() {
  const units = resolve(root,'src/units')
  const specs = readdirSync(units).filter(name => name.endsWith('.spec.json')).sort().map(name => {
    const spec = readJson('src/units/' + name)
    assert(name === spec.id + '.spec.json', name + ' 兵种 ID 不符')
    return spec
  })
  const legacy = readJson('src/units/voice-legacy.json')
  const groups = new Map()
  const archived = []
  for (const [kind,entry] of Object.entries(legacy.kinds)) {
    if (typeof entry !== 'string') {
      reasonFor(entry,kind)
      archived.push({id:kind,voice:{kinds:[kind],...entry}})
      continue
    }
    if (!groups.has(entry)) groups.set(entry,[])
    groups.get(entry).push(kind)
  }
  for (const key of [...legacy.missingDeaths.keys,...legacy.deathFallbacks]) {
    assert(groups.has(key), '历史阵容语音例外已失效 ' + key)
  }
  for (const [key,kinds] of groups) archived.push({id:kinds[0],voice:legacyVoice(key,kinds,legacy)})
  return {specs,archived,legacy}
}

export function checkVoiceDelivery(media = localWc3Media()) {
  const {specs,archived,legacy} = inventory()
  const covered = new Set(), packs = new Map(), notes = new Map()
  const bank = readVoiceOverrides(), overrides = new Map()
  assert.deepEqual(new Set(silentDeaths),new Set(['silentkill','timeout','under_construction','salvage','remove']),
    '狙杀或生命周期禁播条件不完整')
  const report = (who, reason) => {
    if (!notes.has(reason)) notes.set(reason,new Set())
    notes.get(reason).add(who)
  }
  for (const spec of [...specs,...archived]) {
    checkVoiceSpec(spec)
    const {id,voice} = spec
    for (const kind of voice.kinds) {
      assert(!covered.has(kind), '语音重复登记 ' + kind)
      covered.add(kind)
      const key = sc2VoiceKeyForKind(kind)
      const native = bank.get(kind)
      if (native) {
        assert(!exception(voice) && !exception(voice.locales.zh), kind + ' 存在自有中文录音，不能登记为缺失')
        const {cues,sounds} = readVoicePack(native.file,{name:native.name,lang:'zh',key,source:'original'})
        verifyVoicePack(voice,'zh',cues)
        const id = native.file.slice(4,-3) + '.js'
        overrides.set(id,new Map([...(overrides.get(id) ?? []),...sounds]))
      }
      if (exception(voice)) {
        assert(!key || languages.every(lang => !SC2_VOICE_PACKS[lang][key]),
          kind + ' 已有语音包，不能沿用整兵无声说明')
      } else assert.equal(key,voice.key,kind + ' 运行时语音键不匹配，应为 ' + voice.key)
    }
    if (exception(voice)) {
      report(id + (voice.missing ? ' 缺包' : ' 不适用'),voice.missing ?? voice.notApplicable)
      continue
    }
    for (const lang of languages) {
      if (lang === 'zh' && voice.kinds.every(kind => bank.has(kind))) continue
      const {key,source} = voice
      const pack = SC2_VOICE_PACKS[lang][key]
      if (has(voice.locales[lang],'missing')) {
        assert(!pack,id + '/' + lang + ' 已登记包，不能声明缺包')
        report(id + '/' + lang,voice.locales[lang].missing)
        continue
      }
      const expected = 'presentation/sc2/packs/voice-' + lang + '-' + key
      assert.equal(pack,expected + '.js',id + '/' + lang + ' 缺少或错配语音模块 ' + expected)
      const {cues,sounds} = readVoicePack('src/' + expected + '.ts',{lang,key,source})
      verifyVoicePack(voice,lang,cues)
      if (Object.keys(cues).some(cue => cue.startsWith('skill'))) {
        assert(voice.kinds.some(kind => typeof skillTransitions[kind] === 'function'),
          id + ' 有技能录音但未登记技能状态分派')
      }
      packs.set(pack,sounds)
    }
    if (specs.includes(spec)) {
      for (const [cue,rule] of Object.entries(voice.events)) {
        if (has(rule,'missing')) report(id + '/' + cue,rule.missing)
        else for (const lang of languages) {
          if (has(rule?.[lang],'missing')) report(id + '/' + lang + '/' + cue,rule[lang].missing)
        }
      }
    }
  }
  const wc3Cards = checkCrosscraftVoices({media, covered, packs, report, checkVoiceSpec, verifyVoicePack})
  for (const [kind,unit] of Object.entries(D)) {
    if (kind !== 'ore' && !unit.building) assert(covered.has(kind),kind + ' 未交付语音声明，请补兵种清单或说明缺失原因')
  }
  if (legacy.missingDeaths.keys.length) {
    report('历史阵容缺阵亡语音 ' + legacy.missingDeaths.keys.join(', '),legacy.missingDeaths.reason)
  }
  for (const [cue,reason] of Object.entries(legacy.missingEvents)) report('历史阵容/' + cue,reason)
  for (const kind of bank.keys()) assert(covered.has(kind),'未登记的自有配音 ' + kind)
  return {packs,overrides,notes,units:covered.size,specs:specs.length,cards:[...specs,...wc3Cards]}
}

export function printVoiceReport({packs,notes,units,specs}) {
  console.log('兵种语音 · ' + specs + ' 份独立清单 · ' + units + ' 个单位及形态 · ' + packs.size + ' 个语言包')
  for (const [detail,items] of notes) console.warn('[语音说明] ' + [...items].join(', ') + '　' + detail)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  printVoiceReport(checkVoiceDelivery())
}
