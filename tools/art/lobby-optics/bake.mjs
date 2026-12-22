import {execFileSync} from 'node:child_process'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'
import {bakePlates} from './plates.mjs'

const output = new URL('../../../assets/ui/lobby-optics/', import.meta.url)
const threeSource = await readFile(new URL('../../../node_modules/three/build/three.module.js', import.meta.url), 'utf8')
const browser = await chromium.launch({channel: 'chrome', headless: true})
let plates
try {
  const page = await browser.newPage({offline: true})
  plates = await page.evaluate(bakePlates, threeSource)
} finally {
  await browser.close()
}

// A CubeUV atlas is already prefiltered for every supported roughness.
// Do not convert to an LDR image, flip its rows, or generate a new mip chain.
const probe = gzipSync(Buffer.from(plates.hdr, 'base64'), {level: 9})
const grain = execFileSync('cwebp', ['-quiet', '-z', '9', '-exact', '-o', '-', '--', '-'], {
  input: Buffer.from(plates.png, 'base64'),
  maxBuffer: 8 * 1024 * 1024,
})
await mkdir(output, {recursive: true})
await writeFile(new URL('bay-cubeuv.bin', output), probe)
await writeFile(new URL('enamel-grain.webp', output), grain)
console.log('CubeUV', probe.length, 'bytes, lossless microtexture', grain.length, 'bytes')
