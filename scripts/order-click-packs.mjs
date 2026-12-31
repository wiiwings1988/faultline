// Local-only one-shot feedback. A queued waypoint has a different lifetime
// and may use a different source model even if it has a similar name.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

async function loadIndex(path,archive,script,deps) {
  const inputs=[script,...deps]
  if (existsSync(archive) && inputs.every(f=>existsSync(f)) &&
      (!existsSync(path) || inputs.some(f=>statSync(f).mtimeMs>statSync(path).mtimeMs))) {
    execFileSync('python3',['-B',script],{stdio:'inherit'})
  }
  if (existsSync(path)) return JSON.parse(await readFile(path,'utf8'))
}

const png=url=>url?.startsWith('data:image/png;base64,')
const wrap=value=>'document.currentScript.factory=module=>{module.exports='+JSON.stringify(value)+'}\n'

export async function appendOrderClicks(output) {
  const registry='presentation/order-click-assets.js'
  assert(output.has(registry),'普通指令反馈没有接入战场')
  const orderClickPacks={}
  const wcUI='参考/wc3-placeholder/raw/war3.w3mod:ui/'
  const wc=await loadIndex('.work/wc3/order-clicks/index.json','参考/wc3-casc/Data',
    'scripts/wc3-order-clicks.py',['scripts/wc3-models.py','参考/tools/mdx_to_glb.py',
      wcUI+'war3skins.txt',wcUI+'miscdata.txt'])
  if (wc) {
    assert(wc.point?.joints?.length===3 && wc.unit?.alpha?.length && wc.point.duration>0 &&
      wc.unit.duration>0 && png(wc.point.url) && png(wc.unit.url),'魔兽点击反馈模型、动作或贴图缺失')
    assert(wc.circles?.length===6 && wc.circles.every(m=>png(m.url) && m.fraction>0),'魔兽选择圈缺失')
    const pack='presentation/models/wc3/packs/order-clicks.js'
    output.set(pack,wrap({default:wc}))
    for (const race of ['wc_human','wc_orc','wc_nightelf','wc_undead']) orderClickPacks[race]=pack
    console.log('普通指令 · PLACEHOLDER_WC3 · 四族共用三箭头和单位确认环')
  }
  const scRoot='参考/sc2-placeholder/raw/mods/'
  const core=scRoot+'core.sc2mod/base.sc2data/gamedata/'
  const swarm=scRoot+'swarm.sc2mod/base.sc2data/gamedata/'
  const sc=await loadIndex('.work/sc2-order-clicks/index.json','参考/sc2-casc/SC2Data',
    'scripts/sc2-order-clicks.py',['scripts/sc2-rally.py','参考/tools/m3_to_glb.py',
      '参考/tools/m3lib/structures.xml','参考/sc2-placeholder/data/casc_all_files.txt',
      core+'actordata.xml',core+'gameuidata.xml',swarm+'actordata.xml',swarm+'modeldata.xml'])
  if (sc) {
    for (const race of ['terran','zerg','protoss']) {
      const data=sc[race]
      assert(data?.textures?.length && data.textures.every(png) && data.ground?.parts?.length &&
        data.air?.parts?.length && data.ground.duration>0 && data.air.duration>0 &&
        data.circles?.hover?.SegmentCount>0 && data.circles.local?.InnerBoundaryRatio>0 &&
        data.selection?.segments>0 && data.selection.hold>0,'星际点击反馈缺失 '+race)
      const pack='presentation/sc2/packs/order-clicks-'+race+'.js'
      orderClickPacks[race]=pack
      output.set(pack,wrap({default:data}))
    }
    console.log('普通指令 · PLACEHOLDER_SC2 · 三族六套地空确认模型及目标圈')
  }
  output.set(registry,wrap({orderClickPacks}))
}
