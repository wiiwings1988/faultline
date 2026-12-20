declare module '*.png' { const uri: string; export default uri }
declare module '*.jpg' { const uri: string; export default uri }
declare module '*.webp' { const uri: string; export default uri }
declare module '*.wav' { const uri: string; export default uri }
declare module '*.mp3' { const uri: string; export default uri }
declare module '*.ogg' { const uri: string; export default uri }
declare module '*.glb' { const bytes: Uint8Array; export default bytes }
declare module '*.bin' { const bytes: Uint8Array; export default bytes }
declare const WORKER_CODE: string
declare const LOAD_CHUNK: (id: string) => Promise<{ default?: unknown }>
declare module 'three' {
  export class Source {
    data: unknown
    constructor(data?: unknown)
  }
  export class Texture {
    source: Source
    image: unknown
    needsUpdate: boolean
    dispose(): void
  }
  export class WebGLRenderer {
    initTexture(texture: Texture): void
  }
}
declare module 'three/addons/loaders/GLTFLoader.js' {
  export interface GLTF {
    scene: {traverse(cb: (node: any) => void): void}
    animations: unknown[]
    parser: unknown
  }
  export class GLTFLoader {
    parseAsync(data: ArrayBuffer | string, path: string): Promise<GLTF>
  }
}
