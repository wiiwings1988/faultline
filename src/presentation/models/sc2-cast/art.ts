// PLACEHOLDER_SC2. Load the player skin and any owned cross-race SC2 casts.
// The arena cursor and terrain projection consume the same local, lazy asset module.
import type {ChunkLoaderPort} from '../../../application/contracts.ts'
import type {Sc2Race} from '../../../domain/shared.ts'
import {sc2CastPacks} from '../../sc2/cast-assets.ts'

type Cursor = {url: string, x: number, y: number, frames?: string[], frameMs?: number}
export type CastSkin = {
  maps: Record<string, string>
  calibration: Record<string, number[]>
  sc2Motion?: unknown
  cursors: {target: Cursor, invalid: Cursor, select: Cursor, enemy?: Cursor, allied?: Cursor}
}
const pointers = new Map<string, {
  target: string, invalid: string, select: string[], enemy?: string, allied?: string, frameMs: number, images: HTMLImageElement[],
}>()

export async function castImage(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

export async function loadCastSkin(loader: ChunkLoaderPort, race: string) {
  const pack = sc2CastPacks[race as Sc2Race]
  if (!pack || !loader?.loadModule) return
  const {default: skin} = await loader.loadModule<{default: CastSkin}>(pack)
  if (!pointers.has(race)) {
    const {target, invalid, select, enemy, allied} = skin.cursors
    const frames = select.frames ?? [select.url]
    const urls = new Set([target.url, invalid.url, ...frames])
    if (enemy) urls.add(enemy.url)
    if (allied) urls.add(allied.url)
    const images = await Promise.all([...urls].map(castImage))
    const css = (c: Cursor, url = c.url) => {
      const hi = 'image-set(url("' + url + '") 2x) ' + Math.round(c.x / 2) + ' ' + Math.round(c.y / 2) + ', crosshair'
      return globalThis.CSS?.supports('cursor', hi) ? hi : 'url("' + url + '") ' + c.x + ' ' + c.y + ', crosshair'
    }
    pointers.set(race, {
      target: css(target),
      invalid: css(invalid),
      select: frames.map(url => css(select, url)),
      enemy: enemy && css(enemy),
      allied: allied && css(allied),
      frameMs: select.frameMs ?? 67,
      images,
    })
  }
  return skin
}

export function castPointer(race: string, invalid: boolean, locked: boolean, ms: number, friendly = false) {
  const skin = pointers.get(race)
  if (!skin) return
  if (invalid) return skin.invalid
  const relation = friendly ? skin.allied : skin.enemy
  if (locked && relation) return relation
  return locked ? skin.select[Math.floor(ms / skin.frameMs) % skin.select.length] : skin.target
}
