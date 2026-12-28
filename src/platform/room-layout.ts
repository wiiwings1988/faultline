import type {LocalData} from '../domain/field-layout.ts'

const gridLayers = ['walk', 'elevation', 'water', 'ramps', 'build', 'blocksView', 'heights'] as const

// JSON object encoding loses the array length and element type. Map layers
// have fixed bounds on both peers. Collapse runs in the mostly-flat masks
// and transfer exact float bytes for the surveyed terrain heights.
function encodeLayer(layer: Uint8Array | Float32Array): string {
  const bytes = new Uint8Array(layer.buffer, layer.byteOffset, layer.byteLength)
  const runs = new Uint8Array(bytes.length)
  let used = 0
  for (let i = 0; i < bytes.length && used + 2 < bytes.length;) {
    let count = 1
    while (count < 255 && bytes[i + count] === bytes[i]) count++
    runs[used++] = count
    runs[used++] = bytes[i]
    i += count
  }
  const compressed = used > 0 && used + 2 < bytes.length
  const content = compressed ? runs.subarray(0, used) : bytes
  let binary = ''
  for (let i = 0; i < content.length; i += 8192) {
    binary += String.fromCharCode(...content.subarray(i, i + 8192))
  }
  return (compressed ? 'r:' : 'b:') + btoa(binary)
}

function decodeLayer(value: unknown, length: number): Uint8Array {
  if (typeof value !== 'string') {
    // A previous client serialised byte layers as plain numeric objects.
    if (!value || typeof value !== 'object' || Object.keys(value).length !== length) throw Error('地图图层尺寸无效')
    return Uint8Array.from(Object.values(value))
  }
  const binary = atob(value.slice(2))
  const out = new Uint8Array(length)
  if (value.startsWith('b:') && binary.length === length) {
    for (let i = 0; i < length; i++) out[i] = binary.charCodeAt(i)
    return out
  }
  if (!value.startsWith('r:') || binary.length % 2) throw Error('地图图层编码无效')
  let pos = 0
  for (let i = 0; i < binary.length; i += 2) {
    const count = binary.charCodeAt(i)
    if (!count || pos + count > length) throw Error('地图图层长度超过上限')
    out.fill(binary.charCodeAt(i + 1), pos, pos + count)
    pos += count
  }
  if (pos !== length) throw Error('地图图层长度不符')
  return out
}

export function encodeRoomMessage(message: object): string {
  if (!('customLayout' in message) || !message.customLayout) return JSON.stringify(message)
  const data = message.customLayout as LocalData
  const packed: Record<string, unknown> = {...data}
  delete packed.art
  for (const key of gridLayers) {
    const layer = data[key]
    if (layer) packed[key] = encodeLayer(layer)
  }
  return JSON.stringify({...message, customLayout: packed})
}

function validateLayout(data: LocalData, width: number, height: number) {
  const point = (p: {x: number, y: number}) =>
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.y >= 0 && p.x < width && p.y < height
  const valid = (list: readonly {x: number, y: number}[], max: number) =>
    Array.isArray(list) && list.length <= max && list.every(point)
  if (!valid(data.starts, 8) || data.starts.length < 2 || !valid(data.minerals, 16384) ||
      !data.minerals.length || !valid(data.vents, 256)) throw Error('联机地图位置数据无效')
  const source = data.crosscraft
  if (!source) return
  if (source.source !== 'warcraft' || !valid(source.trees, 16384) ||
      !valid(source.goldMines, 256) || !valid(source.neutrals, 1024) ||
      !source.goldMines.length || !source.trees.length) throw Error('联机魔兽地图资源数量无效')
  for (const point of [...source.goldMines, ...source.trees]) {
    if (!Number.isInteger(point.capacity) || point.capacity < 1 || point.capacity > 1000000 ||
        !Number.isFinite(point.radius) || point.radius < 1 || point.radius > 64) throw Error('资源数据无效')
  }
  for (const unit of source.neutrals) {
    if (!/^wc3_[a-zA-Z0-9_]{4}$/.test(unit.kindId) || !['creep', 'service'].includes(unit.role) ||
        (unit.drops && (!Array.isArray(unit.drops) || unit.drops.length > 16384 ||
          !unit.drops.every(d => Number.isInteger(d.chance) && d.chance > 0 && d.chance <= 100 &&
            /^[a-zA-Z0-9_]{4}$/.test(d.itemId))))) throw Error('中立单位数据无效')
  }
  const ground = source.ground
  if (ground && (!Number.isInteger(ground.era) || ground.era < 0 || ground.era > 7 ||
      !Array.isArray(ground.labels) || ground.labels.length > 64 ||
      !ground.labels.every(label => typeof label === 'string' && label.length <= 40) ||
      !Array.isArray(ground.cells) || ground.cells.length !== width * height / 4096 ||
      !ground.cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < 64))) throw Error('原地貌画笔无效')
}

export function decodeRoomMessage<T>(text: string): T {
  const message = JSON.parse(text)
  const data = message?.customLayout
  if (!data) return message
  const {columns = 512, rows = 512} = data
  if (![columns, rows].every(n => Number.isInteger(n) && n >= 128 && n <= 1024 && n % 4 === 0)) {
    throw Error('联机地图尺寸无效')
  }
  const cells = rows * columns
  validateLayout(data, columns * 16, rows * 16)
  for (const key of gridLayers) {
    if (data[key] === undefined) continue
    data[key] = key === 'heights'
      ? new Float32Array(decodeLayer(data[key], 4 * (columns+1) * (rows+1)).buffer)
      : decodeLayer(data[key], cells)
  }
  if (!data.walk || !data.water || !data.ramps || !data.elevation) throw Error('地图图层不完整')
  if (data.heights?.some((n: number) => !Number.isFinite(n))) throw Error('地图高度无效')
  return message
}
