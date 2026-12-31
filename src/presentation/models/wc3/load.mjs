// PLACEHOLDER_WC3. Both the command room and the field read the same local mesh packs.
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {wc3ModelPacks} from './assets.ts'

export const hangarModels = {
  wc_human: ['wc3_Hpal','wc3_hfoo'],
  wc_orc: ['wc3_Obla','wc3_ogru'],
  wc_undead: ['wc3_Udea','wc3_ugho'],
  wc_nightelf: ['wc3_Edem','wc3_earc'],
}

export async function loadWc3Rig(loader, kind) {
  const pack = wc3ModelPacks[kind]
  if (!pack) throw Error('本地 Warcraft III 资源包缺失 ' + kind)
  return loadWc3Pack(loader,pack)
}

// Portrait and field GLBs use the same local-only compression and loader.
// Always decode into a private scene: a radio pose cannot alter a field pose.
export async function loadWc3Pack(loader, pack, textureSources) {
  const {default: encoded} = await loader.loadModule(pack)
  const binary = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : decodeBytes(encoded)
  const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'))
  const reader = new GLTFLoader()
  // Only the local BirthLink packs use these references. The owner GLB
  // parser caches the actual texture, including concurrent requests.
  if (textureSources) reader.register(parser=>({
    name:'WcBirthTextures',
    loadTexture(index) {
      const {pool,slot}=parser.json.images[parser.json.textures[index].source].extras
      return textureSources[pool].parser.getDependency('texture',slot)
    },
  }))
  const gltf = await reader.parseAsync(await new Response(stream).arrayBuffer(), '')
  gltf.scene.updateMatrixWorld(true)
  return gltf
}

function decodeBytes(encoded) {
  const data = atob(encoded)
  const bytes = new Uint8Array(data.length)
  for (let i=0; i<data.length; i++) bytes[i] = data.charCodeAt(i)
  return bytes
}

export function disposeRig(gltf, released = new Set()) {
  const assets = new Set()
  gltf.scene.traverse(n => {
    if (!n.isMesh) return
    assets.add(n.geometry)
    if (n.skeleton) assets.add(n.skeleton)
    for (const m of [n.material].flat()) {
      assets.add(m)
      for (const value of Object.values(m)) if (value?.isTexture) assets.add(value)
    }
  })
  for (const item of assets) {
    if (released.has(item)) continue
    released.add(item)
    item.dispose()
    item.image?.close?.()
  }
}
