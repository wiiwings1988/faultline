// PLACEHOLDER_SC2. Only the local build has access to the supplied M3 library.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

export async function appendSc2RallyPacks(output) {
  const index='.work/sc2-rally/index.json'
  const game='参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/'
  const inputs=['scripts/sc2-rally.py','参考/tools/m3_to_glb.py','参考/tools/m3lib/structures.xml',
    '参考/sc2-placeholder/data/casc_all_files.txt',game+'actordata.xml',game+'modeldata.xml',game+'abildata.xml',
    '参考/sc2-placeholder/raw/mods/liberty.sc2mod/base.sc2data/gamedata/abildata.xml',
    '参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/gameuidata.xml']
  if (existsSync('参考/sc2-casc/SC2Data') && inputs.every(path=>existsSync(path)) &&
      (!existsSync(index) || inputs.some(path=>statSync(path).mtimeMs>statSync(index).mtimeMs))) {
    execFileSync('python3',['-B',inputs[0]],{stdio:'inherit'})
  }
  if (!existsSync(index)) return
  const sources=JSON.parse(await readFile(index,'utf8'))
  const registry={}
  for (const race of ['terran','protoss','zerg']) {
    const source=sources[race]
    const route=source?.route
    assert(route?.url?.startsWith('data:image/png;base64,') && route.width>0 && route.length>0 &&
      route.colors.Rally?.length===4,'星际集结路线贴图或参数缺失 '+race)
    assert(source?.duration>0 && source.layers.length &&
      source.layers.every(l=>l.url.startsWith('data:image/png;base64,')) &&
      (race==='zerg' ? source.parts?.length : source.emitter?.rate>0 && source.emitter.life>0),
      '星际集结点模型、贴图或动画缺失 '+race)
    const pack='presentation/sc2/packs/rally-'+race+'.js'
    output.set(pack,'document.currentScript.factory=module=>{module.exports={default:'+JSON.stringify(source)+'}}\n')
    registry[race]=pack
  }
  const module='presentation/sc2/rally-assets.js'
  assert(output.has(module),'星际集结点未接入战场')
  output.set(module,'document.currentScript.factory=module=>{module.exports={sc2RallyPacks:'+JSON.stringify(registry)+'}}\n')
  console.log('星际集结点 · PLACEHOLDER_SC2 · 3 套 WayPointRally 模型及 WayPointLine 路线贴图')
}
