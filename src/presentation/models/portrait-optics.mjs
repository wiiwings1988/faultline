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

// Three r170 CubeUV packs the 6 LOD-0 cube faces into the bottom 2 rows of a 3x4 atlas
// (readPixels bottom-up row 0 = bottom):
//   face 0 (+X): col 0, row 0   face 1 (+Y): col 1, row 0   face 2 (+Z): col 2, row 0
//   face 3 (-X): col 0, row 1   face 4 (-Y): col 1, row 1   face 5 (-Z): col 2, row 1
// Three r187 PMREMNode (WebGPURenderer) & WebGLRenderer expect a CubeTexture ([+X,-X,+Y,-Y,+Z,-Z],
// top-down with flipY=false, where cubeTexture sampling negates X so +X <-> -X).
const CUBEUV_TO_CUBEMAP = [
  [0, 1], // +X (0) <- r170 face 3 (-X)
  [0, 0], // -X (1) <- r170 face 0 (+X)
  [1, 0], // +Y (2) <- r170 face 1 (+Y)
  [1, 1], // -Y (3) <- r170 face 4 (-Y)
  [2, 0], // +Z (4) <- r170 face 2 (+Z)
  [2, 1], // -Z (5) <- r170 face 5 (-Z)
]

export function probe({width,height,pixels}) {
  const faceSize = Math.floor(width / 3)
  const rowStride = faceSize * 4
  const faces = CUBEUV_TO_CUBEMAP.map(([col, row]) => {
    const facePixels = new Uint16Array(faceSize * faceSize * 4)
    const srcX = col * faceSize
    const srcYBase = row * faceSize
    for (let ty = 0; ty < faceSize; ty++) {
      const srcY = srcYBase + (faceSize - 1 - ty)
      const srcOff = (srcY * width + srcX) * 4
      facePixels.set(pixels.subarray(srcOff, srcOff + rowStride), ty * rowStride)
    }
    const face = new T.DataTexture(facePixels, faceSize, faceSize, T.RGBAFormat, T.HalfFloatType)
    face.colorSpace = T.LinearSRGBColorSpace
    face.flipY = false
    face.needsUpdate = true
    return face
  })
  const envMap = new T.CubeTexture(faces)
  envMap.format = T.RGBAFormat
  envMap.type = T.HalfFloatType
  envMap.mapping = T.CubeReflectionMapping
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
