import * as T from 'three'

// Offline CubeUV textures use the r170 PMREM layout: three faces across,
// four down, with the filtered reflection levels already in the atlas.
// Only decoded source data can be shared across WebGL contexts.
export async function sheet(src) {
  const image = new Image()
  image.decoding = 'async'
  image.src = src
  await image.decode()
  if (image.naturalWidth !== 1024 || image.naturalHeight !== 1024) throw Error('角色细节贴图尺寸错误')
  return image
}

export async function unpack(bytes, faceSize) {
  const width=3*faceSize, height=4*faceSize
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  if (buffer.byteLength !== width * height * 8) throw Error('环境反射贴图尺寸错误')
  return {width,height,pixels:new Uint16Array(buffer)}
}

export function probe({width,height,pixels}) {
  const envMap = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType)
  envMap.mapping = T.CubeUVReflectionMapping
  envMap.colorSpace = T.LinearSRGBColorSpace
  envMap.minFilter = envMap.magFilter = T.LinearFilter
  envMap.generateMipmaps = false
  envMap.flipY = false
  envMap.needsUpdate = true
  return envMap
}

export function linearMap(image) {
  const tex = new T.Texture(image)
  tex.colorSpace = T.NoColorSpace
  tex.flipY = false
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
