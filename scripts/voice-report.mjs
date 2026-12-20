import {priority} from '../src/presentation/voice/events.ts'

const names = {
  ready:'出兵', select:'选中', repeat:'连续点选', move:'移动', attack:'攻击或推进',
  stop:'停止', hold:'坚守', harvest:'采集', build:'建造', enterBunker:'进地堡', exitBunker:'出地堡',
  skillStart:'技能生效', skillPeak:'技能强化', skillCancel:'技能取消',
  skillExhausted:'技能耗尽', skillReady:'技能恢复', hurt:'存活受击',
  death:'普通阵亡', burnt:'焦化阵亡', exploded:'爆炸阵亡',
}
const cell = value => String(value).replaceAll('|','\\|').replace(/\s+/g,' ').trim()
function description(voice, cue, lang) {
  if (voice.locales[lang].missing) return '缺包'
  const common = voice.events[cue]
  const rule = common[lang] ?? common
  if (Number.isInteger(rule)) return '≥ ' + rule + ' 条'
  if (rule.reuse) return '复用 ' + rule.reuse
  if (rule.fallback) return '回退 ' + rule.fallback
  if (rule.missing) return '缺录音'
  return '不适用 · ' + cell(rule.notApplicable)
}

export function voiceReport({cards, units, packs, overrides, notes}) {
  const lines = [
    '# 兵种语音交付报告', '',
    '已核对 ' + cards.length + ' 份独立制作清单、' + units + ' 个单位及形态、' +
      packs.size + ' 个按需语音包、' + overrides.size + ' 个自有覆盖模块。',
    '本报告记录本次构建的静态检查。录音内容、听感、触发时机和禁播行为需另行实机验收。', '',
    '## 缺口与整兵例外', '',
    '| 范围 | 具体原因 |', '| --- | --- |',
  ]
  for (const [reason,items] of notes) lines.push('| ' + cell([...items].join('、')) + ' | ' + cell(reason) + ' |')
  lines.push('', '## 独立兵种事件表', '',
    '数字为清单要求的最低录音数。复用表示包内引用同组录音，回退表示事件没有单独声组，由播放模块取指定声组。',
    '狙杀、到期、施工中被毁、回收和移除均禁播阵亡人声。', '')
  for (const {name,voice} of cards) {
    lines.push('### ' + cell(name), '', '运行单位 ' + voice.kinds.map(k=>'`'+k+'`').join('、'), '')
    if (!voice.events) {
      lines.push(cell(voice.missing ?? voice.notApplicable), '')
      continue
    }
    const locale = lang => voice.locales[lang].missing ? '缺包' : voice.locales[lang]
    lines.push('语音键 ' + voice.key + ' · ' + voice.source, '',
      '| 事件 | 中文 ' + locale('zh') + ' | 英文 ' + locale('en') + ' |', '| --- | --- | --- |')
    for (const cue of Object.keys(priority)) {
      lines.push('| ' + (names[cue] ?? cue) + ' `' + cue + '` | ' + description(voice,cue,'zh') +
        ' | ' + description(voice,cue,'en') + ' |')
    }
    lines.push('')
  }
  return lines.join('\n')
}
