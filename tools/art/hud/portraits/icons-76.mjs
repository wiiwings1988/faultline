// PLACEHOLDER_SC2. Local reference pixels stay on this offline comparison sheet.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const out = join(root, '.work/hud-portraits/identity')
const units = [
  ['幽灵', '01A', 'ghost', 'sc2_ghost/01/Ghost-01A', '已定标准'],
  ['机枪兵', '12 B2', 'marine', 'marine/12/Marine-12-B2'],
  ['火蝠', '07', 'firebat', 'firebat/07/Firebat-07'],
  ['医疗兵', '01C', 'medic', 'medic/01/Medic-01C'],
  ['死神', '01M', 'reaper', 'sc2_reaper/01/Reaper-01M', '地面收翼'],
  ['啄木鸟', '04A', 'marauder', 'sc2_marauder/04/Marauder-04A', '原版对照为劫掠者'],
  ['SCV', '01B', 'scv', 'sc2_scv/01/SCV-01B'],
]
const variants = [
  ['劫掠者', '02D', 'marauder', 'sc2_marauder/02/Marauder-02D', '原版编制可选外观'],
  ['铁卫', '03', 'marauder', 'sc2_marauder/03/Marauder-03', '历史试装'],
]

async function load([name, version, key, path, note]) {
  const original = '参考/sc2-placeholder/png/textures/btn-unit-terran-' + key + '.png'
  const candidate = 'assets/units/' + path + '-Icon-Full-02-76.png'
  const images = await Promise.all([original, candidate].map(async file => {
    const data = await readFile(join(root, file))
    if (data.readUInt32BE(16) !== 76 || data.readUInt32BE(20) !== 76) {
      throw new Error('图标尺寸应为 76 × 76 像素，登记文件为 ' + file)
    }
    return 'data:image/png;base64,' + data.toString('base64')
  }))
  return {name, version, note, images}
}

async function draw({rows, title}) {
  const sheet = document.createElement('canvas')
  const header = 92, pitch = 168
  sheet.width = 828
  sheet.height = header + rows.length * pitch + 14
  const ctx = sheet.getContext('2d')
  ctx.imageSmoothingEnabled = false
  const columns = [230, 362, 548, 730]
  function fill(x,y,w,h,ink) {
    ctx.fillStyle = ink
    ctx.fillRect(x,y,w,h)
  }
  function text(s,x,y,size,ink,align='center') {
    ctx.font = '500 ' + size + 'px "PingFang SC",sans-serif'
    ctx.textAlign = align
    ctx.fillStyle = ink
    ctx.fillText(s,x,y)
  }
  fill(0,0,sheet.width,sheet.height,'#0b121c')
  text(title,30,40,21,'#f1f4fa','left')
  text('原尺寸  76 × 76',296,39,18,'#d4e0ed')
  text('放大  2×',639,39,18,'#d4e0ed')
  columns.forEach((x,i) => text(i%2 ? '新版' : '二代原版',x,72,16,i%2 ? '#91e7ce' : '#9cafc6'))
  for (const [i,row] of rows.entries()) {
    const top = header + i*pitch, cy = top + pitch/2
    fill(12,top,sheet.width-24,pitch-1,'#131f2d')
    fill(436,top,1,pitch,'#2b394b')
    text(row.name,30,cy-6,22,'#eef4fa','left')
    text(row.version,31,cy+19,16,'#abbfd6','left')
    if (row.note) text(row.note,30,cy+46,14,'#dfb787','left')
    const images = await Promise.all(row.images.map(async src => {
      const image = new Image()
      image.src = src
      await image.decode()
      return image
    }))
    columns.forEach((x,j) => {
      const size = j<2 ? 76 : 152
      ctx.drawImage(images[j%2], x-size/2, cy-size/2, size, size)
    })
  }
  return sheet.toDataURL().split(',')[1]
}

await mkdir(out,{recursive:true})
const browser = await chromium.launch({channel:'chrome'})
try {
  const page = await browser.newPage()
  async function save(items, title, filename) {
    const rows = await Promise.all(items.map(load))
    const bytes = await page.evaluate(draw, {rows, title})
    await writeFile(join(out, filename), Buffer.from(bytes, 'base64'))
  }
  await save(units, '人族兵种', 'icons-76.png')
  if (process.argv.includes('--extras')) await save(variants, '装备变体', 'icons-76-extra.png')
} finally {
  await browser.close()
}
