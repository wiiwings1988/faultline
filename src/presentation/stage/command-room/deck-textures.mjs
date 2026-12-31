// The apron is baked by tools/art/lobby-deck/bake.mjs. The gate reuses
// the unmarked steel texture. Both load with the command room.
import * as T from 'three'
import apron from '../../../../assets/ui/lobby-deck/apron-map.webp'
import apronNormal from '../../../../assets/ui/lobby-deck/apron-normalMap.webp'
import apronRough from '../../../../assets/ui/lobby-deck/apron-roughnessMap.webp'
import gateSteel from '../../../../assets/ui/lobby-deck/gate-steel.webp'

const sources = {
  gate: {map: gateSteel},
  apron: {map: apron, normalMap: apronNormal, roughnessMap: apronRough},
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
    const result = {}
    for (const [key, image] of Object.entries(images[surface])) {
      const texture = new T.Texture(image)
      texture.anisotropy = anisotropy
      texture.wrapS = texture.wrapT = T.RepeatWrapping
      if (key === 'map' || key === 'emissiveMap') texture.colorSpace = T.SRGBColorSpace
      texture.needsUpdate = true
      result[key] = texture
    }
    return result
  }
  return {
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
