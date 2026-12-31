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
    channel: number
    colorSpace: string
    flipY: boolean
    wrapS: number
    wrapT: number
    magFilter: number
    minFilter: number
    generateMipmaps: boolean
    userData: Record<string, any>
    needsUpdate: boolean
    dispose(): void
  }
  export class DataTexture extends Texture {
    constructor(data: ArrayBufferView | ArrayLike<number>, width: number, height: number, format?: number)
  }
  export class TextureLoader {
    load(url: string): Texture
  }
  export class BufferAttribute {
    count: number
    constructor(array: ArrayLike<number>, itemSize: number, normalized?: boolean)
  }
  export class BufferGeometry {
    attributes: Record<string, BufferAttribute>
    setAttribute(name: string, attribute: BufferAttribute): this
    setIndex(index: BufferAttribute | number[] | null): this
    computeVertexNormals(): void
    computeBoundingSphere(): void
    computeBoundingBox(): void
    dispose(): void
  }
  export class Material {
    dispose(): void
  }
  export class MeshStandardMaterial extends Material {
    constructor(params?: Record<string, any>)
  }
  export class Matrix4 {
    set(
      n11: number, n12: number, n13: number, n14: number,
      n21: number, n22: number, n23: number, n24: number,
      n31: number, n32: number, n33: number, n34: number,
      n41: number, n42: number, n43: number, n44: number,
    ): this
    makeTranslation(x: number, y: number, z: number): this
    clone(): Matrix4
  }
  export class Object3D {
    name: string
    readonly position: {x: number, y: number, z: number, set(x: number, y: number, z: number): void}
    readonly quaternion: {x: number, y: number, z: number, w: number, set(x: number, y: number, z: number, w: number): void}
    readonly scale: {x: number, y: number, z: number, set(x: number, y: number, z: number): void, setScalar(s: number): void}
    add(...objects: Object3D[]): this
    traverse(callback: (object: Object3D) => void): void
    updateMatrixWorld(force?: boolean): void
  }
  export class Group extends Object3D {}
  export class Bone extends Object3D {}
  export class Skeleton {
    bones: Bone[]
    boneInverses: Matrix4[]
    constructor(bones: Bone[], boneInverses?: Matrix4[])
    dispose(): void
  }
  export class Mesh extends Object3D {
    readonly isMesh?: boolean
    geometry: BufferGeometry
    material: Material | Material[]
    constructor(geometry?: BufferGeometry, material?: Material | Material[])
  }
  export class SkinnedMesh extends Mesh {
    readonly isSkinnedMesh?: boolean
    skeleton: Skeleton
    bind(skeleton: Skeleton, bindMatrix?: Matrix4): void
  }
  export class KeyframeTrack {
    name: string
    constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number)
    setInterpolation(interpolation: number): this
  }
  export class VectorKeyframeTrack extends KeyframeTrack {}
  export class QuaternionKeyframeTrack extends KeyframeTrack {}
  export class AnimationClip {
    name: string
    duration: number
    constructor(name?: string, duration?: number, tracks?: KeyframeTrack[])
  }
  export const RGBAFormat: number
  export const SRGBColorSpace: string
  export const RepeatWrapping: number
  export const LinearFilter: number
  export const LinearMipmapLinearFilter: number
  export const InterpolateDiscrete: number
  export const InterpolateLinear: number
  export const FrontSide: number
  export const DoubleSide: number
  export const NormalBlending: number
  export const AdditiveBlending: number
  export class RenderTarget {
    width: number
    height: number
    texture: Texture
    depthTexture: Texture | null
    samples: number
    setSize(width: number, height: number): void
    dispose(): void
  }
  export class WebGLRenderer {
    initTexture(texture: Texture): void
  }
}
declare module 'three/webgpu' {
  export class RenderTarget {
    width: number
    height: number
    texture: any
    depthTexture: any
    samples: number
    setSize(width: number, height: number): void
    dispose(): void
  }
  export class WebGPURenderer {
    isWebGPURenderer: boolean
    backend: any
    shadowMap: { enabled: boolean; type: number; autoUpdate: boolean; needsUpdate: boolean }
    toneMapping: number
    toneMappingExposure: number
    userData?: Record<string, any>
    constructor(params?: Record<string, any>)
    init(): Promise<WebGPURenderer>
    hasInitialized(): boolean
    initTexture(texture: any): void
    compileAsync(scene: any, camera: any, targetScene?: any): Promise<any>
    setPixelRatio(ratio: number): void
    setSize(width: number, height: number, updateStyle?: boolean): void
    render(scene: any, camera: any): void
    dispose(): void
  }
  export class PMREMGenerator {
    constructor(renderer: any)
    fromScene(scene: any, sigma?: number, near?: number, far?: number): any
    dispose(): void
  }
  export class NodeMaterial { [key: string]: any; constructor(params?: Record<string, any>) }
  export class MeshBasicNodeMaterial extends NodeMaterial {}
  export class MeshStandardNodeMaterial extends NodeMaterial {}
  export class MeshPhysicalNodeMaterial extends NodeMaterial {}
  export class MeshDepthNodeMaterial extends NodeMaterial {}
  export class PointsNodeMaterial extends NodeMaterial {}
  export class SpriteNodeMaterial extends NodeMaterial {}
  export class LineBasicNodeMaterial extends NodeMaterial {}
  export class RenderPipeline {
    outputNode: any
    constructor(renderer: any)
    render(): void
    dispose?(): void
  }
}
declare module 'three/tsl' {
  const anyExport: Record<string, any>
  export const Fn: any
  export const uniform: any
  export const texture: any
  export const uv: any
  export const screenUV: any
  export const viewportUV: any
  export const screenSize: any
  export const viewportSize: any
  export const positionLocal: any
  export const positionWorld: any
  export const positionView: any
  export const positionViewDirection: any
  export const normalLocal: any
  export const normalWorld: any
  export const normalView: any
  export const vertexColor: any
  export const attribute: any
  export const varying: any
  export const instanceIndex: any
  export const modelWorldMatrix: any
  export const modelViewMatrix: any
  export const cameraPosition: any
  export const cameraProjectionMatrix: any
  export const cameraProjectionMatrixInverse: any
  export const cameraViewMatrix: any
  export const cameraWorldMatrix: any
  export const cameraNear: any
  export const cameraFar: any
  export const float: any
  export const int: any
  export const uint: any
  export const bool: any
  export const vec2: any
  export const vec3: any
  export const vec4: any
  export const mat3: any
  export const mat4: any
  export const mix: any
  export const smoothstep: any
  export const clamp: any
  export const step: any
  export const abs: any
  export const sin: any
  export const cos: any
  export const tan: any
  export const atan: any
  export const fract: any
  export const floor: any
  export const ceil: any
  export const mod: any
  export const pow: any
  export const exp: any
  export const sqrt: any
  export const inversesqrt: any
  export const min: any
  export const max: any
  export const dot: any
  export const cross: any
  export const normalize: any
  export const length: any
  export const distance: any
  export const reflect: any
  export const sign: any
  export const dFdx: any
  export const dFdy: any
  export const fwidth: any
  export const Discard: any
  export const If: any
  export const Loop: any
  export const select: any
  export const Break: any
  export const Continue: any
  export const pass: any
  export const mrt: any
  export const output: any
  export const velocity: any
  export const getViewPosition: any
  export const getScreenPosition: any
  export const getScreenPositionFromClip: any
  export const perspectiveDepthToViewZ: any
  export const orthographicDepthToViewZ: any
  export const sRGBTransferOETF: any
  export const sRGBTransferEOTF: any
  export const time: any
  export const instancedArray: any
  export const storage: any
  export const color: any
  export const frontFacing: any
  export default anyExport
}
declare module '@pmndrs/upscaler' {
  export const QualityMode: Record<string, string>
  export const QUALITY_MODE_RATIOS: Record<string, number>
  export function upscaleScene(scene: any, camera: any, options?: Record<string, any>): any
  export function upscale(input: any, options?: Record<string, any>): any
  export class Upscaler {
    constructor(options?: Record<string, any>)
    [key: string]: any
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
