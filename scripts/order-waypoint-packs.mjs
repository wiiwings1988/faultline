// PLACEHOLDER_SC2. One optional waypoint pack per UI skin.
// Production queue icons, building rally destinations and one-shot click
// confirmation assets keep their existing independent lifetimes.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

function rebuild(index,script,dependencies,missing=false) {
  const inputs=[script,...dependencies]
  if (inputs.every(f=>existsSync(f)) && (missing || !existsSync(index) ||
      inputs.some(path=>statSync(path).mtimeMs>statSync(index).mtimeMs))) {
    execFileSync('python3',['-B',script],{stdio:'inherit'})
  }
}

export async function appendOrderWaypoints(output) {
  const packs={}
  const registry='presentation/order-waypoint-assets.js'
  assert(output.has(registry),'路点资源未接入舞台')
  const moduleFor=value=>'document.currentScript.factory=module=>{module.exports='+JSON.stringify(value)+'}\n'
  let scMinimap
  const sc='.work/sc2-order-waypoints/index.json'
  const core='参考/sc2-placeholder/raw/mods/core.sc2mod/base.sc2data/gamedata/'
  const game='参考/sc2-placeholder/raw/mods/void.sc2mod/base.sc2data/gamedata/'
  if (existsSync('参考/sc2-casc/SC2Data')) {
    rebuild(sc,'scripts/sc2-order-waypoints.py',['scripts/sc2-rally.py','参考/tools/m3_to_glb.py',
      '参考/tools/m3lib/structures.xml','参考/sc2-placeholder/data/casc_all_files.txt',
      core+'gameuidata.xml',core+'abildata.xml',game+'modeldata.xml',game+'abildata.xml',game+'actordata.xml'])
  }
  if (existsSync(sc)) {
    const sources=JSON.parse(await readFile(sc,'utf8'))
    for (const race of ['terran','protoss','zerg']) {
      const data=sources[race],route=data?.route
      assert(route?.width>0 && route.length>0 && route.url?.startsWith('data:image/png;base64,'),'星际路线贴图缺失 '+race)
      scMinimap??={...route.minimap,url:route.url,colors:route.colors,fade:route.multiUnitFadeAlpha}
      for (const kind of ['move','attack','patrol']) {
        const model=data[route.displays[kind]]
        assert(route.colors[kind]?.length===4 && model?.duration>0 && model.parts?.length &&
          model.layers?.every(l=>l.url?.startsWith('data:image/png;base64,')),'星际路点资源缺失 '+race+' '+kind)
      }
      packs[race]='presentation/sc2/packs/waypoint-'+race+'.js'
      output.set(packs[race],moduleFor({default:data}))
    }
  }
  output.set(registry,moduleFor({orderWaypointPacks:packs,scWaypointMinimap:scMinimap}))
  console.log('Shift 指令队列 · '+Object.keys(packs).length+' 套路点资源，按本方种族预载')
}
