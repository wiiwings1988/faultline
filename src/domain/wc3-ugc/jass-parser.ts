import {
  fourccToInt,
  type JassBinaryOp,
  type JassExpr,
  type JassFuncDecl,
  type JassGlobalDecl,
  type JassIfBranch,
  type JassParamDecl,
  type JassProgram,
  type JassStmt,
} from './jass-ast.ts'

type TokKind = 'id' | 'int' | 'real' | 'str' | 'sym' | 'nl' | 'eof'

type Tok = {
  readonly kind: TokKind
  readonly text: string
  readonly num?: number
}

const KEYWORDS = new Set([
  'type', 'extends', 'globals', 'endglobals', 'constant', 'native', 'takes', 'returns',
  'nothing', 'function', 'endfunction', 'local', 'array', 'set', 'call', 'if', 'then',
  'elseif', 'else', 'endif', 'loop', 'exitwhen', 'endloop', 'return', 'and', 'or', 'not',
  'true', 'false', 'null', 'debug',
])

function isAlpha(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95
}

function isDigit(c: number): boolean {
  return c >= 48 && c <= 57
}

function isHex(c: number): boolean {
  return isDigit(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)
}

export function tokenizeJass(src: string): Tok[] {
  const out: Tok[] = []
  const n = src.length
  let i = 0
  while (i < n) {
    const ch = src.charCodeAt(i)
    if (ch === 32 || ch === 9) {
      i++
      continue
    }
    if (ch === 13) {
      if (i + 1 < n && src.charCodeAt(i + 1) === 10) i++
      if (out.length && out[out.length - 1].kind !== 'nl') {
        out.push({kind: 'nl', text: '\n'})
      }
      i++
      continue
    }
    if (ch === 10) {
      if (out.length && out[out.length - 1].kind !== 'nl') {
        out.push({kind: 'nl', text: '\n'})
      }
      i++
      continue
    }
    // Line comment `//`
    if (ch === 47 && i + 1 < n && src.charCodeAt(i + 1) === 47) {
      i += 2
      while (i < n && src.charCodeAt(i) !== 10 && src.charCodeAt(i) !== 13) i++
      continue
    }
    // String literal `"..."`
    if (ch === 34) {
      i++
      let s = ''
      while (i < n) {
        const c = src.charCodeAt(i)
        if (c === 34) { i++; break }
        if (c === 92 && i + 1 < n) {
          const esc = src.charCodeAt(i + 1)
          i += 2
          if (esc === 110) s += '\n'
          else if (esc === 114) s += '\r'
          else if (esc === 116) s += '\t'
          else if (esc === 34) s += '"'
          else if (esc === 92) s += '\\'
          else s += String.fromCharCode(esc)
        } else {
          s += src[i++]
        }
      }
      out.push({kind: 'str', text: s})
      continue
    }
    // FourCC literal `'Hpal'` or `'a'`
    if (ch === 39) {
      i++
      const start = i
      while (i < n && src.charCodeAt(i) !== 39 && src.charCodeAt(i) !== 10) i++
      const raw = src.slice(start, i)
      if (i < n && src.charCodeAt(i) === 39) i++
      out.push({kind: 'int', text: raw, num: fourccToInt(raw)})
      continue
    }
    // Hex `$1A2F`
    if (ch === 36) {
      i++
      const start = i
      while (i < n && isHex(src.charCodeAt(i))) i++
      const val = parseInt(src.slice(start, i) || '0', 16) | 0
      out.push({kind: 'int', text: '$', num: val})
      continue
    }
    // Number (`0x...`, integer, octal, real `1.0` / `.5`)
    if (isDigit(ch) || (ch === 46 && i + 1 < n && isDigit(src.charCodeAt(i + 1)))) {
      if (ch === 48 && i + 1 < n && (src.charCodeAt(i + 1) === 120 || src.charCodeAt(i + 1) === 88)) {
        i += 2
        const start = i
        while (i < n && isHex(src.charCodeAt(i))) i++
        const val = parseInt(src.slice(start, i) || '0', 16) | 0
        out.push({kind: 'int', text: '0x', num: val})
        continue
      }
      const start = i
      let isReal = false
      while (i < n && isDigit(src.charCodeAt(i))) i++
      if (i < n && src.charCodeAt(i) === 46) {
        isReal = true
        i++
        while (i < n && isDigit(src.charCodeAt(i))) i++
      }
      const raw = src.slice(start, i)
      if (isReal) {
        out.push({kind: 'real', text: raw, num: Number(raw) || 0})
      } else if (raw.length > 1 && raw.startsWith('0') && /^[0-7]+$/.test(raw)) {
        out.push({kind: 'int', text: raw, num: parseInt(raw, 8) | 0})
      } else {
        out.push({kind: 'int', text: raw, num: parseInt(raw, 10) | 0})
      }
      continue
    }
    // Identifier / keyword
    if (isAlpha(ch)) {
      const start = i
      i++
      while (i < n) {
        const c = src.charCodeAt(i)
        if (isAlpha(c) || isDigit(c)) i++
        else break
      }
      const word = src.slice(start, i)
      out.push({kind: KEYWORDS.has(word) ? 'sym' : 'id', text: word})
      continue
    }
    // Two-character operators
    if (i + 1 < n) {
      const two = src.slice(i, i + 2)
      if (two === '==' || two === '!=' || two === '<=' || two === '>=') {
        out.push({kind: 'sym', text: two})
        i += 2
        continue
      }
    }
    out.push({kind: 'sym', text: src[i++]})
  }
  out.push({kind: 'eof', text: ''})
  return out
}

class Parser {
  private readonly toks: readonly Tok[]
  private pos = 0

  constructor(toks: readonly Tok[]) {
    this.toks = toks
  }

  private peek(): Tok { return this.toks[this.pos] }

  private skipNewlines(): void {
    while (this.toks[this.pos].kind === 'nl') this.pos++
  }

  private skipToLineEnd(): void {
    while (this.toks[this.pos].kind !== 'nl' && this.toks[this.pos].kind !== 'eof') this.pos++
    this.skipNewlines()
  }

  private matchSym(text: string): boolean {
    const t = this.toks[this.pos]
    if (t.kind === 'sym' && t.text === text) {
      this.pos++
      return true
    }
    return false
  }

  private expectSym(text: string): void {
    if (!this.matchSym(text)) {
      const got = this.peek()
      throw Error(`JASS 语法错误：预期 '${text}'，实际遇到 '${got.text}' (${got.kind})`)
    }
  }

  private readIdent(): string {
    const t = this.toks[this.pos]
    if (t.kind === 'id' || (t.kind === 'sym' && !['(', ')', '[', ']', ',', '=', '+', '-', '*', '/'].includes(t.text))) {
      this.pos++
      return t.text
    }
    throw Error(`JASS 语法错误：预期标识符，实际遇到 '${t.text}'`)
  }

  parseProgram(): JassProgram {
    const globals: JassGlobalDecl[] = []
    const functions = new Map<string, JassFuncDecl>()

    while (true) {
      this.skipNewlines()
      const t = this.peek()
      if (t.kind === 'eof') break
      if (this.matchSym('type')) {
        this.skipToLineEnd()
        continue
      }
      if (this.matchSym('globals')) {
        this.skipNewlines()
        while (!this.matchSym('endglobals') && this.peek().kind !== 'eof') {
          const isConstant = this.matchSym('constant')
          const typeName = this.readIdent()
          const isArray = this.matchSym('array')
          const name = this.readIdent()
          let init: JassExpr | undefined
          if (!isArray && this.matchSym('=')) {
            init = this.parseExpr()
          }
          globals.push({typeName, name, isArray, isConstant, init})
          this.skipToLineEnd()
        }
        continue
      }
      const isConst = this.matchSym('constant')
      if (this.matchSym('native')) {
        this.skipToLineEnd()
        continue
      }
      if (this.matchSym('function')) {
        const fn = this.parseFunction()
        functions.set(fn.name, fn)
        continue
      }
      if (isConst) {
        this.skipToLineEnd()
        continue
      }
      // Recover gracefully from stray tokens at top level
      this.skipToLineEnd()
    }
    return {globals, functions}
  }

  private parseFunction(): JassFuncDecl {
    const name = this.readIdent()
    this.expectSym('takes')
    const params: JassParamDecl[] = []
    if (!this.matchSym('nothing')) {
      do {
        const typeName = this.readIdent()
        const paramName = this.readIdent()
        params.push({typeName, name: paramName})
      } while (this.matchSym(','))
    }
    this.expectSym('returns')
    const returnType = this.matchSym('nothing') ? 'nothing' : this.readIdent()
    this.skipToLineEnd()
    const body = this.parseBlock(['endfunction'])
    this.expectSym('endfunction')
    return {name, params, returnType, body}
  }

  private parseBlock(terminators: readonly string[]): JassStmt[] {
    const stmts: JassStmt[] = []
    while (true) {
      this.skipNewlines()
      const t = this.peek()
      if (t.kind === 'eof') break
      if (t.kind === 'sym' && terminators.includes(t.text)) break
      const stmt = this.parseStmt()
      if (stmt) stmts.push(stmt)
    }
    return stmts
  }

  private parseStmt(): JassStmt | undefined {
    this.matchSym('debug')
    if (this.matchSym('local')) {
      const typeName = this.readIdent()
      const isArray = this.matchSym('array')
      const name = this.readIdent()
      let init: JassExpr | undefined
      if (!isArray && this.matchSym('=')) init = this.parseExpr()
      this.skipToLineEnd()
      return {kind: 'local', typeName, name, isArray, init}
    }
    if (this.matchSym('set')) {
      const name = this.readIdent()
      if (this.matchSym('[')) {
        const index = this.parseExpr()
        this.expectSym(']')
        this.expectSym('=')
        const value = this.parseExpr()
        this.skipToLineEnd()
        return {kind: 'set_index', name, index, value}
      }
      this.expectSym('=')
      const value = this.parseExpr()
      this.skipToLineEnd()
      return {kind: 'set', name, value}
    }
    if (this.matchSym('call')) {
      const name = this.readIdent()
      this.expectSym('(')
      const args: JassExpr[] = []
      if (!this.matchSym(')')) {
        do { args.push(this.parseExpr()) } while (this.matchSym(','))
        this.expectSym(')')
      }
      this.skipToLineEnd()
      return {kind: 'call', name, args}
    }
    if (this.matchSym('if')) {
      const cond = this.parseExpr()
      this.expectSym('then')
      this.skipToLineEnd()
      const branches: JassIfBranch[] = [{
        cond,
        body: this.parseBlock(['elseif', 'else', 'endif']),
      }]
      while (this.matchSym('elseif')) {
        const elifCond = this.parseExpr()
        this.expectSym('then')
        this.skipToLineEnd()
        branches.push({
          cond: elifCond,
          body: this.parseBlock(['elseif', 'else', 'endif']),
        })
      }
      let elseBody: JassStmt[] | undefined
      if (this.matchSym('else')) {
        this.skipToLineEnd()
        elseBody = this.parseBlock(['endif'])
      }
      this.expectSym('endif')
      this.skipToLineEnd()
      return {kind: 'if', branches, elseBody}
    }
    if (this.matchSym('loop')) {
      this.skipToLineEnd()
      const body = this.parseBlock(['endloop'])
      this.expectSym('endloop')
      this.skipToLineEnd()
      return {kind: 'loop', body}
    }
    if (this.matchSym('exitwhen')) {
      const cond = this.parseExpr()
      this.skipToLineEnd()
      return {kind: 'exitwhen', cond}
    }
    if (this.matchSym('return')) {
      const next = this.peek()
      let value: JassExpr | undefined
      if (next.kind !== 'nl' && next.kind !== 'eof') {
        value = this.parseExpr()
      }
      this.skipToLineEnd()
      return {kind: 'return', value}
    }
    this.skipToLineEnd()
    return undefined
  }

  private parseExpr(): JassExpr { return this.parseOr() }

  private parseOr(): JassExpr {
    let left = this.parseAnd()
    while (this.matchSym('or')) {
      left = {op: 'binary', operator: 'or', left, right: this.parseAnd()}
    }
    return left
  }

  private parseAnd(): JassExpr {
    let left = this.parseEquality()
    while (this.matchSym('and')) {
      left = {op: 'binary', operator: 'and', left, right: this.parseEquality()}
    }
    return left
  }

  private parseEquality(): JassExpr {
    let left = this.parseRel()
    while (true) {
      const t = this.peek()
      if (t.kind === 'sym' && (t.text === '==' || t.text === '!=')) {
        this.pos++
        left = {op: 'binary', operator: t.text as JassBinaryOp, left, right: this.parseRel()}
      } else break
    }
    return left
  }

  private parseRel(): JassExpr {
    let left = this.parseAdd()
    while (true) {
      const t = this.peek()
      if (t.kind === 'sym' && (t.text === '<' || t.text === '<=' || t.text === '>' || t.text === '>=')) {
        this.pos++
        left = {op: 'binary', operator: t.text as JassBinaryOp, left, right: this.parseAdd()}
      } else break
    }
    return left
  }

  private parseAdd(): JassExpr {
    let left = this.parseMul()
    while (true) {
      const t = this.peek()
      if (t.kind === 'sym' && (t.text === '+' || t.text === '-')) {
        this.pos++
        left = {op: 'binary', operator: t.text as JassBinaryOp, left, right: this.parseMul()}
      } else break
    }
    return left
  }

  private parseMul(): JassExpr {
    let left = this.parseUnary()
    while (true) {
      const t = this.peek()
      if (t.kind === 'sym' && (t.text === '*' || t.text === '/')) {
        this.pos++
        left = {op: 'binary', operator: t.text as JassBinaryOp, left, right: this.parseUnary()}
      } else break
    }
    return left
  }

  private parseUnary(): JassExpr {
    if (this.matchSym('-')) return {op: 'unary', operator: '-', arg: this.parseUnary()}
    if (this.matchSym('+')) return {op: 'unary', operator: '+', arg: this.parseUnary()}
    if (this.matchSym('not')) return {op: 'unary', operator: 'not', arg: this.parseUnary()}
    return this.parsePrimary()
  }

  private parsePrimary(): JassExpr {
    const t = this.peek()
    if (this.matchSym('(')) {
      const inner = this.parseExpr()
      this.expectSym(')')
      return inner
    }
    if (this.matchSym('true')) return {op: 'lit', value: true}
    if (this.matchSym('false')) return {op: 'lit', value: false}
    if (this.matchSym('null')) return {op: 'lit', value: null}
    if (this.matchSym('function')) {
      return {op: 'code', fnName: this.readIdent()}
    }
    if (t.kind === 'int') {
      this.pos++
      return {op: 'lit', value: t.num ?? 0, isReal: false}
    }
    if (t.kind === 'real') {
      this.pos++
      return {op: 'lit', value: t.num ?? 0, isReal: true}
    }
    if (t.kind === 'str') {
      this.pos++
      return {op: 'lit', value: t.text}
    }
    const name = this.readIdent()
    if (this.matchSym('(')) {
      const args: JassExpr[] = []
      if (!this.matchSym(')')) {
        do { args.push(this.parseExpr()) } while (this.matchSym(','))
        this.expectSym(')')
      }
      return {op: 'call', name, args}
    }
    if (this.matchSym('[')) {
      const index = this.parseExpr()
      this.expectSym(']')
      return {op: 'index', name, index}
    }
    return {op: 'var', name}
  }
}

export function parseJassSource(src: string): JassProgram {
  return new Parser(tokenizeJass(src)).parseProgram()
}
