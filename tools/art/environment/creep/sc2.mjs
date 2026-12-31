// PLACEHOLDER_SC2 · offline conversion of the workspace's LotV 3.1.4 terrain maps.
// No network or game install is required. Keep data channels out of browser alpha.
import {execFileSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const ref = join(root, '参考')
const output = join(root, 'assets/environment/creep/02')
const temp = mkdtempSync(join(tmpdir(), 'sc2-creep-'))
const magick = (...args) => execFileSync('magick', args)
const source = {}
for (const mod of ['core', 'void']) {
  const path = 'mods/' + mod + '.sc2mod/'
  const xml = readFileSync(join(ref, 'sc2-placeholder/raw', path, 'base.sc2data/gamedata/terraindata.xml'), 'utf8')
  const defaults = xml.match(/<CTerrain default="1">([\s\S]*?)<\/CTerrain>/)[1]
  for (const [, name, file] of defaults.matchAll(/<Creep(\w+) value="Assets\\Textures\\([^"]+\.dds)"/gi)) {
    source[name] = path + 'base.sc2assets/assets/textures/' + file.toLowerCase()
  }
}

function extract(name) {
  const path = source[name]
  if (!path) throw Error('Missing SC2 terrain setting ' + name)
  execFileSync(join(ref, 'tools/casc_tool'), ['extract', join(ref, 'sc2-casc'), path, temp])
  return join(temp, path)
}

try {
  mkdirSync(output, {recursive: true})
  const encode = (name, ...args) => magick(...args, '-alpha', 'off', '-strip', '-depth', '8',
    '-define', 'webp:lossless=true', join(output, name + '.webp'))
  const edge = extract('EdgeNormalMap')
  encode('diffuse', extract('BaseTexture'))
  encode('specular', extract('BaseSpecularMap'))
  encode('edge', edge)
  // Red = edge opacity multiplier. Green = interior height, in its own UV space.
  encode('surface', '(', edge, '-alpha', 'extract', ')',
    '(', extract('HeightMap'), '-channel', 'R', '-separate', '+channel', ')',
    '-size', '1024x1024', 'xc:black', '-set', 'colorspace', 'sRGB', '-combine')
  magick(extract('NoiseMap'), '-channel', 'R', '-separate', '+channel', '-strip', '-depth', '8',
    'PNG00:' + join(output, 'noise.png'))
} finally {
  rmSync(temp, {recursive: true, force: true})
}
