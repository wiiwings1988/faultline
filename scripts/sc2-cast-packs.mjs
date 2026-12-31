// PLACEHOLDER_SC2. Bundle three-race StarCraft II targeting cursors and
// range/area ground projections into lazy per-race packs when local media exists.
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

const root = resolve(import.meta.dirname, '..')
const castIndex = resolve(root, '.work/sc2-cast-art/index.json')
const assetModule = 'presentation/sc2/cast-assets.js'
const RACES = ['terran', 'zerg', 'protoss']

function payload(data) {
  return 'document.currentScript.factory=module=>{module.exports={default:' + JSON.stringify(data) + '}}\n'
}

export async function appendSc2CastPacks(output, localBuild) {
  if (!localBuild || !existsSync(castIndex)) return
  assert(output.has(assetModule), 'SC2 施法投影资源注册表未接入舞台')
  const skins = JSON.parse(await readFile(castIndex, 'utf8'))
  const sc2CastPacks = {}
  for (const race of RACES) {
    const skin = skins[race]
    const guide = resolve(root, '.work/sc2-ability-guide/' + race + '.json')
    if (existsSync(guide)) {
      const extra = JSON.parse(await readFile(guide, 'utf8'))
      skin.sc2Motion = extra.sc2Motion
      for (const [id, map] of Object.entries(extra.maps)) {
        assert(map.startsWith('data:image/') && extra.calibration[id], '星际专用施法图缺少校准 ' + id)
        skin.maps[id] = map
        skin.calibration[id] = extra.calibration[id]
      }
    }
    for (const name of ['range', 'hover', 'area', 'line', 'rectangle', 'cone']) {
      assert(skin?.maps[name]?.startsWith('data:image/png;base64,') && skin.calibration[name], '施法指示图缺失 ' + race + ' ' + name)
    }
    assert(
      skin.cursors.target.url && skin.cursors.invalid.url &&
      skin.cursors.select.url && skin.cursors.enemy.url && skin.cursors.allied.url,
      '施法光标缺失 ' + race,
    )
    const pack = 'presentation/sc2/packs/cast-' + race + '.js'
    sc2CastPacks[race] = pack
    output.set(pack, payload(skin))
  }
  output.set(assetModule, 'document.currentScript.factory=module=>{module.exports={sc2CastPacks:' + JSON.stringify(sc2CastPacks) + '}}\n')
  console.log('PLACEHOLDER_SC2 · ' + RACES.length + ' 套瞄准光标与范围指示图，分族加载')
}
