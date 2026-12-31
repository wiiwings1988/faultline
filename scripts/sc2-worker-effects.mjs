// PLACEHOLDER_SC2. Local-only, one shared particle atlas for all three races.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

const wrap=value=>'document.currentScript.factory=module=>{module.exports='+JSON.stringify(value)+'}\n'

export async function appendSc2WorkerEffects(output) {
  const registry='presentation/models/sc2/worker-assets.js'
  assert(output.has(registry),'星际工人作业特效尚未接入战场')
  const path='.work/sc2-worker-effects/index.json'
  const script='scripts/sc2-worker-effects.py'
  const game='参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/'
  const deps=[script,'scripts/sc2-rally.py','参考/tools/m3_to_glb.py','参考/tools/m3lib/structures.xml',
    '参考/sc2-placeholder/data/casc_all_files.txt',game+'actordata.xml',game+'modeldata.xml']
  if (existsSync('参考/sc2-casc/SC2Data') && deps.every(existsSync) &&
      (!existsSync(path) || deps.some(f=>statSync(f).mtimeMs>statSync(path).mtimeMs))) {
    execFileSync('python3',['-B',script],{stdio:'inherit'})
  }
  if (!existsSync(path)) return
  const data=JSON.parse(await readFile(path,'utf8'))
  assert(data.atlas?.url?.startsWith('data:image/png;base64,') &&
    data.mineral?.crystal?.indices?.length && data.gas?.clips?.Death, '星际工人交付模型或图集缺失')
  for (const key of ['scv','mule','drone','gascube','terran_build','protoss_build','zerg_build',
    'hatchery','gateway','command_center','mineral','gas']) {
    assert(data[key]?.emitters?.length && Object.keys(data[key]?.clips).length,'星际工人特效缺少发射器 '+key)
  }
  const sc2WorkerPack='presentation/sc2/packs/worker-effects.js'
  output.set(sc2WorkerPack,wrap({default:data}))
  output.set(registry,wrap({sc2WorkerPack}))
  console.log('工人作业 · PLACEHOLDER_SC2 · 采集、交付、施工与升级 '+data.atlas.rects.length+' 张贴图')
}
