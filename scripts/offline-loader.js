// Loaded as classic scripts so the same build works from file:// without a server
// and from https:// (GitHub Pages) with persistent CacheStorage + byte-level progress.
;(() => {
  const base = document.currentScript.src
  const isHttp = /^https?:$/i.test(location.protocol)
  const CACHE_NAME = 'faultline-runtime-v1'
  const modules = new Map()
  const bootEntries = /* MODULES */[]
  const rawLazy = /* LAZY */{}

  // Normalize manifests: boot=[file, rev, size], lazy={ [file]: [rev, size, deps] }
  const catalog = new Map()
  for (const item of bootEntries) {
    const [file, rev, size = 0] = item
    catalog.set(file, {file, rev, size, deps: [], boot: true, url: new URL(file + '?v=' + rev, base).href})
  }
  for (const [file, info] of Object.entries(rawLazy)) {
    const [rev, size = 0, deps = []] = Array.isArray(info) ? info : [info, 0, []]
    catalog.set(file, {file, rev, size, deps, boot: false, url: new URL(file + '?v=' + rev, base).href})
  }

  const inFlight = new Map()
  const fileLoadedBytes = new Map()
  const progressListeners = new Set()
  const cachedUrls = new Set()
  let cacheReadyPromise = null
  let cacheHandle = null
  let blockingJobs = 0

  // Rolling throughput meter (bytes/sec over last 1.5s window)
  const speedSamples = []
  let currentSpeedBps = 0
  function recordNetworkBytes(bytes) {
    if (bytes <= 0) return
    const now = performance.now()
    speedSamples.push([now, bytes])
    const cutoff = now - 1500
    while (speedSamples.length > 1 && speedSamples[0][0] < cutoff) speedSamples.shift()
    const span = Math.max(120, now - speedSamples[0][0])
    let sum = 0
    for (const s of speedSamples) sum += s[1]
    currentSpeedBps = Math.round((sum * 1000) / span)
  }

  let notifyScheduled = false
  let latestActiveFile = ''
  function notifyProgress(activeFile) {
    if (activeFile) latestActiveFile = activeFile
    if (notifyScheduled) return
    notifyScheduled = true
    const flush = () => {
      notifyScheduled = false
      for (const fn of progressListeners) {
        try { fn(latestActiveFile) } catch {}
      }
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush)
    else setTimeout(flush, 16)
  }

  function initCache() {
    if (!isHttp || typeof caches === 'undefined') return Promise.resolve(null)
    if (cacheReadyPromise) return cacheReadyPromise
    cacheReadyPromise = caches.open(CACHE_NAME).then(async cache => {
      cacheHandle = cache
      const keys = await cache.keys()
      for (const req of keys) cachedUrls.add(req.url)
      // Idle GC: evict obsolete revisions from previous builds after startup settles
      setTimeout(() => {
        const validUrls = new Set()
        for (const meta of catalog.values()) validUrls.add(meta.url)
        for (const req of keys) {
          if (!validUrls.has(req.url)) cache.delete(req).catch(() => {})
        }
      }, 10000)
      return cache
    }).catch(() => null)
    return cacheReadyPromise
  }

  function execClassicScriptFromUrl(file, srcUrl, revokeAfter) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = srcUrl
      const cleanup = () => {
        if (revokeAfter) {
          try { URL.revokeObjectURL(srcUrl) } catch {}
        }
      }
      tag.onerror = () => {
        cleanup()
        tag.remove()
        reject(Error('缺少运行文件 ' + file))
      }
      tag.onload = () => {
        cleanup()
        if (typeof tag.factory !== 'function') {
          tag.remove()
          return reject(Error('模块加载失败 ' + file))
        }
        modules.set(file, {factory: tag.factory})
        tag.remove()
        resolve()
      }
      document.head.append(tag)
    })
  }

  function loadStylesheet(meta) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement('link')
      tag.rel = 'stylesheet'
      tag.href = meta.url
      tag.dataset.uiStyle = meta.file
      tag.onerror = () => reject(Error('缺少运行文件 ' + meta.file))
      tag.onload = () => {
        modules.set(meta.file, {exports: tag})
        fileLoadedBytes.set(meta.file, meta.size)
        notifyProgress(meta.file)
        resolve()
      }
      document.head.append(tag)
    })
  }

  function loadSingleFile(file) {
    if (modules.has(file)) return Promise.resolve()
    const existing = inFlight.get(file)
    if (existing) return existing

    const meta = catalog.get(file)
    if (!meta) return Promise.reject(Error('缺少按需资源包 ' + file))

    const job = (async () => {
      if (file.endsWith('.css')) {
        await loadStylesheet(meta)
        return
      }
      if (!isHttp || typeof fetch !== 'function') {
        await execClassicScriptFromUrl(file, meta.url, false)
        fileLoadedBytes.set(file, meta.size)
        notifyProgress(file)
        return
      }

      const cache = await initCache()
      if (cache) {
        const hit = await cache.match(meta.url).catch(() => null)
        if (hit) {
          const blob = await hit.blob()
          cachedUrls.add(meta.url)
          fileLoadedBytes.set(file, meta.size || blob.size)
          notifyProgress(file)
          const blobUrl = URL.createObjectURL(blob)
          await execClassicScriptFromUrl(file, blobUrl, true)
          return
        }
      }

      let blob
      try {
        const res = await fetch(meta.url)
        if (!res.ok) throw Error('HTTP ' + res.status)
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader()
          const chunks = []
          let received = 0
          for (;;) {
            const {done, value} = await reader.read()
            if (done) break
            if (value && value.byteLength) {
              chunks.push(value)
              received += value.byteLength
              recordNetworkBytes(value.byteLength)
              fileLoadedBytes.set(file, meta.size ? Math.min(meta.size, received) : received)
              notifyProgress(file)
            }
          }
          blob = new Blob(chunks, {type: 'text/javascript;charset=utf-8'})
        } else {
          const buf = await res.arrayBuffer()
          recordNetworkBytes(buf.byteLength)
          blob = new Blob([buf], {type: 'text/javascript;charset=utf-8'})
        }
      } catch {
        // Fallback to native <script> tag if streaming fetch fails
        await execClassicScriptFromUrl(file, meta.url, false)
        fileLoadedBytes.set(file, meta.size)
        notifyProgress(file)
        return
      }

      fileLoadedBytes.set(file, meta.size || blob.size)
      notifyProgress(file)
      if (cache) {
        cache.put(
          meta.url,
          new Response(blob, {headers: {'content-type': 'text/javascript; charset=utf-8'}}),
        ).then(() => cachedUrls.add(meta.url)).catch(() => {})
      }
      const blobUrl = URL.createObjectURL(blob)
      await execClassicScriptFromUrl(file, blobUrl, true)
    })().finally(() => {
      inFlight.delete(file)
    })

    inFlight.set(file, job)
    return job
  }

  // Expand transitive static dependencies (dependencies ordered before dependents)
  function expandClosure(targets) {
    const visited = new Set()
    const ordered = []
    function visit(file) {
      if (visited.has(file)) return
      const meta = catalog.get(file)
      if (!meta) return
      visited.add(file)
      for (const dep of meta.deps) visit(dep)
      ordered.push(file)
    }
    for (const t of targets) visit(t)
    return ordered
  }

  function snapshotGroup(closureFiles) {
    let totalBytes = 0
    let loadedBytes = 0
    let cachedBytes = 0
    let doneFiles = 0
    for (const f of closureFiles) {
      const meta = catalog.get(f)
      if (!meta) continue
      const sz = meta.size || 0
      totalBytes += sz
      if (modules.has(f)) {
        loadedBytes += sz
        doneFiles++
        if (cachedUrls.has(meta.url)) cachedBytes += sz
      } else {
        loadedBytes += Math.min(sz, fileLoadedBytes.get(f) || 0)
        if (cachedUrls.has(meta.url)) cachedBytes += sz
      }
    }
    return {
      totalFiles: closureFiles.length,
      doneFiles,
      totalBytes,
      loadedBytes: Math.min(totalBytes, loadedBytes),
      cachedBytes: Math.min(totalBytes, cachedBytes),
      speedBps: currentSpeedBps,
      activeFile: latestActiveFile,
    }
  }

  function waitIfIdleBlocked(signal) {
    if (blockingJobs <= 0) return Promise.resolve()
    return new Promise(resolve => {
      const timer = setInterval(() => {
        if (blockingJobs <= 0 || signal?.aborted) {
          clearInterval(timer)
          resolve()
        }
      }, 120)
    })
  }

  async function preloadGroup(targets, options = {}) {
    const priority = options.priority || 'predictive'
    const concurrency = options.concurrency || (priority === 'blocking' ? 6 : priority === 'predictive' ? 2 : 1)
    const signal = options.signal
    const onProgress = options.onProgress

    if (isHttp) await initCache()
    const closure = expandClosure(targets)
    const missing = closure.filter(f => !modules.has(f))

    if (!missing.length) {
      if (onProgress) onProgress({...snapshotGroup(closure), activeFile: ''})
      return
    }

    let listener = null
    if (onProgress) {
      listener = activeFile => onProgress({...snapshotGroup(closure), activeFile})
      progressListeners.add(listener)
      onProgress(snapshotGroup(closure))
    }
    if (priority === 'blocking') blockingJobs++

    let cursor = 0
    async function worker() {
      while (cursor < missing.length) {
        if (signal?.aborted) return
        if (priority === 'idle' && blockingJobs > 0) {
          await waitIfIdleBlocked(signal)
          if (signal?.aborted) return
        }
        const nextFile = missing[cursor++]
        if (!nextFile || modules.has(nextFile)) continue
        await loadSingleFile(nextFile)
      }
    }

    try {
      const poolSize = Math.max(1, Math.min(concurrency, missing.length))
      await Promise.all(Array.from({length: poolSize}, () => worker()))
      if (onProgress && !signal?.aborted) {
        onProgress({...snapshotGroup(closure), loadedBytes: snapshotGroup(closure).totalBytes, doneFiles: closure.length})
      }
    } finally {
      if (priority === 'blocking') blockingJobs = Math.max(0, blockingJobs - 1)
      if (listener) progressListeners.delete(listener)
    }
  }

  function loadChunk(file) {
    if (modules.has(file)) return Promise.resolve(require(file))
    if (!catalog.has(file)) return Promise.reject(Error('缺少按需资源包 ' + file))
    return preloadGroup([file], {priority: 'predictive'}).then(() => require(file))
  }

  let workerCode
  function require(file) {
    const mod = modules.get(file)
    if (!mod) throw Error('找不到模块 ' + file)
    if (!Object.hasOwn(mod, 'exports')) {
      if (workerCode === undefined && file !== 'platform/worker.js' && modules.has('platform/worker.js')) {
        workerCode = require('platform/worker.js')
      }
      mod.exports = {}
      mod.factory(mod, mod.exports, require, workerCode, loadChunk)
    }
    return mod.exports
  }

  function getCacheSummary() {
    let totalRuntimeBytes = 0
    let cachedBytes = 0
    let loadedBytes = 0
    const allLazyFiles = []
    for (const meta of catalog.values()) {
      totalRuntimeBytes += meta.size
      if (!meta.boot) allLazyFiles.push(meta.file)
      const isInMem = modules.has(meta.file)
      const isInDisk = cachedUrls.has(meta.url)
      if (isInMem) loadedBytes += meta.size
      if (isInDisk || isInMem) cachedBytes += meta.size
    }
    return {totalRuntimeBytes, cachedBytes, loadedBytes, persistentSupported: Boolean(cacheHandle), allLazyFiles}
  }

  // Expose structured loader API for platform/chunk-loader.ts
  window.__FAULTLINE_LOADER__ = {
    hasFile: file => catalog.has(file),
    isLoaded: file => modules.has(file),
    inspectGroup: targets => snapshotGroup(expandClosure(targets)),
    preloadGroup,
    getCacheSummary,
    initCache,
  }

  // Render sleek Stage-0 boot progress bar inside #loading while fetching ~1 MB menu shell
  const loadingEl = document.getElementById('loading')
  let updateBootUi = null
  if (loadingEl && isHttp) {
    loadingEl.innerHTML =
      '<div style="width:min(420px,84vw);display:grid;gap:10px;padding:20px 24px;border:1px solid #4d5a53;background:linear-gradient(180deg,#172026f2,#0d1317f8);box-shadow:0 14px 40px #000b">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px">' +
      '<strong style="font:600 14px/1.3 system-ui;color:#ecd9a4;letter-spacing:.12em">星际争霸：灰潮回响</strong>' +
      '<span id="boot-pct" style="font:600 12px/1 monospace;color:#8fd8c8;letter-spacing:.04em">0%</span>' +
      '</div>' +
      '<div style="height:6px;background:#0a0f12;border:1px solid #384642;overflow:hidden">' +
      '<div id="boot-bar" style="height:100%;width:2%;background:linear-gradient(90deg,#c79c4e,#e8cf8c);transition:width 80ms linear"></div>' +
      '</div>' +
      '<div id="boot-sub" style="font:11px/1.4 system-ui;color:#9eb0a8;letter-spacing:.05em;display:flex;justify-content:space-between">' +
      '<span>正在装载主界面模块…</span><span id="boot-mb"></span>' +
      '</div></div>'
    const barEl = document.getElementById('boot-bar')
    const pctEl = document.getElementById('boot-pct')
    const mbEl = document.getElementById('boot-mb')
    updateBootUi = snap => {
      if (!snap.totalBytes) return
      const pct = Math.min(100, Math.round((snap.loadedBytes / snap.totalBytes) * 100))
      if (barEl) barEl.style.width = Math.max(2, pct) + '%'
      if (pctEl) pctEl.textContent = pct + '%'
      if (mbEl) mbEl.textContent = (snap.loadedBytes / 1048576).toFixed(1) + ' / ' + (snap.totalBytes / 1048576).toFixed(1) + ' MB'
    }
  }

  const bootFiles = bootEntries.map(x => x[0])
  preloadGroup(bootFiles, {priority: 'blocking', concurrency: 6, onProgress: updateBootUi || undefined})
    .then(() => {
      if (modules.has('platform/worker.js')) workerCode = require('platform/worker.js')
      require('main.js')
    })
    .catch(error => {
      if (loadingEl) {
        loadingEl.hidden = false
        loadingEl.textContent = '训练场启动失败。' + error.message
      }
      console.error(error)
    })
})()
