import {probe,unpack} from '../../models/portrait-optics.mjs'
import cubeUV from '../../../../assets/ui/lobby-optics/bay-cubeuv.bin'
import hiveUV from '../../../../assets/ui/lobby-optics/hive-cubeuv.bin'

// Three r170's fromScene() packs 256px cube faces and all roughness levels
// into a single 768 x 1024 RGBA16F atlas. See tools/art/lobby-optics/.
let decoded

export async function loadBayOptics() {
  // Only immutable pixels survive navigation. Each room owns its GPU textures.
  decoded ??= Promise.all([unpack(cubeUV,256),unpack(hiveUV,256)]).catch(error => {
    decoded = undefined
    throw error
  })
  const [bay,hive] = await decoded
  return {envMap:probe(bay), hive:probe(hive)}
}
