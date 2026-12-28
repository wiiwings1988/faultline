/**
 * Pure JASS AST & runtime value representations for Warcraft III UGC scripts.
 * Zero ambient globals, zero eval/Function, 100% deterministic.
 */

export type JassHandle = {
  readonly __jassHandle: true
  readonly kind: string
  readonly id: number
}

export type JassCodeRef = {
  readonly __jassCode: true
  readonly fnName: string
}

export type JassValue = number | boolean | string | JassHandle | JassCodeRef | null

export function isJassHandle(v: JassValue, kind?: string): v is JassHandle {
  if (!v || typeof v !== 'object' || !('__jassHandle' in v)) return false
  return kind ? v.kind === kind : true
}

export function isJassCodeRef(v: JassValue): v is JassCodeRef {
  return Boolean(v && typeof v === 'object' && '__jassCode' in v)
}

export function makeJassHandle(kind: string, id: number): JassHandle {
  return {__jassHandle: true, kind, id}
}

export function makeJassCodeRef(fnName: string): JassCodeRef {
  return {__jassCode: true, fnName}
}

/** Convert 1- or 4-character rawcode (e.g. `'Hpal'`) to signed 32-bit integer matching WC3 JASS. */
export function fourccToInt(code: string): number {
  if (code.length === 1) return code.charCodeAt(0) | 0
  let n = 0
  for (let i = 0; i < code.length; i++) {
    n = ((n << 8) | (code.charCodeAt(i) & 0xff)) | 0
  }
  return n
}

/** Convert signed/unsigned 32-bit JASS integer back to 4-character rawcode string. */
export function intToFourcc(n: number): string {
  const u = n >>> 0
  return String.fromCharCode(
    (u >>> 24) & 0xff,
    (u >>> 16) & 0xff,
    (u >>> 8) & 0xff,
    u & 0xff,
  )
}

export type JassBinaryOp =
  | 'or' | 'and'
  | '==' | '!='
  | '<' | '<=' | '>' | '>='
  | '+' | '-' | '*' | '/'

export type JassUnaryOp = '+' | '-' | 'not'

export type JassExpr =
  | {readonly op: 'lit', readonly value: JassValue, readonly isReal?: boolean}
  | {readonly op: 'var', readonly name: string}
  | {readonly op: 'index', readonly name: string, readonly index: JassExpr}
  | {readonly op: 'call', readonly name: string, readonly args: readonly JassExpr[]}
  | {readonly op: 'code', readonly fnName: string}
  | {readonly op: 'unary', readonly operator: JassUnaryOp, readonly arg: JassExpr}
  | {readonly op: 'binary', readonly operator: JassBinaryOp, readonly left: JassExpr, readonly right: JassExpr}

export type JassIfBranch = {
  readonly cond: JassExpr
  readonly body: readonly JassStmt[]
}

export type JassStmt =
  | {readonly kind: 'local', readonly typeName: string, readonly name: string, readonly isArray: boolean, readonly init?: JassExpr}
  | {readonly kind: 'set', readonly name: string, readonly value: JassExpr}
  | {readonly kind: 'set_index', readonly name: string, readonly index: JassExpr, readonly value: JassExpr}
  | {readonly kind: 'call', readonly name: string, readonly args: readonly JassExpr[]}
  | {readonly kind: 'if', readonly branches: readonly JassIfBranch[], readonly elseBody?: readonly JassStmt[]}
  | {readonly kind: 'loop', readonly body: readonly JassStmt[]}
  | {readonly kind: 'exitwhen', readonly cond: JassExpr}
  | {readonly kind: 'return', readonly value?: JassExpr}

export type JassGlobalDecl = {
  readonly typeName: string
  readonly name: string
  readonly isArray: boolean
  readonly isConstant: boolean
  readonly init?: JassExpr
}

export type JassParamDecl = {
  readonly typeName: string
  readonly name: string
}

export type JassFuncDecl = {
  readonly name: string
  readonly params: readonly JassParamDecl[]
  readonly returnType: string
  readonly body: readonly JassStmt[]
}

export type JassProgram = {
  readonly globals: readonly JassGlobalDecl[]
  readonly functions: ReadonlyMap<string, JassFuncDecl>
}
