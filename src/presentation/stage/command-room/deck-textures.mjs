// Baked by tools/art/lobby-deck/bake.mjs. Keep all image imports inside
// this lazy command-room module so neither boot nor the classic bay pays for it.
import * as T from 'three'
import turntable from '../../../../assets/ui/lobby-deck/turntable-map.webp'
import turntableNormal from '../../../../assets/ui/lobby-deck/turntable-normalMap.webp'
import turntableRough from '../../../../assets/ui/lobby-deck/turntable-roughnessMap.webp'
import turntableGlow from '../../../../assets/ui/lobby-deck/turntable-emissiveMap.webp'
import apron from '../../../../assets/ui/lobby-deck/apron-map.webp'
import apronNormal from '../../../../assets/ui/lobby-deck/apron-normalMap.webp'
import apronRough from '../../../../assets/ui/lobby-deck/apron-roughnessMap.webp'
import smoke from '../../../../assets/ui/lobby-deck/smoke-map.webp'
import zerg from '../../../../assets/ui/lobby-deck/zerg-map.webp'
import zergNormal from '../../../../assets/ui/lobby-deck/zerg-normalMap.webp'
import zergRough from '../../../../assets/ui/lobby-deck/zerg-roughnessMap.webp'
import protoss from '../../../../assets/ui/lobby-deck/protoss-map.webp'
import protossNormal from '../../../../assets/ui/lobby-deck/protoss-normalMap.webp'
import protossRough from '../../../../assets/ui/lobby-deck/protoss-roughnessMap.webp'

const sources = {
  turntable: {map: turntable, normalMap: turntableNormal, roughnessMap: turntableRough, emissiveMap: turntableGlow},
  apron: {map: apron, normalMap: apronNormal, roughnessMap: apronRough},
  smoke: {map: smoke},
  zerg: {map: zerg, normalMap: zergNormal, roughnessMap: zergRough},
  protoss: {map: protoss, normalMap: protossNormal, roughnessMap: protossRough},
}

async function decode() {
  const images = {}
  const pending = []
  for (const [surface, maps] of Object.entries(sources)) {
    images[surface] = {}
    for (const [key, url] of Object.entries(maps)) {
      const image = new Image()
      image.decoding = 'async'
      image.src = url
      images[surface][key] = image
      pending.push(image.decode())
    }
  }
  await Promise.all(pending)

  // Cache only decoded images. Each visit owns its own textures and UV state.
  function maps(surface, anisotropy) {
    const data = surface === 'zerg' || surface === 'protoss'
    const result = {}
    for (const [key, image] of Object.entries(images[surface])) {
      const texture = new T.Texture(image)
      texture.anisotropy = anisotropy
      // The two alien decks came from linear DataTextures, the other sheets
      // from CanvasTextures. Never invert the normal map's Y channel.
      texture.flipY = !data
      if (data || surface === 'apron') texture.wrapS = texture.wrapT = T.RepeatWrapping
      if (!data && (key === 'map' || key === 'emissiveMap')) texture.colorSpace = T.SRGBColorSpace
      texture.needsUpdate = true
      result[key] = texture
    }
    return result
  }
  return {
    deck: anisotropy => ({
      turntablePBR: maps('turntable', anisotropy),
      apronPBR: maps('apron', anisotropy),
      smokeTex: maps('smoke', 1).map,
    }),
    base: race => maps(race, 4),
  }
}

let pending
export function loadTextureKits() {
  pending ??= decode().catch(error => {
    pending = undefined
    throw error
  })
  return pending
}
