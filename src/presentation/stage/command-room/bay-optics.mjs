import * as T from 'three'
import cubeUV from '../../../../assets/ui/lobby-optics/bay-cubeuv.bin'
import enamel from '../../../../assets/ui/lobby-optics/enamel-grain.webp'

// Three r170's fromScene() packs 256px cube faces and all roughness levels
// into a single 768 x 1024 RGBA16F atlas. See tools/art/lobby-optics/.
const width = 768, height = 1024
let decoded

async function decode() {
  const image = new Image()
  image.decoding = 'async'
  image.src = enamel
  const stream = new Blob([cubeUV]).stream().pipeThrough(new DecompressionStream('gzip'))
  const [buffer] = await Promise.all([new Response(stream).arrayBuffer(), image.decode()])
  if (buffer.byteLength !== width * height * 8 || image.naturalWidth !== 1024 || image.naturalHeight !== 1024) {
    throw Error('机舱反射或装甲细纹贴图尺寸错误')
  }
  return {pixels: new Uint16Array(buffer), image}
}

export async function loadBayOptics() {
  // Only the immutable pixels survive navigation. The scene owns both GPU
  // textures, so an older visit can release its maps while a new one loads.
  decoded ??= decode().catch(error => {
    decoded = undefined
    throw error
  })
  const {pixels, image} = await decoded
  const envMap = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType)
  envMap.mapping = T.CubeUVReflectionMapping
  envMap.colorSpace = T.LinearSRGBColorSpace
  envMap.minFilter = envMap.magFilter = T.LinearFilter
  envMap.generateMipmaps = false
  envMap.flipY = false
  envMap.needsUpdate = true

  const grain = new T.Texture(image)
  grain.colorSpace = T.NoColorSpace
  grain.flipY = false
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.anisotropy = 4
  grain.needsUpdate = true
  return {envMap, grain}
}
