// Unified graphics quality tiering, automatic hardware detection, and runtime frame-time watchdog.
// Shared across Main Menu (`faultline-03-diorama` + `main-menu-defense`) and In-Game (`Stage`).
// Keeps 20 Hz simulation rules and gameplay determinism 100% untouched.

const TIERS = ['low', 'medium', 'high', 'ultra', 'cinematic'] as const
export type GraphicsQualityTier = typeof TIERS[number]
export type GraphicsQualityMode = 'auto' | GraphicsQualityTier
type LightingQuality = 0 | 1 | 2 | 3 | 4

/** Shared by the main menu, pause panel and GM inspector. */
export const GRAPHICS_PRESETS = [
  {id: 'auto', label: '自动', tip: '按设备选档，战场以 60 帧为目标自动调整'},
  {id: 'low', label: '低', tip: '基础光照，关闭实时阴影和屏幕空间遮蔽'},
  {id: 'medium', label: '中', tip: '降低渲染分辨率，保留实时阴影与基础动态光照'},
  {id: 'high', label: '高', tip: '高清贴图、完整后处理与实时光影'},
  {id: 'ultra', label: '极高', tip: '与高画质同分辨率，提高间接光、环境遮蔽和阴影精度'},
  {id: 'cinematic', label: '电影', tip: '最高光影精度，默认渲染宽度上限 3072 像素，仅手动选择'},
] as const satisfies readonly {id: GraphicsQualityMode, label: string, tip: string}[]

export type DisplayResolutionOption = {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly label: string
  readonly native?: boolean
}

export type GraphicsQualityOverrides = {
  shadows?: boolean
  postDetail?: 0 | 1
  lowVram?: boolean
  weatherLite?: boolean
  resolution?: string
}

export type GraphicsQualityProfile = {
  readonly tier: GraphicsQualityTier
  readonly label: string
  // In-game Stage resolution & upscaling
  readonly dprCap: number
  readonly maxWidth: number
  readonly renderScale: number
  readonly autoUpscaler: 'off' | 'quality' | 'balanced' | 'performance'
  // Post-processing (AO, SSR puddle reflections, 3-pass HDR bloom)
  readonly postDetail: number
  readonly indirectQuality: LightingQuality
  readonly aoQuality: LightingQuality
  // In-game shadows
  readonly shadows: boolean
  readonly shadowMapSize: number
  readonly shadowCadenceMs: number
  // Unit geometry LOD & VRAM guards
  readonly marineLowLod: boolean
  readonly lowVram: boolean
  readonly livePoolPerKey: number
  readonly livePoolMax: number
  // In-game weather, snow tracks, vegetation
  readonly weatherParticleScale: number
  readonly sandSteps: number
  readonly snowTracks: boolean
  readonly vegetation: boolean
  // Main Menu 3D diorama & defense overlay
  readonly menuMaxWidth: number
  readonly menuDprCap: number
  readonly menuFxScale: number
  readonly menuSlabs: number
  readonly menuParticleScale: number
  readonly menuShadows: boolean
  readonly menuShadowSize: number
  readonly menuStaticShadowOnce: boolean
  readonly menuZerglingPool: number
  readonly menuBanelingPool: number
}

export type GraphicsSettingsState = {
  readonly mode: GraphicsQualityMode
  readonly overrides: GraphicsQualityOverrides
  // Transient rollback state for a manual preview, never saved to disk.
  readonly automatic?: {
    readonly tier: GraphicsQualityTier | undefined
    readonly reason: string
    readonly provenRank: number
    readonly ceiling: number
    readonly trial: boolean
    readonly cooldownMs: number
  }
}

export type GraphicsChangeAction =
  | {readonly kind: 'mode'; readonly mode: GraphicsQualityMode}
  | {
      readonly kind: 'override'
      readonly key: keyof GraphicsQualityOverrides
      readonly value: GraphicsQualityOverrides[keyof GraphicsQualityOverrides]
    }

export type GraphicsRiskAssessment = {
  readonly risky: boolean
  readonly severity: 'warn' | 'high'
  readonly title: string
  readonly targetLabel: string
  readonly deviceLabel: string
  readonly detail: string
}

export type GraphicsQualitySnapshot = {
  readonly mode: GraphicsQualityMode
  readonly detectedTier: GraphicsQualityTier
  readonly effectiveTier: GraphicsQualityTier
  readonly reason: string
  readonly gpuName: string
  readonly isWebGPU: boolean
  readonly cores: number
  readonly memGb: number
  readonly autoDowngraded: boolean
  readonly safeBootRecovered: boolean
  readonly overrides: Readonly<GraphicsQualityOverrides>
  readonly hasOverrides: boolean
  readonly profile: GraphicsQualityProfile
}

const HIGH_PROFILE: GraphicsQualityProfile = Object.freeze({
  tier: 'high',
  label: '高画质',
  dprCap: 1.75,
  maxWidth: 2400,
  renderScale: 1.0,
  autoUpscaler: 'off',
  postDetail: 1,
  indirectQuality: 2,
  aoQuality: 2,
  shadows: true,
  shadowMapSize: 2048,
  shadowCadenceMs: 33,
  marineLowLod: false,
  lowVram: false,
  livePoolPerKey: 24,
  livePoolMax: 96,
  weatherParticleScale: 1.0,
  sandSteps: 8,
  snowTracks: true,
  vegetation: true,
  menuMaxWidth: 1600,
  menuDprCap: 1.35,
  menuFxScale: 0.75,
  menuSlabs: 9,
  menuParticleScale: 1.0,
  menuShadows: true,
  menuShadowSize: 1024,
  menuStaticShadowOnce: false,
  menuZerglingPool: 14,
  menuBanelingPool: 5,
})

export const QUALITY_PROFILES: Readonly<Record<GraphicsQualityTier, GraphicsQualityProfile>> = Object.freeze({
  high: HIGH_PROFILE,
  ultra: Object.freeze({
    ...HIGH_PROFILE,
    tier: 'ultra',
    label: '极高画质',
    indirectQuality: 3,
    aoQuality: 3,
    shadowMapSize: 3072,
  }),
  cinematic: Object.freeze({
    ...HIGH_PROFILE,
    tier: 'cinematic',
    label: '电影画质',
    maxWidth: 3072,
    dprCap: 2,
    indirectQuality: 4,
    aoQuality: 4,
    shadowMapSize: 4096,
  }),
  medium: Object.freeze({
    tier: 'medium',
    label: '中画质',
    dprCap: 1.25,
    maxWidth: 1920,
    renderScale: 0.85,
    autoUpscaler: 'quality',
    postDetail: 1,
    indirectQuality: 1,
    aoQuality: 1,
    shadows: true,
    shadowMapSize: 1024,
    shadowCadenceMs: 50,
    marineLowLod: true,
    lowVram: false,
    livePoolPerKey: 16,
    livePoolMax: 64,
    weatherParticleScale: 0.65,
    sandSteps: 6,
    snowTracks: true,
    vegetation: true,
    menuMaxWidth: 1280,
    menuDprCap: 1.15,
    menuFxScale: 0.60,
    menuSlabs: 6,
    menuParticleScale: 0.65,
    menuShadows: true,
    menuShadowSize: 512,
    menuStaticShadowOnce: false,
    menuZerglingPool: 12,
    menuBanelingPool: 4,
  }),
  low: Object.freeze({
    tier: 'low',
    label: '低画质',
    dprCap: 1.0,
    maxWidth: 1280,
    renderScale: 0.72,
    autoUpscaler: 'balanced',
    postDetail: 0,
    indirectQuality: 0,
    aoQuality: 0,
    shadows: false,
    shadowMapSize: 512,
    shadowCadenceMs: 100,
    marineLowLod: true,
    lowVram: true,
    livePoolPerKey: 12,
    livePoolMax: 48,
    weatherParticleScale: 0.32,
    sandSteps: 4,
    snowTracks: false,
    vegetation: false,
    menuMaxWidth: 960,
    menuDprCap: 1.0,
    menuFxScale: 0.50,
    menuSlabs: 4,
    menuParticleScale: 0.35,
    menuShadows: false,
    menuShadowSize: 512,
    menuStaticShadowOnce: true,
    menuZerglingPool: 8,
    menuBanelingPool: 3,
  }),
})

const STORAGE_KEY = 'faultline.graphicsQuality'
const OVERRIDES_STORAGE_KEY = 'faultline.graphicsOverrides'
const BOOT_GUARD_KEY = 'faultline.graphicsBootGuard'

// Weak GPUs: old Intel UHD/HD/Iris Plus, AMD Vega 2-11 / Ryzen Radeon(TM) Graphics, legacy GTX 4xx-9xx/GT/MX, mobile/software
const WEAK_GPU_RE = /swiftshader|llvmpipe|software|warp|microsoft basic|intel.*(uhd|hd graphics|iris plus|iris\s*(?:pro\s*)?[456]\d\d|gma)|radeon.*vega\s*(?:[2368]|10|11)\b|radeon\s*\(tm\)\s*graphics\b|geforce\s*(gt\s*\d|gtx\s*[456789]\d\d|mx\d{3})|mali-|adreno|powervr/i
// Mid-tier GPUs: Intel Iris Xe / Arc A3xx, AMD 660M/680M/740M/760M/780M, GTX 1050/1650, RX 460/550/560/6400
const MID_GPU_RE = /iris\s*xe|arc\s*a3\d\d|radeon.*(660m|680m|740m|760m|780m)|gtx\s*105\d|gtx\s*165\d|rx\s*(460|550|560|6400)/i

// Upper tiers start at high. Only a sustained battlefield sample can promote
// an automatic preset to ultra. Cinematic always requires explicit selection.
const FAST_GPU_RE = /\bm\d+\s*(?:pro|max|ultra)\b|\brtx\s*(?:30[789]|[45]0[6789])\d\b|\brx\s*(?:6[89]|[79][789])\d\d\b/i
const TIER_RANK: Readonly<Record<GraphicsQualityTier, number>> = {low: 0, medium: 1, high: 2, ultra: 3, cinematic: 4}

function readBootGuardPending(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    return localStorage.getItem(BOOT_GUARD_KEY) === 'pending'
  } catch {
    return false
  }
}

function writeBootGuardPending(pending: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (pending) localStorage.setItem(BOOT_GUARD_KEY, 'pending')
    else localStorage.removeItem(BOOT_GUARD_KEY)
  } catch {
    /* ignore */
  }
}

function isConfigAboveTier(
  mode: GraphicsQualityMode,
  overrides: GraphicsQualityOverrides,
  detectedTier: GraphicsQualityTier,
): boolean {
  if (mode !== 'auto' && TIER_RANK[mode] > TIER_RANK[detectedTier]) return true
  if (TIER_RANK[detectedTier] >= TIER_RANK.high) return false
  const res = parseResolutionId(overrides.resolution)
  if (detectedTier === 'low') {
    if (overrides.shadows === true) return true
    if (overrides.postDetail === 1) return true
    if (overrides.weatherLite === false) return true
    if (overrides.lowVram === false) return true
    if (res && res.width > QUALITY_PROFILES.low.maxWidth) return true
  } else if (detectedTier === 'medium') {
    if (res && res.width > QUALITY_PROFILES.medium.maxWidth) return true
  }
  return false
}

export function isGraphicsQualityMode(v: unknown): v is GraphicsQualityMode {
  return v === 'auto' || (typeof v === 'string' && Object.hasOwn(QUALITY_PROFILES, v))
}

function readUrlQuality(): GraphicsQualityMode | null {
  try {
    if (typeof location === 'undefined') return null
    const q = new URLSearchParams(location.search).get('quality')
    return isGraphicsQualityMode(q) ? q : null
  } catch {
    return null
  }
}

function readStoredQuality(): GraphicsQualityMode {
  try {
    if (typeof localStorage === 'undefined') return 'auto'
    const v = localStorage.getItem(STORAGE_KEY)
    return isGraphicsQualityMode(v) ? v : 'auto'
  } catch {
    return 'auto'
  }
}

const RES_LADDERS: ReadonlyArray<{minAspect: number, list: ReadonlyArray<readonly [number, number]>}> = [
  {minAspect: 2.05, list: [[5120, 2160], [3440, 1440], [2560, 1080], [1920, 810], [1680, 720]]},
  {minAspect: 1.70, list: [[5120, 2880], [3840, 2160], [2560, 1440], [1920, 1080], [1600, 900], [1366, 768], [1280, 720]]},
  {minAspect: 1.48, list: [[3840, 2400], [2880, 1800], [2560, 1600], [1920, 1200], [1680, 1050], [1440, 900], [1280, 800]]},
  {minAspect: 1.40, list: [[3000, 2000], [2560, 1706], [2160, 1440], [1920, 1280], [1440, 960], [1280, 854]]},
  {minAspect: 0, list: [[2048, 1536], [1600, 1200], [1400, 1050], [1280, 960], [1024, 768]]},
]

export function parseResolutionId(raw: unknown): {width: number, height: number} | null {
  if (typeof raw !== 'string') return null
  const m = /^(\d{3,5})x(\d{3,5})$/.exec(raw.trim())
  if (!m) return null
  const width = Number(m[1])
  const height = Number(m[2])
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  if (width < 640 || width > 7680 || height < 480 || height > 4320) return null
  return {width, height}
}

export function getSupportedDisplayResolutions(): readonly DisplayResolutionOption[] {
  const dpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
    ? window.devicePixelRatio
    : 1
  const rawW = typeof screen !== 'undefined' && screen.width > 0 ? screen.width : 1920
  const rawH = typeof screen !== 'undefined' && screen.height > 0 ? screen.height : 1080
  const physW = Math.max(640, Math.round(rawW * dpr))
  const physH = Math.max(480, Math.round(rawH * dpr))
  const landscape = physW >= physH
  const longSide = landscape ? physW : physH
  const shortSide = landscape ? physH : physW
  const aspect = longSide / Math.max(1, shortSide)
  const ladder = RES_LADDERS.find(entry => aspect >= entry.minAspect)?.list ?? RES_LADDERS[1].list

  const out: DisplayResolutionOption[] = []
  const seen = new Set<string>()
  const push = (w: number, h: number, isNative = false) => {
    const rw = landscape ? w : h
    const rh = landscape ? h : w
    const id = `${rw}x${rh}`
    if (seen.has(id)) return
    seen.add(id)
    out.push({
      id,
      width: rw,
      height: rh,
      label: isNative ? `${rw} × ${rh}（原生）` : `${rw} × ${rh}`,
      ...(isNative ? {native: true} : {}),
    })
  }

  push(longSide, shortSide, true)
  for (const [w, h] of ladder) {
    if (w > longSide || h > shortSide) continue
    if (Math.abs(w - longSide) / Math.max(1, longSide) < 0.06) continue
    push(w, h, false)
  }
  return out
}

export function resolveActiveResolutionId(
  snap: GraphicsQualitySnapshot = graphicsQuality.snapshot(),
  options: readonly DisplayResolutionOption[] = getSupportedDisplayResolutions(),
): string {
  if (snap.overrides.resolution && options.some(o => o.id === snap.overrides.resolution)) {
    return snap.overrides.resolution
  }
  if (options.length === 0) return '1920x1080'
  const p = snap.profile
  const nativeW = options[0].width
  const targetW = Math.min(nativeW, Math.round(p.maxWidth * (p.autoUpscaler === 'off' ? p.renderScale : 1)))
  let best = options[0]
  let bestDiff = Math.abs(best.width - targetW)
  for (let i = 1; i < options.length; i++) {
    const diff = Math.abs(options[i].width - targetW)
    if (diff < bestDiff) {
      best = options[i]
      bestDiff = diff
    }
  }
  return best.id
}

function readStoredOverrides(): GraphicsQualityOverrides {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const out: GraphicsQualityOverrides = {}
    if (typeof parsed.shadows === 'boolean') out.shadows = parsed.shadows
    if (parsed.postDetail === 0 || parsed.postDetail === 1) out.postDetail = parsed.postDetail
    if (typeof parsed.lowVram === 'boolean') out.lowVram = parsed.lowVram
    if (typeof parsed.weatherLite === 'boolean') out.weatherLite = parsed.weatherLite
    const res = parseResolutionId(parsed.resolution)
    if (res) out.resolution = `${res.width}x${res.height}`
    return out
  } catch {
    return {}
  }
}

function applyOverridesToProfile(base: GraphicsQualityProfile, ov: GraphicsQualityOverrides): GraphicsQualityProfile {
  const keys = Object.keys(ov)
  if (keys.length === 0) return base
  const next: Record<string, unknown> = {...base}
  if (ov.shadows !== undefined) {
    next.shadows = ov.shadows
    next.menuShadows = ov.shadows
  }
  if (ov.postDetail !== undefined) {
    next.postDetail = ov.postDetail
    next.aoQuality = ov.postDetail === 0 ? 0 : Math.max(1, base.aoQuality)
  }
  if (ov.lowVram !== undefined) {
    next.lowVram = ov.lowVram
  }
  if (ov.weatherLite !== undefined) {
    if (ov.weatherLite) {
      next.weatherParticleScale = 0.32
      next.sandSteps = 4
      next.snowTracks = false
      next.vegetation = false
      next.menuSlabs = 4
      next.menuParticleScale = 0.35
      next.menuStaticShadowOnce = true
    } else {
      next.weatherParticleScale = 1.0
      next.sandSteps = 8
      next.snowTracks = true
      next.vegetation = true
      next.menuSlabs = 9
      next.menuParticleScale = 1.0
      next.menuStaticShadowOnce = false
    }
  }
  const res = parseResolutionId(ov.resolution)
  if (res) {
    next.maxWidth = res.width
    next.dprCap = 4
    next.renderScale = 1.0
    next.autoUpscaler = 'off'
    next.menuMaxWidth = Math.min(res.width, 2560)
    next.menuDprCap = 4
    next.menuFxScale = res.width >= 1920 ? 0.75 : res.width >= 1440 ? 0.60 : 0.50
  }
  return Object.freeze(next as GraphicsQualityProfile)
}

function extractGpuName(probe?: {renderer?: any, gl?: WebGL2RenderingContext | WebGLRenderingContext | null}): {
  gpuName: string
  isSoftware: boolean
  isWebGPU: boolean
} {
  const renderer = probe?.renderer
  const isWebGPU = Boolean(renderer?.backend?.isWebGPUBackend)
  try {
    if (isWebGPU) {
      const adapter = renderer.backend?.adapter
      const info = adapter?.info ?? renderer.backend?.device?.adapterInfo
      const parts = [info?.vendor, info?.architecture, info?.device, info?.description].filter(Boolean)
      const desc = parts.join(' ').trim()
      const isSoftware = Boolean(adapter?.isFallbackAdapter) || /swiftshader|llvmpipe|software|warp/i.test(desc)
      return {gpuName: desc || 'WebGPU Hardware', isSoftware, isWebGPU: true}
    }
    const gl = probe?.gl ?? renderer?.backend?.gl ?? renderer?.getContext?.() ?? null
    if (gl && typeof gl.getParameter === 'function') {
      const ext = gl.getExtension?.('WEBGL_debug_renderer_info')
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '').trim()
      const isSoftware = /swiftshader|llvmpipe|software|warp/i.test(name)
      return {gpuName: name || 'WebGL2', isSoftware, isWebGPU: false}
    }
  } catch {
    /* ignore */
  }

  // Fallback one-shot lightweight WebGL probe before any renderer is constructed
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas')
      c.width = 1
      c.height = 1
      const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '').trim()
        gl.getExtension('WEBGL_lose_context')?.loseContext()
        const isSoftware = /swiftshader|llvmpipe|software|warp/i.test(name)
        return {gpuName: name || 'WebGL', isSoftware, isWebGPU: false}
      }
    } catch {
      /* ignore */
    }
  }
  return {gpuName: '', isSoftware: false, isWebGPU: false}
}

export class GraphicsQualityManager {
  #mode: GraphicsQualityMode = 'auto'
  #detectedTier: GraphicsQualityTier = 'high'
  #effectiveTier: GraphicsQualityTier = 'high'
  #reason = '高配硬件'
  #gpuName = ''
  #isWebGPU = false
  #cores = 0
  #memGb = 0
  #probePriority = -1
  #adaptiveTier: GraphicsQualityTier | undefined
  #adaptiveReason = ''
  #provenRank = 0
  #ceiling = TIER_RANK.ultra
  #trial = false
  #safeBootRecovered = false
  #wasBootGuardPending = false
  #bootGuardArmed = false
  #bootHealthy = false
  #overrides: GraphicsQualityOverrides = {}
  #resolvedProfile: GraphicsQualityProfile = QUALITY_PROFILES.high
  #listeners = new Set<(snap: GraphicsQualitySnapshot) => void>()

  // Runtime frame-time watchdog state (active only in `auto` mode)
  #graceRemainingMs = 3800
  #cooldownRemainingMs = 0
  #windowMs = 0
  #frames = 0
  #lateFrames = 0
  #slowWindows = 0
  #stableWindows = 0

  constructor() {
    const urlMode = readUrlQuality()
    this.#mode = urlMode ?? readStoredQuality()
    this.#overrides = urlMode ? {} : readStoredOverrides()
    this.#wasBootGuardPending = !urlMode && readBootGuardPending()
    this.detectDevice()
    this.#checkSafeBootRecovery(false)
    this.#syncEffective(false)
    this.#rebuildProfile()
  }

  #checkSafeBootRecovery(emit: boolean): void {
    if (!this.#wasBootGuardPending) return
    if (!isConfigAboveTier(this.#mode, this.#overrides, this.#detectedTier)) return
    this.#wasBootGuardPending = false
    this.#safeBootRecovered = true
    this.#mode = 'auto'
    this.#overrides = {}
    this.#resetAdaptation()
    writeBootGuardPending(false)
    this.#persistCurrent()
    this.#syncEffective(false)
    this.#rebuildProfile()
    if (emit) this.#emit()
  }

  #persistCurrent(): void {
    try {
      if (typeof localStorage === 'undefined') return
      localStorage.setItem(STORAGE_KEY, this.#mode)
      if (Object.keys(this.#overrides).length > 0) {
        localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(this.#overrides))
      } else {
        localStorage.removeItem(OVERRIDES_STORAGE_KEY)
      }
      if (!isConfigAboveTier(this.#mode, this.#overrides, this.#detectedTier)) {
        this.#bootGuardArmed = false
        writeBootGuardPending(false)
      }
    } catch {
      /* ignore */
    }
  }

  detectDevice(probe?: {renderer?: any, gl?: WebGL2RenderingContext | WebGLRenderingContext | null}): GraphicsQualitySnapshot {
    // The menu runs a WebGL2 diorama even on systems capable of WebGPU.
    // It can refine the startup guess, but cannot lock out the battle adapter.
    const priority = probe?.renderer ? 2 : probe?.gl ? 1 : 0
    if (priority <= this.#probePriority) return this.snapshot()
    this.#probePriority = priority

    const {gpuName, isSoftware, isWebGPU} = extractGpuName(probe)
    // AdapterInfo may report just "apple" or no model, while the startup
    // WebGL probe may already have identified the same hardware by name.
    const previousName = this.#gpuName
    if (gpuName && (gpuName !== 'WebGPU Hardware' || !previousName)) this.#gpuName = gpuName
    if (probe?.renderer) this.#isWebGPU = isWebGPU
    const cores = typeof navigator !== 'undefined' ? Number((navigator as any).hardwareConcurrency) || 0 : 0
    const memGb = typeof navigator !== 'undefined' ? Number((navigator as any).deviceMemory) || 0 : 0
    this.#cores = cores
    this.#memGb = memGb
    const isHttp = typeof location !== 'undefined' && /^https?:$/i.test(location.protocol)
    const rendererKnownWebGlOnly = Boolean(probe?.renderer) && !isWebGPU && isHttp

    let tier: GraphicsQualityTier = 'high'
    let reason = '高配硬件'

    if (isSoftware) {
      tier = 'low'
      reason = '软件渲染器'
    } else if (gpuName && WEAK_GPU_RE.test(gpuName)) {
      tier = 'low'
      reason = '入门核显/老旧显卡'
    } else if ((memGb > 0 && memGb <= 4) || (cores > 0 && cores <= 2)) {
      tier = 'low'
      reason = memGb > 0 && memGb <= 4 ? `${memGb}GB 低内存` : `${cores} 核低配 CPU`
    } else if (gpuName && MID_GPU_RE.test(gpuName)) {
      tier = 'medium'
      reason = '中端核显/入门独显'
    } else if (rendererKnownWebGlOnly) {
      tier = 'medium'
      reason = 'WebGL2 回退后端'
    } else if (cores > 0 && cores <= 4) {
      tier = 'medium'
      reason = `${cores} 核 CPU`
    } else if (isWebGPU && (FAST_GPU_RE.test(this.#gpuName) ||
               (/apple/i.test(gpuName) && (FAST_GPU_RE.test(previousName) || cores >= 10)))) {
      tier = 'ultra'
      reason = '高性能 WebGPU'
    } else if (memGb > 0 && (memGb < 8 || (memGb === 8 && !isWebGPU))) {
      // The deviceMemory API can saturate at 8 GB even on a 48 GB Mac.
      // Do not cap a known WebGPU adapter solely because it reports 8.
      tier = 'medium'
      reason = '设备内存较小或后端受限'
    }

    const prevTier = this.#effectiveTier
    this.#detectedTier = tier
    this.#reason = reason
    if (this.#adaptiveTier && TIER_RANK[this.#adaptiveTier] > TIER_RANK[tier]) this.#resetAdaptation()
    this.#checkSafeBootRecovery(false)
    this.#syncEffective(false)
    this.#rebuildProfile()
    if (this.#effectiveTier !== prevTier || this.#safeBootRecovered) {
      this.#emit()
    }
    return this.snapshot()
  }

  get mode(): GraphicsQualityMode {
    return this.#mode
  }

  get tier(): GraphicsQualityTier {
    return this.#effectiveTier
  }

  get profile(): GraphicsQualityProfile {
    return this.#resolvedProfile
  }

  snapshot(): GraphicsQualitySnapshot {
    const hasOverrides = Object.keys(this.#overrides).length > 0
    return {
      mode: this.#mode,
      detectedTier: this.#detectedTier,
      effectiveTier: this.#effectiveTier,
      reason: this.#adaptiveReason || this.#reason,
      gpuName: this.#gpuName,
      isWebGPU: this.#isWebGPU,
      cores: this.#cores,
      memGb: this.#memGb,
      autoDowngraded: this.#adaptiveTier !== undefined && TIER_RANK[this.#effectiveTier] < TIER_RANK[this.#detectedTier],
      safeBootRecovered: this.#safeBootRecovered,
      overrides: Object.freeze({...this.#overrides}),
      hasOverrides,
      profile: this.#resolvedProfile,
    }
  }

  captureState(): GraphicsSettingsState {
    return {
      mode: this.#mode,
      overrides: {...this.#overrides},
      automatic: this.#mode === 'auto' ? {
        tier: this.#adaptiveTier,
        reason: this.#adaptiveReason,
        provenRank: this.#provenRank,
        ceiling: this.#ceiling,
        trial: this.#trial,
        cooldownMs: this.#cooldownRemainingMs,
      } : undefined,
    }
  }

  restoreState(state: GraphicsSettingsState, persist = true): GraphicsQualitySnapshot {
    this.#mode = isGraphicsQualityMode(state.mode) ? state.mode : 'auto'
    this.#overrides = {...state.overrides}
    this.#resetAdaptation()
    const auto = state.automatic
    if (auto && this.#mode === 'auto' &&
        (!auto.tier || TIER_RANK[auto.tier] <= TIER_RANK[this.#detectedTier])) {
      this.#adaptiveTier = auto.tier
      this.#adaptiveReason = auto.reason
      this.#provenRank = auto.provenRank
      this.#ceiling = auto.ceiling
      this.#trial = auto.trial
      this.#cooldownRemainingMs = auto.cooldownMs
    }
    if (persist) this.#persistCurrent()
    this.#syncEffective(false)
    this.#rebuildProfile()
    this.#emit()
    return this.snapshot()
  }

  commitCurrent(): void {
    this.#safeBootRecovered = false
    this.#persistCurrent()
  }

  applyAction(action: GraphicsChangeAction, persist = true): GraphicsQualitySnapshot {
    if (action.kind === 'mode') {
      return this.setMode(action.mode, persist)
    }
    return this.setOverride(action.key, action.value, persist)
  }

  get bootGuardArmed(): boolean {
    return this.#bootGuardArmed
  }

  /** Arm crash-recovery guard only when current settings exceed detected hardware tier. */
  armBootGuard(): void {
    if (this.#wasBootGuardPending) return
    const above = isConfigAboveTier(this.#mode, this.#overrides, this.#detectedTier)
    this.#bootGuardArmed = above
    this.#bootHealthy = !above
    writeBootGuardPending(above)
  }

  /** Clear crash-recovery guard once the game renders stably or closes cleanly. */
  markBootHealthy(): void {
    if (!this.#bootGuardArmed && !this.#wasBootGuardPending && this.#bootHealthy) return
    this.#bootGuardArmed = false
    this.#bootHealthy = true
    this.#wasBootGuardPending = false
    writeBootGuardPending(false)
  }

  setMode(nextMode: GraphicsQualityMode, persist = true): GraphicsQualitySnapshot {
    if (!isGraphicsQualityMode(nextMode)) return this.snapshot()
    const hadOverrides = Object.keys(this.#overrides).length > 0
    const changed = nextMode !== this.#mode || this.#adaptiveTier !== undefined || hadOverrides
    this.#mode = nextMode
    this.#overrides = {}
    this.#resetAdaptation()
    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, nextMode)
          localStorage.removeItem(OVERRIDES_STORAGE_KEY)
        }
      } catch {
        /* ignore */
      }
    }
    const prevEffective = this.#effectiveTier
    this.#syncEffective(false)
    this.#rebuildProfile()
    if (changed || this.#effectiveTier !== prevEffective) {
      this.#emit()
    }
    return this.snapshot()
  }

  setOverride<K extends keyof GraphicsQualityOverrides>(
    key: K,
    value: GraphicsQualityOverrides[K] | undefined,
    persist = true,
  ): GraphicsQualitySnapshot {
    const next: GraphicsQualityOverrides = {...this.#overrides}
    if (value === undefined) delete next[key]
    else next[key] = value
    this.#overrides = next
    this.#resetWatchdog()
    this.#rebuildProfile()
    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          if (Object.keys(next).length > 0) localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(next))
          else localStorage.removeItem(OVERRIDES_STORAGE_KEY)
        }
      } catch {
        /* ignore */
      }
    }
    this.#emit()
    return this.snapshot()
  }

  clearOverrides(persist = true): GraphicsQualitySnapshot {
    if (Object.keys(this.#overrides).length === 0 && !this.#adaptiveTier) return this.snapshot()
    this.#overrides = {}
    this.#resetAdaptation()
    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(OVERRIDES_STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }
    this.#syncEffective(false)
    this.#rebuildProfile()
    this.#emit()
    return this.snapshot()
  }

  /** Reset watchdog grace window on scene transitions (e.g. Main Menu <-> Battle). */
  resetWatchdog(graceMs = 3800): void {
    this.#resetWatchdog(graceMs)
  }

  /**
   * Use one-second presentation windows around a 60 Hz target. A cold shader
   * or an isolated long frame can spoil one window, never trigger a downgrade.
   * Menus retain overload protection, but never qualify a battlefield upgrade.
   */
  recordFrame(dtMs: number, active = true, battlefield = true): boolean {
    if (!active || this.#mode !== 'auto' || (typeof document !== 'undefined' && document.hidden)) return false
    if (!Number.isFinite(dtMs) || dtMs <= 2) return false
    // A very long compile can only spend a quarter of one window. Keeping
    // this bounded sample also lets a genuinely overloaded 3 FPS device recover.
    dtMs = Math.min(dtMs, 250)
    if (this.#graceRemainingMs > 0) {
      this.#graceRemainingMs -= dtMs
      return false
    }
    if (this.#cooldownRemainingMs > 0) {
      this.#cooldownRemainingMs -= dtMs
      return false
    }

    this.#windowMs += dtMs
    this.#frames++
    if (dtMs > 23) this.#lateFrames++
    if (this.#windowMs < 1000) return false
    const average = this.#windowMs / this.#frames
    const late = this.#lateFrames / this.#frames
    this.#windowMs = this.#frames = this.#lateFrames = 0
    const rank = TIER_RANK[this.#effectiveTier]
    this.#slowWindows = average > 18.5 || late > .15 ? this.#slowWindows + 1 : 0
    this.#stableWindows = battlefield && average <= 17.35 && late <= .035 ? this.#stableWindows + 1 : 0

    if (rank > 0 && this.#slowWindows >= 4) {
      // An unsuccessful trial is not an invitation to oscillate forever.
      // A tier sustained in a real battle can be restored after heavy combat.
      if (battlefield) {
        const limit = this.#trial ? rank - 1 : Math.max(rank - 1, this.#provenRank)
        this.#ceiling = Math.min(this.#ceiling, limit)
      }
      this.#changeAutomaticTier(TIERS[rank - 1], false)
      return true
    }
    if (this.#stableWindows >= 6) {
      this.#provenRank = Math.max(this.#provenRank, rank)
      this.#trial = false
    }
    if (this.#stableWindows >= 10 && rank < Math.min(this.#ceiling, TIER_RANK[this.#detectedTier])) {
      this.#changeAutomaticTier(TIERS[rank + 1], true)
      return true
    }
    return false
  }

  #initialTier(): GraphicsQualityTier {
    return this.#detectedTier === 'ultra' ? 'high' : this.#detectedTier
  }

  #changeAutomaticTier(tier: GraphicsQualityTier, upwards: boolean): void {
    this.#adaptiveTier = this.#effectiveTier = tier
    this.#adaptiveReason = upwards ? '帧率稳定已升档' : '持续掉帧已降档'
    this.#trial = upwards
    this.#resetWatchdog(upwards ? 2500 : 0)
    this.#cooldownRemainingMs = upwards ? 0 : 15000
    this.#rebuildProfile()
    this.#emit()
  }

  subscribe(listener: (snap: GraphicsQualitySnapshot) => void): () => void {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  #resetWatchdog(graceMs = 3800): void {
    this.#graceRemainingMs = graceMs
    this.#windowMs = this.#frames = this.#lateFrames = 0
    this.#slowWindows = this.#stableWindows = 0
  }

  #resetAdaptation(): void {
    this.#adaptiveTier = undefined
    this.#adaptiveReason = ''
    this.#provenRank = 0
    this.#ceiling = TIER_RANK.ultra
    this.#trial = false
    this.#cooldownRemainingMs = 0
    this.#resetWatchdog()
  }

  #rebuildProfile(): void {
    this.#resolvedProfile = applyOverridesToProfile(QUALITY_PROFILES[this.#effectiveTier], this.#overrides)
  }

  #syncEffective(emit = true): void {
    const target: GraphicsQualityTier = this.#mode === 'auto'
      ? (this.#adaptiveTier ?? this.#initialTier())
      : this.#mode
    if (target !== this.#effectiveTier) {
      this.#effectiveTier = target
      this.#rebuildProfile()
      if (emit) this.#emit()
    }
  }

  #emit(): void {
    const snap = this.snapshot()
    for (const fn of this.#listeners) {
      try { fn(snap) } catch { /* ignore */ }
    }
  }
}

export const graphicsQuality = new GraphicsQualityManager()

export function getGraphicsQualityProfile(): GraphicsQualityProfile {
  return graphicsQuality.profile
}

export function formatQualitySummary(snap: GraphicsQualitySnapshot = graphicsQuality.snapshot()): string {
  const customTag = snap.hasOverrides ? ' · 自定义微调' : ''
  if (snap.mode === 'auto') {
    return `自动（${snap.profile.label} · ${snap.reason}${customTag}）`
  }
  return `${snap.profile.label}（手动${customTag}）`
}

export function evaluateGraphicsChangeRisk(
  action: GraphicsChangeAction,
  snap: GraphicsQualitySnapshot = graphicsQuality.snapshot(),
): GraphicsRiskAssessment {
  const safe: GraphicsRiskAssessment = {
    risky: false,
    severity: 'warn',
    title: '',
    targetLabel: '',
    deviceLabel: '',
    detail: '',
  }
  const tier = snap.detectedTier
  const tierLabel = QUALITY_PROFILES[tier].label
  const deviceLabel = `${tierLabel}（${snap.reason}）`

  if (action.kind === 'mode') {
    if (action.mode === 'auto') return safe
    if (TIER_RANK[action.mode] <= TIER_RANK[tier]) return safe
    const targetLabel = QUALITY_PROFILES[action.mode].label
    const highRisk = TIER_RANK[action.mode] - TIER_RANK[tier] >= 2
    return {
      risky: true,
      severity: highRisk ? 'high' : 'warn',
      title: '配置超出本机推荐',
      targetLabel: `画质预设 · ${targetLabel}`,
      deviceLabel,
      detail: highRisk
        ? `当前设备检测为「${deviceLabel}」，强行切换至「${targetLabel}」将开启全特效、高精度阴影与高清贴图，极易导致严重掉帧、画面卡死或浏览器内存不足闪退。`
        : `当前设备检测为「${deviceLabel}」，切换至「${targetLabel}」高于本机推荐档位，团战或暴风天气下可能明显掉帧，且不会再自动降档。`,
    }
  }

  if (action.key === 'resolution') {
    const parsed = parseResolutionId(action.value)
    if (!parsed) return safe
    const limitW = QUALITY_PROFILES[tier].maxWidth
    if (TIER_RANK[tier] >= TIER_RANK.high || parsed.width <= limitW) return safe
    const highRisk = tier === 'low' && parsed.width >= 1920
    return {
      risky: true,
      severity: highRisk ? 'high' : 'warn',
      title: '分辨率超出本机推荐',
      targetLabel: `分辨率 · ${parsed.width} × ${parsed.height}`,
      deviceLabel,
      detail: `当前设备检测为「${deviceLabel}」，推荐横向渲染宽度不超过 ${limitW}px；选择 ${parsed.width} × ${parsed.height} 会显著增加像素渲染压力，可能导致明显掉帧或卡顿。`,
    }
  }

  if (tier === 'low') {
    if (action.key === 'shadows' && action.value === true) {
      return {
        risky: true,
        severity: 'warn',
        title: '选项超出本机推荐',
        targetLabel: '实时太阳阴影 · 开启',
        deviceLabel,
        detail: `当前设备检测为「${deviceLabel}」，开启实时阴影会额外增加整场阴影深度渲染开销，可能导致帧率大幅下降。`,
      }
    }
    if (action.key === 'postDetail' && action.value === 1) {
      return {
        risky: true,
        severity: 'warn',
        title: '选项超出本机推荐',
        targetLabel: '后处理特效 · 完整',
        deviceLabel,
        detail: `当前设备检测为「${deviceLabel}」，开启完整 HDR 泛光、环境光遮蔽与水镜反射会增加全屏像素开销，可能导致明显掉帧。`,
      }
    }
    if (action.key === 'weatherLite' && action.value === false) {
      return {
        risky: true,
        severity: 'warn',
        title: '选项超出本机推荐',
        targetLabel: '天气与植被 · 标准',
        deviceLabel,
        detail: `当前设备检测为「${deviceLabel}」，开启标准天气粒子、雪地脚印与草旗会在暴雪或沙尘暴场景造成较大显卡负载。`,
      }
    }
    if (action.key === 'lowVram' && action.value === false) {
      return {
        risky: true,
        severity: 'high',
        title: '贴图占用超出本机推荐',
        targetLabel: '贴图画质 · 高清',
        deviceLabel,
        detail: `当前设备检测为「${deviceLabel}」，开启高清贴图会成倍增加显存与系统内存占用，在 8 GB 内存或核显设备上容易引发崩溃闪退。`,
      }
    }
  }

  if (tier === 'medium' && action.key === 'lowVram' && action.value === false && snap.memGb > 0 && snap.memGb <= 8) {
    return {
      risky: true,
      severity: 'warn',
      title: '贴图占用较高',
      targetLabel: '贴图画质 · 高清',
      deviceLabel,
      detail: `当前设备仅检测到 ${snap.memGb} GB 系统内存，多阵营长局下开启高清贴图可能导致内存吃紧或卡顿。`,
    }
  }

  return safe
}
