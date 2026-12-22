// Build the lobby-only WebP packs with the same Canvas2D implementation as the UI.
// This uses a blank, offline canvas context. It never loads the game or a review page.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const assets = new URL('../../../assets/', import.meta.url)
const out = new URL('ui/lobby-skins/', assets)

// Same [name, offset, length, type] records as build.mjs texture dictionaries.
// The radar and boiler each have multiple CSS names but only one image payload.
function pack(styles) {
  const entries = [], chunks = [], slices = new Map()
  let offset = 0
  for (const [name, css] of Object.entries(styles)) {
    if (!slices.has(css)) {
      const prefix = 'url(data:image/webp;base64,'
      if (!css.startsWith(prefix) || !css.endsWith(')')) throw Error('Expected a WebP for ' + name)
      const bytes = Buffer.from(css.slice(prefix.length, -1), 'base64')
      slices.set(css, [offset, bytes.length, 'image/webp'])
      chunks.push(bytes)
      offset += bytes.length
    }
    entries.push([name, ...slices.get(css)])
  }
  const header = Buffer.from(JSON.stringify(entries))
  const len = Buffer.alloc(4)
  len.writeUInt32LE(header.length)
  return Buffer.concat([len, header, ...chunks])
}

const script = await build({
  entryPoints: [fileURLToPath(new URL('stamp.mjs', import.meta.url))],
  format: 'iife', globalName: 'lobby', bundle: true, write: false,
  loader: {'.webp': 'dataurl', '.png': 'dataurl'},
})
await mkdir(out, {recursive: true})
const browser = await chromium.launch({channel: 'chrome', headless: true})
try {
  const canvas = await browser.newPage({offline: true})
  await canvas.addScriptTag({content: script.outputFiles[0].text})
  for (const race of ['terran', 'zerg', 'protoss']) {
    const plate = await readFile(new URL('hud/19/plate-' + race + '.webp', assets))
    const styles = await canvas.evaluate(async ({race, src}) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return lobby.stamp(img, race)
    }, {race, src: 'data:image/webp;base64,' + plate.toString('base64')})
    const bytes = pack(styles)
    await writeFile(new URL(race + '.bin', out), bytes)
    console.log(race, Object.keys(styles).length, 'styles,', bytes.length, 'bytes')
  }
} finally {
  await browser.close()
}
