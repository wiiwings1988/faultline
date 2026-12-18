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
