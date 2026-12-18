// PLACEHOLDER_SC2: Platform adapter for file:// compatible on-demand script chunks.
import type {ChunkLoaderPort} from '../application/contracts.ts'

export const chunkLoader: ChunkLoaderPort = {
  async loadBinary(packId: string): Promise<Uint8Array> {
    const mod = await LOAD_CHUNK(packId)
    const data = mod?.default
    if (!(data instanceof Uint8Array)) throw new Error('无效三维资源包 ' + packId)
    return data
  },
  async loadVoiceSet(packId: string): Promise<Partial<Record<string, readonly string[]>>> {
    const mod = await LOAD_CHUNK(packId)
    const data = mod?.default
    if (!data || typeof data !== 'object') throw new Error('无效语音资源包 ' + packId)
    return data as Partial<Record<string, readonly string[]>>
  },
  async loadModule<T = unknown>(packId: string): Promise<T> {
    return (await LOAD_CHUNK(packId)) as T
  },
  async loadStyle(styleId: string): Promise<HTMLLinkElement> {
    const link = await LOAD_CHUNK(styleId)
    if (!(link instanceof HTMLLinkElement)) throw new Error('无效样式资源包 ' + styleId)
    return link
  },
}
