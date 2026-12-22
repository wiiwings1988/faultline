// Run from the project root with node tools/art/lobby-deck/bake.mjs.
// Requires libwebp's cwebp. No browser or game instance is started.
import {execFileSync} from 'node:child_process'
import {mkdir, writeFile} from 'node:fs/promises'
import {createCanvas, ImageData} from '@napi-rs/canvas'
import {createDeckTextures} from '../../../src/presentation/stage/lobby-hangar-deck.mjs'
import {createBaseTextures} from '../../../src/presentation/stage/command-room/bases.mjs'

const destination = new URL('../../../assets/ui/lobby-deck/', import.meta.url)
await mkdir(destination, {recursive: true})
globalThis.document = {createElement: () => createCanvas(1, 1)}

function pixels(texture) {
  if (!texture.isDataTexture) return texture.image
  // Preserve the original row order. At runtime these images keep flipY=false.
  const {width, height, data} = texture.image
  const canvas = createCanvas(width, height)
  const image = new ImageData(new Uint8ClampedArray(data), width, height)
  canvas.getContext('2d').putImageData(image, 0, 0)
  return canvas
}

const {turntablePBR, apronPBR, smokeTex} = createDeckTextures()
const groups = {
  turntable: turntablePBR,
  apron: apronPBR,
  smoke: {map: smokeTex},
  zerg: createBaseTextures(true),
  protoss: createBaseTextures(false),
}
for (const [surface, textures] of Object.entries(groups)) {
  for (const [slot, texture] of Object.entries(textures)) {
    const file = surface + '-' + slot + '.webp'
    const input = pixels(texture).toBuffer('image/png')
    const data = execFileSync('cwebp', ['-quiet', '-z', '9', '-exact', '-o', '-', '--', '-'], {input})
    await writeFile(new URL(file, destination), data)
    console.log(file, data.length, 'bytes')
  }
}
