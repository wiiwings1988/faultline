/**
 * Warcraft III Trigger Strings (`war3map.wts`) and color-tag text utilities.
 */

const utf8 = new TextDecoder('utf-8', {fatal: false})

export function decodeWc3Text(bytes: Uint8Array): string {
  if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return utf8.decode(bytes.subarray(3))
  }
  return utf8.decode(bytes)
}

/** Strip Warcraft III `|cAARRGGBB ... |r` color tags and convert `|n` to newline. */
export function stripWc3Colors(text: string): string {
  if (!text) return ''
  return text
    .replace(/\|[cC][0-9a-fA-F]{8}/g, '')
    .replace(/\|[rR]/g, '')
    .replace(/\|[nN]/g, '\n')
    .trim()
}

export function parseWts(bytes?: Uint8Array): Map<number, string> {
  const table = new Map<number, string>()
  if (!bytes || !bytes.byteLength) return table
  const text = decodeWc3Text(bytes).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = text.split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    const match = /^STRING\s+(\d+)\b/i.exec(line)
    if (!match) {
      i++
      continue
    }
    const id = Number(match[1])
    i++
    while (i < lines.length && lines[i].trim() !== '{') i++
    if (i >= lines.length) break
    i++ // skip '{'
    const body: string[] = []
    while (i < lines.length && lines[i].trim() !== '}') {
      body.push(lines[i])
      i++
    }
    table.set(id, body.join('\n'))
    i++ // skip '}'
  }
  return table
}

export function resolveTrigStr(input: string, wts: ReadonlyMap<number, string>): string {
  if (!input || !wts.size || !input.includes('TRIGSTR_')) return input
  return input.replace(/TRIGSTR_0*(\d+)/g, (full, digits: string) => {
    const val = wts.get(Number(digits))
    return val !== undefined ? val : full
  })
}

/** Replace `"TRIGSTR_xxx"` inside JASS string literals safely (escaping quotes/newlines). */
export function resolveScriptTrigStrings(script: string, wts: ReadonlyMap<number, string>): string {
  if (!wts.size || !script.includes('TRIGSTR_')) return script
  return script.replace(/"TRIGSTR_0*(\d+)"/g, (full, digits: string) => {
    const val = wts.get(Number(digits))
    if (val === undefined) return full
    const escaped = val
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r?\n/g, '\\n')
    return `"${escaped}"`
  })
}
