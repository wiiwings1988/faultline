// PLACEHOLDER_WC3. Local-only offline adapters for the supplied model and audio archives.
import assert from 'node:assert/strict'
import {appendFactionAudio} from './wc3-faction-audio.mjs'
import {prepareHeroArt,appendHeroArt} from './wc3-hero-art-packs.mjs'
import {localCombatSounds} from './wc3-weapon-audio.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync, readFileSync, statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {WC3_KINDS, WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {commanders} from '../src/presentation/models/wc3/commanders.ts'
import {checkHeroVoices} from './sc-hero-voices.mjs'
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
const birthRaces = ['wc_human','wc_orc','wc_nightelf','wc_undead']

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
  if (existsSync(resolve(root,'参考/wc3-casc')) && process.env.FAULTLINE_WEB_BINARY!=='1') {
    for (const name of ['birth','birth-fx','faction-birth-fx','birth-packs','cast-art','rally','worker-fx','moon-well','foundations','impale']) {
      const folder = name==='birth-packs' ? 'birth/packs' : name
      const script = resolve(root,'scripts/wc3-'+name+'.py')
      const index = resolve(base,folder,'index.json')
      const deps = [script]
      if (name==='worker-fx') {
        const tool=resolve(root,'参考/tools/casc_tool')
        if (!existsSync(tool)) continue
        deps.push(tool,resolve(root,'参考/wc3-placeholder/data/catalog.json'))
      }
      if (name==='foundations') deps.push(...['scripts/wc3-models.py','scripts/wc3-catalog.py',
        '参考/wc3-placeholder/data/catalog.json','参考/wc3-placeholder/data/casc_all_files.txt',
        '参考/wc3-placeholder/raw/war3.w3mod:units/unitskin.txt',
        '参考/wc3-placeholder/raw/war3.w3mod:ui/miscdata.txt',
        '参考/wc3-placeholder/raw/war3.w3mod:splats/ubersplatdata.slk'].map(path=>resolve(root,path)))
      if (name==='impale') deps.push(...['scripts/wc3-models.py','参考/tools/mdx_to_glb.py',
        '参考/wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt'].map(path=>resolve(root,path)))
      if (name==='moon-well') deps.push(...['scripts/wc3-models.py','scripts/wc3-emitters.py',
        '参考/tools/mdx_to_glb.py','参考/wc3-placeholder/raw/war3.w3mod:units/abilityskin.txt',
        'src/units/wc3-data.generated.ts'].map(path=>resolve(root,path)))
      if (name==='rally') deps.push(resolve(root,'scripts/wc3-models.py'),resolve(root,'参考/tools/mdx_to_glb.py'),
        resolve(root,'参考/wc3-placeholder/raw/war3.w3mod:ui/war3skins.txt'))
      if (name==='birth-packs') deps.push(resolve(base,'birth/index.json'),resolve(base,'models.json'))
      if (name==='faction-birth-fx') deps.push(resolve(root,'scripts/wc3-birth-fx.py'),resolve(root,'scripts/wc3-birth.py'))
      const stale = !existsSync(index) || deps.some(d=>statSync(d).mtimeMs>statSync(index).mtimeMs)
      let missing = name==='rally' && birthRaces.some(race=>!existsSync(resolve(base,'rally',race+'.glb.gz')))
      if (!stale && name==='foundations') {
        const info=json('foundations/index.json')
        missing=info.version!==1 || Object.values(info.tiles).some(t=>Object.values(t).some(
          id=>!existsSync(resolve(base,'foundations',id+'.json'))))
      }
      if (!stale && (name==='birth' || name==='birth-packs')) {
        const info = json(folder+'/index.json')
        const keys = name==='birth' ? Object.keys(info.rigs) : [...birthRaces,...Object.values(info).flat()]
        missing = keys.some(k=>!existsSync(resolve(base,folder,k+'.glb.gz'))) ||
          (name==='birth' ? info.version!==2 : birthRaces.some(k=>!existsSync(resolve(base,folder,k+'.json'))))
      }
      if (stale || missing) execFileSync('python3',['-B',script],{cwd:root,stdio:'inherit'})
    }
  }
  const scxScript=resolve(root,'scripts/scx-cast-art.py')
  const scxIndex=resolve(base,'scx-cast-art/index.json')
  if (process.env.FAULTLINE_WEB_BINARY!=='1' && existsSync(resolve(root,'参考/sc2-casc/SC2Data')) &&
      existsSync(resolve(root,'参考/sc2-placeholder/data/casc_all_files.txt')) &&
      (!existsSync(scxIndex) || statSync(scxScript).mtimeMs>statSync(scxIndex).mtimeMs)) {
    execFileSync('python3',['-B',scxScript],{cwd:root,stdio:'inherit'})
  }
  if (process.env.FAULTLINE_WEB_BINARY!=='1' && existsSync(resolve(root,'参考/sc2-casc/SC2Data'))) {
    const script=resolve(root,'scripts/sc2-ability-guide.py')
    const sources=[script,scxScript,resolve(root,'参考/sc2-placeholder/data/casc_all_files.txt'),
      resolve(root,'参考/tools/m3_to_glb.py'),resolve(root,'参考/tools/m3lib/structures.xml'),
      ...['liberty','swarm','void'].flatMap(mod=>['actordata','modeldata'].map(name=>
        resolve(root,'参考/sc2-placeholder/raw/mods/'+mod+'.sc2mod/base.sc2data/gamedata/'+name+'.xml')))]
    if (sources.every(f=>existsSync(f)) && ['terran','zerg','protoss'].some(race=>{
      const path=resolve(root,'.work/sc2-ability-guide/'+race+'.json')
      return !existsSync(path)||sources.some(src=>statSync(src).mtimeMs>statSync(path).mtimeMs)
    })) execFileSync('python3',['-B',script],{cwd:root,stdio:'inherit'})
  }
  if ((!existsSync(resolve(vfxBase, 'models.json')) || !existsSync(resolve(vfxBase,'sheets.json'))) && existsSync(resolve(root,'参考/wc3-casc'))) {
    execFileSync('python3', ['-B', 'scripts/wc3-vfx.py'], {cwd: root, stdio:'inherit'})
  }
  if (process.env.FAULTLINE_WEB_BINARY!=='1') prepareHeroArt()
  const particles=resolve(vfxBase,'particles-v1.json')
  if (existsSync(resolve(root,'参考/wc3-casc')) && (!existsSync(particles) ||
      statSync(particles).mtimeMs<statSync(resolve(root,'scripts/wc3-emitters.py')).mtimeMs)) {
    execFileSync('python3',['-B','scripts/wc3-emitters.py'],{cwd:root,stdio:'inherit'})
  }
  if (existsSync(resolve(root,'参考/wc3-casc')) &&
      (!existsSync(resolve(base,'portraits.json')) || json('portraits.json').version !== 2)) {
    execFileSync('python3', ['-B','scripts/wc3-portraits.py'], {cwd:root,stdio:'inherit'})
  }
  if (!existsSync(resolve(base,'command-icons.json')) || json('command-icons.json').version!==1 ||
      statSync(resolve(root,'scripts/wc3-command-icons.py')).mtimeMs>statSync(resolve(base,'command-icons.json')).mtimeMs) {
    execFileSync('python3',['-B','scripts/wc3-command-icons.py'],{cwd:root,stdio:'inherit'})
  }
  if (!existsSync(resolve(base,'wires-v2.json')) || json('wires-v2.json').version!==2) {
    execFileSync(process.execPath, ['--experimental-strip-types','scripts/wc3-wires.mjs'], {cwd: root, stdio:'inherit'})
  }
  const ugcBaseScript = resolve(root, 'scripts/wc3-ugc-base.py')
  const ugcPacksTs = resolve(root, 'src/presentation/maps/packs/pack-wc3-ugc.ts')
  const ugcBaseIndex = resolve(base, 'ugc-base/index.json')
  if (process.env.FAULTLINE_WEB_BINARY !== '1' && existsSync(resolve(root, '参考/wc3-casc')) &&
      existsSync(ugcBaseScript) && existsSync(ugcPacksTs)) {
    const newestUgcDep = Math.max(statSync(ugcBaseScript).mtimeMs, statSync(ugcPacksTs).mtimeMs)
    if (!existsSync(ugcBaseIndex) || json('ugc-base/index.json').version !== 2 ||
        statSync(ugcBaseIndex).mtimeMs < newestUgcDep) {
      execFileSync('python3', ['-B', ugcBaseScript], {cwd: root, stdio: 'inherit'})
    }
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
  const cards = checkHeroVoices({covered,packs,report,checkVoiceSpec,verifyVoicePack})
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

async function appendFoundations(output) {
  if (!localBuild || process.env.FAULTLINE_WEB_BINARY==='1' || !existsSync(resolve(base,'foundations/index.json'))) return
  const info=json('foundations/index.json')
  const {forms,tiles,atlas}=info
  const kinds=WC3_KINDS.filter(k=>WC3_UNIT_SPECS[k].building)
  const sheets=new Set()
  for (const kind of kinds) {
    const form=forms[kind]
    assert(form && atlas.rects[form.shadow]?.origin && form.radius>0 && (!form.mobile || atlas.rects.Shadow),
      '建筑原始阴影缺失 '+kind)
    sheets.add(form.sheet)
  }
  assert(tiles.L && Buffer.from(atlas.alpha,'base64').length===atlas.size**2,'建筑阴影图集无效')
  const loaded=new Map()
  for (const [tile,row] of Object.entries(tiles)) {
    for (const sheet of sheets) {
      const id=row[sheet]
      assert(/^[a-f0-9]{20}$/.test(id),'地貌建筑贴图缺失 '+tile+' '+sheet)
      if (!loaded.has(id)) {
        const pack='presentation/models/wc3/packs/foundation-'+id+'.js'
        const material=JSON.parse(await readFile(resolve(base,'foundations',id+'.json'),'utf8'))
        for (const channel of ['diffuse','normal','orm'])
          assert(material[channel]?.startsWith('data:image/webp;base64,'),'建筑地贴缺失 '+id+' '+channel)
        output.set(pack,payload(material))
        loaded.set(id,pack)
      }
      row[sheet]=loaded.get(id)
    }
  }
  const pack='presentation/models/wc3/packs/foundations.js'
  output.set(pack,payload(info))
  console.log('建筑接地 · PLACEHOLDER_WC3 ·',kinds.filter(k=>!WC3_UNIT_SPECS[k].neutral).length,
    '个四族形态，',kinds.filter(k=>WC3_UNIT_SPECS[k].neutral).length,'个中立建筑，',
    Object.keys(atlas.rects).length-1,'张建筑影，',sheets.size,'种地贴，',Object.keys(tiles).length,'种地貌')
  return pack
}

async function appendBuildingBirth(output) {
  if (!localBuild || process.env.FAULTLINE_WEB_BINARY==='1' || !existsSync(resolve(base,'birth/packs/index.json'))) return
  const forms={}, rigs={}, packs={}, sheets={}, fx={}
  for (const race of birthRaces) {
    const data=json('birth/packs/'+race+'.json')
    Object.assign(forms,data.forms)
    Object.assign(rigs,data.rigs)
    const effect=race==='wc_undead' ? 'birth-fx' : 'faction-birth-fx'
    fx[race]=meshId(effect)
    if (!output.has(fx[race])) output.set(fx[race],payload(json(effect+'/index.json')))
    for (const key of [race,...Object.keys(data.rigs)]) {
      assert(/^[a-z_0-9]+$/.test(key),'施工资源标识损坏 '+key)
      const bytes=await readFile(resolve(base,'birth/packs',key+'.glb.gz'))
      assert(bytes.readUInt16LE(0)===0x8b1f,'施工模型损坏 '+key)
      const pack=meshId('birth-'+key)
      if (key===race) sheets[race]=pack
      else packs[key]=pack
      output.set(pack,payload(bytes.toString('base64')))
    }
  }
  for (const spec of Object.values(WC3_UNIT_SPECS)) {
    if (!spec.building || !birthRaces.includes(spec.race) || spec.neutral) continue
    const form=forms[spec.rawcode]
    assert(form?.clip && (packs[form.model] || ['uzg1','uzg2'].includes(spec.rawcode)), '建筑施工轨缺失 '+spec.rawcode)
  }
  const index=meshId('faction-birth')
  output.set(index,payload({forms,rigs,packs,sheets,fx}))
  console.log('四族建筑 · PLACEHOLDER_WC3 ·',Object.keys(forms).length,'个施工与升级形态，',Object.keys(rigs).length,'套独立动画模型')
  return index
}

// Independent lazy packs. Leave field, tavern and radio texture caches alone.
async function appendCommanders(output) {
  const packs = {}
  if (!localBuild || process.env.FAULTLINE_WEB_BINARY === '1') return packs
  const script = resolve(root, 'scripts/wc3-commanders.py')
  const cast = Object.values(commanders)
  // Keep the companion's full resolution fur and ORM out of the field cache.
  if (commanders.wc_orc.code==='Ogrh') cast.push({code:'osw2',dye:commanders.wc_orc.dye})
  const entries = cast.map(({code,dye}) => {
    const key = code + '-' + dye + (code==='Udea' ? '-throne' : '')
    return {code, key, path:resolve(base,'commanders',key+'.glb.gz')}
  })
  const converter = resolve(root, '参考/tools/mdx_to_glb.py')
  const scenes = [
    {id:'icecrown',code:'Udea'},
    {id:'terrace',code:'Hjai'},
    {id:'moonwell',code:'Edem'},
    {id:'warsong',code:'Ogrh'},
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
  const wc3BirthPack = await appendBuildingBirth(output)
  const wc3FoundationPack = await appendFoundations(output)
  function fieldPack(name) {
    const index=name+'/index.json'
    if (!localBuild || process.env.FAULTLINE_WEB_BINARY==='1' || !existsSync(resolve(base,index))) return
    const file='presentation/models/wc3/packs/'+name+'.js'
    const data=json(index)
    if (name==='impale') {
      assert(data.version===1 && data.miss?.joints?.length===5 && data.hit?.joints?.length===1 &&
        data.hit.lift?.length>1 && data.particles?.url && data.hit.material?.textures?.emissive,
        '穿刺的沿途地刺、命中长刺或受击轨道缺失')
      console.log('穿刺 · PLACEHOLDER_WC3 · ImpaleMissTarget / ImpaleHitTarget 与受击抬升轨道')
    }
    output.set(file,payload(data))
    return file
  }
  const wc3WorkerFxPack=fieldPack('worker-fx')
  const wc3MoonWellPack=fieldPack('moon-well')
  const wc3ImpalePack=fieldPack('impale')
  const wc3RallyPacks = {}
  if (localBuild && process.env.FAULTLINE_WEB_BINARY!=='1' && existsSync(resolve(base,'rally/index.json'))) {
    const {icons}=json('rally/index.json')
    for (const race of birthRaces) {
      const bytes=await readFile(resolve(base,'rally',race+'.glb.gz'))
      assert(bytes.length>20 && bytes.readUInt16LE(0)===0x8b1f && icons[race]?.startsWith('data:image/png;base64,'),'集结旗资源缺失 '+race)
      const pack='presentation/models/wc3/packs/rally-'+race+'.js'
      output.set(pack,payload(bytes.toString('base64')))
      wc3RallyPacks[race]=pack
      wc3Icons['wc_action:rally:'+race]=icons[race]
    }
    console.log('四族集结点 · PLACEHOLDER_WC3 · 4 套集结旗、升旗与待机动作和指令图标')
  }
  const wc3CastPacks = {}
  for (const [folder,races] of [['cast-art',birthRaces],['scx-cast-art',['terran','zerg','protoss']]]) {
    if (!localBuild || process.env.FAULTLINE_WEB_BINARY==='1' || !existsSync(resolve(base,folder,'index.json'))) continue
    const skins=json(folder+'/index.json')
    for (const race of races) {
      const skin=skins[race]
      const guide=resolve(root,'.work/sc2-ability-guide/'+race+'.json')
      if(folder==='scx-cast-art' && existsSync(guide)){
        const extra=JSON.parse(await readFile(guide,'utf8'))
        skin.sc2Motion=extra.sc2Motion
        for(const [id,map] of Object.entries(extra.maps)) {
          assert(map.startsWith('data:image/') && extra.calibration[id], '星际专用施法图缺少校准 '+id)
          skin.maps[id]=map
          skin.calibration[id]=extra.calibration[id]
        }
      }
      for (const name of ['range','hover','area','line','rectangle','cone']) {
        assert(skin?.maps[name]?.startsWith('data:image/png;base64,') && skin.calibration[name], '施法指示图缺失 '+race+' '+name)
      }
      assert(skin.cursors.target.url && skin.cursors.invalid.url && (folder==='cast-art' ?
        skin.cursors.select.frames.length : skin.cursors.select.url && skin.cursors.enemy.url && skin.cursors.allied.url), '施法光标缺失 '+race)
      const pack='presentation/models/wc3/packs/cast-'+race+'.js'
      wc3CastPacks[race]=pack
      output.set(pack,payload(skin))
    }
    console.log((folder==='cast-art'?'PLACEHOLDER_WC3':'PLACEHOLDER_SC2')+' · '+races.length+' 套瞄准光标与范围指示图，分族加载')
  }
  const wc3UgcBaseModels = {}
  let wc3UgcBaseIcons = {}
  let wc3UgcBaseTexturesPack
  if (localBuild && process.env.FAULTLINE_WEB_BINARY !== '1' && existsSync(resolve(base, 'ugc-base/index.json'))) {
    const ugcIndex = json('ugc-base/index.json')
    for (const slug of ugcIndex.slugs ?? []) {
      assert(/^[a-z0-9_]+$/.test(slug), 'WC3 UGC 模型标识损坏 ' + slug)
      const pack = meshId('ugc-' + slug)
      if (!output.has(pack)) {
        const bytes = await readFile(resolve(base, 'ugc-base/models', slug + '.glb.gz'))
        assert(bytes.length > 20 && bytes.readUInt16LE(0) === 0x8b1f, 'WC3 UGC 模型包损坏 ' + slug)
        output.set(pack, payload(bytes.toString('base64')))
      }
    }
    for (const [route, slug] of Object.entries(ugcIndex.routes ?? {})) {
      wc3UgcBaseModels[route] = meshId('ugc-' + slug)
    }
    if (existsSync(resolve(base, 'ugc-base/icons.json'))) {
      wc3UgcBaseIcons = json('ugc-base/icons.json')
    }
    if (existsSync(resolve(base, 'ugc-base/textures.json'))) {
      wc3UgcBaseTexturesPack = 'presentation/models/wc3/packs/ugc-base-textures.js'
      output.set(wc3UgcBaseTexturesPack, payload(json('ugc-base/textures.json')))
    }
    console.log('PLACEHOLDER_WC3 · UGC 战役/中立按需包 ·', (ugcIndex.slugs ?? []).length, '套经典模型，', Object.keys(wc3UgcBaseIcons).length, '枚图标')
  }
  const heroArt=localBuild && process.env.FAULTLINE_WEB_BINARY!=='1' ? await appendHeroArt(output,effectMeshes) : {}
  const registry = {wc3HeroMeshPacks:{},wc3HeroParticlePacks:{},wc3HeroArt:{},wc3ProjectileArt:{},wc3SpellAnchors:{},...heroArt,wc3CommandPacks,wc3BirthPack,wc3FoundationPack,wc3WorkerFxPack,wc3MoonWellPack,wc3ImpalePack,wc3CastPacks,wc3RallyPacks,wc3WeaponPack,wc3FactionCues,wc3SoundRoutes:effectsAudio?.routes,wc3ModelPacks:{...models,...effectMeshes}, wc3PortraitPacks, wc3VoicePacks:voices, wc3Icons, wc3TavernPortraits, wc3Wires,tavernReaver,tavernRigs,wc3UgcBaseModels,wc3UgcBaseIcons,wc3UgcBaseTexturesPack}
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
