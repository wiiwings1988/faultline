// Unified graphics quality tiering, automatic hardware detection, and runtime frame-time watchdog.
// Shared across Main Menu (`faultline-03-diorama` + `main-menu-defense`) and In-Game (`Stage`).
// Keeps 20 Hz simulation rules and gameplay determinism 100% untouched.

export type GraphicsQualityMode = 'auto' | 'high' | 'medium' | 'low'
export type GraphicsQualityTier = 'high' | 'medium' | 'low'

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

export const QUALITY_PROFILES: Readonly<Record<GraphicsQualityTier, GraphicsQualityProfile>> = Object.freeze({
  high: Object.freeze({
    tier: 'high',
    label: '高画质',
    dprCap: 1.75,
    maxWidth: 2400,
    renderScale: 1.0,
    autoUpscaler: 'off',
    postDetail: 1,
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
  }),
  medium: Object.freeze({
    tier: 'medium',
    label: '中画质',
    dprCap: 1.25,
    maxWidth: 1920,
    renderScale: 0.85,
    autoUpscaler: 'quality',
    postDetail: 1,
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

const TIER_RANK: Readonly<Record<GraphicsQualityTier, number>> = {low: 0, medium: 1, high: 2}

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
  if (detectedTier === 'high') return false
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

function isValidMode(v: unknown): v is GraphicsQualityMode {
  return v === 'auto' || v === 'high' || v === 'medium' || v === 'low'
}

function readUrlQuality(): GraphicsQualityMode | null {
  try {
    if (typeof location === 'undefined') return null
    const q = new URLSearchParams(location.search).get('quality')
    return isValidMode(q) ? q : null
  } catch {
    return null
  }
}

function readStoredQuality(): GraphicsQualityMode {
  try {
    if (typeof localStorage === 'undefined') return 'auto'
    const v = localStorage.getItem(STORAGE_KEY)
    return isValidMode(v) ? v : 'auto'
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
      const info = adapter?.info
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

class GraphicsQualityManager {
  #mode: GraphicsQualityMode = 'auto'
  #detectedTier: GraphicsQualityTier = 'high'
  #effectiveTier: GraphicsQualityTier = 'high'
  #reason = '高配硬件'
  #gpuName = ''
  #isWebGPU = false
  #cores = 0
  #memGb = 0
  #probed = false
  #probedWithRenderer = false
  #autoDowngraded = false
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
  #slowElapsedMs = 0
  #emaDtMs = 16.6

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
    this.#autoDowngraded = false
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
    const hasExplicitProbe = Boolean(probe?.renderer || probe?.gl)
    if (this.#probed && (!hasExplicitProbe || this.#probedWithRenderer)) {
      return this.snapshot()
    }
    this.#probed = true
    if (hasExplicitProbe) this.#probedWithRenderer = true

    const {gpuName, isSoftware, isWebGPU} = extractGpuName(probe)
    if (gpuName) this.#gpuName = gpuName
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
    } else if (gpuName && MID_GPU_RE.test(gpuName)) {
      tier = 'medium'
      reason = '中端核显/入门独显'
    } else if (rendererKnownWebGlOnly) {
      tier = 'medium'
      reason = 'WebGL2 回退后端'
    } else if ((memGb > 0 && memGb <= 4) || (cores > 0 && cores <= 2)) {
      tier = 'low'
      reason = memGb > 0 && memGb <= 4 ? `${memGb}GB 低内存` : `${cores} 核低配 CPU`
    } else if ((memGb > 0 && memGb <= 8) || (cores > 0 && cores <= 4)) {
      tier = 'medium'
      reason = memGb > 0 && memGb <= 8 ? `${memGb}GB 内存` : `${cores} 核 CPU`
    }

    const prevTier = this.#effectiveTier
    this.#detectedTier = tier
    this.#reason = reason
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
      reason: this.#reason,
      gpuName: this.#gpuName,
      isWebGPU: this.#isWebGPU,
      cores: this.#cores,
      memGb: this.#memGb,
      autoDowngraded: this.#autoDowngraded,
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
    }
  }

  restoreState(state: GraphicsSettingsState, persist = true): GraphicsQualitySnapshot {
    this.#mode = isValidMode(state.mode) ? state.mode : 'auto'
    this.#overrides = {...state.overrides}
    this.#autoDowngraded = false
    this.#resetWatchdog()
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
    if (!isValidMode(nextMode)) return this.snapshot()
    const hadOverrides = Object.keys(this.#overrides).length > 0
    const changed = nextMode !== this.#mode || this.#autoDowngraded || hadOverrides
    this.#mode = nextMode
    this.#autoDowngraded = false
    this.#overrides = {}
    this.#resetWatchdog()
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
    if (Object.keys(this.#overrides).length === 0 && !this.#autoDowngraded) return this.snapshot()
    this.#overrides = {}
    this.#autoDowngraded = false
    this.#resetWatchdog()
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
   * Feed per-frame wall delta (ms) during active rendering.
   * Only in `auto` mode: if sustained frame time stays above 38.5 ms (<26 FPS) for 4.0s
   * after startup grace, automatically steps down one tier with a 15s cooldown.
   */
  recordFrame(dtMs: number, active = true): boolean {
    if (!active || this.#mode !== 'auto' || this.#effectiveTier === 'low') return false
    if (!Number.isFinite(dtMs) || dtMs <= 2 || dtMs > 250) return false

    if (this.#graceRemainingMs > 0) {
      this.#graceRemainingMs = Math.max(0, this.#graceRemainingMs - dtMs)
      return false
    }
    if (this.#cooldownRemainingMs > 0) {
      this.#cooldownRemainingMs = Math.max(0, this.#cooldownRemainingMs - dtMs)
      return false
    }

    this.#emaDtMs = this.#emaDtMs * 0.94 + dtMs * 0.06
    // Threshold: 38.5 ms (~26 FPS); hysteresis recovery below 32 ms (~31 FPS)
    if (this.#emaDtMs > 38.5) {
      this.#slowElapsedMs += dtMs
      if (this.#slowElapsedMs >= 4000) {
        const nextTier: GraphicsQualityTier = this.#effectiveTier === 'high' ? 'medium' : 'low'
        this.#effectiveTier = nextTier
        this.#autoDowngraded = true
        this.#reason = '帧率偏低已自动降档'
        this.#slowElapsedMs = 0
        this.#emaDtMs = 16.6
        this.#cooldownRemainingMs = 15000
        this.#rebuildProfile()
        this.#emit()
        return true
      }
    } else if (this.#emaDtMs < 32) {
      this.#slowElapsedMs = Math.max(0, this.#slowElapsedMs - dtMs * 1.5)
    }
    return false
  }

  subscribe(listener: (snap: GraphicsQualitySnapshot) => void): () => void {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  #resetWatchdog(graceMs = 3800): void {
    this.#graceRemainingMs = graceMs
    this.#cooldownRemainingMs = 0
    this.#slowElapsedMs = 0
    this.#emaDtMs = 16.6
  }

  #rebuildProfile(): void {
    this.#resolvedProfile = applyOverridesToProfile(QUALITY_PROFILES[this.#effectiveTier], this.#overrides)
  }

  #syncEffective(emit = true): void {
    const target: GraphicsQualityTier = this.#mode === 'auto'
      ? (this.#autoDowngraded ? this.#effectiveTier : this.#detectedTier)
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
    const highRisk = tier === 'low' && action.mode === 'high'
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
    if (tier === 'high' || parsed.width <= limitW) return safe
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
