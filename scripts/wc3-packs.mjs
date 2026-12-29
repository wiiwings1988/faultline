// PLACEHOLDER_WC3. Local-only offline adapters for the supplied model and audio archives.
import assert from 'node:assert/strict'
import {appendFactionAudio} from './wc3-faction-audio.mjs'
import {localCombatSounds} from './wc3-weapon-audio.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync, readFileSync, statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {WC3_KINDS, WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {commanders} from '../src/presentation/models/wc3/commanders.ts'
import {SC_HERO_SPECS} from '../src/units/sc-hero-catalog.ts'
import {sc2VoiceKeyForKind} from '../src/units/sc2-terran.ts'
import {priority} from '../src/presentation/voice/events.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const base = resolve(root, '.work/wc3')
const vfxBase = resolve(root, '.work/wc3-vfx')
const json = path => JSON.parse(readFileSync(resolve(base, path), 'utf8'))
const localBuild = process.env.FAULTLINE_LOCAL_MEDIA === '1' || (!process.env.FAULTLINE_OUT_DIR && process.env.FAULTLINE_WEB_BINARY !== '1')
const soundId = kind => 'presentation/models/wc3/packs/voice-' + kind + '.js'
const portraitId = code => 'presentation/models/wc3/packs/portrait-' + code + '.js'
const meshId = code => 'presentation/models/wc3/packs/model-' + code + '.js'
const emitter = 'wc3_uplg'

export function prepareWc3Packs() {
  if (!localBuild || !existsSync(resolve(root, '参考/wc3-placeholder/data/catalog.json'))) return
  if (existsSync(resolve(root,'map/wc3/魔兽地图索引.csv')) &&
      (!existsSync(resolve(base,'scenery/index.json')) || !existsSync(resolve(base,'scenery/audit.json')) || json('scenery/audit.json').version!==3)) {
    execFileSync(process.execPath,['--experimental-strip-types','scripts/wc3-scenery.mjs'],{cwd:root,stdio:'inherit'})
  }
  if (existsSync(resolve(base,'scenery/audit.json')) && existsSync(resolve(root,'参考/wc3-casc')) &&
      (!existsSync(resolve(base,'ground.json')) || !json('ground.json').Ldrt?.startsWith('display-'))) {
    execFileSync('python3',['-B','scripts/wc3-ground.py'],{cwd:root,stdio:'inherit'})
  }
  if (existsSync(resolve(root,'参考/wc3-casc')) && !existsSync(resolve(base,'ground/wc3cliff-z-1.json'))) {
    execFileSync('python3',['-B','scripts/wc3-cliffs.py'],{cwd:root,stdio:'inherit'})
  }
  const additional=existsSync(resolve(root,'参考/wc3-casc'))?['trees','doodads','wildlife','atmosphere','falls']:[]
  for (const target of ['models','media','blight',...additional]) {
    const version={trees:3,doodads:2,wildlife:2}[target]
    if (existsSync(resolve(base, target + '.json')) && (!version||json(target+'.json').version===version)) continue
    execFileSync('python3', ['-B', 'scripts/wc3-' + target + '.py'], {cwd: root, stdio:'inherit'})
  }
  if ((!existsSync(resolve(vfxBase, 'models.json')) || !existsSync(resolve(vfxBase,'sheets.json'))) && existsSync(resolve(root,'参考/wc3-casc'))) {
    execFileSync('python3', ['-B', 'scripts/wc3-vfx.py'], {cwd: root, stdio:'inherit'})
  }
  const particles=resolve(vfxBase,'particles-v1.json')
  if (existsSync(resolve(root,'参考/wc3-casc')) && (!existsSync(particles) ||
      statSync(particles).mtimeMs<statSync(resolve(root,'scripts/wc3-emitters.py')).mtimeMs)) {
    execFileSync('python3',['-B','scripts/wc3-emitters.py'],{cwd:root,stdio:'inherit'})
  }
  if (existsSync(resolve(root,'参考/wc3-casc')) &&
      (!existsSync(resolve(base,'portraits.json')) || json('portraits.json').version !== 2)) {
    execFileSync('python3', ['-B','scripts/wc3-portraits.py'], {cwd:root,stdio:'inherit'})
  }
  if (!existsSync(resolve(base,'command-icons.json')) || json('command-icons.json').version!==1) {
    execFileSync('python3',['-B','scripts/wc3-command-icons.py'],{cwd:root,stdio:'inherit'})
  }
  if (!existsSync(resolve(base,'wires-v2.json')) || json('wires-v2.json').version!==2) {
    execFileSync(process.execPath, ['--experimental-strip-types','scripts/wc3-wires.mjs'], {cwd: root, stdio:'inherit'})
  }
}

export function localWc3Media() {
  return localBuild && existsSync(resolve(base, 'media.json')) ? json('media.json') : undefined
}

function voiceEntry(unit, sources) {
  const key = unit.id
  const common = {id: key, name: unit.name}
  if (!sources) {
    if (key === 'wc3_ntor') return {...common, voice:{kinds:[key],notApplicable:'龙卷风为可操控的风暴法术，原始资料没有角色语音。'}}
    return {...common, voice: {kinds: [key], notApplicable: '局内自动结界或疾病云没有可独立操作的发声角色。'}}
  }
  const events = {}
  const cues = {...sources}
  if (cues.select) {
    cues.stop = cues.select
    cues.hold = cues.select
  }
  for (const cue of Object.keys(priority)) {
    if (cue === 'stop' || cue === 'hold') {
      if (cues.select) {
        events[cue] = {reuse: 'select'}
        continue
      }
    }
    if (cue === 'burnt' || cue === 'exploded') {
      if (cues.death) {
        events[cue] = {fallback: 'death'}
        continue
      }
    }
    if (cue === 'harvest' || cue === 'build') {
      if (unit.worker && cues.move) {
        events[cue] = {fallback: 'move'}
        continue
      }
      if (!unit.worker) {
        events[cue] = {notApplicable: '该形态不承担工人指令。'}
        continue
      }
    }
    events[cue] = cues[cue]?.length || {missing:'本地重制版应答集未提供这个事件的独立录音。'}
  }
  const locales = {en:'enUS', zh:{missing:'本地欧服包提供中文文本，语音暂用 enUS。'}}
  const voice = {kinds:[key], key, source:'PLACEHOLDER_WC3', locales, events}
  return {...common, voice, cues}
}

// Reuse the shipping event validator and checkVoiceOutput byte check. Detected
// audio must be usable and declared, even for the secondary state of a unit.
export function checkCrosscraftVoices({media, covered, packs, report, checkVoiceSpec, verifyVoicePack}) {
  for (const hero of Object.values(SC_HERO_SPECS)) {
    assert(covered.has(hero.prototype), '英雄原型语音未登记 ' + hero.prototype)
    assert.equal(sc2VoiceKeyForKind(hero.id), sc2VoiceKeyForKind(hero.prototype), '英雄语音复用与原型不符 ' + hero.id)
    assert(!covered.has(hero.id), '英雄语音重复登记 ' + hero.id)
    covered.add(hero.id)
    report(hero.id, '沿用 ' + hero.prototype + ' 的双语录音，独立英雄技能缺少专属录音。')
  }

  const cards = []
  for (const kind of WC3_KINDS) {
    const unit = WC3_UNIT_SPECS[kind]
    if (unit.building) continue
    assert(!covered.has(kind), 'WC3 语音重复登记 ' + kind)
    let card
    if (media) {
      const sources = media.voices[kind]
      if (!sources) assert(['wc3_ohwd','wc3_osp1','wc3_osp2','wc3_osp3','wc3_osp4','wc3_otot','wc3_ntor',emitter].includes(kind),
        'WC3 语音清单缺少单位 ' + kind)
      card = voiceEntry(unit, sources)
    } else {
      card = {id: kind, name: unit.name, voice: {kinds:[kind], missing:'本次构建不含本地 WC3 参考资产包。'}}
    }
    checkVoiceSpec(card)
    if (card.cues) {
      assert.equal(sc2VoiceKeyForKind(kind), kind)
      verifyVoicePack(card.voice, 'en', card.cues)
      const clips = new Map()
      for (const path of new Set(Object.values(card.cues).flat())) {
        assert(/^(?:\.work\/wc3\/raw|参考\/wc3-placeholder\/raw)\/war3\.w3mod:[^\s]+\.flac$/i.test(path) &&
          !path.includes('..'), '错误的 WC3 语音路径 ' + path)
        const data = readFileSync(resolve(root, path))
        assert(data.length > 42 && data.toString('ascii',0,4) === 'fLaC','WC3 语音文件损坏 ' + path)
        clips.set(path, data)
      }
      packs.set(soundId(kind), clips)
      report(kind, card.voice.locales.zh.missing)
    } else {
      report(kind, card.voice.missing ?? card.voice.notApplicable)
    }
    covered.add(kind)
    cards.push(card)
  }
  return cards
}

function payload(data) {
  return 'document.currentScript.factory=module=>{module.exports={default:' + JSON.stringify(data) + '}}\n'
}

// Independent lazy packs. Leave field, tavern and radio texture caches alone.
async function appendCommanders(output) {
  const packs = {}
  if (!localBuild || process.env.FAULTLINE_WEB_BINARY === '1') return packs
  const script = resolve(root, 'scripts/wc3-commanders.py')
  const entries = Object.values(commanders).map(({code,dye}) => {
    const key = code + '-' + dye + (code==='Udea' ? '-throne' : '')
    return {code, key, path:resolve(base,'commanders',key+'.glb.gz')}
  })
  const converter = resolve(root, '参考/tools/mdx_to_glb.py')
  const scenes = [
    {id:'icecrown',code:'Udea'},
    {id:'terrace',code:'Hjai'},
    {id:'moonwell',code:'Edem'},
  ].map(entry=>({...entry,path:resolve(base,'commanders',entry.id+'.glb.gz')}))
  if (existsSync(converter) && existsSync(resolve(root,'参考/wc3-casc')) &&
      existsSync(resolve(root,'参考/wc3-placeholder/data/catalog.json'))) {
    const newest = Math.max(...[script,converter,resolve(root,'scripts/wc3-models.py')].map(f=>statSync(f).mtimeMs))
    const throne = statSync(resolve(root,'scripts/wc3-throne.py')).mtimeMs
    const pending = entries.filter(e => !existsSync(e.path) ||
      statSync(e.path).mtimeMs < (e.code==='Udea' ? Math.max(newest,throne) : newest))
    if (pending.length) execFileSync('python3',['-B',script,...pending.map(e=>e.key)],{cwd:root,stdio:'inherit'})
    for (const {id,path,code} of scenes) {
      if (!entries.some(e=>e.code===code)) continue
      const scenery = resolve(root,'scripts/wc3-'+id+'.py')
      const kit = id==='icecrown' ? 0 : Math.max(...['terrace','portraits'].map(k=>statSync(resolve(root,'scripts/wc3-'+k+'.py')).mtimeMs))
      if (!existsSync(path) || statSync(path).mtimeMs < Math.max(newest,kit,statSync(scenery).mtimeMs)) {
        execFileSync('python3',['-B',scenery],{cwd:root,stdio:'inherit'})
      }
    }
  }
  for (const {code,path} of entries) {
    if (!existsSync(path)) continue
    const pack = meshId('commander-' + code)
    output.set(pack,payload((await readFile(path)).toString('base64')))
    packs[code] = pack
  }
  console.log('四族整备 · PLACEHOLDER_WC3 · 独立 PBR 模型', Object.keys(packs).join(' / ') || '本地仅有战场包')
  for (const {id,path,code} of scenes) {
    if (!packs[code] || !existsSync(path)) continue
    packs[id] = meshId('commander-'+id)
    output.set(packs[id],payload((await readFile(path)).toString('base64')))
  }
  return packs
}

// PLACEHOLDER_SC2. Keep the hall's full-size cast separate from both the
// miniature and the field. Each model remains an independent lazy pack.
async function appendTavernRigs(output) {
  const packs={}
  if(!localBuild || process.env.FAULTLINE_WEB_BINARY==='1')return packs
  const cache=resolve(root,'.work/tavern-hd')
  const sources=existsSync(resolve(root,'参考/sc2-casc/SC2Data')) &&
    existsSync(resolve(root,'参考/sc2-placeholder/data/casc_all_files.txt'))
  const entries={
    Marauder:'marauder/marauder',Zealot:'zealot/zealot',
    hall_zergling:'detail/zergling',reaver:'detail/reaver',high_templar:'detail/high_templar'
  }
  if(sources){
    for(const [step,files] of [
      ['marauder',[entries.Marauder]],['zealot',[entries.Zealot]],
      ['zergling',['zergling/zergling']],
      ['detail',[entries.hall_zergling,entries.reaver,entries.high_templar]]
    ]){
      const script='tools/sc2/build_tavern_'+step+'.py'
      const inputs=[resolve(root,script)]
      if(step==='detail')inputs.push(resolve(cache,'zergling/zergling.glb'))
      const newest=Math.max(...inputs.map(f=>statSync(f).mtimeMs))
      if(files.some(file=>{
        const path=resolve(cache,file+'.glb')
        return !existsSync(path)||statSync(path).mtimeMs<newest
      }))execFileSync('python3',['-B',script],{cwd:root,stdio:'inherit'})
    }
  }
  for(const [id,file] of Object.entries(entries)){
    const path=resolve(cache,file+'.glb')
    if(!existsSync(path))continue
    const pack='presentation/ui/pages/main-menu/scene/packs/guest-'+id+'.js'
    output.set(pack,payload(gzipSync(await readFile(path)).toString('base64')))
    packs[id]=pack
  }
  console.log('酒馆高模 · PLACEHOLDER_SC2 · '+Object.keys(packs).join(' / '))
  return packs
}

// PLACEHOLDER_SC2. This private appearance belongs only to the local
// crossover inn. It is not a unit in either battle or campaign catalogs.
async function appendTavernReaver(output,detailPack) {
  const cache = resolve(root,'.work/tavern-reaver/reaver-v1.json')
  if (!localBuild) return
  if (!existsSync(cache)) {
    if (!existsSync(resolve(root,'参考/sc2-casc/SC2Data')) ||
        !existsSync(resolve(root,'参考/sc2-placeholder/data/casc_all_files.txt'))) return
    execFileSync('python3',['-B','tools/sc2/build_tavern_reaver.py'],{cwd:root,stdio:'inherit'})
  }
  const {portrait,model,move} = JSON.parse(await readFile(cache,'utf8'))
  assert(model?.startsWith('H4sI') && portrait?.startsWith('data:image/webp;base64,') &&
    move?.length===4 && move.every(clip=>clip.startsWith('data:audio/mpeg;base64,')),
    '金甲虫素材不完整，请用 tools/sc2/build_tavern_reaver.py 重建')
  const base = 'presentation/ui/pages/main-menu/scene/packs/'
  const modelPack = detailPack??base+'reaver.js', voicePack = base+'reaver-orders.js'
  if(!detailPack)output.set(modelPack,payload(model))
  output.set(voicePack,payload({move}))
  console.log('酒馆形象 · PLACEHOLDER_SC2 · 迷你金甲虫 · 静态头像、按需模型和 4 条移动应答')
  return {portrait,modelPack,voicePack}
}

export async function appendWc3Packs(output, delivery, media) {
  if (!media) return
  const modelMap = json('models.json')
  const wc3Wires = json('wires-v2.json').images
  const wc3Icons = {...media.icons,...json('command-icons.json').icons}
  // The chooser is larger than the 88px command icons. Keep the original
  // square artwork local, with a command-icon fallback on cached installs.
  const wc3TavernPortraits = {}
  for (const [code,name] of Object.entries({hrif:'rifleman',opeo:'peon',ugho:'ghoul',esen:'huntress'})) {
    const path = resolve(root,'参考/wc3-placeholder/png/icons_hd/btn'+name+'.png')
    if (localBuild && existsSync(path)) wc3TavernPortraits[code] = 'data:image/png;base64,'+(await readFile(path)).toString('base64')
  }
  const models = {}
  const voices = {}
  for (const kind of WC3_KINDS) {
    if (kind === emitter) continue
    const raw = WC3_UNIT_SPECS[kind].rawcode
    const code = modelMap[raw]
    assert(wc3Wires[raw]?.startsWith('data:image/png;base64,iVBOR'), 'WC3 生命线框缺失 ' + raw)
    assert(/^[A-Za-z0-9]{4}$/.test(code ?? ''), 'WC3 模型映射缺失 ' + raw)
    const pack = meshId(code)
    models[kind] = pack
    if (!output.has(pack)) {
      const bytes = await readFile(resolve(base, 'models', code + '.glb.gz'))
      assert(bytes.length > 20 && bytes.readUInt16LE(0) === 0x8b1f, 'WC3 模型包损坏 ' + code)
      output.set(pack, payload(bytes.toString('base64')))
    }
  }
  for (const {id, cues} of delivery.cards) {
    if (!id.startsWith('wc3_') || !cues) continue
    const pack = soundId(id)
    const sounds = delivery.packs.get(pack)
    const lines = {}
    for (const [cue, paths] of Object.entries(cues)) {
      lines[cue] = paths.map(p => 'data:audio/flac;base64,' + sounds.get(p).toString('base64'))
    }
    voices[id] = pack
    output.set(pack, payload(lines))
  }
  const assetModule = 'presentation/models/wc3/assets.js'
  assert(output.has(assetModule), 'WC3 资源适配器未接入舞台')
  const effectMeshes = {}
  if (localBuild && existsSync(resolve(vfxBase,'sheets.json'))) {
    const keys = JSON.parse(readFileSync(resolve(vfxBase,'sheets.json'),'utf8'))
    const bin = await readFile(resolve(vfxBase,'effects.webp'))
    assert(keys.length === 16 && bin.toString('ascii',8,12) === 'WEBP','WC3 战斗特效图集缺失')
    const page = 'presentation/stage/wc3-effects/sheets.js'
    assert(output.has(page), 'WC3 战斗特效图集未接入舞台')
    const particles=resolve(vfxBase,'particles-v1.json')
    const battlePages = existsSync(particles) ? JSON.parse(await readFile(particles,'utf8')) :
      {keys,url:'data:image/webp;base64,' + bin.toString('base64')}
    output.set(page,'document.currentScript.factory=module=>{module.exports={battlePages:' + JSON.stringify(battlePages) + '}}\n')
  }
  if (localBuild && existsSync(resolve(vfxBase,'models.json'))) {
    for (const [key,name] of Object.entries(JSON.parse(readFileSync(resolve(vfxBase,'models.json'),'utf8')))) {
      assert(/^wcfx_[su][a-zA-Z0-9]{4}$/.test(key) && /^[a-z0-9_]+$/.test(name),'错误的战场特效映射 ' + key)
      const pack = meshId('fx-' + name)
      effectMeshes[key] = pack
      if (output.has(pack)) continue
      const bytes = await readFile(resolve(vfxBase,name + '.glb.gz'))
      assert(bytes.length > 20 && bytes.readUInt16LE(0) === 0x8b1f, 'WC3 特效模型损坏 ' + name)
      output.set(pack, payload(bytes.toString('base64')))
    }
  }
  const wc3PortraitPacks = {}
  if (localBuild && existsSync(resolve(base,'portraits.json'))) {
    const {mapping} = json('portraits.json')
    for (const kind of WC3_KINDS) {
      const code = mapping[WC3_UNIT_SPECS[kind].rawcode]
      if (!code) continue
      assert(/^[A-Za-z0-9]{4}$/.test(code),'WC3 肖像索引损坏 ' + kind)
      const pack = portraitId(code)
      wc3PortraitPacks[kind] = pack
      if (output.has(pack)) continue
      const bytes = await readFile(resolve(base,'portraits',code+'.glb.gz'))
      assert(bytes.length > 20 && bytes.readUInt16LE(0) === 0x8b1f, 'WC3 肖像模型损坏 ' + code)
      output.set(pack,payload(bytes.toString('base64')))
    }
  }
  const wc3CommandPacks = await appendCommanders(output)
  for (const {code,portrait} of Object.values(commanders)) {
    if (!portrait || !wc3CommandPacks[code]) continue
    const path = resolve(root,'参考/wc3-placeholder/png/icons_hd',portrait+'.png')
    if (existsSync(path)) wc3Icons[code] = 'data:image/png;base64,'+(await readFile(path)).toString('base64')
  }
  const tavernRigs = await appendTavernRigs(output)
  const tavernReaver = await appendTavernReaver(output,tavernRigs.reaver)
  const effectsAudio = localBuild ? localCombatSounds() : undefined
  const wc3FactionCues=effectsAudio && appendFactionAudio(effectsAudio.sounds)
  let wc3WeaponPack
  if(effectsAudio){
    wc3WeaponPack='presentation/models/wc3/packs/sfx-wc3-attacks.js'
    const samples=Object.fromEntries(Object.entries(effectsAudio.sounds).map(([key,v])=>['wc3_'+key,v]))
    output.set(wc3WeaponPack,payload(samples))
  }
  const registry = {wc3CommandPacks,wc3WeaponPack,wc3FactionCues,wc3SoundRoutes:effectsAudio?.routes,wc3ModelPacks:{...models,...effectMeshes}, wc3PortraitPacks, wc3VoicePacks:voices, wc3Icons, wc3TavernPortraits, wc3Wires,tavernReaver,tavernRigs}
  output.set(assetModule, 'document.currentScript.factory=module=>{module.exports=' + JSON.stringify(registry) + '}\n')
  const treeModule='presentation/stage/wc3-tree-pack.js'
  if(existsSync(resolve(base,'trees.json'))){
    assert(output.has(treeModule),'林木包未接入战场')
    output.set(treeModule,'document.currentScript.factory=module=>{module.exports={treePack:'+JSON.stringify(json('trees.json'))+'}}\n')
  }
  const sceneModule='presentation/stage/environment/wc3-scenery-index.js'
  assert(output.has(sceneModule),'魔兽场景未接入战场')
  const sceneryIndex=existsSync(resolve(base,'scenery/index.json'))?json('scenery/index.json'):{}
  for(const [key,file] of Object.entries(sceneryIndex)){
    assert(/^[0-9a-f-]+$/.test(key)&&file==='presentation/stage/environment/wc3-scenes/'+key+'.js')
    output.set(file,payload((await readFile(resolve(base,'scenery/'+key+'.gz'))).toString('base64')))
  }
  const landscapeAssets={brushes:{},cliffs:{}}
  for(const id of ['B','G','I','Z']){
    const pair=[0,1].map(n=>'wc3cliff-'+id.toLowerCase()+'-'+n)
    if(!pair.every(k=>existsSync(resolve(base,'ground/'+k+'.json'))))continue
    landscapeAssets.cliffs[id]=pair.map(key=>{
      const file='presentation/stage/environment/wc3-scenes/'+key+'.js'
      output.set(file,payload(json('ground/'+key+'.json')))
      return file
    })
  }
  if(existsSync(resolve(base,'ground.json'))){
    for (const [code,key] of Object.entries(json('ground.json'))){
      assert(/^[a-z0-9_-]+$/.test(key),'Invalid terrain key '+key)
      const file='presentation/stage/environment/wc3-scenes/brush-'+key+'.js'
      landscapeAssets.brushes[code]=file
      if(!output.has(file))output.set(file,payload(json('ground/'+key+'.json')))
    }
  }
  for (const name of ['doodads','wildlife','atmosphere','falls']) {
    if (!existsSync(resolve(base,name+'.json')))continue
    const file='presentation/stage/environment/wc3-scenes/'+name+'.js'
    landscapeAssets[name]=file
    output.set(file,payload(json(name+'.json')))
  }
  output.set(sceneModule,'document.currentScript.factory=module=>{module.exports='+JSON.stringify({sceneryIndex,landscapeAssets})+'}\n')
  const groundModule = 'presentation/stage/environment/blight-maps.js'
  assert(output.has(groundModule), '荒芜之地材质未接入环境')
  output.set(groundModule, 'document.currentScript.factory=module=>{module.exports={blightMaps:' + JSON.stringify(json('blight.json')) + '}}\n')
  console.log('PLACEHOLDER_WC3 · local only ·', Object.keys(models).length, 'field variants,', Object.keys(wc3PortraitPacks).length, 'portrait bindings,', new Set(Object.values(wc3PortraitPacks)).size, 'portrait rigs,', Object.keys(voices).length, 'voice packs')
}
