// Creates a versioned production record only. Does not load or build the game.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const root = new URL('../../../docs/maps/terrain-art/', import.meta.url)
const [id, version, ...extra] = process.argv.slice(2)
if (!/^[GED]\d{2}-\d{2}$/.test(id) || !/^(?:0[1-9]|[1-9]\d)$/.test(version) || extra.length) {
  throw new Error('用法：node tools/art/environment/create-card.mjs E03-04 01（版本 01–99）')
}
const read = name => readFile(new URL('production/' + name, root), 'utf8')
const catalog = JSON.parse(await read('catalog.json'))
const group = catalog.find(g => Object.hasOwn(g.variants, id))
if (!group) throw new Error('未登记款号 ' + id + '，请核对 production/catalog.json')

const matching = JSON.parse(await read('methods.json')).filter(m => m.groups.includes(group.group))
if (matching.length !== 1) throw new Error('请在 methods.json 中给 ' + group.group + ' 指定一种首选制作方法')
const [method] = matching
const sets = JSON.parse(await readFile(new URL('sets/catalog.json', root), 'utf8'))
const references = sets.filter(s => Object.hasOwn(s.members, id)).map(s =>
  `- [${s.name} ${s.version}](../../${s.card}) · ${s.members[id]}（${s.status}）`)
const values = {
  id, version, category: group.category, group: group.name, name: group.variants[id],
  sets: references.length ? '可对照已有组合中的实际摆法。\n\n' + references.join('\n') : '',
  reference: group.reference, shared: group.shared, method: method.name,
  art: method.art, model: method.model, material: method.material, fit: method.fit
}
const card = (await read('Card.md')).replace(/\{\{(\w+)\}\}/g, (_, key) => {
  if (!Object.hasOwn(values, key)) throw new Error('未知制作卡字段 ' + key)
  return values[key]
})
const directory = new URL('cards/' + id + '/', root)
const target = new URL(version + '.md', directory)
await mkdir(directory, {recursive: true})
try {
  await writeFile(target, card, {flag: 'wx'})
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  throw new Error('已保留现有制作卡。请继续填写原版，或为修订选择新版本号。')
}
console.log(fileURLToPath(target))
