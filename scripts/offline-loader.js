// Loaded as classic scripts so the same build works from file:// without a server
// and from https:// (GitHub Pages) with raw binary transfer, persistent CacheStorage,
// and off-main-thread AssetDecodeWorker (zero-copy ArrayBuffer + ImageBitmap).
;(() => {
  const base = document.currentScript.src
  const isHttp = /^https?:$/i.test(location.protocol)
  const CACHE_NAME = 'faultline-runtime-v2'
  const modules = new Map()
  const bootEntries = /* MODULES */[]
  const rawLazy = /* LAZY */{}

  // Normalize manifests:
  // boot = [file, rev, size]
  // lazy = { [logicalFile]: [rev, size, deps, binKind?, binFile?] }
  const catalog = new Map()
  for (const item of bootEntries) {
    const [file, rev, size = 0] = item
    catalog.set(file, {
      file,
      rev,
      size,
      deps: [],
      boot: true,
      binKind: null,
      url: new URL(file + '?v=' + rev, base).href,
    })
  }
  for (const [file, info] of Object.entries(rawLazy)) {
    const [rev, size = 0, deps = [], binKind = null, binFile = null] = Array.isArray(info) ? info : [info, 0, []]
    const physical = binFile || file
    catalog.set(file, {
      file,
      rev,
      size,
      deps,
      boot: false,
      binKind,
      url: new URL(physical + '?v=' + rev, base).href,
    })
  }

  const inFlight = new Map()
  const fileLoadedBytes = new Map()
  const progressListeners = new Set()
  const cachedUrls = new Set()
  let cacheReadyPromise = null
  let cacheHandle = null
  let blockingJobs = 0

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

  // Dedicated Background AssetDecodeWorker:
  // Handles binary fetch + CacheStorage + GLB slicing + createImageBitmap off the main thread.
  const WORKER_SRC = `
    const CACHE_NAME = '${CACHE_NAME}';
    let cachePromise = null;
    function getCache() {
      if (typeof caches === 'undefined') return Promise.resolve(null);
      if (!cachePromise) cachePromise = caches.open(CACHE_NAME).catch(() => null);
      return cachePromise;
    }
    async function fetchBuffer(id, url, expectedSize) {
      const cache = await getCache();
      if (cache) {
        const hit = await cache.match(url).catch(() => null);
        if (hit) {
          const buf = await hit.arrayBuffer();
          self.postMessage({type: 'progress', id, loaded: expectedSize || buf.byteLength, fromCache: true});
          return buf;
        }
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      let buf;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          if (value && value.byteLength) {
            chunks.push(value);
            total += value.byteLength;
            self.postMessage({type: 'progress', id, delta: value.byteLength, loaded: total, fromCache: false});
          }
        }
        const out = new Uint8Array(total);
        let pos = 0;
        for (const c of chunks) { out.set(c, pos); pos += c.byteLength; }
        buf = out.buffer;
      } else {
        buf = await res.arrayBuffer();
        self.postMessage({type: 'progress', id, delta: buf.byteLength, loaded: buf.byteLength, fromCache: false});
      }
      if (cache) {
        cache.put(url, new Response(buf.slice(0), {headers: {'content-type': 'application/octet-stream'}})).catch(() => {});
      }
      return buf;
    }
    async function decodeBitmap(blob, flipY = false) {
      if (typeof createImageBitmap !== 'function') return null;
      try {
        return await createImageBitmap(
          blob,
          flipY
            ? {imageOrientation: 'flipY', premultiplyAlpha: 'none'}
            : {premultiplyAlpha: 'none', colorSpaceConversion: 'none'},
        );
      } catch {
        return await createImageBitmap(blob);
      }
    }
    function readPackedHeader(buf) {
      const dv = new DataView(buf);
      const headerLen = dv.getUint32(0, true);
      const headerJson = new TextDecoder().decode(new Uint8Array(buf, 4, headerLen));
      return {header: JSON.parse(headerJson), dataStart: 4 + headerLen};
    }
    self.onmessage = async (e) => {
      const msg = e.data;
      try {
        if (msg.cmd === 'load-glb') {
          const buf = await fetchBuffer(msg.id, msg.url, msg.size);
          self.postMessage({type: 'done', id: msg.id, kind: 'glb', buffer: buf}, [buf]);
        } else if (msg.cmd === 'load-tex') {
          const buf = await fetchBuffer(msg.id, msg.url, msg.size);
          const {header: entries, dataStart} = readPackedHeader(buf);
          const bitmaps = {};
          const transfer = [];
          await Promise.all(entries.map(async ([key, off, len, mime]) => {
            const slice = buf.slice(dataStart + off, dataStart + off + len);
            const bmp = await decodeBitmap(new Blob([slice], {type: mime}), false);
            if (bmp) {
              bitmaps[key] = bmp;
              transfer.push(bmp);
            }
          }));
          self.postMessage({type: 'done', id: msg.id, kind: 'tex', bitmaps}, transfer);
        } else if (msg.cmd === 'load-flip') {
          const buf = await fetchBuffer(msg.id, msg.url, msg.size);
          const {header, dataStart} = readPackedHeader(buf);
          const textures = {};
          const transfer = [];
          await Promise.all((header.entries || []).map(async ([key, off, len, mime, cols, rows, prewarm]) => {
            const slice = buf.slice(dataStart + off, dataStart + off + len);
            const bmp = await decodeBitmap(new Blob([slice], {type: mime}), true);
            if (bmp) {
              textures[key] = {bitmap: bmp, cols, rows, prewarm: Boolean(prewarm)};
              transfer.push(bmp);
            }
          }));
          self.postMessage({
            type: 'done',
            id: msg.id,
            kind: 'flip',
            exportName: header.exportName || '',
            version: header.version || '01',
            group: header.group || '',
            textures,
          }, transfer);
        } else if (msg.cmd === 'load-vfx') {
          const buf = await fetchBuffer(msg.id, msg.url, msg.size);
          const {header, dataStart} = readPackedHeader(buf);
          const bitmaps = {};
          const transfer = [];
          await Promise.all((header.entries || []).map(async ([key, off, len, mime]) => {
            const slice = buf.slice(dataStart + off, dataStart + off + len);
            const bmp = await decodeBitmap(new Blob([slice], {type: mime}), true);
            if (bmp) {
              bitmaps[key] = bmp;
              transfer.push(bmp);
            }
          }));
          self.postMessage({
            type: 'done',
            id: msg.id,
            kind: 'vfx',
            bitmaps,
            emitters: header.emitters || {},
          }, transfer);
        } else if (msg.cmd === 'load-aud') {
          const buf = await fetchBuffer(msg.id, msg.url, msg.size);
          const {header, dataStart} = readPackedHeader(buf);
          self.postMessage({
            type: 'done',
            id: msg.id,
            kind: 'aud',
            cues: header.cues || {},
            dataStart,
            buffer: buf,
          }, [buf]);
        } else if (msg.cmd === 'decode-dataurls') {
          const bitmaps = {};
          const transfer = [];
          const pairs = Object.entries(msg.record || {});
          await Promise.all(pairs.map(async ([key, dataUrl]) => {
            if (typeof dataUrl !== 'string') return;
            const res = await fetch(dataUrl);
            const blob = await res.blob();
            const bmp = await decodeBitmap(blob, Boolean(msg.flipY));
            if (bmp) {
              bitmaps[key] = bmp;
              transfer.push(bmp);
            }
          }));
          self.postMessage({type: 'done', id: msg.id, kind: 'bitmaps', bitmaps}, transfer);
        }
      } catch (err) {
        self.postMessage({type: 'error', id: msg.id, message: err && err.message ? err.message : String(err)});
      }
    };
  `

  const MAX_DECODE_WORKERS = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? Math.min(4, Math.max(2, Math.floor(navigator.hardwareConcurrency / 2)))
    : 2
  const decodePool = []
  let decodeWorkerBlobUrl = null
  let decodeWorkerDataUrl = null
  let workerUnsupported = false
  let nextWorkerReqId = 1
  const workerJobs = new Map()

  function createDecodeWorkerInstance() {
    if (!decodeWorkerBlobUrl && typeof Blob !== 'undefined') {
      decodeWorkerBlobUrl = URL.createObjectURL(new Blob([WORKER_SRC], {type: 'text/javascript'}))
    }
    if (decodeWorkerBlobUrl) {
      try {
        return new Worker(decodeWorkerBlobUrl)
      } catch {}
    }
    if (!decodeWorkerDataUrl) {
      decodeWorkerDataUrl = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(WORKER_SRC)
    }
    return new Worker(decodeWorkerDataUrl)
  }

  function spawnPoolWorker() {
    if (workerUnsupported || typeof Worker === 'undefined') return null
    try {
      const w = createDecodeWorkerInstance()
      const slot = {worker: w, active: 0}
      w.onmessage = e => {
        const msg = e.data
        const job = workerJobs.get(msg.id)
        if (!job) return
        if (msg.type === 'progress') {
          if (!msg.fromCache && msg.delta) recordNetworkBytes(msg.delta)
          if (msg.fromCache && job.meta) cachedUrls.add(job.meta.url)
          if (job.meta) {
            const cap = job.meta.size || msg.loaded
            fileLoadedBytes.set(job.meta.file, Math.min(cap, msg.loaded))
            notifyProgress(job.meta.file)
          }
          return
        }
        workerJobs.delete(msg.id)
        slot.active = Math.max(0, slot.active - 1)
        if (msg.type === 'done') {
          if (job.meta) {
            cachedUrls.add(job.meta.url)
            fileLoadedBytes.set(job.meta.file, job.meta.size)
            notifyProgress(job.meta.file)
          }
          job.resolve(msg)
        } else {
          job.reject(Error(msg.message || 'Worker decode failed'))
        }
      }
      decodePool.push(slot)
      return slot
    } catch {
      workerUnsupported = true
      return null
    }
  }

  function getDecodeWorkerSlot() {
    if (workerUnsupported || typeof Worker === 'undefined') return null
    for (const s of decodePool) {
      if (s.active === 0) return s
    }
    if (decodePool.length < MAX_DECODE_WORKERS) {
      const created = spawnPoolWorker()
      if (created) return created
    }
    if (!decodePool.length) return spawnPoolWorker()
    let best = decodePool[0]
    for (let i = 1; i < decodePool.length; i++) {
      if (decodePool[i].active < best.active) best = decodePool[i]
    }
    return best
  }

  function resetDecodeWorker() {
    if (workerJobs.size === 0 && decodePool.length > 1) {
      while (decodePool.length > 1) {
        const extra = decodePool.pop()
        try { extra.worker.terminate() } catch {}
      }
    }
  }

  function callDecodeWorker(payload, meta) {
    const slot = getDecodeWorkerSlot()
    if (!slot) return Promise.reject(Error('AssetDecodeWorker unavailable'))
    const id = nextWorkerReqId++
    slot.active++
    return new Promise((resolve, reject) => {
      workerJobs.set(id, {resolve, reject, meta})
      slot.worker.postMessage({...payload, id})
    })
  }

  async function decodeDataUrlsToBitmaps(record) {
    if (!record || typeof record !== 'object') return {}
    // If already decoded by binary 'tex' worker into ImageBitmaps, return directly!
    const vals = Object.values(record)
    if (vals.length && typeof ImageBitmap !== 'undefined' && vals[0] instanceof ImageBitmap) {
      return record
    }
    const w = getDecodeWorkerSlot()
    if (w) {
      try {
        const res = await callDecodeWorker({cmd: 'decode-dataurls', record}, null)
        if (res.bitmaps && Object.keys(res.bitmaps).length) return res.bitmaps
      } catch {}
    }
    // Native C++ background thread-pool ImageBitmap decode (works on local file:// even when Worker is blocked!)
    const out = {}
    const canBitmap = typeof createImageBitmap === 'function' && typeof fetch === 'function'
    await Promise.all(Object.entries(record).map(async ([k, url]) => {
      if (typeof url !== 'string') return
      if (canBitmap) {
        try {
          const res = await fetch(url)
          const blob = await res.blob()
          const bmp = await createImageBitmap(
            blob,
            {premultiplyAlpha: 'none', colorSpaceConversion: 'none'},
          ).catch(() => createImageBitmap(blob))
          if (bmp) {
            out[k] = bmp
            return
          }
        } catch {}
      }
      await new Promise(resolve => {
        const img = new Image()
        img.onload = () => { out[k] = img; resolve() }
        img.onerror = () => resolve()
        img.src = url
      })
    }))
    return out
  }

  function initCache() {
    if (!isHttp || typeof caches === 'undefined') return Promise.resolve(null)
    if (cacheReadyPromise) return cacheReadyPromise
    cacheReadyPromise = caches.open(CACHE_NAME).then(async cache => {
      cacheHandle = cache
      const keys = await cache.keys()
      for (const req of keys) cachedUrls.add(req.url)
      setTimeout(() => {
        const validUrls = new Set()
        for (const meta of catalog.values()) validUrls.add(meta.url)
        for (const req of keys) {
          if (!validUrls.has(req.url)) cache.delete(req).catch(() => {})
        }
        // Clean up legacy v1 cache once v2 is active
        caches.delete('faultline-runtime-v1').catch(() => {})
      }, 10000)
      return cache
    }).catch(() => null)
    return cacheReadyPromise
  }

  function execClassicScriptFromUrl(file, srcUrl, revokeAfter) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.async = true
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

      // Fast path 1: Off-main-thread raw binary GLB / WebP Texture / Flipbook / VFX / Audio Pack via AssetDecodeWorker pool!
      if (isHttp && meta.binKind === 'glb') {
        const res = await callDecodeWorker({cmd: 'load-glb', url: meta.url, size: meta.size}, meta)
        const bytes = new Uint8Array(res.buffer)
        modules.set(file, {exports: {default: bytes, __esModule: true}})
        return
      }
      if (isHttp && meta.binKind === 'tex') {
        const res = await callDecodeWorker({cmd: 'load-tex', url: meta.url, size: meta.size}, meta)
        modules.set(file, {exports: {default: res.bitmaps, __esModule: true}})
        return
      }
      if (isHttp && meta.binKind === 'flip') {
        const res = await callDecodeWorker({cmd: 'load-flip', url: meta.url, size: meta.size}, meta)
        const obj = {version: res.version, group: res.group, textures: res.textures}
        const exportsObj = res.exportName
          ? {default: obj, [res.exportName]: obj, __esModule: true}
          : {default: obj, __esModule: true}
        modules.set(file, {exports: exportsObj})
        return
      }
      if (isHttp && meta.binKind === 'vfx') {
        const res = await callDecodeWorker({cmd: 'load-vfx', url: meta.url, size: meta.size}, meta)
        modules.set(file, {exports: {default: {textures: res.bitmaps, emitters: res.emitters}, __esModule: true}})
        return
      }
      if (isHttp && meta.binKind === 'aud') {
        const res = await callDecodeWorker({cmd: 'load-aud', url: meta.url, size: meta.size}, meta)
        const out = {}
        for (const [cue, list] of Object.entries(res.cues || {})) {
          out[cue] = Array.isArray(list)
            ? list.map(([off, len]) => new Uint8Array(res.buffer, res.dataStart + off, len))
            : []
        }
        modules.set(file, {exports: {default: out, __esModule: true}})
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
    const baseConcurrency = options.concurrency || (priority === 'blocking' ? 6 : priority === 'predictive' ? 4 : 2)
    const signal = options.signal
    const onProgress = options.onProgress

    if (isHttp) await initCache()
    const closure = expandClosure(targets)
    const missing = closure.filter(f => !modules.has(f))

    if (!missing.length) {
      if (onProgress) onProgress({...snapshotGroup(closure), activeFile: ''})
      return
    }
    // When missing files are already resident in local CacheStorage (or local file://), widen concurrency
    // so local disk IPC + 4-worker bitmap decodes run at full parallel throughput instead of queuing 6-by-6.
    const allCachedLocally = !isHttp || missing.every(f => {
      const m = catalog.get(f)
      return Boolean(m && cachedUrls.has(m.url))
    })
    const concurrency = !isHttp
      ? Math.max(baseConcurrency, priority === 'blocking' ? 64 : priority === 'predictive' ? 24 : 8)
      : allCachedLocally
      ? Math.max(baseConcurrency, priority === 'blocking' ? 24 : priority === 'predictive' ? 12 : 4)
      : baseConcurrency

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
        const endSnap = snapshotGroup(closure)
        onProgress({...endSnap, loadedBytes: endSnap.totalBytes, doneFiles: closure.length})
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

  function isFileLocalOrCached(file) {
    if (!isHttp) return true
    if (modules.has(file)) return true
    const meta = catalog.get(file)
    return Boolean(meta && cachedUrls.has(meta.url))
  }

  function isGroupLocalOrCached(targets) {
    if (!isHttp) return true
    const closure = expandClosure(targets)
    for (const f of closure) {
      if (!isFileLocalOrCached(f)) return false
    }
    return true
  }

  function unloadModules(matchFn) {
    const revDeps = new Map()
    for (const meta of catalog.values()) {
      for (const dep of meta.deps) {
        let s = revDeps.get(dep)
        if (!s) { s = new Set(); revDeps.set(dep, s) }
        s.add(meta.file)
      }
    }
    const queue = []
    const toRemove = new Set()
    for (const file of modules.keys()) {
      const meta = catalog.get(file)
      if (meta?.boot || file.endsWith('.css')) continue
      if (matchFn(file)) {
        toRemove.add(file)
        queue.push(file)
      }
    }
    while (queue.length > 0) {
      const cur = queue.pop()
      const parents = revDeps.get(cur)
      if (!parents) continue
      for (const p of parents) {
        if (toRemove.has(p) || !modules.has(p)) continue
        const pMeta = catalog.get(p)
        if (pMeta?.boot || p.endsWith('.css')) continue
        toRemove.add(p)
        queue.push(p)
      }
    }
    let freedBytes = 0
    for (const file of toRemove) {
      const entry = modules.get(file)
      const def = entry?.exports?.default
      if (def && typeof def === 'object' && !(def instanceof Uint8Array)) {
        const closeVal = v => {
          if (v && typeof v === 'object' && typeof v.close === 'function') {
            try { v.close() } catch {}
          }
        }
        for (const val of Object.values(def)) {
          closeVal(val)
          if (val && typeof val === 'object' && !(val instanceof Uint8Array)) {
            if ('bitmap' in val) closeVal(val.bitmap)
          }
        }
        if (def.textures && typeof def.textures === 'object') {
          for (const tv of Object.values(def.textures)) {
            closeVal(tv)
            if (tv && typeof tv === 'object' && 'bitmap' in tv) closeVal(tv.bitmap)
          }
        }
      }
      if (file === 'platform/worker.js') workerCode = undefined
      modules.delete(file)
      fileLoadedBytes.delete(file)
      const meta = catalog.get(file)
      if (meta?.size) freedBytes += meta.size
    }
    resetDecodeWorker()
    return {freedCount: toRemove.size, freedBytes}
  }

  window.__FAULTLINE_LOADER__ = {
    hasFile: file => catalog.has(file),
    getFileRevision: file => catalog.get(file)?.rev || '',
    isLoaded: file => modules.has(file),
    isFileLocalOrCached,
    isGroupLocalOrCached,
    inspectGroup: targets => snapshotGroup(expandClosure(targets)),
    preloadGroup,
    getCacheSummary,
    initCache,
    decodeDataUrlsToBitmaps,
    unloadModules,
  }

  const loadingEl = document.getElementById('loading')
  const bootFiles = bootEntries.map(x => x[0])
  if (loadingEl) {
    loadingEl.style.background = '#080c10'
    loadingEl.textContent = ''
  }

  preloadGroup(bootFiles, {priority: 'blocking', concurrency: isHttp ? 8 : 64})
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
