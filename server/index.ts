import {createServer, type IncomingMessage, type ServerResponse} from 'node:http'
import {createReadStream, existsSync, statSync} from 'node:fs'
import {extname, join, normalize, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {attachWebSocketServer} from './ws.ts'
import {RoomManager} from './room.ts'
import {tavernFile} from './tavern-accounts.ts'

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)))
const HOST = process.env.HOST || '0.0.0.0'
const PORT = Math.max(1, Math.min(65535, Number(process.env.PORT || 8787) || 8787))
const databaseFile = tavernFile()

function resolveStaticDir(): string | null {
  if (process.env.SERVE_STATIC === '0') return null
  if (process.env.STATIC_DIR) {
    const dir = resolve(ROOT_DIR, process.env.STATIC_DIR)
    return existsSync(dir) ? dir : null
  }
  const candidates = ['out', 'out-web']
    .map(cand => join(ROOT_DIR, cand))
    .filter(dir => existsSync(join(dir, 'Faultline-Training-01.html')))
    .map(dir => {
      const startJs = join(dir, 'runtime', 'start.js')
      const mtime = existsSync(startJs)
        ? statSync(startJs).mtimeMs
        : statSync(join(dir, 'Faultline-Training-01.html')).mtimeMs
      return {dir, mtime}
    })
    .sort((a, b) => b.mtime - a.mtime)
  return candidates[0]?.dir ?? null
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const raw = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Content-Length': Buffer.byteLength(raw),
  })
  res.end(raw)
}

function serveStatic(req: IncomingMessage, res: ServerResponse, staticDir: string): boolean {
  const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0])
  let rel = urlPath === '/' || urlPath === '/StarCraft3.html'
    ? (existsSync(join(staticDir, 'index.html')) ? 'index.html' : 'Faultline-Training-01.html')
    // StarCraft3.html also works as a root symlink in the file build,
    // so it requests out/runtime/. Here the static root is out itself.
    : urlPath.replace(/^\/out\/runtime\//,'runtime/').replace(/^\/+/, '')
  rel = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '')
  const filePath = join(staticDir, rel)
  if (!filePath.startsWith(staticDir)) return false
  // A custom STATIC_DIR must not expose the account store or its journals.
  if (filePath === databaseFile || filePath.startsWith(databaseFile+'-') || filePath+'.gz' === databaseFile) return false
  if (!existsSync(filePath)) return false
  const st = statSync(filePath)
  if (!st.isFile()) return false

  const ext = extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
  const acceptGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip')
  const gzPath = filePath + '.gz'
  if (acceptGzip && existsSync(gzPath)) {
    const gzStat = statSync(gzPath)
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Encoding': 'gzip',
      'Content-Length': gzStat.size,
      'Vary': 'Accept-Encoding',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    })
    createReadStream(gzPath).pipe(res)
    return true
  }
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': st.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  })
  createReadStream(filePath).pipe(res)
  return true
}

const staticDir = resolveStaticDir()
const rooms = new RoomManager()

const server = createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0]
  if (urlPath === '/favicon.ico') {
    res.writeHead(204)
    res.end()
    return
  }
  if (req.method === 'GET' && (urlPath === '/api/health' || urlPath === '/api/mp/health')) {
    writeJson(res, 200, rooms.healthSnapshot())
    return
  }
  if (req.method === 'GET' && (urlPath === '/api/rooms' || urlPath === '/api/mp/rooms')) {
    writeJson(res, 200, {rooms: rooms.roomSummaries()})
    return
  }
  if (staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
    if (serveStatic(req, res, staticDir)) return
  }
  writeJson(res, 404, {error: 'not found'})
})

const wsHub = attachWebSocketServer(server, conn => {
  rooms.attachConnection(conn)
}, {pathPrefix: '/ws'})

server.listen(PORT, HOST, () => {
  console.log(`[Faultline MP] Authoritative server listening on http://${HOST}:${PORT}`)
  console.log(`[Faultline MP] WebSocket endpoint: ws://${HOST}:${PORT}/ws`)
  console.log(`[Faultline MP] Health endpoint:    http://${HOST}:${PORT}/api/health`)
  if (staticDir) {
    console.log(`[Faultline MP] Serving static client from ${staticDir}`)
  } else {
    console.log('[Faultline MP] Static serving disabled (WS + API only; proxy /ws from Nginx)')
  }
})

function shutdown(signal: string) {
  console.log(`[Faultline MP] Received ${signal}, shutting down...`)
  rooms.disposeAll()
  wsHub.closeAll()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
