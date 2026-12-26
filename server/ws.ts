import {createHash} from 'node:crypto'
import type {IncomingMessage, Server} from 'node:http'
import type {Duplex} from 'node:stream'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const DEFAULT_MAX_PAYLOAD = 12 * 1024 * 1024 // 12 MiB for custom maps

export type WsHandlers = {
  onMessage?: (data: string) => void
  onClose?: (code: number, reason: string) => void
  onError?: (err: Error) => void
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length
  let header: Buffer
  if (len < 126) {
    header = Buffer.allocUnsafe(2)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = len
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.allocUnsafe(10)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payload])
}

export class WsConnection {
  readonly id: string
  readonly remoteAddress: string
  private readonly socket: Duplex
  private readonly maxPayload: number
  private buffer: Buffer = Buffer.alloc(0)
  private fragOpcode = 0
  private fragChunks: Buffer[] = []
  private fragBytes = 0
  private closed = false
  private alive = true
  private handlers: WsHandlers = {}

  constructor(id: string, socket: Duplex, remoteAddress: string, maxPayload = DEFAULT_MAX_PAYLOAD) {
    this.id = id
    this.socket = socket
    this.remoteAddress = remoteAddress
    this.maxPayload = maxPayload

    socket.on('data', (chunk: Buffer) => this.onData(chunk))
    socket.on('close', () => this.finish(1006, 'connection closed'))
    socket.on('error', err => {
      this.handlers.onError?.(err)
      this.finish(1006, err.message)
    })
  }

  get isOpen(): boolean {
    return !this.closed && !this.socket.destroyed && this.socket.writable
  }

  get bufferedAmount(): number {
    return this.socket.writableLength
  }

  setHandlers(handlers: WsHandlers): void {
    this.handlers = handlers
  }

  markAlive(): void {
    this.alive = true
  }

  heartbeatCheck(): boolean {
    if (!this.isOpen) return false
    if (!this.alive) {
      this.close(1001, 'heartbeat timeout')
      return false
    }
    this.alive = false
    this.ping()
    return true
  }

  sendText(text: string): boolean {
    if (!this.isOpen) return false
    try {
      this.socket.write(encodeFrame(0x1, Buffer.from(text, 'utf8')))
      return true
    } catch {
      this.finish(1006, 'write failed')
      return false
    }
  }

  ping(): void {
    if (!this.isOpen) return
    try {
      this.socket.write(encodeFrame(0x9, Buffer.alloc(0)))
    } catch { /* closed */ }
  }

  private pong(payload: Buffer): void {
    if (!this.isOpen) return
    try {
      this.socket.write(encodeFrame(0xA, payload))
    } catch { /* closed */ }
  }

  close(code = 1000, reason = ''): void {
    if (this.closed) return
    const reasonBuf = Buffer.from(reason.slice(0, 120), 'utf8')
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length)
    payload.writeUInt16BE(code, 0)
    reasonBuf.copy(payload, 2)
    try {
      if (!this.socket.destroyed && this.socket.writable) {
        this.socket.end(encodeFrame(0x8, payload))
      }
    } catch { /* ignore */ }
    this.finish(code, reason)
  }

  private finish(code: number, reason: string): void {
    if (this.closed) return
    this.closed = true
    this.buffer = Buffer.alloc(0)
    this.fragChunks.length = 0
    this.fragBytes = 0
    try {
      if (!this.socket.destroyed) this.socket.destroy()
    } catch { /* ignore */ }
    this.handlers.onClose?.(code, reason)
  }

  private onData(chunk: Buffer): void {
    if (this.closed) return
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0]
      const b1 = this.buffer[1]
      const fin = (b0 & 0x80) !== 0
      const opcode = b0 & 0x0f
      const masked = (b1 & 0x80) !== 0
      let payloadLen = b1 & 0x7f
      let offset = 2

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return
        payloadLen = this.buffer.readUInt16BE(2)
        offset = 4
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return
        const bigLen = this.buffer.readBigUInt64BE(2)
        if (bigLen > BigInt(this.maxPayload)) {
          this.close(1009, 'payload too large')
          return
        }
        payloadLen = Number(bigLen)
        offset = 10
      }

      if (payloadLen > this.maxPayload) {
        this.close(1009, 'payload too large')
        return
      }
      if (!masked) {
        this.close(1002, 'client frames must be masked')
        return
      }
      const frameLen = offset + 4 + payloadLen
      if (this.buffer.length < frameLen) return

      const mask0 = this.buffer[offset]
      const mask1 = this.buffer[offset + 1]
      const mask2 = this.buffer[offset + 2]
      const mask3 = this.buffer[offset + 3]
      const payload = Buffer.allocUnsafe(payloadLen)
      const dataStart = offset + 4
      for (let i = 0; i < payloadLen; i++) {
        const m = (i & 3) === 0 ? mask0 : (i & 3) === 1 ? mask1 : (i & 3) === 2 ? mask2 : mask3
        payload[i] = this.buffer[dataStart + i] ^ m
      }
      this.buffer = this.buffer.subarray(frameLen)
      this.alive = true

      if (opcode === 0x8) {
        const closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1000
        const closeReason = payload.length > 2 ? payload.subarray(2).toString('utf8') : ''
        this.close(closeCode, closeReason)
        return
      }
      if (opcode === 0x9) {
        this.pong(payload)
        continue
      }
      if (opcode === 0xA) {
        continue
      }

      if (opcode === 0x0) {
        if (!this.fragOpcode) {
          this.close(1002, 'unexpected continuation frame')
          return
        }
        this.fragBytes += payload.length
        if (this.fragBytes > this.maxPayload) {
          this.close(1009, 'message too large')
          return
        }
        this.fragChunks.push(payload)
        if (fin) {
          const full = Buffer.concat(this.fragChunks)
          const op = this.fragOpcode
          this.fragOpcode = 0
          this.fragChunks = []
          this.fragBytes = 0
          if (op === 0x1) this.handlers.onMessage?.(full.toString('utf8'))
        }
      } else if (opcode === 0x1 || opcode === 0x2) {
        if (!fin) {
          this.fragOpcode = opcode
          this.fragChunks = [payload]
          this.fragBytes = payload.length
        } else if (opcode === 0x1) {
          this.handlers.onMessage?.(payload.toString('utf8'))
        }
      } else {
        this.close(1002, 'unsupported opcode')
        return
      }
    }
  }
}

export function attachWebSocketServer(
  httpServer: Server,
  onConnection: (conn: WsConnection, req: IncomingMessage) => void,
  opts?: {pathPrefix?: string; maxPayloadBytes?: number},
): {closeAll: () => void; connectionCount: () => number} {
  const pathPrefix = opts?.pathPrefix ?? '/ws'
  const maxPayload = opts?.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD
  const active = new Set<WsConnection>()
  let seq = 0

  const heartbeat = setInterval(() => {
    for (const conn of active) {
      if (!conn.heartbeatCheck()) active.delete(conn)
    }
  }, 20_000)
  heartbeat.unref?.()

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const urlPath = (req.url ?? '/').split('?')[0]
    if (pathPrefix && urlPath !== pathPrefix && urlPath !== pathPrefix + '/' && urlPath !== '/') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    const upgrade = String(req.headers.upgrade ?? '').toLowerCase()
    const key = req.headers['sec-websocket-key']
    if (upgrade !== 'websocket' || typeof key !== 'string' || !key.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    const accept = createHash('sha1').update(key.trim() + WS_GUID).digest('base64')
    const response = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n')
    socket.write(response)
    if ('setNoDelay' in socket && typeof (socket as {setNoDelay?: (v: boolean) => void}).setNoDelay === 'function') {
      ;(socket as {setNoDelay: (v: boolean) => void}).setNoDelay(true)
    }
    const id = 'ws_' + (++seq).toString(36)
    const remote = req.socket.remoteAddress ?? 'unknown'
    const conn = new WsConnection(id, socket, remote, maxPayload)
    active.add(conn)
    const origSetHandlers = conn.setHandlers.bind(conn)
    conn.setHandlers = h => {
      origSetHandlers({
        ...h,
        onClose: (code, reason) => {
          active.delete(conn)
          h.onClose?.(code, reason)
        },
      })
    }
    if (head && head.length > 0) {
      socket.emit('data', head)
    }
    onConnection(conn, req)
  })

  return {
    closeAll() {
      clearInterval(heartbeat)
      for (const conn of active) conn.close(1001, 'server shutting down')
      active.clear()
    },
    connectionCount() {
      return active.size
    },
  }
}
